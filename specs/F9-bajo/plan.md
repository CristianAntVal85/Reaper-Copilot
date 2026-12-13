# F9-bajo: plan

Rama: `fase/F9-bajo`, desde `main` (F8 fusionada en el pull request #15). Fecha: 2026-12-13.

## 1. Alcance

Segunda parte del llenado de estructuras (secciones 5.3 y 13 del documento maestro, fila «5. Ampliaciones»): el **bajo**. F8 dejó `fill_structure`, patrones y arreglos como datos, y una pista nueva por llamada. Esta fase añade la parte `bass` con tres patrones, un arreglo para `hardcore-1` y un preset nuevo de Vital. Además, impide llenar dos veces la misma parte.

**Criterio de salida (nuevo, se añade a la fila de la fase 5).** Desde Claude Code en modo `agent`, con un proyecto vacío a 190 BPM:
1. `list_patterns` devuelve los patrones `bass-offbeat`, `bass-rolling` y `bass-long`, y el arreglo `hardcore-bass`, además de los de bombo.
2. Tras `create_song_structure` con `hardcore-1` y `fill_structure` con `hardcore-kick` y raíz `F`, `fill_structure` con `hardcore-bass` y raíz `F` crea una pista `Bass` con `vital_hardcore_bass` y 5 items MIDI: Kick section, Build-up, Drop 1, Drop 2 y Outro. En `get_project_state`, cada item empieza y acaba con su región, con un margen de ±1 ms. La primera nota del Drop 1 es 41 (F2).
3. Una segunda llamada a `fill_structure` con `hardcore-bass` falla con `track_exists` y no cambia nada.
4. `render_selection` del item del Drop 1 del bajo y `verify_task` (tarea sin audio de origen) dan `duration` 20,211 s (±20 ms) y `tempo` 190 (±1 BPM) en `pass`. En `analyze_audio`, `bands.bass` es la banda más fuerte y `bands.sub` queda al menos 6 dB por debajo de `bands.bass`, para dejar el sub al bombo.
5. Si se llama a `undo_last` tantas veces como diga `undoSteps` del bajo, solo se quita la pista `Bass`; el bombo y las regiones se quedan.

**Entra:**
- `PATTERN_PARTS` pasa a ser `["kick", "bass"]`.
- **Varios patrones de bajo** (decisión del usuario):
  - `bass-offbeat`: contratiempo, una nota entre golpes de bombo.
  - `bass-rolling`: rodante, tres semicorcheas entre golpes.
  - `bass-long`: notas largas, una por compás.
- **Línea en menor** (decisión del usuario): los tres patrones duran 4 compases y siguen la línea i–i–VI–VII en semitonos (0, 0, −4, −2), en la octava 2. En fa suena F, F, D♭, E♭. Como los patrones guardan semitonos, la línea vale para cualquier raíz.
- **Arreglo `hardcore-bass`**: el bajo suena en las mismas secciones que el bombo (decisión del usuario):
  - `groove` → `bass-offbeat`.
  - `build` → `bass-long`, porque el bombo del build va en corcheas y un bajo largo no choca con él.
  - `drop` → `bass-rolling`.
  - `outro` → `bass-offbeat`.
  - El resto de roles, en silencio.
- **Preset nuevo `vital_hardcore_bass`** (decisión del usuario), medido con `pnpm presets:measure`.
- **Error nuevo `track_exists`**: `fill_structure` se niega si el proyecto ya tiene una pista con el `trackName` del arreglo.
- Documento maestro y `CHANGELOG.md`.

**No entra:**
- Cambios en el puente ni en el protocolo (sigue el v5); `fill_structure` se reutiliza tal cual.
- Sidechain o ducking del bajo bajo el bombo, y mezcla en general. Los patrones evitan los golpes del bombo.
- Progresiones distintas por sección, o elegir el modo (mayor o menor) al llenar. La línea en menor va en los datos; si la IA quiere otra, puede escribir sus propias notas por sección, como ya permite F8.
- Lead, pad, muestras de audio y samplers.
- Llenar varias partes en una sola llamada: se hace una llamada por parte.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar.
  - Los imports son relativos y llevan `.ts`.
  - Solo sintaxis borrable: sin `enum`, sin `namespace` y sin propiedades de parámetro.
  - Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.** Si crees que hace falta una, para y pregunta.
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows.
  - `pnpm reaper:bridge` recarga el puente. Si no responde al primer intento, repítelo una vez.
  - Las medidas con Reaper real necesitan una pestaña **vacía**, y el proyecto se deja como estaba.
- El servidor MCP de Claude Code no se reinicia solo. Para probar a mano, usa `MODE=agent pnpm -s mcp:call <herramienta> '<json>'`.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores y `testing` solo dependen de `core`, y `core` solo importa `zod`.

**Constitución que aplica:**
- Contrato primero (3) y una prueba por contrato (4).
- Herramientas definidas una vez (8).
- Un bloque `Copilot: <acción>` por cambio (12).
- Las entradas son datos (14).
- La verificación se hace con código (17).
- JSON compacto hacia el LLM (18).
- Audio público solo propio (16): un render de Vital es propio.

**Lo que hay hoy (tras F8).**

`libs/core/src/pattern.ts`:
- `PATTERN_PARTS = ["kick"]`.
- `NOTE_NAMES`.
- `PatternNoteSchema {beat, length, semitones -24..24, velocity 1..127 = 100}`.
- `PatternBodySchema {bars 1..4, octave 0..8, notes 1..128}`, con un refinamiento: cada nota acaba dentro de `bars × 4` negras.
- `PatternSchema {id, description, part, ...body}`.
- `TrackNameSchema`.
- `ArrangementSchema {id, description, part, trackName, presets 1..4, roles: partialRecord(SECTION_ROLES, patternId | null)}`.

`libs/tools/src/patterns.ts`:
- `loadPatterns` y `loadArrangements` validan al arrancar.
- El id debe ser igual al nombre del archivo.
- El arreglo no puede citar un patrón o un preset que no existan, ni un patrón de otra parte.
- El primer preset del arreglo debe ser un instrumento (Vital o ReaSynth).

`libs/tools/src/expand-pattern.ts`:
- `expandPattern(body, sectionBars, root)` repite el patrón cada `bars × 4` negras.
- Recorta las notas que cruzan el final de la sección y descarta las que empiezan en el final o después.
- Nota MIDI = `12 × (octave + 1) + índice(root) + semitones`. Así, F1 = 29 y F2 = 41.
- Una nota fuera de 0..127 da `out_of_range`.

`libs/tools/src/fill-structure.ts`:
- Entrada: `{structure, arrangement, root = "A", sections?}`.
- Pasos:
  1. Lee la estructura y el arreglo. Un id desconocido da `out_of_range`.
  2. Llama a `daw.getProjectState()` y comprueba las regiones con `regionsMatch`. Si no coinciden, `structure_mismatch`.
  3. Expande cada sección.
  4. Llama a `daw.createMidiClips({ name: trackName, clips })`.
  5. Aplica los presets del arreglo en orden con `presetChain`. Si alguno falla, deshace los pasos propios.
- Salida: `{…, track, sections, presets, undoSteps}`.
- Hoy **no mira** las pistas existentes, así que llenar el bajo con el bombo ya puesto funciona, pero llenarlo dos veces crea dos pistas `Bass`.

`libs/core/src/daw.ts`:
- `ProjectStateSchema.tracks`: lista de pistas, cada una con `name`. El puente acota y limpia los nombres que lee.

`libs/core/src/errors.ts`:
- Lista cerrada de códigos, con `regions_exist` y `structure_mismatch` (22 códigos).
- Hay pruebas que cuentan y enumeran los códigos. Búscalas con `grep -rn structure_mismatch libs apps`.

Datos:
- Modelo de patrón: `reaper/patterns/kick-8ths.json`.
- Modelo de arreglo: `reaper/arrangements/hardcore-kick.json`.
- Al arrancar se valida todo: un archivo inválido impide el arranque.

Presets de Vital:
- Modelo para la envolvente del filtro: `vital_pluck.json`, con `modulations: [{source: "env_2", destination: "filter_1_cutoff"}]` en el estado y `Modulation 1 Amount`.
- Modelo para la sierra filtrada: `vital_bass.json`, con knobs `cutoff`, `resonance` y `release`.
- Modelo de bombo con distorsión de Vital: `vital_kick.json`.
- La envolvente de amplitud es `Envelope 1`. `Volume` va de −60 a 6 dB.
- Los nombres de parámetro se escriben exactamente como en esos archivos. Si uno no existe, el puente responde `out_of_range`.
- `pnpm presets:measure <id> [knob=v]` renderiza un clip fijo y da las medidas y los deltas por knob:
  - Notas La1, Do2 y Mi2 en corcheas.
  - 120 BPM, 4 compases.
- Bandas de `analyze_audio`:
  - `sub`: 20–60 Hz.
  - `bass`: 60–250 Hz.
  - `lowMid`: 250–500 Hz.
  - `mid`: 500–2000 Hz.
  - `highMid`: 2–6 kHz.
  - `high`: 6–20 kHz.

**Contratos que cambia este plan.**

```ts
// libs/core/src/pattern.ts
export const PATTERN_PARTS = ["kick", "bass"] as const;

// libs/core/src/errors.ts: new code
"track_exists" // fill_structure: the project already has a track named like the arrangement's trackName
```

`track_exists`:
- `fill_structure` lo comprueba con el `getProjectState` que ya hace.
- La comparación es exacta, sin distinguir mayúsculas y minúsculas y quitando espacios en los extremos.
- Se comprueba **antes** de crear nada, después de `structure_mismatch`.
- La descripción de la herramienta lo dice. El mensaje nombra la pista y recomienda deshacer o renombrarla.

**Datos (T2).** Todos los patrones de bajo tienen 4 compases y van en la octava 2. La línea por compás, en semitonos, es 0, 0, −4, −2.
- `bass-offbeat`:
  - En cada tiempo, una nota en `beat` = n + 0,5 con `length` 0,5.
  - 16 notas en total.
  - Velocidad 110.
- `bass-rolling`:
  - En cada tiempo, notas en n + 0,25, n + 0,5 y n + 0,75 con `length` 0,25.
  - 48 notas en total.
  - Velocidad 120 en n + 0,5 y 100 en las otras dos.
- `bass-long`:
  - Una nota por compás, `beat` 4·k, `length` 4.
  - 4 notas en total.
  - Velocidad 100.
- `hardcore-bass`:
  - `part` `bass`.
  - `trackName` `Bass`.
  - `presets` `["vital_hardcore_bass"]`.
  - `roles`: `groove` → `bass-offbeat`, `build` → `bass-long`, `drop` → `bass-rolling` y `outro` → `bass-offbeat`. `intro`, `pre_drop`, `breakdown` y `bridge` → `null`.
- La descripción de cada archivo explica la línea y en qué tiempos suena respecto al bombo.

**Preset `reaper/presets/vital_hardcore_bass.json` (T2 provisional, T3 medido).**
- Instrumento Vital con oscilador de sierra, como en `vital_bass`, y una voz.
- Filtro paso bajo con `env_2 → filter_1_cutoff`, para un ataque brillante que se cierra.
- `Envelope 1` con ataque 0, decay corto y sustain bajo, para que las semicorcheas a 190 BPM (79 ms) se separen.
- Distorsión de Vital encendida.
- Knobs: `cutoff` (corte del filtro), `decay` (`Envelope 1 Decay`) y `drive` (`Distortion Drive`).
- Los valores por defecto se eligen con medidas. La descripción solo dice lo medido, con el mismo estilo que `vital_bass`.
- En T2 se crea con valores sin medir, y la descripción lo dice, para que el arreglo cargue.

## 3. Qué cambia, por carpeta

- `libs/core`:
  - `pattern.ts`: `bass`.
  - `errors.ts`: `track_exists`.
  - Las pruebas.
- `libs/tools`:
  - `fill-structure.ts`: comprobación de pista y descripción.
  - Pruebas de `fill_structure`, `patterns` y `expand-pattern` con los datos de bajo.
- `reaper/patterns/`: `bass-offbeat.json`, `bass-rolling.json` y `bass-long.json`.
- `reaper/arrangements/hardcore-bass.json`.
- `reaper/presets/vital_hardcore_bass.json`.
- Recuentos de herramientas sin cambios: 20 en `agent` y 10 en `mentor`.
- `docs/reaper-copilot.md` (5.2, 5.3, 7 y 13), `docs/CHANGELOG.md` y `docs/estado.md`.
- No cambian ni el puente ni el adaptador de Reaper.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Tres patrones de bajo y uno por rol** (decisión del usuario; descartado: un solo ritmo).
2. **Línea en menor i–i–VI–VII en los datos** (decisión del usuario; descartado: solo la raíz). La raíz sigue siendo un parámetro y el modo no entra.
3. **Preset nuevo `vital_hardcore_bass`** (decisión del usuario; descartado: reutilizar `vital_bass`, `vital_sub` o `vital_reese`).
4. **Las mismas secciones que el bombo** (decisión del usuario). En el build, notas largas, porque ahí el bombo va en corcheas.
5. **Octava 2 (F2 = 87 Hz, en la banda `bass`)** (descartado: octava 1, que compartiría el sub con el fundamental del bombo en F1 = 43,7 Hz).
6. **`track_exists` como código de dominio** (descartado: `out_of_range`, que no dice qué pasa; y descartado no comprobar nada, porque se duplicaría la pista). Es como `regions_exist` en F7.
7. **Sin cambios en el puente**. La comprobación usa `getProjectState`. Por eso no hacen falta `reviewer-security` ni `test:reaper` nuevos, salvo que el diff acabe tocando el puente o el adaptador.

**Riesgos:**
- **Tempo del bajo rodante.** El Drop 1 del bajo no tiene notas en los tiempos, solo entre ellos, y el detector podría dar otra octava de tempo (95 o 380). Si `verify_task` no da `pass` en `tempo`, el criterio pasa al item de la Kick section (contratiempo) y se anota.
- **Sonido.** Una sierra distorsionada puede tapar el bombo en los graves medios. T3 mide `bands.sub` frente a `bands.bass` con un clip en F2, y el usuario lo escucha junto al bombo en la demostración.
- **Nombres de parámetros de Vital.** Si uno no existe, el puente responde `out_of_range` y T3 lo corrige.
- **Varios pasos de deshacer.** Si se deshacen más pasos de los que dice `undoSteps` del bajo, se quita también el bombo. La salida ya informa de cuántos son.

## 5. Tareas

- [ ] **T1. Parte `bass` y error `track_exists`.**
  - `PATTERN_PARTS` con `bass`. Pruebas: se acepta un patrón y un arreglo `bass`, y un arreglo `bass` que cita un patrón `kick` falla al cargar.
  - `track_exists` en `errors.ts` y en las pruebas que enumeran los códigos.
  - `fill_structure` comprueba la pista. Pruebas con `FakeDaw`:
    - Con una pista `Kick` ya puesta, un arreglo de bajo crea su pista.
    - Con una pista ` bass ` ya puesta, falla con `track_exists` sin llamar a `createMidiClips`.
    - Se actualiza la descripción.
  - Hecho cuando: `pnpm check` en verde.
- [ ] **T2. Patrones, arreglo y preset provisional.**
  - Los cinco archivos de datos de la sección 2. El preset va sin medir y lo dice.
  - Pruebas con los archivos reales (`loadPatterns` y `loadArrangements` sobre `reaper/`):
    - 16 compases de `bass-rolling` en `F` dan 192 notas y la primera es 41.
    - `bass-offbeat` no tiene ninguna nota en un tiempo entero.
    - `hardcore-1` con `hardcore-bass` en `F`, con `FakeDaw`, da 5 clips en las mismas secciones que `hardcore-kick`.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_patterns '{}'` devuelve los 5 patrones y los 2 arreglos.
- [ ] **T3. Preset `vital_hardcore_bass` medido** (Reaper real, proyecto vacío).
  - Construye el estado: sierra, `env_2 → filter_1_cutoff`, `Envelope 1` corto y distorsión.
  - Mide con `pnpm presets:measure vital_hardcore_bass` y con un clip de `bass-rolling` en F2 a 190 BPM.
  - Hecho cuando:
    - Con los valores por defecto, `bands.bass` es la banda más fuerte, `bands.sub` queda ≥ 6 dB por debajo y `integratedLufs` está entre −16 y −8.
    - Cada knob tiene su delta medido en la descripción.
    - `pnpm check` en verde.
    - El proyecto queda como estaba.
- [ ] **T4. Documentos.**
  - Documento maestro v2.17:
    - 5.2: el bajo entra como datos.
    - 5.3.
    - 7: `track_exists` en `fill_structure`, `part` con `bass` y los datos nuevos.
    - 13: criterio de salida de F9.
  - `CHANGELOG.md` y `estado.md` (≤30 líneas).
  - Hecho cuando: `grep` no encuentra «solo el bombo» como estado actual, y `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, por `pnpm mcp:call` en `agent`:
1. `list_patterns`: patrones de bombo y de bajo, y los dos arreglos.
2. `set_tempo` 190, `create_song_structure` `hardcore-1`, `fill_structure` `hardcore-kick` en `F` y `fill_structure` `hardcore-bass` en `F`: pistas `Kick` y `Bass` alineadas con las regiones.
3. Otra vez `fill_structure` `hardcore-bass`: `track_exists`.
4. Render del Drop 1 del bajo, `start_task` sin origen y `verify_task`: `duration` y `tempo` en `pass`. `analyze_audio`: `bands.bass` es la banda más fuerte y `bands.sub` queda ≥ 6 dB por debajo.
5. El usuario escucha el bombo y el bajo juntos en Reaper.
6. Se deshace hasta dejar el proyecto vacío.

Después: `pnpm check:full` y `reviewer`. También `reviewer-security`, si el diff toca `reaper/bridge/` o `libs/adapters/reaper/`; según el plan, no debería.
