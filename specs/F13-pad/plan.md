# F13-pad: plan

Rama: `fase/F13-pad`, desde `main` (F12 fusionada en el pull request #20). Fecha: 2026-12-14.

## 1. Alcance

Sexta parte del llenado de estructuras (secciones 5.2, 5.3, 7 y 13 del documento maestro): un **pad** con `vital_pad` que toca los **acordes del bajo** (i–i–VI–VII), **un acorde por compás**, en las **intros, los breakdowns y el outro** (decisiones del usuario).

**Criterio de salida (nuevo, se añade a la fila de la fase 5).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `list_patterns` devuelve `pad-chords` y el arreglo `hardcore-pad`.
2. Tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-pad` en `G#`, la pista `Pad` tiene `vital_pad` y 5 items MIDI (Intro, Break, Breakdown 1, Breakdown 2 y Outro), cada uno alineado con su región (±1 ms).
3. `render_selection` del item de la Intro (antes de llenar otras partes: el render es la mezcla maestra) y `verify_task` sin origen: `duration` 10,105 s (8 compases, ±20 ms) en `pass` y `peakDb` ≤ −1. En `analyze_audio`, `bands.sub` queda al menos 30 dB por debajo de la banda más fuerte y la tonalidad es G# menor.
4. El render del item del Outro da `duration` 8,842 s (7 compases, ±20 ms) en `pass`.
5. `undo_last` `undoSteps` veces quita solo la pista `Pad`.
6. Se llenan además las demás partes en `G#` y el usuario escucha la intro y un breakdown.

**Entra:**
- `PATTERN_PARTS` gana `"pad"`.
- Patrón `pad-chords` y arreglo `hardcore-pad`.
- `vital_pad` medido en su registro (octava 3, acordes largos, 190 BPM) y, si hace falta, con otro `Volume` o valores por defecto para cumplir el criterio 3. Su descripción hoy cita medidas con corcheas cortas en La1–Mi2.
- Documento maestro, `CHANGELOG.md` y `estado.md`.

**No entra:**
- Cambios en el puente, el protocolo o el adaptador de Reaper.
- Knobs distintos por sección: el pad suena igual en la intro, los breakdowns y el outro.
- Otras progresiones, inversiones o voicings por sección; automatización y mezcla.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable. Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Las herramientas MCP de una sesión de Claude Code cargan patrones y presets al arrancar: tras cambiar datos, la medida y la demostración van con un script de una sola sesión MCP que arranca su propio servidor (modelo: el de F12, sección 7) o tras reiniciar Claude Code.
- `render_selection` renderiza la **mezcla maestra**: mide con el proyecto vacío.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), las entradas son datos (14), audio público solo propio (16), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/pattern.ts:4`: `PATTERN_PARTS = ["kick", "bass", "hat", "snare", "fx", "lead"]`. Lo usan `PatternSchema`, `ArrangementSchema` y la salida de `list_patterns`.
- `libs/core/src/pattern.test.ts:34` y `:76` usan `"pad"` como parte **inválida** de ejemplo: hay que cambiarla por otra que no exista (por ejemplo `"vocal"`).
- Un patrón admite notas simultáneas (no hay regla contra solapes): un acorde son tres notas con el mismo `beat`. Máximo 128 notas.
- Nota MIDI = `12 × (octave + 1) + raíz + semitones` (`C` = 0; G#3 = 56).
- Modelos: `reaper/patterns/bass-long.json` (una nota por compás), `reaper/arrangements/hardcore-lead.json`, `reaper/presets/vital_pad.json` (`Volume` −6; knobs `attack` 0,01-2 s (0,15), `movement` 0-1 (0,4), `reverb` 0-80 % (30) y `cutoff` −12..48 (24); medido a −21,1 LUFS y `peakDb` −8,6 con corcheas en La1–Mi2).
- `hardcore-2`: Intro 8 (intro), Kick section 32 (groove), Break 8 (breakdown), Build-up 16 (build), Drop 1 16 (drop), Breakdown 1 20 (breakdown), Drop 2 16 (drop), Breakdown 2 8 (breakdown), Drop 3 20 (drop), Outro 7 (outro). `hardcore-1`: Intro 8 y Melodic intro 8 (intro), Breakdown 8 (breakdown) y Outro 4 (outro), más las demás.

**Datos (T2).**

`pad-chords` (`part` `pad`, 4 compases, octava 3, 12 notas; cada acorde en `beat` compás × 4 con `length` 4 y velocidad 90). Semitonos sobre la raíz (en G#: G#m, G#m, E, F#):

| Compás | Acorde | Semitonos |
|---|---|---|
| 1 | i | 0, 3, 7 |
| 2 | i | 0, 3, 7 |
| 3 | VI | −4, 0, 3 |
| 4 | VII | −2, 2, 5 |

`hardcore-pad`: `part` `pad`, `trackName` `Pad`, `presets` `["vital_pad"]`, `roles`: `intro`, `breakdown` y `outro` → `pad-chords`; los demás → `null`.

## 3. Qué cambia, por carpeta

- `libs/core`: `pattern.ts` (parte `pad`) y sus pruebas.
- `libs/tools`: pruebas de `patterns` y `fill-structure` con los datos nuevos.
- `reaper/patterns/pad-chords.json`, `reaper/arrangements/hardcore-pad.json`, `reaper/presets/vital_pad.json` (medidas y, si hace falta, valores por defecto).
- `docs/reaper-copilot.md` (5.2, 5.3, 7 y 13; v2.21), `docs/CHANGELOG.md`, `docs/estado.md`.
- Sin cambios en el puente, el adaptador ni los recuentos de herramientas.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Pad en intros, breakdowns y outro** (decisión del usuario; descartado: solo intros, o intros y breakdowns).
2. **Acordes del bajo, i–i–VI–VII** (decisión del usuario; descartado: quinta sostenida o acordes con tensiones).
3. **Un acorde por compás, patrón de 4 compases** (decisión del usuario; descartado: un acorde cada 2 compases o acordes rítmicos). Coincide con el ciclo del bajo y del lead.
4. **Parte nueva `pad`** (descartado: reutilizar `lead`). Un arreglo no puede citar un patrón de otra parte, y el pad y el lead suenan a la vez en los breakdowns, en pistas distintas.
5. **Octava 3** (descartado: octava 4). Queda entre el bajo (octava 2) y el lead (octava 4) y no pisa el riff.

**Riesgos:**
- **Choque con el lead en los breakdowns.** El riff es cromático sobre las mismas raíces: los semitonos de paso chocan con el acorde a propósito; si molesta al escucharlo, se cambia el patrón (datos).
- **Cola cortada.** La reverb y la release se cortan al final de cada item (5.2, v2.14): el pad se para en seco al entrar el build o un drop.
- **Tonalidad.** Con E y F# mayores en la progresión, `analyze_audio` podría dar otra tonalidad relativa (B mayor); T3 lo mide antes de la demostración y, si falla, se para y se pregunta.

## 5. Tareas

- [x] **T1. Parte `pad`.**
  - `PATTERN_PARTS` con `pad`; las pruebas que usaban `"pad"` como parte inválida pasan a otra. Pruebas: se acepta un patrón y un arreglo `pad`; un arreglo `pad` que cita un patrón `lead` falla al cargar.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Datos.**
  - `pad-chords` y `hardcore-pad`, tal como la sección 2.
  - Pruebas con los archivos reales: `pad-chords` tiene 12 notas, 3 por compás con el mismo `beat`, y en G# el primer acorde es 56, 59, 63; `hardcore-2` con `hardcore-pad` en `G#`, con `FakeDaw`, da 5 clips (Intro, Break, Breakdown 1, Breakdown 2, Outro) en el orden de las regiones; el Outro (7 compases) recorta en la negra 28; `hardcore-1` da 4 clips.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_patterns '{}'` devuelve los datos nuevos.
