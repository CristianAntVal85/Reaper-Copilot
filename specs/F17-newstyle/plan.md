# F17-newstyle: plan

Rama: `fase/F17-newstyle`, desde `main` (F16 fusionada en el pull request #25). Fecha: 2026-12-14.

## 1. Alcance

**Estilos y primer estilo nuevo: newstyle.** El usuario quiere organizar presets, arreglos y estructuras por estilo para pedir, por ejemplo, «un tema newstyle». No es un RAG: son datos con estructura, y un filtro por parte y estilo es exacto (decisión del usuario tras la propuesta, 2026-12-14; el RAG sobre descripciones queda para cuando haga falta, sección 5.4). **Cambio de alcance:** la sección 5.2 deja fuera «los patrones MIDI por género» salvo las ampliaciones; esta fase añade los estilos y el primero nuevo (decisión del usuario, 2026-12-14).

Decisiones del usuario (2026-12-14):
- **Lista cerrada de estilos:** `hardcore`, `hardstyle`, `rawstyle`, `uptempo` y `newstyle`. Newstyle es el estilo de la discoteca La Masía (DJs Ogalla, Wakan, Dr. Evil).
- **Newstyle**, según el usuario y tres referencias medidas (sección 2): **unos 170 BPM en club** (las versiones de videoclip pueden ir más lentas: «Drogotest» va a 155 y en club la aceleran); tramos cantados sin bombo; **el bombo de los drops es corto, «como botar un balón de baloncesto»**.

**Criterio de salida (nuevo, se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `list_structures` con `style` `newstyle` devuelve `newstyle-1` y no `hardcore-2`; `list_patterns` con `part` `kick` y `style` `newstyle` devuelve el arreglo `newstyle-kick` y no `hardcore-kick`; `list_presets` con `style` `newstyle` incluye `vital_kick_newstyle` y los presets sin estilo (`eq_lowcut`, `limiter_loud`…), y no `vital_kick_tail`. Sin filtros, las tres devuelven lo de hoy (más `styles`).
2. Tras `set_tempo` 170 y `create_song_structure` `newstyle-1`, `fill_structure` `newstyle-kick` en `G` crea la pista `Kick` con `vital_kick_newstyle` y un item MIDI por drop (sin bombo en los cortes cantados), cada uno alineado con su región (±1 ms).
3. El render del item del Drop 1 (antes de llenar otras partes) da en `analyze_audio` `bands.sub` como la banda más fuerte, `peakDb` ≤ −1 y `duration` del item (±20 ms con `verify_task`), y su caída medida con el script de T3 entra en el rango de las referencias (sección 7) y es más corta que la de `vital_kick_tail` en el mismo clip.
4. El usuario escucha el Drop 1 junto a una referencia y reconoce el bombo «pelota de baloncesto» (si no, se cambian los knobs: son datos).

**Entra:**
- Contrato: `MUSIC_STYLES` y campo opcional `styles` en presets, arreglos y estructuras; filtros opcionales en `list_presets` (`style`), `list_patterns` (`part`, `style`) y `list_structures` (`style`), y `styles` en sus salidas.
- Datos: etiquetar `hardcore` lo hecho para hardcore; estructura `newstyle-1`; preset `vital_kick_newstyle`; arreglo `newstyle-kick`.
- Medida de las referencias con un script local (no es una herramienta).
- Documento maestro (5.2, 7 y 13; v2.25), `CHANGELOG.md`, `estado.md`.

**No entra:**
- Bajo, hi-hat, lead, voces ni el resto de partes de newstyle (después, como datos).
- Los otros estilos nuevos (hardstyle, rawstyle, uptempo): solo existen en la lista.
- Búsqueda semántica (RAG) o por parecido de medidas (paso 2 de la propuesta, otra fase).
- Cambios en el puente.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable. Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.** Para medir las referencias, Python del entorno del repositorio: `python/analysis/.venv/bin/python` (tiene `librosa` y `soundfile`; no hay `ffmpeg`).
- Código, identificadores y commits en inglés; documentos en español. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows, puente protocolo v7 (`pnpm reaper:bridge`). Las medidas con Reaper necesitan una pestaña vacía (el usuario la abre con File → New project tab, Ctrl+Alt+N). Herramientas MCP en script de una sola sesión en el scratchpad `/tmp/claude-1000/s/111664695755/scratchpad` (modelo: `demo-f15.mjs` o `demo-f16.mjs` de esa carpeta).
- **Audio de referencia:** solo para medir en local (constitución 16: no se publica ni se sube). Están en `workspace/referencias/` (ignorado por git): `newstyle-drogotest.mp3`, `BONDIA MASIA - Wakan DJ.mp3` y `Me Das Mucho Amor y Wakan Dj - La masiera de tus sueños (VIDEOCLIP) - Me Das Mucho Amor.mp3`.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), las entradas son datos (14), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/daw.ts:343`: `PresetSchema` estricto `{ id, description, fx, knobs }`.
- `libs/core/src/pattern.ts`: `PATTERN_PARTS = ["kick", "bass", "hat", "snare", "fx", "lead", "pad"]`; `PatternSchema` `{ id, description, part, bars, octave, notes }` (los patrones son figuras genéricas: **no llevan estilo**); `ArrangementSchema` estricto `{ id, description, part, trackName, presets (1..4, el primero un instrumento), roles }`.
- `libs/core/src/structure.ts`: `SECTION_ROLES = ["intro", "groove", "build", "pre_drop", "drop", "breakdown", "bridge", "outro"]`; `StructureSchema` estricto `{ id, description, beatsPerBar, suggestedBpm?, sections: [{ name, bars, role }] }`.
- `libs/tools/src/list-presets.ts`, `list-patterns.ts`, `list-structures.ts`: `inputSchema: z.strictObject({})`, devuelven todo.
- Datos en `reaper/presets/`, `reaper/arrangements/`, `reaper/patterns/`, `reaper/structures/` (`hardcore-1`, `hardcore-2`). Los cargadores validan al arrancar (un JSON inválido para el servidor); Nx cuenta `reaper/**/*.json` como entrada de las pruebas.
- Modelo de bombo: `reaper/presets/vital_kick_punch.json` (Vital, `state.wavetables.osc1 = "sine"`, modulación `env_2 → osc_1_transpose` para la caída de tono, `Envelope 1 Decay` = duración, `Distortion Drive`, knobs `length`, `pitch`, `drive`; su descripción documenta medidas y efectos de cada knob). `vital_kick_tail` es la cola larga del hardcore.
- Patrón `kick-4x4` (1 compás, octava 1, un golpe por negra).
- `pnpm presets:measure <presetId> [knob=valor …]`: con Reaper abierto, renderiza un clip fijo (4 compases a 120 BPM, La1–Mi2 en corcheas) por defecto y con cada knob al mínimo y al máximo, e imprime medidas y deltas; deja el proyecto como estaba.
- `analyze_structure` (herramienta) da `bpm`, secciones con `startSec`/`endSec`, `subDb` y `midDb` por sección.

**Medidas ya hechas de las referencias** (`analyze_audio` y `analyze_structure`, 2026-12-14):

| | Drogotest | Bondia Masia | La masiera de tus sueños |
|---|---|---|---|
| Tempo | 155 (club: más rápido) | 170 | 172 |
| Tonalidad | Sol# menor | Sol menor | Sol menor |
| LUFS / pico | −4,0 / +3,6 | −7,1 / +2,3 | −12,8 / +0,6 |
| Banda más fuerte | sub | sub | sub |
| Drops (compás × longitud) | 5×8, 33×20, 101×8 | 17×16, 45×24 | 9×20, 33×20, 57×20, 89×38 |
| Cortes sin bombo | 4 compases (a veces 8–12) | 4 | 4 y 12 |

Forma común: intro de 8–12 compases, drops largos (16–24) separados por cortes cantados de 4 compases (sub −20 a −60 dB respecto al drop), uno más largo (12) antes del último drop, outro corto.

**Contratos nuevos.**

```ts
// libs/core/src/style.ts (nuevo; reexportar desde el índice de core)
export const MUSIC_STYLES = ["hardcore", "hardstyle", "rawstyle", "uptempo", "newstyle"] as const;
export const MusicStyleSchema = z.enum(MUSIC_STYLES);
export const StylesSchema = z.array(MusicStyleSchema).min(1).max(MUSIC_STYLES.length)
  .refine((s) => new Set(s).size === s.length, "styles repeated");
// PresetSchema, ArrangementSchema y StructureSchema ganan: styles: StylesSchema.optional()
// Sin `styles` = genérico (vale para cualquier estilo).
```

**Herramientas** (entradas opcionales; sin ellas, lo de hoy):
- `list_presets { style? }`, `list_structures { style? }`, `list_patterns { part?, style? }`.
- `style` devuelve lo que lleva ese estilo **y lo genérico** (sin `styles`). En `list_patterns`, `style` filtra los arreglos (los patrones no tienen estilo y se devuelven todos los de la `part` pedida); `part` filtra patrones y arreglos.
- Las salidas añaden `styles` (lista, vacía si es genérico) en presets, arreglos y estructuras.
- Las descripciones dicen la lista de estilos y la regla de lo genérico.

**Etiquetado de lo existente:** `hardcore` en `hardcore-1`, `hardcore-2`, todos los arreglos `hardcore-*` y los presets diseñados para ellos (`vital_kick`, `vital_kick_click`, `vital_kick_punch`, `vital_kick_tail`, `vital_hardcore_bass`, `vital_hat_open`, `vital_snare`, `vital_riser`, `vital_hard_lead`, `vital_pad`). Sin estilo (genéricos): efectos (`eq_*`, `distortion_hard`, `limiter_loud`) y los sintes de prueba (`reasynth_basic`, `vital_bass`, `vital_lead`, `vital_pluck`, `vital_reese`, `vital_sub`, `vital_wobble`).

**Estructura `newstyle-1`** (`styles: ["newstyle"]`, `suggestedBpm` 170, 4/4), a partir de la forma común:

| Sección | Compases | Rol |
|---|---|---|
| Intro | 8 | intro |
| Drop 1 | 16 | drop |
| Vocal 1 | 4 | breakdown |
| Drop 2 | 20 | drop |
| Vocal 2 | 4 | breakdown |
| Drop 3 | 20 | drop |
| Vocal 3 | 12 | breakdown |
| Drop 4 | 24 | drop |
| Outro | 8 | outro |

Total 116 compases (163,76 s a 170 BPM). Los cortes usan el rol `breakdown` (no hay rol «vocal»; el arreglo los deja en silencio).

**Bombo `vital_kick_newstyle`** (`styles: ["newstyle"]`): una sola capa, modelo `vital_kick_punch` (seno, caída de tono rápida por `env_2 → osc_1_transpose`, envolvente corta, algo de distorsión), afinado para que el sub sea la banda más fuerte. Knobs al menos `length` (duración), `pitch` (cantidad de caída: el «boing») y `drive`. La descripción documenta medidas y efecto de cada knob, como los demás bombos.

**Arreglo `newstyle-kick`** (`part` `kick`, `trackName` «Kick», `presets: ["vital_kick_newstyle"]`, `styles: ["newstyle"]`): `drop` → `kick-4x4`; los demás roles en silencio. Raíz al llenar: `G` (las referencias están en Sol menor; el golpe en Sol1 ≈ 49 Hz).

**Script de medida de bombos** (scratchpad, Python del venv, no entra en el repositorio): carga un WAV/MP3, toma un tramo (inicio y longitud en segundos), filtra el sub (< 100 Hz), detecta los golpes en la rejilla del tempo y da por golpe la **caída**: ms desde el pico hasta −12 dB y hasta −24 dB (mediana de los golpes), más el centroide espectral de los primeros 30 ms. Sirve para referencias y renders por igual.

## 3. Qué cambia, por carpeta

- `libs/core`: `style.ts` nuevo, `daw.ts` (`PresetSchema`), `pattern.ts` (`ArrangementSchema`), `structure.ts` (`StructureSchema`), índice y pruebas.
- `libs/tools`: `list-presets.ts`, `list-patterns.ts`, `list-structures.ts` y sus pruebas.
- `reaper/presets/`, `reaper/arrangements/`, `reaper/structures/`: etiquetas `hardcore`; `vital_kick_newstyle.json`, `newstyle-kick.json`, `newstyle-1.json`.
- `apps/mcp-server`: pruebas del servidor si cuentan campos de salida.
- `docs/reaper-copilot.md` (v2.25), `docs/CHANGELOG.md`, `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Etiquetas y filtros, no RAG** (decisión del usuario; descartado: búsqueda semántica, imprecisa e innecesaria con ~25 presets).
2. **Sin `styles` = genérico, y el filtro lo incluye** (descartado: exigir estilo en todo, que obligaría a duplicar los efectos por estilo).
3. **Los patrones no llevan estilo** (descartado: etiquetarlos). Son figuras de notas; el estilo lo da el arreglo que los usa.
4. **Bombo de una sola capa** (descartado: tres capas como el hardcore). El bombo de newstyle es corto y sin cola larga: una capa basta para empezar; si la escucha pide más pegada, se añade un click después, como datos.
5. **Los cortes cantados usan el rol `breakdown`** (descartado: rol nuevo `vocal`, que cambiaría el contrato de estructuras y `analyze_structure`).
6. **170 BPM** (decisión del usuario: tempo de club).
7. **Medida de la caída con un script local** (descartado: herramienta nueva de análisis por tramos, otra fase). Mismo enfoque que el riser de F11.

**Riesgos:**
- **Bombo aislado.** En las referencias el bombo suena con bajo y voces: la caída medida en el sub es aproximada. Se mide en los primeros compases de cada drop y se compara con el mismo script sobre nuestro render; la escucha decide (criterio 4).
- **Una forma de tres temas.** `newstyle-1` es una primera estructura; habrá variantes cuando haya más referencias.
- **Gusto.** «Pelota de baloncesto» se traduce a knobs midiendo y escuchando; cambiarlos es cambiar datos.

## 5. Tareas

- [x] **T1. Contratos de estilo.**
  - `style.ts` con `MUSIC_STYLES` y `StylesSchema`; `styles` opcional en `PresetSchema`, `ArrangementSchema` y `StructureSchema`. Pruebas: estilo desconocido, repetido, lista vacía, sin `styles`.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Filtros y etiquetado.**
  - `style`/`part` en `list_presets`, `list_patterns` y `list_structures`, `styles` en las salidas, descripciones; `hardcore` en lo existente según la sección 2. Pruebas con los datos reales: el filtro `hardcore` incluye los genéricos y excluye nada más; sin filtros, todo.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_presets '{"style":"hardcore"}'` muestra los etiquetados y los genéricos.
- [x] **T3. Medida de las referencias.**
  - Script de medida de bombos (sección 2) en el scratchpad; mide los primeros 8 compases de cada drop de las tres referencias (tiempos de `analyze_structure`). Resultado: tabla de caídas (−12 y −24 dB) y centroide por referencia y el rango común, en la sección 7 de este plan.
  - Hecho cuando: la tabla está en el plan y `pnpm check` en verde (solo cambia el plan).
- [x] **T4. Estructura `newstyle-1`.**
  - `reaper/structures/newstyle-1.json` según la sección 2 y su prueba de carga (116 compases, 9 secciones, `styles`).
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_structures '{"style":"newstyle"}'` la devuelve sola.
- [x] **T5. Bombo y arreglo provisionales.**
  - `vital_kick_newstyle.json` (valores de partida razonables, descripción «provisional, sin medir») y `newstyle-kick.json`; pruebas de carga y de que `fill_structure` con `newstyle-1` + `newstyle-kick` en `FakeDaw` crea 4 items (los drops) alineados.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T6. Bombo medido** (Reaper real, pestaña vacía).
  - `pnpm presets:measure vital_kick_newstyle` para el efecto de cada knob; después, en una sesión MCP: 170 BPM, `newstyle-1`, `newstyle-kick` en `G`, render del Drop 1, `analyze_audio`, `verify_task` y el script de T3; lo mismo con `vital_kick_tail` en el mismo clip (variante con `fill_structure` `trackName` o un clip aparte) para comparar la caída. Ajustar knobs hasta el criterio 3; descripción con lo medido. Dejar el proyecto lleno para la escucha (criterio 4).
  - Hecho cuando: criterio 3 en `pass`, descripción con medidas y `pnpm check` en verde.
- [x] **T7. Documentos.**
  - Documento maestro v2.25: 5.2 (ampliación: estilos y newstyle), 7 (filtros y `styles` en las tres herramientas; formatos de preset, arreglo y estructura) y 13 (criterio de F17); `CHANGELOG.md` y `estado.md` (≤ 30 líneas; corregir la línea vieja «Fusionar la pull request #24 y la de F16»).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. `list_structures`, `list_patterns` y `list_presets` con y sin filtros (criterio 1).
2. `set_tempo` 170, `create_song_structure` `newstyle-1`, `fill_structure` `newstyle-kick` en `G`: pista `Kick`, 4 items en los drops, alineados.
3. Render del Drop 1: `analyze_audio`, `verify_task` sin origen (`duration` 22,588 s, 16 compases a 170) y el script de caída; comparación con las referencias y con `vital_kick_tail`.
4. El usuario escucha el Drop 1 y una referencia, y compara.

Después: `pnpm check:full` y `reviewer` (no toca el puente, el adaptador ni rutas: sin `reviewer-security`).

## 7. Medidas de T3

Script: `/tmp/claude-1000/s/111664695755/scratchpad/kick_decay.py` (fuera del repositorio; Python del venv, `scipy` incluido). Uso: `python/analysis/.venv/bin/python -I kick_decay.py <archivo> <inicioSeg> <largoSeg> <bpm>`, con rutas desde `workspace/`.

Método: mono, paso bajo Butterworth de 4.º orden a 100 Hz, envolvente = módulo de Hilbert suavizado 10 ms y muestreado cada 1 ms (con RMS de 3 ms salía rizado a 50 Hz y los resultados no valían). La rejilla del tempo se ancla en el máximo del primer tiempo; por tiempo se busca el máximo local a ±30 ms; caída = ms desde el pico hasta −12 y −24 dB (tope: el siguiente tiempo); centroide espectral de banda completa en los primeros 30 ms tras el pico. 32 golpes por drop (8 compases a cada BPM de `analyze_structure`). Se da mediana (rango intercuartílico).

| Referencia | BPM | Drop (compás, inicio s) | −12 dB (ms) | −24 dB (ms) | Centroide (Hz) |
|---|---|---|---|---|---|
| Drogotest | 155 | 5, 6,417 | 30 (29–166) | 44 (44–356) | 1774 (703–3215) |
| Drogotest | 155 | 33, 49,772 | 249 (67–302) | 330 (318–346) | 4613 (4102–5447) |
| Drogotest | 155 | 101, 155,062 | 128 (123–129) | 144 (141–144) | 4957 (4859–5509) |
| Bondia Masia | 170 | 17, 22,809 | 151 (44–152) | 162 (121–169) | 6193 (5489–6625) |
| Bondia Masia | 170 | 45, 62,338 | 150 (94–151) | 162 (161–294) | 5476 (5196–6257) |
| La masiera | 171,95 | 9, 12,006 | 287 (125–288) | 290 (290–295) | 2989 (2788–4853) |
| La masiera | 171,95 | 33, 45,504 | 275 (172–277) | 290 (290–290) | 4550 (4399–4667) |
| La masiera | 171,95 | 57, 79,002 | 244 (205–254) | 262 (257–304) | 3749 (1882–4686) |
| La masiera | 171,95 | 89, 123,667 | 248 (201–250) | 290 (285–293) | 3896 (3743–4305) |

Medianas por referencia (−12 dB): Drogotest 128 ms (30–249), Bondia Masia 150 ms, La masiera 261 ms (244–287).

Comprobación con hardcore (audio propio de referencia, no render de Reaper; `angel-demon_066-076.wav`, 32 golpes, a 190 BPM): −12 dB 271 (257–297) ms, −24 dB 280 ms, centroide 4542 Hz; a 170 BPM: 327 ms. `angel-demon_078-088.wav` a 190: 274 ms. `tobogan_057-071.wav` a 170: 196 (106–298) ms. No se midió un render de `vital_kick_tail`: eso es T6.

**Rango propuesto para el criterio 3:** caída a −12 dB del bombo dentro de **[100, 300] ms** (medianas de las referencias 128–261 ms, con margen), y además **más corta que la de `vital_kick_tail` en el mismo clip** (esa comparación es la que discrimina; ver caveats). Centroide orientativo 1800–6200 Hz, no es criterio.

Caveats:
- **El bajo y las voces contaminan el sub.** En La masiera la envolvente apenas cae en el tiempo (−12 dB a 244–287 ms, cerca del tope del tiempo): el sub sostenido del bajo tapa la cola del bombo. Bondia Masia y el drop 3 de Drogotest dan 128–151 ms y probablemente sean más cercanos al bombo real.
- **Poca separación con hardcore.** Las referencias hardcore dan 271–327 ms: el rango [100, 300] se solapa con ellas. Por eso el criterio exige la comparación con `vital_kick_tail` en el mismo clip aislado, donde no hay bajo.
- Dispersión alta entre golpes (IQR amplios) y entre drops del mismo tema (Drogotest 30, 249 y 128 ms; el primer drop, de 8 compases, apenas tiene bajo y su centroide es bajo, 1774 Hz). Los −24 dB suelen quedar capados por el siguiente golpe.
- Las medidas son relativas y de una sola banda; la decisión final sigue siendo la escucha (criterio 4).

## 8. Medidas de T6

Reaper real, 170 BPM, `newstyle-1`, `fill_structure` `newstyle-kick` en `G`; render del item del Drop 1 (16 compases, 22,588 s) con solo la pista de bombo sonando. Decaimiento con el script de T3 (banda < 100 Hz, 32 golpes, mediana). `verify_task` (`target` 170 BPM, 16 compases): `duration` y `tempo` en `pass` en todos los renders.

| Variante | length (s) | pitch | drive (dB) | sub / bass / lowMid (dB) | peakDb | LUFS | −12 dB (ms) | −24 dB (ms) |
|---|---|---|---|---|---|---|---|---|
| Provisional (T5) | 0,15 | 0,3 | 8 | −29,9 / −17,5 / −30,1 | −3,6 | −18,5 | 43 | 72 |
| | 0,4 | 0,3 | 14 | −12,3 / −12,0 / −26,1 | −2,3 | −11,9 | 129 | 142 |
| | 0,4 | 0,2 | 14 | −11,6 / −12,6 / −28,8 | −2,2 | −12,3 | 137 | 150 |
| | 0,4 | 0,2 | 10 | −14,6 / −14,2 / −33,0 | −2,9 | −14,4 | 127 | 152 |
| | 0,4 | 0,15 | 14 | −11,3 / −13,0 / −29,9 | −2,2 | −12,5 | 143 | 157 |
| | 0,4 | 0,15 | 18 | −9,1 / −12,1 / −26,6 | −2,1 | −11,0 | 147 | 156 |
| | 0,5 | 0,15 | 14 | −10,1 / −12,9 / −30,0 | −2,2 | −11,9 | 150 | 159 |
| **Final (por defecto)** | **0,45** | **0,15** | **12** | **−11,9 / −13,6 / −31,8** | **−2,5** | **−13,2** | **146** | **158** |
| `vital_kick_tail` (cadena de `hardcore-kick-tail`: tail + `eq_sub_boost` + `distortion_hard`) | | | | −0,8 / −10,8 / −23,0 | −0,3 | −4,7 | 305 | 305 |

Efectos: `length` manda en la caída (a drive 8 y pitch 0,3: 0,15 s → 43 ms, 0,25 → 73, 0,4 → 119); `drive` sube nivel y armónicos de bajos y alarga algo la caída; bajar `pitch` pasa energía de bass a sub y alarga la caída. Rango de `length` ampliado a [0,05–0,6].

Criterio 3 con los valores por defecto: sub es la banda más fuerte, peakDb −2,5 ≤ −1, `duration` pass, −12 dB en 146 ms (dentro de [100, 300] y de 130–150), más corto que `vital_kick_tail` (305 ms). El proyecto queda con tempo 170, regiones de `newstyle-1` y la pista `Kick` rellena para la escucha (criterio 4).

## 9. Decisión del usuario sobre el criterio 4

2026-12-14: el usuario escuchó el Drop 1 y aceptó el bombo como aproximación de partida («más o menos… se trata de partir de una aproximación, y esta nos vale»). Criterio 4 cumplido como aproximación; el usuario edita los sonidos después.
