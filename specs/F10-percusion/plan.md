# F10-percusion: plan

Rama: `fase/F10-percusion`, desde `main` después de fusionar `feat/kick-fill-click` (capas del bombo y `hardcore-2`, que la demostración usa). Fecha: 2026-12-13.

## 1. Alcance

Tercera parte del llenado de estructuras (secciones 5.2, 5.3 y 13 del documento maestro, fila «5. Ampliaciones»): **hi-hat abierto y caja**. Sale del análisis de la referencia de `hardcore-2` (Sol# menor, bombo en G#1 ≈ 51 Hz): en los drops hay golpes por encima de 5 kHz a contratiempo de corchea; en el build y el break, agudos densos (más del 10 % de la energía por encima de 4 kHz) que suben de densidad. La referencia solo se mide en local; no se publica (constitución 16).

**Criterio de salida (nuevo, se añade a la fila de la fase 5).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `list_patterns` devuelve `hat-offbeat`, `snare-roll`, `hardcore-hat` y `hardcore-snare`, además de los de bombo y bajo.
2. Tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-kick-click`, `hardcore-kick-punch` y `hardcore-kick-tail` en `G#`:
   - `fill_structure` con `hardcore-hat` en `G#` crea la pista `Hat` con `vital_hat_open` y 3 items MIDI (Drop 1, Drop 2 y Drop 3), cada uno alineado con su región (±1 ms).
   - `fill_structure` con `hardcore-snare` en `G#` crea la pista `Snare` con `vital_snare` y 1 item (Build-up).
3. `render_selection` del item del Drop 1 del hi-hat: en `analyze_audio`, `bands.high` o `bands.highMid` es la banda más fuerte y `bands.sub` y `bands.bass` quedan al menos 30 dB por debajo de ella. `verify_task` sin origen da `duration` 20,211 s (±20 ms) en `pass`.
4. `render_selection` del item del Build-up de la caja: `bands.mid` o `bands.highMid` es la banda más fuerte y `bands.sub` queda al menos 25 dB por debajo de ella.
5. Si se llama a `undo_last` tantas veces como diga `undoSteps` de la caja, solo se quita la pista `Snare`.

**Entra:**
- `PATTERN_PARTS` pasa a ser `["kick", "bass", "hat", "snare"]`.
- Patrones `hat-offbeat` y `snare-roll`.
- Arreglos `hardcore-hat` y `hardcore-snare`.
- Presets nuevos de Vital `vital_hat_open` y `vital_snare`, medidos con `pnpm presets:measure`. El ruido sale del oscilador de muestras de Vital, que en el estado inicial ya es ruido blanco.
- Documento maestro (incluidas las capas del bombo y `hardcore-2`, que aún no figuran), `CHANGELOG.md` y `estado.md`.

**No entra:**
- Cambios en el puente, el protocolo o el adaptador de Reaper. No se añade `noise` a `VITAL_WAVETABLES`.
- Muestras de audio importadas y samplers (siguen fuera, 5.2).
- Riser o barrido de ruido del build: necesita una subida de 16 compases y los patrones duran como mucho 4. Va a otra fase.
- Lead, pad, palmas, crash y voces. Las voces de la referencia no se replican.
- Mezcla: niveles entre pistas, sidechain, bus de batería.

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
  - `pnpm presets:measure` deja el proyecto como estaba y no necesita una pestaña vacía.
  - Para medir con un clip propio: `set_tempo`, `create_midi_clip`, `apply_fx_chain`, `render_selection`, `get_job_status` y `analyze_audio` **en una sola sesión MCP** (los trabajos de render son por proceso: con `pnpm mcp:call`, uno por llamada, `get_job_status` da `job_not_found`). Después, `undo_last` hasta dejar el proyecto como estaba.
- Para probar a mano: `MODE=agent pnpm -s mcp:call <herramienta> '<json>'`.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores y `testing` solo dependen de `core`, y `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), las entradas son datos (14), audio público solo propio (16: un render de Vital lo es; la referencia no se publica), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/pattern.ts`: `PATTERN_PARTS = ["kick", "bass"]`; `PatternSchema {id, description, part, bars 1..4, octave 0..8, notes 1..128 {beat, length, semitones -24..24, velocity 1..127 = 100}}`; ninguna nota acaba después de `bars × 4` negras; `ArrangementSchema {id, description, part, trackName, presets 1..4, roles}`.
- `libs/tools/src/patterns.ts`: un arreglo que cite un patrón de otra parte impide el arranque. `list_patterns` usa `z.enum(PATTERN_PARTS)` en su salida, así que la lista nueva le llega sin tocarla.
- `fill_structure`: una pista por llamada, `track_exists` si ya existe la del arreglo. Nota MIDI = `12 × (octave + 1) + índice(root) + semitones`.
- Modelos de datos: `reaper/patterns/kick-4x4.json`, `reaper/arrangements/hardcore-kick-click.json`.
- Modelo de preset de golpe corto: `reaper/presets/vital_kick_click.json` (`env_2 → osc_1_transpose`, `Envelope 1` corto, distorsión de Vital). Modelo de filtro: `vital_pluck.json`.
- Parámetros VST de Vital que existen y se usarán: `Sample Switch`, `Sample Level`, `Sample Destination`, `Sample Keytrack`, `Oscillator 1 Switch`, `Filter 1 Switch`, `Filter 1 Cutoff`, `Filter 1 Blend`, `Envelope 1 *`, `Envelope 2 *`, `Modulation 1 Amount`, `Distortion *`, `Volume`. Si uno responde `out_of_range`, el nombre o la opción están mal: se busca el correcto con el puente y se corrige.
- Bandas de `analyze_audio`: `sub` 20–60 Hz, `bass` 60–250, `lowMid` 250–500, `mid` 500–2000, `highMid` 2–6 kHz, `high` 6–20 kHz.

**Contrato que cambia.**

```ts
// libs/core/src/pattern.ts
export const PATTERN_PARTS = ["kick", "bass", "hat", "snare"] as const;
```

**Datos (T2).**
- `hat-offbeat`: `part` `hat`, 1 compás, octava 4, 4 notas en `beat` n + 0,5 (n = 0..3), `length` 0,25, `semitones` 0, velocidad 110. La descripción dice que suena entre golpes de bombo.
- `snare-roll`: `part` `snare`, 4 compases, octava 3, `semitones` 0. Compás 1, negras (4 notas); compás 2, corcheas (8); compás 3, semicorcheas (16); compás 4, fusas (32): 60 notas, `length` la mitad del paso. Velocidad de 70 a 127, lineal por nota. En un build de 16 compases se repite 4 veces; la descripción lo dice.
- `hardcore-hat`: `part` `hat`, `trackName` `Hat`, `presets` `["vital_hat_open"]`, `roles`: `drop` → `hat-offbeat`; los demás → `null`.
- `hardcore-snare`: `part` `snare`, `trackName` `Snare`, `presets` `["vital_snare"]`, `roles`: `build` → `snare-roll`; los demás → `null`.

**Presets (T2 provisionales, T3 y T4 medidos).**
- `vital_hat_open`: `Oscillator 1 Switch` Off; `Sample Switch` On (ruido blanco), `Sample Keytrack` Off para que la raíz no cambie el sonido; `Sample Destination` hacia el filtro 1; filtro 1 encendido como paso alto (`Filter 1 Blend`); `Envelope 1` con ataque 0, sustain 0 y decay como knob. Knobs: `length` (`Envelope 1 Decay`, s), `cutoff` (`Filter 1 Cutoff`).
- `vital_snare`: cuerpo con oscilador 1 en `triangle` y una caída de tono corta (`env_2 → osc_1_transpose`, como `vital_kick_click`); ruido del oscilador de muestras sumado; `Envelope 1` con ataque 0, sustain 0 y decay como knob; distorsión de Vital. Knobs: `length` (`Envelope 1 Decay`), `noise` (`Sample Level`), `drive` (`Distortion Drive`).
- La descripción de cada preset solo dice lo medido, con el estilo de `vital_kick_click`. En T2 dice que no está medido.

## 3. Qué cambia, por carpeta

- `libs/core`: `pattern.ts` (`hat`, `snare`) y sus pruebas.
- `libs/tools`: pruebas de `patterns` y `presets` con los datos nuevos.
- `reaper/patterns/`: `hat-offbeat.json`, `snare-roll.json`.
- `reaper/arrangements/`: `hardcore-hat.json`, `hardcore-snare.json`.
- `reaper/presets/`: `vital_hat_open.json`, `vital_snare.json`.
- `docs/reaper-copilot.md` (5.2, 5.3, 7 y 13; v2.18), `docs/CHANGELOG.md`, `docs/estado.md`.
- Sin cambios en el puente, en el adaptador de Reaper ni en los recuentos de herramientas (20 en `agent`, 10 en `mentor`).

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Dos partes, `hat` y `snare`** (descartado: una sola parte `drums`). Cada pista lleva un preset y un patrón propios, como las capas del bombo, y el arreglo no puede citar un patrón de otra parte.
2. **Ruido del oscilador de muestras de Vital** (descartado: añadir `noise` a `VITAL_WAVETABLES`). Una wavetable de ruido de un ciclo suena con tono, no como ruido; y tocaría el puente y el contrato del estado de Vital. El ruido blanco ya está en el estado inicial (F6) y no es una muestra importada.
3. **Hi-hat solo en los drops** (descartado: también en groove y outro). Es donde la referencia lo muestra claro; las demás secciones se cambian con `sections` al llenar.
4. **Redoble de 4 compases que se repite en el build** (descartado: un redoble de 16 compases, que los patrones no admiten). Acelera dentro de cada 4 compases.
5. **Sin `eq_lowcut` en los arreglos** (descartado: añadirlo). El filtro de Vital ya quita los graves del hi-hat; si la caja deja sub, T4 lo corrige en el preset.

**Riesgos:**
- **Nombres u opciones de Vital.** `Sample Destination` y `Filter 1 Blend` no se han usado hasta ahora. T3 los comprueba primero; si el ruido no llega al filtro, se prueba la salida directa y un filtro distinto.
- **Tempo del hi-hat.** Golpes solo a contratiempo pueden confundir al detector; por eso el criterio solo exige `duration`.
- **Caja con cuerpo grave.** `presets:measure` toca La1–Mi2: el cuerpo del triángulo puede dar `bass` alto en esa medida. El criterio de la caja se mide con `snare-roll` en G#3, y la descripción lo dice.
- **Niveles.** Cada pista sale a su volumen; equilibrarlas es mezcla y la hace el usuario.

## 5. Tareas

- [x] **T1. Partes `hat` y `snare`.**
  - `PATTERN_PARTS` con `hat` y `snare`. Pruebas: se aceptan un patrón y un arreglo de cada parte; un arreglo `hat` que cita un patrón `snare` falla al cargar; una parte desconocida sigue fallando.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Patrones, arreglos y presets provisionales.**
  - Los seis archivos de datos de la sección 2; los presets sin medir y dicho en su descripción.
  - Pruebas con los archivos reales: `snare-roll` tiene 60 notas y ninguna acaba después de 16 negras; `hat-offbeat` no tiene ninguna nota en un tiempo entero; `hardcore-2` con `hardcore-hat` en `G#`, con `FakeDaw`, da 3 clips (los drops) y con `hardcore-snare` da 1 (Build-up).
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_patterns '{}'` devuelve los patrones y arreglos nuevos.
- [x] **T3. `vital_hat_open` medido** (Reaper real).
  - Comprueba primero que el ruido suena (render no silencioso) y llega al filtro.
  - Hecho cuando: con los valores por defecto, `bands.high` o `bands.highMid` es la banda más fuerte, `bands.sub` y `bands.bass` quedan ≥ 30 dB por debajo y `peakDb` ≤ −1; un clip de `hat-offbeat` a 190 BPM cumple lo mismo; cada knob tiene su delta en la descripción; el proyecto queda como estaba; `pnpm check` en verde.
- [x] **T4. `vital_snare` medido** (Reaper real).
  - Hecho cuando: con un clip de `snare-roll` en G#3 a 190 BPM, `bands.mid` o `bands.highMid` es la banda más fuerte, `bands.sub` queda ≥ 25 dB por debajo y `peakDb` ≤ −1; cada knob tiene su delta (de `presets:measure`) en la descripción; el proyecto queda como estaba; `pnpm check` en verde.
- [x] **T5. Documentos.**
  - Documento maestro v2.18: 5.2 (ampliación: `hat` y `snare`, ruido de Vital sin muestras importadas; y las capas del bombo y `hardcore-2`), 5.3, 7 (`part` con `hat` y `snare`, datos nuevos, `fill_structure` «cada llamada llena una parte») y 13 (criterio de salida de F10).
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `grep` no encuentra «`kick` o `bass`» como lista actual de partes, y `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, en una sesión MCP en `agent`:
1. `list_patterns`: patrones y arreglos de bombo, bajo, hi-hat y caja.
2. `set_tempo` 190, `create_song_structure` `hardcore-2`, `fill_structure` con `hardcore-hat` y `hardcore-snare` en `G#`: pistas alineadas con las regiones.
3. Render del Drop 1 del hi-hat y del Build-up de la caja, `analyze_audio` y `verify_task`: criterios 3 y 4. Se renderiza **antes** de llenar el bombo, porque `render_selection` renderiza la mezcla maestra: con el bombo puesto, su sub entra en el render (en la primera ejecución, `bands.sub` −3,4 dB en el hi-hat).
3b. `fill_structure` con las tres capas del bombo en `G#`.
4. `undo_last` × `undoSteps` de la caja: solo se va `Snare` (después se vuelve a llenar para escuchar).
5. El usuario escucha bombo, hi-hat y caja juntos y los compara de oído con la referencia.
6. Se deja el proyecto vacío.

Después: `pnpm check:full` y `reviewer`. Sin `reviewer-security` salvo que el diff toque `reaper/bridge/` o `libs/adapters/reaper/`.

## 7. Resultado de la demostración (2026-12-13)

- `list_patterns`: 8 patrones y 7 arreglos, con los nuevos.
- Hi-hat: items en Drop 1, 2 y 3; caja: item en Build-up; desfase máximo item/región 0,000 ms.
- Drop 1 del hi-hat: `bands.high` −31,3 (la más fuerte), `highMid` −33,0, `bass` −78,5, `sub` −99,4; −25,8 LUFS, pico −10,6 dB. `verify_task`: `duration` 20,2105 s y `tempo` 190,05 en `pass`.
- Build-up de la caja: `bands.highMid` −18,7 (la más fuerte), `mid` −18,9, `sub` −72,1 (53 dB por debajo); −13,5 LUFS, pico −2,2 dB.
- `undo_last` × 2 tras la caja: `apply_fx_chain` y `create_midi_clips`; queda solo `Hat`.
- Proyecto final para escuchar: `Hat`, `Kick Click`, `Kick Punch`, `Kick Tail` y `Snare` en G# a 190 BPM.