- [x] **T3. `vital_pad` medido en su registro** (Reaper real).
  - Mide un clip de `pad-chords` en G#3 a 190 BPM (8 compases, dos vueltas) con el proyecto vacío. Si no se cumple el criterio 3, ajusta `Volume` y los valores por defecto y vuelve a medir.
  - Actualiza la descripción: lo medido en G#3 con el patrón, y la nota de que los deltas de los knobs son del clip corto de `presets:measure`.
  - Hecho cuando: criterio 3 en el clip, el proyecto como estaba y `pnpm check` en verde.
- [x] **T4. Documentos.**
  - Documento maestro v2.21: 5.2 (ampliación: pad), 5.3, 7 (`part` con `pad`, datos nuevos, medidas de `vital_pad`) y 13 (criterio de salida de F13).
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, en una sola sesión MCP en `agent`:
1. `list_patterns`: `pad-chords` y `hardcore-pad`.
2. `set_tempo` 190, `create_song_structure` `hardcore-2` y `fill_structure` `hardcore-pad` en `G#`: 5 items alineados.
3. Render de la Intro y del Outro, `verify_task` (`duration`, `peakDb`) y `analyze_audio` (bandas y tonalidad).
4. `undo_last` `undoSteps` veces: solo se va la pista `Pad`; se vuelve a llenar.
5. `fill_structure` con las capas del bombo, el bajo, el hi-hat, la caja, el riser y el lead en `G#`, y el usuario escucha la intro y un breakdown.
6. Se deja el proyecto como quiera el usuario.

Después: `pnpm check:full` y `reviewer`. Sin `reviewer-security` salvo que el diff toque `reaper/bridge/` o `libs/adapters/reaper/`.

## 7. Resultado de la demostración (2026-12-14)

En una pestaña vacía de Reaper, con un script de una sola sesión MCP en `agent` (scratchpad):
1. `list_patterns` devuelve `pad-chords` (4 compases, octava 3, 12 notas) y `hardcore-pad` (`Pad`, `vital_pad`).
2. `hardcore-2` a 190 BPM y `fill_structure` `hardcore-pad` en `G#`: pista `Pad` con Vital y 5 items (Intro 24 notas, Break 24, Breakdown 1 60, Breakdown 2 24, Outro 21), con desfase de inicio y fin frente a su región de 0,000 ms; `undoSteps` 2.
3. Intro: `verify_task` en `pass` (`duration` 10,1053 s, `tempo` 189,2, `peak` −2,63 ≤ −1); `analyze_audio`: −15,2 LUFS, `bass` −20,8 la banda más fuerte, `sub` −81,8 (61 dB por debajo), G# menor (confianza 0,89). El criterio derivado `tempo` pasó esta vez, pero no es fiable en un pad (en T3 dio 187,9).
4. Outro: `verify_task` en `pass` (`duration` 8,8421 s, `tempo` 189,9, `peak` −3,51); G# menor.
5. `undo_last` 2 veces: sin pistas, las 10 regiones y 190 BPM; se vuelve a llenar (5 items).
6. Se llenaron en `G#` las demás partes: pistas `Pad` 5, `Kick Click` 6, `Kick Punch` 6, `Kick Tail` 6, `Bass` 6, `Hat` 3, `Snare` 1, `Riser` 1 y `Lead` 6 items. El usuario lo escuchó y dice que suena bien.

**Cifras.** Las de esta sección son de los renders de la demostración; las del documento maestro y de la descripción de `vital_pad` (pico −3,7 dB) son de la medición de T3 (clip de 8 compases en una zona en silencio).
