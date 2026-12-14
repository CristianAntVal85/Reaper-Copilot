# F12-lead: plan

Rama: `fase/F12-lead`, desde `main` (F11 fusionada en el pull request #19). Fecha: 2026-12-14.

## 1. Alcance

Quinta parte del llenado de estructuras (secciones 5.2, 5.3, 7 y 13 del documento maestro): un **lead** con `vital_hard_lead` que toca un **riff cromático de 8 compases** en los drops y una versión lenta del mismo riff en los breakdowns (decisiones del usuario).

**Criterio de salida (nuevo, se añade a la fila de la fase 5).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `list_patterns` devuelve `lead-chromatic-drop`, `lead-chromatic-breakdown` y el arreglo `hardcore-lead`.
2. Tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-lead` en `G#`, la pista `Lead` tiene `vital_hard_lead` y 6 items MIDI (Break, Breakdown 1, Breakdown 2, Drop 1, Drop 2 y Drop 3), cada uno alineado con su región (±1 ms), y la primera nota del Drop 1 es 68 (G#4).
3. `render_selection` del item del Drop 1 (antes de llenar otras partes: el render es la mezcla maestra) y `verify_task` sin origen: `duration` 20,211 s (±20 ms) en `pass`. En `analyze_audio`, la banda más fuerte es `mid` o `highMid`, `bands.sub` queda al menos 30 dB por debajo de ella (el lead deja sitio al bombo y al bajo) y `peakDb` ≤ −1.
4. El render del item del Breakdown 1 da `duration` 25,263 s (20 compases, ±20 ms) en `pass` y `peakDb` ≤ −1.
5. `undo_last` `undoSteps` veces quita solo la pista `Lead`.
6. Se llenan además las capas del bombo, el bajo, el hi-hat, la caja y el riser en `G#`, y el usuario escucha un drop y un breakdown.

**Entra:**
- `PATTERN_PARTS` gana `"lead"`.
- Patrones `lead-chromatic-drop` y `lead-chromatic-breakdown`, y arreglo `hardcore-lead`.
- `vital_hard_lead` medido en su registro (octava 4, con el patrón del drop a 190 BPM) y, si hace falta, con otro `Volume` o valores por defecto para cumplir los criterios 3 y 4. Su descripción hoy cita medidas con un clip grave (La1–Mi2).
- Documento maestro, `CHANGELOG.md` y `estado.md`.

**No entra:**
- Cambios en el puente, el protocolo o el adaptador de Reaper.
- Knobs distintos por sección (un arreglo aplica un preset con sus valores por defecto a toda la pista): el breakdown y el drop suenan con el mismo timbre; cambia solo el patrón.
- Lead en el build o en los pre-drops, acordes, armonías a dos voces, automatización y mezcla.
- Otras melodías o tonalidades: la que entra es una; otras irían como datos después.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable (sin `enum`, `namespace` ni propiedades de parámetro). Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows. `pnpm reaper:bridge` recarga el puente.
- `pnpm presets:measure` usa un clip grave (La1–Mi2, 120 BPM) que **no representa un lead**: las medidas de criterio son con el patrón del drop a 190 BPM. Si una variante aborta, no restaura el tempo (bajo de F10): anota tempo y pistas con `get_project_state` antes de medir.
- `render_selection` renderiza la **mezcla maestra**: mide con el proyecto vacío o en una zona en silencio.
- Para medir con un clip propio: `create_midi_clip`, `apply_fx_chain`, `render_selection`, `get_job_status` (mientras `status` sea `rendering`; la ruta está en `output`) y `analyze_audio`, **en una sola sesión MCP** (los trabajos de render son por proceso). Después, `undo_last` por cada paso propio.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), las entradas son datos (14), audio público solo propio (16), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/pattern.ts:4`: `PATTERN_PARTS = ["kick", "bass", "hat", "snare", "fx"]`. Lo usan `PatternSchema`, `ArrangementSchema` y la salida de `list_patterns` (`libs/tools/src/list-patterns.ts`).
- Patrón: `id`, `description`, `part`, `bars` (1-16), `octave` (0-8), 1-128 notas `{ beat, length, semitones, velocity }`; nota MIDI = `12 × (octave + 1) + raíz + semitones` (`C` = 0; G#4 = 68). Ninguna nota acaba después de `bars × 4` negras. `expandPattern` repite el patrón y recorta lo que cruza el final de la sección.
- Modelos: `reaper/patterns/bass-rolling.json`, `reaper/arrangements/hardcore-bass.json`, `reaper/presets/vital_hard_lead.json` (`Volume` −6; knobs `drive` 0-20 dB (8), `pitch_drop` 0-1 (0,25), `detune` 0-100 % (40) y `cutoff` 0-60 semitonos sobre Do4 (40)).
- `hardcore-2`: Intro 8 (intro), Kick section 32 (groove), Break 8 (breakdown), Build-up 16 (build), Drop 1 16 (drop), Breakdown 1 20 (breakdown), Drop 2 16 (drop), Breakdown 2 8 (breakdown), Drop 3 20 (drop), Outro 7 (outro). `hardcore-1` tiene 2 drops y 1 breakdown.
- La línea del bajo es i–i–VI–VII (semitonos 0, 0, −4, −2 por compás, ciclo de 4 compases): el riff sigue esas raíces.

**Datos (T2).** Tabla por compás en corcheas (8 por compás, `beat` = compás × 4 + posición × 0,5); `·` es silencio. Octava 4.

`lead-chromatic-drop` (`part` `lead`, 8 compases; notas de 0,5 negras, velocidad 120 en la primera corchea de cada compás y 100 en las demás):

| Compás | Corcheas 1-8 |
|---|---|
| 1 | 0 · 0 1 0 · −1 0 |
| 2 | 0 · 0 1 3 · 1 0 |
| 3 | −4 · −4 −3 −4 · −5 −4 |
| 4 | −2 · −2 −1 −2 · −1 0 |
| 5 | 0 · 0 1 0 · −1 0 |
| 6 | 0 · 0 1 3 · 5 3 |
| 7 | −4 · −4 −3 −4 · −3 −2 |
| 8 | −2 −1 0 1 2 1 0 · |

`lead-chromatic-breakdown` (`part` `lead`, 8 compases; por compás tres notas: `beat` +0 con `length` 2, +2 con `length` 1 y +3 con `length` 1; velocidad 90; el compás 8 es una sola nota de 4 negras):

| Compás | Notas |
|---|---|
| 1 | 0, 1, −1 |
| 2 | 0, 3, 1 |
| 3 | −4, −3, −5 |
| 4 | −2, −1, 0 |
| 5 | 0, 1, −1 |
| 6 | 0, 3, 5 |
| 7 | −4, −3, −2 |
| 8 | −1 (4 negras) |

`hardcore-lead`: `part` `lead`, `trackName` `Lead`, `presets` `["vital_hard_lead"]`, `roles`: `drop` → `lead-chromatic-drop`, `breakdown` → `lead-chromatic-breakdown`; los demás → `null`.

## 3. Qué cambia, por carpeta

- `libs/core`: `pattern.ts` (parte `lead`) y sus pruebas.
- `libs/tools`: pruebas de `patterns`, `expand-pattern` y `fill-structure` con los datos nuevos.
- `reaper/patterns/lead-chromatic-drop.json`, `reaper/patterns/lead-chromatic-breakdown.json`, `reaper/arrangements/hardcore-lead.json`, `reaper/presets/vital_hard_lead.json` (medidas y, si hace falta, valores por defecto).
- `docs/reaper-copilot.md` (5.2, 5.3, 7 y 13; v2.20), `docs/CHANGELOG.md`, `docs/estado.md`.
- Sin cambios en el puente, el adaptador ni los recuentos de herramientas.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Lead en drops y breakdowns** (decisión del usuario; descartado: solo drops, o también el build).
2. **Riff cromático** (decisión del usuario; descartado: melodía en la escala menor, o golpes rítmicos).
3. **Patrón de 8 compases** (decisión del usuario; descartado: 4 o 16). En los drops de 20 compases y en el Breakdown 1 se repite y se recorta a la mitad de la segunda vuelta.
4. **Parte nueva `lead`** (descartado: reutilizar `fx`). Un arreglo no puede citar un patrón de otra parte, y el lead no es un efecto.
5. **Mismo preset en drop y breakdown** (descartado: dos arreglos y dos pistas con knobs distintos). Menos pistas; si el breakdown suena demasiado duro, se decide después.
6. **Riff a partir de las raíces del bajo** (descartado: un riff fijo sobre la tónica). Choca menos con la línea i–i–VI–VII.

**Riesgos:**
- **Lead demasiado fuerte o grave.** Con 7 voces y distorsión puede llegar a 0 dB o llenar los graves; T3 ajusta `Volume`, `cutoff` o `drive` por defecto hasta cumplir los criterios 3 y 4, y lo dice en la descripción.
- **Caída de tono en notas largas.** `pitch_drop` cae en 0,12 s; en el breakdown, con notas de 2 negras, apenas se nota. Si molesta, va a otra fase (knobs por sección).
- **Gusto.** El riff es una propuesta escrita; el usuario lo escucha en la demostración (paso 6) y cualquier cambio de notas es un cambio de datos.

## 5. Tareas

- [x] **T1. Parte `lead`.**
  - `PATTERN_PARTS` con `lead`. Pruebas: se acepta un patrón y un arreglo `lead`; un arreglo `lead` que cita un patrón `bass` falla al cargar.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Datos.**
  - `lead-chromatic-drop`, `lead-chromatic-breakdown` y `hardcore-lead`, tal como la sección 2.
  - Pruebas con los archivos reales: el drop tiene 8 compases y su primera nota en G# es 68; `hardcore-2` con `hardcore-lead` en `G#`, con `FakeDaw`, da 6 clips (3 breakdowns y 3 drops) en el orden de las regiones; el Drop 3 (20 compases) repite el patrón y recorta en la negra 80; lo mismo con `hardcore-1` da 3 clips.
  - Hecho cuando: `pnpm check` en verde y `list_patterns` devuelve los datos nuevos.
