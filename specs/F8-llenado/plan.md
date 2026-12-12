# F8-llenado: plan

Rama: `fase/F8-llenado`, desde `fase/F7-estructuras` (pull requests #12, #13 y #14 abiertos, apilados). Cuando se fusionen, se rebasa sobre `main`. Fecha: 2026-12-12.

## 1. Alcance

Segunda receta por género (secciones 5.3 y 13 del documento maestro, fila «5. Ampliaciones»): **llenar** una estructura de canción ya creada en Reaper (F7) con una parte instrumental. Esta primera fase llena **solo el bombo**. Un **patrón** es un archivo de datos con unas notas que se repiten. Un **arreglo** dice qué patrón suena en cada rol de sección y con qué presets. Una herramienta crea, en una pista nueva, un clip MIDI por sección alineado con su región, y le aplica el sonido.

**Criterio de salida (nuevo, se añade a la fila de la fase 5):** desde Claude Code en modo `agent`, con un proyecto vacío a 190 BPM:
1. `list_patterns` devuelve los patrones `kick-4x4` y `kick-8ths` y el arreglo `hardcore-kick`.
2. Tras `create_song_structure` con `hardcore-1`, `fill_structure` con `hardcore-1`, `hardcore-kick` y raíz `F` crea una pista `Kick` con `vital_kick` y 5 items MIDI (Kick section, Build-up, Drop 1, Drop 2 y Outro). En `get_project_state`, cada item empieza y acaba con su región con un margen de ±1 ms.
3. `render_selection` del item de Drop 1 y `verify_task` (tarea sin audio de origen): `duration` 20,211 s (±20 ms) y `tempo` 190 (±1 BPM) en `pass`; en `analyze_audio`, `bands.sub` o `bands.bass` es la banda más fuerte.
4. `fill_structure` en un proyecto sin las regiones de la estructura falla con `structure_mismatch` y no cambia nada.
5. `undo_last` repetido tantas veces como `undoSteps` devuelve deja el proyecto solo con las regiones.

**Entra:**
- Contratos `Pattern` y `Arrangement` en zod; carpetas `reaper/patterns/` (`kick-4x4`, `kick-8ths`) y `reaper/arrangements/` (`hardcore-kick`). Se validan al arrancar, como los presets: un archivo inválido, o un arreglo que cite un patrón o preset inexistente, impide el arranque.
- **Tonalidad como parámetro** (decisión del usuario): `root` (`C` … `B`, con sostenidos), por defecto `A`. Los patrones guardan semitonos sobre la raíz y una octava; la nota MIDI se calcula al llenar.
- **Patrones como datos y notas propias de la IA** (decisión del usuario: «ambas»): `fill_structure` acepta, por nombre de sección, otro patrón, silencio o notas propias con la misma forma que un patrón.
- Herramientas: `list_patterns` (lectura) y `fill_structure` (modifica).
- Método `create_midi_clips` del puente (protocolo v5): una pista nueva con varios clips MIDI en posiciones dadas, en un solo bloque de deshacer.
- Preset `vital_kick` (decisión del usuario: bombo sintetizado en Vital), medido con `pnpm presets:measure`.
- Documento maestro y `CHANGELOG.md`.

**No entra:**
- Bajo, lead y pad (decisión del usuario: solo el bombo en esta fase). Los contratos admiten otras partes más adelante, pero `part` solo vale `kick`.
- Muestras de audio y samplers (decisión del usuario: bombo sintetizado).
- Modo mayor o menor: el bombo solo usa la raíz.
- Llenar sobre una pista que ya existe, o volver a llenar una sección: se deshace y se llena de nuevo.
- Mezcla, automatización y cola de render.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts` y solo sintaxis borrable (sin `enum`, `namespace` ni propiedades de parámetro). Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.** Si crees que hace falta una, para y pregunta.
- Código, identificadores y commits en inglés; comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows. `pnpm reaper:bridge` recarga el puente (si no responde al primer intento, repítelo una vez). `pnpm test:reaper` necesita una pestaña **vacía**; las pruebas reales deshacen solo sus propios pasos, restauran en `finally` y sus bucles de deshacer tienen un tope de 5.
- El servidor MCP de Claude Code no se reinicia solo; para probar a mano usa `pnpm mcp:call <herramienta> '<json>'` con `MODE=agent`.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores y `testing` solo dependen de `core`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3); una prueba por contrato (4); herramientas definidas una vez (8); comandos cerrados hacia Reaper (11); bloque `Copilot: <acción>` por cambio (12); las entradas son datos (14): nombres de pista y sección acotados y sin caracteres de control; verificación por código (17); JSON compacto hacia el LLM (18); audio público solo propio (16): un render de Vital es propio.

**Lo que hay hoy (tras F7).**
- `libs/core/src/structure.ts`: `SECTION_ROLES = ["intro","groove","build","pre_drop","drop","breakdown","bridge","outro"]`, `SectionNameSchema` (1-40 caracteres y ≤40 bytes UTF-8, sin `\p{Cc}`), `StructureSchema {id, description, beatsPerBar (4), suggestedBpm?, sections:[{name, bars 1..64, role}] 1..32}`, `STRUCTURE_MAX_BARS = 256`.
- `libs/core/src/daw.ts`: `MidiNoteSchema {beat, length, pitch 0..127, velocity 1..127}`, `notes` de 1 a 512 por clip; `RegionSchema {name, startSec, endSec}`; `ProjectStateSchema {tempo, lengthSec, regions, tracks}` (las regiones **no** llevan rol: el rol solo está en el archivo de estructura). `REGIONS_LIST_MAX = 64`.
- `DawPort` (`ports.ts`): `getProjectState`, `setTempo`, `importAudio`, `createMidiClip`, `createRegions`, `sliceByBars`, `stretchToTempo`, `applyFxChain`, `render`, `getJob`, `undo`.
- `libs/tools`: `defineTool({ name, description, risk, inputSchema, outputSchema, handler })`; `ALL_TOOLS` en `tools.ts` con 18 herramientas (9 en `mentor`); `ToolContext = { workspaceRoot, analyzer, storage, daw?, presets?, structures?, log, trace? }`.
  - Modelos a copiar: `loadStructures` (`structures.ts`) y `loadPresets` (`presets.ts`) para cargar carpetas; `list-structures.ts` para `list_patterns`; `create-song-structure.ts` para leer estructura y tempo y convertir compases a negras; `apply-fx-chain.ts` para aplicar un preset con knobs por defecto.
  - Un id desconocido en la entrada da `CopilotError("out_of_range")` (criterio de F7).
- `apps/mcp-server/src/config.ts`: `presetsDir`/`COPILOT_PRESETS` y `structuresDir`/`COPILOT_STRUCTURES`; `main.ts` los carga. Las pruebas del servidor cuentan herramientas.
- `reaper/bridge/bridge.lua`: `PROTOCOL = 4`; `methods.create_midi_clip(params)` (nombre 1-64 sin `%c`, `beats` 1-768, `notes` 1-`MAX_MIDI_NOTES` con `beat`, `length`, `pitch`, `velocity`; inserta una pista al final, `CreateNewMIDIItemInProj(track, 0, beats, true)` en negras, borra la pista si falla a medias) es el modelo de `create_midi_clips`. `undoable(action, fn)`, `fail(code, message)` y `number_param(t, key, min, max, integer)`.
- `libs/adapters/reaper/src/protocol.ts`: `BRIDGE_PROTOCOL_VERSION = 4`, `BRIDGE_METHODS`, códigos y traducción. `fx-allowlist.test.ts` compara constantes de `bridge.lua` con `core` por texto.
- Presets de Vital: modelo `vital_hard_lead.json` (estado `modulations: [{source: "env_3", destination: "osc_1_transpose"}]`, `Envelope 3 Attack/Decay/Sustain`, `Modulation 1 Amount` 1 = +48 semitonos que caen a la nota). `vital_sub.json`: wavetable `sine`, `Oscillator 1 Unison Voices` 1, `Filter 1 Switch` Off, `Distortion Switch`/`Distortion Drive`. La envolvente de amplitud de Vital es `Envelope 1`. `Volume` va de −60 a 6 dB.
- `pnpm presets:measure <id> [knob=v]` renderiza un clip fijo (La1, Do2 y Mi2 en corcheas, 120 BPM, 4 compases) y da medidas y deltas por knob.

**Contratos que fija este plan** (zod, en `libs/core`):

```ts
// pattern.ts (new)
export const PATTERN_PARTS = ["kick"] as const;
export const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"] as const;
export const PATTERN_NOTES_MAX = 128;
export const PatternNoteSchema = z.strictObject({
  beat: z.number().min(0),            // quarter notes from the pattern start
  length: z.number().positive(),
  semitones: z.number().int().min(-24).max(24), // above the root
  velocity: z.number().int().min(1).max(127).default(100),
});
export const PatternBodySchema = z.strictObject({
  bars: z.number().int().min(1).max(4),
  octave: z.number().int().min(0).max(8),   // root octave; F1 = MIDI 29 (C4 = 60)
  notes: z.array(PatternNoteSchema).min(1).max(PATTERN_NOTES_MAX),
}); // refine: every note ends within bars * 4 quarter notes
export const PatternSchema = PatternBodySchema.extend({
  id: /^[a-z][a-z0-9-]*$/, description: z.string().min(1).max(300), part: z.enum(PATTERN_PARTS),
});
export const ArrangementSchema = z.strictObject({
  id, description,
  part: z.enum(PATTERN_PARTS),
  trackName: z.string().min(1).max(40), // no \p{Cc}
  presets: z.array(presetId).min(1).max(4), // first must be an instrument preset
  roles: z.partialRecord(z.enum(SECTION_ROLES), patternId.nullable()), // missing or null = silent
});
```

- Nota MIDI = `12 × (octave + 1) + índice(root) + semitones`, entre 0 y 127 (si no, `out_of_range`).
- Expansión de una sección de *n* compases: el patrón se repite cada `bars × 4` negras; las notas que empiezan en el final de la sección o después se descartan y las que lo cruzan se recortan. La estructura usa `beatsPerBar` 4; otro valor da `out_of_range` en esta fase.
- `DawPort.createMidiClips(spec)`:
  - `MidiClipsSpecSchema = { name (1-64, sin control), clips: [{ startQn ≥ 0, beats 1..256, notes: MidiNote[1..512] }] 1..32 }`, ordenados y sin solapes, con un máximo de **4096 notas** en total.
  - Devuelve `{ track: {id, name}, items: [{ id, positionSec, lengthSec, notes }] }`, con `notes` releído de Reaper (`MIDI_CountEvts`).
  - Un solo bloque `Copilot: create_midi_clips`. Si algo falla a medias, el puente borra la pista antes de `fail`.
- Error nuevo `structure_mismatch`: las regiones del proyecto no son las de la estructura (mismo número, mismos nombres en orden y cada inicio y fin a ±1 ms de lo calculado con el tempo del proyecto).

**Herramientas.**
- `list_patterns` (lectura): `{ patterns: [{id, description, part, bars, octave, notes: count}], arrangements: [{id, description, part, trackName, presets, roles}] }`.
- `fill_structure` (modifica):
  - Entrada: `{ structure, arrangement, root?: NoteName = "A", sections?: Record<sectionName, { pattern: id | null } | PatternBody> }` (como mucho 32 claves; una clave que no es una sección de la estructura da `out_of_range`).
  - Pasos: lee estructura y arreglo (id desconocido: `out_of_range`); `getProjectState` y comprueba las regiones (`structure_mismatch`); expande cada sección con su patrón, su sobrescritura o nada; si no queda ningún clip, `out_of_range`; `createMidiClips` con `trackName`; aplica cada preset de `presets` en orden con sus knobs por defecto.
  - Salida: `{ structure, arrangement, root, tempo, track: {id, name}, sections: [{ name, role, source: "pattern" | "inline" | "silent", pattern?, itemId?, startSec?, endSec?, notes }], presets, undoSteps }`. `undoSteps` = 1 + número de presets aplicados.
  - Si un preset falla después de crear los clips, la herramienta deshace lo que ya hizo (los pasos propios, contados) y devuelve el error.

**Datos.**
- `reaper/patterns/kick-4x4.json`: 1 compás, octava 1, negras en 0, 1, 2 y 3, `length` 0.5, `semitones` 0, velocidad 127.
- `reaper/patterns/kick-8ths.json`: 1 compás, octava 1, corcheas de 0 a 3,5, `length` 0.25, velocidad 110 (127 en los tiempos).
- `reaper/arrangements/hardcore-kick.json`: `part` `kick`, `trackName` `Kick`, `presets` `["vital_kick"]`, `roles`: `groove` y `drop` → `kick-4x4`, `build` → `kick-8ths`, `outro` → `kick-4x4`; `intro`, `pre_drop`, `breakdown` y `bridge` en silencio.
- `reaper/presets/vital_kick.json` (T5): instrumento, wavetable `sine`, una voz, filtro apagado; `env_2 → osc_1_transpose` en el estado (caída de tono al principio de cada golpe); `Envelope 1` con ataque 0, decay corto y sustain 0 (golpe seco); distorsión de Vital encendida. Knobs: `punch` (`Modulation 1 Amount`), `decay` (`Envelope 1 Decay`) y `drive` (`Distortion Drive`). Valores por defecto elegidos con medidas; la descripción solo dice lo medido.

## 3. Qué cambia, por carpeta

- `libs/core`: `pattern.ts` (nuevo); `daw.ts` (`MidiClipsSpecSchema`, `MidiClipsResultSchema`), `ports.ts` (`createMidiClips`), `errors.ts` (`structure_mismatch`), `index.ts`; pruebas.
- `libs/tools`: `patterns.ts` (`loadPatterns`, `loadArrangements`, validación cruzada con presets), `expand-pattern.ts` (función pura), `list-patterns.ts`, `fill-structure.ts`, `tool-definition.ts` (`patterns?`, `arrangements?`), `tools.ts`, `index.ts`; pruebas y recuentos (20 en `agent`, 10 en `mentor`).
- `libs/testing`: `FakeDaw.createMidiClips`.
- `libs/adapters/reaper`: `protocol.ts` (v5, `create_midi_clips`), `reaper-daw.ts`; pruebas y paridad; `reaper-daw.reaper.test.ts`.
- `reaper/bridge/bridge.lua`: `PROTOCOL = 5`, `create_midi_clips`.
- `reaper/patterns/`, `reaper/arrangements/`, `reaper/presets/vital_kick.json`.
- `apps/mcp-server`: `config.ts` (`patternsDir`/`COPILOT_PATTERNS`, `arrangementsDir`/`COPILOT_ARRANGEMENTS`), `main.ts`; pruebas.
- `docs/reaper-copilot.md` (5.2, 5.3, 6.4, 7, 8.2, 13), `docs/CHANGELOG.md`, `docs/estado.md`, `CLAUDE.md` (variables nuevas).

## 4. Decisiones y riesgos

**Decisiones** (alternativa descartada entre paréntesis):
1. **Patrones y arreglos como datos** (decisión del usuario), **más notas propias de la IA por sección** (decisión del usuario: «ambas»). La sobrescritura usa la misma forma que un patrón, así que se valida igual.
2. **Solo el bombo** (decisión del usuario). `part` es una lista cerrada que crecerá.
3. **Bombo sintetizado en Vital** (decisión del usuario; descartado: muestra en ReaSamplOmatic5000).
4. **Raíz como parámetro, por defecto `A`** (decisión del usuario; descartado: tonalidad fija en la estructura). Los patrones guardan semitonos, no notas.
5. **Las regiones se emparejan con la estructura por id** (descartado: deducir el rol del color de la región). Reaper no guarda el rol; el usuario dice qué estructura es y la herramienta comprueba que las regiones coinciden.
6. **Una pista nueva con un clip por sección, en un bloque** (descartado: ampliar `create_midi_clip` con posición, que dejaría un paso de deshacer por sección). Los presets se aplican después con el mismo camino que `apply_fx_chain`, un paso cada uno; la salida dice cuántos pasos deshacer.
7. **El arreglo dice qué roles suenan** (descartado: añadir patrones a las secciones de la estructura). La estructura de F7 sigue siendo solo nombre, compases y rol.
8. **Protocolo v5**, porque hay un método nuevo.
9. **Tope de 4096 notas por llamada**, para que la petición IPC quede por debajo de unos 300 KB.

**Riesgos:**
- **Sonido del bombo.** Un bombo de hardcore suele ser una muestra muy procesada; uno sintetizado puede sonar flojo. T5 mide la caída de tono y el golpe, y el usuario lo escucha en la demostración. Si no convence, se ajustan los valores o se añade `distortion_hard` al arreglo.
- **Afinación.** Vital sigue el teclado por defecto; la nota 29 (F1, 43,7 Hz) debe dar ese fundamental tras la caída. T5 lo comprueba con `presets:measure` y un clip en F1.
- **Nombres de los parámetros de Vital.** Los de envolventes y modulación están medidos en F6; si alguno no existe, el puente falla con `out_of_range` y T5 lo corrige.
- **Varios pasos de deshacer.** `undo_last` solo quita uno; la salida devuelve `undoSteps` y la descripción lo explica.
- **Regiones movidas a mano.** Si el usuario mueve o renombra una región, `structure_mismatch`. Es lo esperado y la descripción lo dice.
- **Tamaño del puente.** 4096 notas × ~60 bytes. Por debajo del tope de 1 MiB.

## 5. Tareas

- [ ] **T1. Contratos `Pattern` y `Arrangement`, carga y `list_patterns`.**
  - `pattern.ts` con sus pruebas (rechaza nota que acaba fuera de `bars`, más de 128 notas, `part` desconocido, claves extra, nombre de pista con control).
  - `loadPatterns` y `loadArrangements` (id igual al nombre de archivo, sin duplicados, arreglo que cita patrón o preset inexistente: error al arrancar); los tres archivos de datos; `config.ts` y `main.ts`; `list_patterns`.
  - El arreglo `hardcore-kick` cita `vital_kick`, que aún no existe: en T1 se crea `reaper/presets/vital_kick.json` provisional (sine, una voz, valores sin medir y descripción que lo dice) para que la carga pase; T5 lo afina.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_patterns '{}'` devuelve los dos patrones y el arreglo.
- [ ] **T2. Expansión de patrones** (`expand-pattern.ts`, función pura).
  - Entrada: patrón o cuerpo, compases de la sección, raíz. Salida: notas MIDI del clip.
  - Hecho cuando: hay pruebas de repetición (16 compases de `kick-4x4` dan 64 notas), recorte en el final, F1 = 29, A1 = 33, nota fuera de 0..127 → `out_of_range`, y `pnpm check` en verde.
- [ ] **T3. `createMidiClips` con fakes y en el puente (protocolo v5).**
  - Contrato, `DawPort`, `FakeDaw` (convierte negras a segundos con su tempo), `ReaperDaw` y `bridge.lua` (`create_midi_clips`: valida todo antes de tocar el proyecto, un bloque de deshacer, borra la pista si falla a medias, relee las notas).
  - Hecho cuando: pruebas de contrato (solapes, orden, 4097 notas, 33 clips), `FakeDaw`, traducción en el adaptador, paridad de topes Lua/TS, el adaptador exige el protocolo 5 y `pnpm check` en verde.
- [ ] **T4. Herramienta `fill_structure`.**
  - Hecho cuando, con `FakeDaw` y pruebas: `hardcore-1` + `hardcore-kick` + `F` da 5 clips alineados con las regiones y la primera nota en 29; sobrescritura con patrón, con silencio y con notas propias; sección inexistente en `sections` → `out_of_range`; sin regiones o con una región movida → `structure_mismatch` sin cambios; `undoSteps` correcto y deshacer deja solo las regiones; un preset que falla deshace los pasos propios. Recuentos 20/10 y `pnpm check` en verde.
- [ ] **T5. Preset `vital_kick` medido** (Reaper real; proyecto vacío).
  - Construye el preset con `env_2 → osc_1_transpose`, `Envelope 1` corto y distorsión; mide con `pnpm presets:measure vital_kick` y con un clip en F1 a 190 BPM (`kick-4x4`).
  - Hecho cuando: valores por defecto con `bands.sub` o `bands.bass` como banda más fuerte, `integratedLufs` entre −16 y −8, y cada knob con su delta medido en la descripción; `pnpm check` en verde.
- [ ] **T6. Pruebas con Reaper real de `create_midi_clips`** (`reaper-daw.reaper.test.ts`, proyecto vacío y limpieza propia).
  - Hecho cuando: a 190 BPM, 3 clips en los compases 17, 37 y 81 empiezan a ±1 ms de 20,211 s, 45,474 s y 101,053 s; el número de notas releído coincide; un `undo` quita la pista entera; el tempo se restaura; `pnpm test:reaper` en verde dos veces seguidas.
- [ ] **T7. Documentos.**
  - Documento maestro v2.16: 5.2 (los patrones de bombo entran como datos), 5.3, 6.4 (`createMidiClips`), 7 (dos herramientas, 20/10, `reaper/patterns` y `reaper/arrangements`), 8.2 (protocolo v5) y 13 (criterio de salida de F8).
  - `CHANGELOG.md`, `estado.md` (≤30 líneas) y `CLAUDE.md` (`COPILOT_PATTERNS`, `COPILOT_ARRANGEMENTS`, carpetas de `reaper/`).
  - Hecho cuando: `grep` no encuentra recuentos viejos («18 herramientas», «protocolo v4» como actual) y `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía, `pnpm reaper:bridge` y el servidor en `agent` (reiniciado):
1. «¿Qué patrones tengo?»: `list_patterns`.
2. «Prepárame hardcore-1 a 190 y ponle el bombo en fa.» `set_tempo` 190, `create_song_structure` y `fill_structure` con `hardcore-kick` y `F`: pista `Kick` con 5 clips alineados con las regiones.
3. Render del Drop 1, `start_task` sin origen y `verify_task`: `duration` y `tempo` en `pass`; `analyze_audio`: graves dominantes.
4. «En el Drop 2 pon corcheas»: deshacer (`undoSteps` veces) y llenar con `sections: {"Drop 2": {"pattern": "kick-8ths"}}`.
5. El usuario escucha el bombo con las regiones en Reaper.
6. Deshacer hasta dejar el proyecto vacío.

Después: `pnpm check:full`, `pnpm test:reaper`, `reviewer` y `reviewer-security` (el diff toca `reaper/bridge/` y `libs/adapters/reaper/`).