- [x] **T3. `vital_hard_lead` medido en su registro** (Reaper real).
  - Mide un clip de `lead-chromatic-drop` en G#4 a 190 BPM (8 compases) y uno de `lead-chromatic-breakdown`, con el proyecto vacío. Si no se cumplen los criterios 3 y 4 (banda más fuerte `mid` o `highMid`, `bands.sub` 30 dB por debajo, `peakDb` ≤ −1), ajusta `Volume` y los valores por defecto y vuelve a medir.
  - Actualiza la descripción: lo medido en G#4 con el patrón, y la nota de que los deltas de los knobs son del clip grave de `presets:measure` (o vuelve a medirlos con el clip propio si cambian los valores por defecto).
  - Hecho cuando: criterios 3 y 4 en los clips, el proyecto como estaba y `pnpm check` en verde.
- [x] **T4. Documentos.**
  - Documento maestro v2.20: 5.2 (ampliación: lead), 5.3, 7 (`part` con `lead`, datos nuevos, medidas de `vital_hard_lead`) y 13 (criterio de salida de F12).
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, en una sesión MCP en `agent`:
1. `list_patterns`: `lead-chromatic-drop`, `lead-chromatic-breakdown` y `hardcore-lead`.
2. `set_tempo` 190, `create_song_structure` `hardcore-2` y `fill_structure` `hardcore-lead` en `G#`: 6 items alineados; primera nota del Drop 1 = 68.
3. Render del Drop 1 y del Breakdown 1, `verify_task` (`duration`) y `analyze_audio` (bandas y `peakDb`).
4. `undo_last` `undoSteps` veces: solo se va la pista `Lead`; se vuelve a llenar.
5. `fill_structure` con las capas del bombo, el bajo, el hi-hat, la caja y el riser en `G#`, y el usuario escucha un drop y un breakdown.
6. Se deja el proyecto como quiera el usuario.

Después: `pnpm check:full` y `reviewer`. Sin `reviewer-security` salvo que el diff toque `reaper/bridge/` o `libs/adapters/reaper/`.

## 7. Resultado de la demostración (2026-12-14)

En una pestaña vacía de Reaper, con un script de una sola sesión MCP en `agent` (scratchpad; el servidor MCP de Claude Code seguía con los datos de antes de T2):
1. `list_patterns` devuelve `lead-chromatic-drop` (8 compases, octava 4, 49 notas), `lead-chromatic-breakdown` (8, 4, 22) y `hardcore-lead` (`Lead`, `vital_hard_lead`).
2. `hardcore-2` a 190 BPM y `fill_structure` `hardcore-lead` en `G#`: pista `Lead` con Vital y 6 items (Break 22 notas, Drop 1 98, Breakdown 1 56, Drop 2 98, Breakdown 2 22, Drop 3 122), con desfase de inicio y fin frente a su región de 0,000 ms; `undoSteps` 2. La primera nota del Drop 1 (68) la cubre la prueba con `FakeDaw`: el puente no devuelve las notas.
3. Drop 1: `verify_task` en `pass` (`duration` 20,2105 s, `tempo` 190,05, `peak` −6,26 ≤ −1); `analyze_audio`: −11,5 LUFS, `mid` −16,3 la banda más fuerte, `sub` −48,9 (32,6 dB por debajo), G# menor.
4. Breakdown 1: `verify_task` en `pass` (`duration` 25,2632 s, `tempo` 190,05, `peak` −6,29); −10,6 LUFS, `lowMid` −15,6 la más fuerte, G# menor.
5. `undo_last` 2 veces: sin pistas, las 10 regiones y 190 BPM; se vuelve a llenar (6 items).
6. Se llenaron en `G#` las capas del bombo, el bajo, el hi-hat, la caja y el riser: pistas `Lead` 6, `Kick Click` 6, `Kick Punch` 6, `Kick Tail` 6, `Bass` 6, `Hat` 3, `Snare` 1 y `Riser` 1 items. El usuario lo escuchó y dice que suena bien.
