# F11-riser: plan

Rama: `fase/F11-riser`, desde `main` (F10 fusionada en el pull request #18). Fecha: 2026-12-13.

## 1. Alcance

Cuarta parte del llenado de estructuras (secciones 5.2, 5.3, 7 y 13 del documento maestro): un **riser** que sube durante todo el Build-up. Los builds de `hardcore-1` y `hardcore-2` duran 16 compases (20,2 s a 190 BPM), y hoy un patrón dura como mucho 4 compases y se repite. Por eso esta fase sube el máximo de un patrón a 16 compases.

**Criterio de salida (nuevo, se añade a la fila de la fase 5).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `list_patterns` devuelve `riser-16` y el arreglo `hardcore-riser`.
2. Tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-riser` en `G#`, la pista `Riser` tiene `vital_riser` y 1 item MIDI (Build-up) alineado con su región (±1 ms) y con una sola nota de 64 negras.
3. `render_selection` de ese item (antes de llenar otras partes: el render es la mezcla maestra) y `verify_task` sin origen: `duration` 20,211 s (±20 ms) en `pass`.
4. El riser sube: en el render, los 2 últimos compases tienen al menos 12 dB más de nivel RMS y un centroide espectral al menos el doble que los 2 primeros. Se mide con el script de la sección 2 (no hay herramienta que analice tramos de un archivo).
5. `peakDb` ≤ −1 en `analyze_audio`.

**Entra:**
- `PatternBodySchema.bars` pasa de 1..4 a **1..16** (decisión del usuario). Vale también para las notas propias por sección de `fill_structure`, que usan la misma forma.
- Patrón `riser-16` y arreglo `hardcore-riser`.
- Preset nuevo `vital_riser`: **ruido que se abre más una sierra que sube de tono** (decisión del usuario), medido.
- Documento maestro, `CHANGELOG.md` y `estado.md`.

**No entra:**
- Cambios en el puente, el protocolo o el adaptador de Reaper. El tope del puente por clip (`MIDI_CLIP_BEATS_MAX` = 256 negras) ya admite 16 compases.
- Ajustar la duración del riser al tempo o a la longitud de la sección de forma automática: `fill_structure` aplica los knobs por defecto. A otro tempo, la duración se cambia con `apply_fx_chain` y el knob `length` (la descripción da la fórmula).
- Una herramienta que analice tramos de un audio. El criterio 4 usa un script local; si hace falta en el producto, va a otra fase.
- Automatización de Reaper (envolventes de pista), crash, impactos o reverse.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable (sin `enum`, `namespace` ni propiedades de parámetro). Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.** El script del criterio 4 usa el entorno de Python que ya existe (`python/analysis/.venv`, con librosa) y vive en el scratchpad de la sesión, no en el repositorio.
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows. `pnpm reaper:bridge` recarga el puente.
- `pnpm presets:measure` cambia el tempo a 120 y, **si una variante aborta, no lo restaura** (bajo de F10): antes de medir, anota el tempo y las pistas con `get_project_state`; si aborta, quita solo la pista `measure` con un `undo_last` que devuelva `Copilot: create_midi_clip` y vuelve a poner el tempo con `set_tempo`.
- `render_selection` renderiza la **mezcla maestra**: mide con el proyecto vacío o en una zona en silencio.
- Para medir con un clip propio: `create_midi_clip`, `apply_fx_chain`, `render_selection`, `get_job_status` (mientras `status` sea `rendering`; la ruta está en `output`) y `analyze_audio`, **en una sola sesión MCP** (los trabajos de render son por proceso). Después, `undo_last` por cada paso propio.
- Las opciones de texto de Vital van como las muestra el plugin, a menudo en mayúsculas (`Sample Destination` es `"FILTER 1"`). Si un nombre u opción no existe, el puente responde `out_of_range`.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), las entradas son datos (14), audio público solo propio (16), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/pattern.ts`: `bodyShape.bars` es `z.number().int().min(1).max(4)`; lo usan `PatternSchema` y `PatternBodySchema` (notas propias por sección). Ninguna nota acaba después de `bars × 4` negras. `libs/core/src/pattern.test.ts:30` comprueba que `bars: 5` falla.
- `expandPattern` repite el patrón cada `bars × 4` negras y recorta lo que cruza el final de la sección.
- `PATTERN_PARTS = ["kick", "bass", "hat", "snare"]`.
- Modelos: `reaper/patterns/kick-4x4.json`, `reaper/arrangements/hardcore-snare.json`, `reaper/presets/vital_hat_open.json` (ruido del oscilador de muestras: `Sample Switch` On, `Sample Keytrack` Off, `Sample Destination` "FILTER 1", `Filter 1 Blend`) y `reaper/presets/vital_snare.json` (oscilador más ruido, `Oscillator 1 Destination` "FILTER 1").
- Modulaciones permitidas (`libs/core/src/vital.ts`): fuentes `env_2`, `env_3`, `lfo_1..4`, …; destinos `filter_1_cutoff`, `osc_1_transpose`, `osc_1_level`, … (hasta 16). Cada conexión n se gradúa con `Modulation n Amount`.
- Bandas de `analyze_audio`: `sub` 20–60 Hz, `bass` 60–250, `lowMid` 250–500, `mid` 500–2000, `highMid` 2–6 kHz, `high` 6–20 kHz.

**Contrato que cambia.**

```ts
// libs/core/src/pattern.ts (bodyShape)
bars: z.number().int().min(1).max(16),
```

`PATTERN_NOTES_MAX` (128) no cambia.

**Datos (T2).**
- `PATTERN_PARTS` gana `"fx"` (efectos de transición: el riser hoy; impactos o barridos después).
- `riser-16`: `part` `fx`, 16 compases, octava 3, una nota en `beat` 0 con `length` 64, `semitones` 0, velocidad 100.
- `hardcore-riser`: `part` `fx`, `trackName` `Riser`, `presets` `["vital_riser"]`, `roles`: `build` → `riser-16`; los demás → `null`.

**Preset `vital_riser` (T2 provisional, T3 medido).**
- Ruido: `Sample Switch` On, `Sample Keytrack` Off, `Sample Destination` "FILTER 1".
- Tono: oscilador 1 con `wavetables.osc1: "saw"`, `Oscillator 1 Destination` "FILTER 1".
- Filtro 1 paso bajo que se abre: `env_2 → filter_1_cutoff`.
- Tono que sube: `env_2 → osc_1_transpose`.
- `Envelope 2 Attack` = knob `length` (s) y `Envelope 2 Sustain` 1, para que la subida dure todo el build; `Envelope 1 Attack` = `length` también (el volumen crece con la subida), `Envelope 1 Sustain` 1.
- Knobs: `length` (s; por defecto 20,2 = 16 compases a 190 BPM; la descripción da la fórmula `compases × 4 × 60 / BPM`), `pitch` (`Modulation` de `osc_1_transpose`: cuánto sube el tono) y `noise` (`Sample Level`).

**Script del criterio 4** (scratchpad, `python/analysis/.venv/bin/python -I`): carga el WAV con librosa; toma los 2 primeros y los 2 últimos compases (2 × 4 × 60 / 190 s); da el RMS en dB y la mediana del centroide espectral de cada tramo, y la diferencia.

## 3. Qué cambia, por carpeta

- `libs/core`: `pattern.ts` (`bars` hasta 16 y parte `fx`) y sus pruebas.
- `libs/tools`: pruebas de `patterns`, `presets`, `expand-pattern` y `fill-structure` con los datos nuevos.
- `reaper/patterns/riser-16.json`, `reaper/arrangements/hardcore-riser.json`, `reaper/presets/vital_riser.json`.
- `docs/reaper-copilot.md` (5.2, 5.3, 7 y 13; v2.19), `docs/CHANGELOG.md`, `docs/estado.md`.
- Sin cambios en el puente, el adaptador ni los recuentos de herramientas.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Patrones de hasta 16 compases** (decisión del usuario; descartado: un riser de 4 compases solo al final del build). 16 es la sección más larga con sonido en las estructuras actuales; más compases harían falta solo con secciones más largas.
2. **Ruido más sierra que sube** (decisión del usuario; descartado: solo ruido, o solo tono).
3. **Parte nueva `fx`** (descartado: reutilizar `snare` o `hat`). El riser no es percusión, y un arreglo no puede citar un patrón de otra parte.
4. **La subida con `Envelope 2 Attack` en segundos** (descartado de entrada: un LFO de Vital sincronizado al tempo, que se adaptaría solo al BPM). La envolvente usa parámetros ya probados; el LFO necesitaría elegir su forma y su modo de disparo, que hoy no están en la lista del estado de Vital. Si T3 muestra que la envolvente no llega a 20 s, se para y se pregunta.
5. **El criterio de subida con un script local** (descartado: una herramienta nueva de análisis por tramos, que es otra fase).

**Riesgos:**
- **Máximo de la envolvente de Vital.** Si `Envelope 2 Attack` no admite 20,2 s, la subida acaba antes del drop. T3 lo comprueba primero (el texto que muestra el parámetro tras escribirlo, y el criterio 4).
- **Curva de la envolvente.** La subida de Vital no es lineal; el criterio pide solo que los 2 últimos compases suban ≥ 12 dB y el centroide se doble.
- **Nota que se corta.** El item acaba con la región y la release se corta (5.2, v2.14): el riser se para en seco en el drop, que es lo habitual.
- **Notas propias de 16 compases.** Subir el tope afecta también a las notas por sección de `fill_structure`; el límite de 128 notas y el del puente siguen igual.

## 5. Tareas

- [x] **T1. Patrones de hasta 16 compases y parte `fx`.**
  - `bars` 1..16 y `PATTERN_PARTS` con `fx`. Pruebas: `bars: 16` se acepta y `bars: 17` falla; una nota que acaba después de 64 negras en un patrón de 16 compases falla; `expandPattern` de un patrón de 16 compases en una sección de 16 da sus notas una vez y en una de 8 las recorta; se acepta un patrón y un arreglo `fx`.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Datos y preset provisional.**
  - `riser-16`, `hardcore-riser` y `vital_riser` (sin medir, y lo dice).
  - Pruebas con los archivos reales: `riser-16` tiene una nota de 64 negras; `hardcore-2` con `hardcore-riser` en `G#`, con `FakeDaw`, da 1 clip (Build-up) con una nota de 64 negras; lo mismo con `hardcore-1`.
  - Hecho cuando: `pnpm check` en verde y `list_patterns` devuelve los datos nuevos.
- [x] **T3. `vital_riser` medido** (Reaper real).
  - Primero, que `Envelope 2 Attack` admite 20,2 s.
  - Mide un clip de `riser-16` en G#3 a 190 BPM con el proyecto vacío o en silencio y ajusta los valores por defecto hasta cumplir los criterios 4 y 5; `pnpm presets:measure` da los deltas de `pitch` y `noise` (el de `length` se mide con el clip propio, con dos valores).
  - Hecho cuando: criterios 4 y 5 en el clip, cada knob con su delta en la descripción, el proyecto como estaba y `pnpm check` en verde.
- [x] **T4. Documentos.**
  - Documento maestro v2.19: 5.2 (ampliación: riser, parte `fx`, patrones de hasta 16 compases), 5.3, 7 (`bars` 1-16, `part` con `fx`, datos nuevos) y 13 (criterio de salida de F11).
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `grep` no encuentra «`bars` (1-4)» como estado actual, y `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, en una sesión MCP en `agent`:
1. `list_patterns`: `riser-16` y `hardcore-riser`.
2. `set_tempo` 190, `create_song_structure` `hardcore-2` y `fill_structure` `hardcore-riser` en `G#`: un item en el Build-up con una nota de 64 negras.
3. Render del item, `verify_task` (`duration`), `analyze_audio` (`peakDb`) y el script de tramos (criterio 4).
4. `fill_structure` con las capas del bombo, el hi-hat y la caja en `G#`, y el usuario escucha el build con el riser.
5. Se deja el proyecto como quiera el usuario.

Después: `pnpm check:full` y `reviewer`. Sin `reviewer-security` salvo que el diff toque `reaper/bridge/` o `libs/adapters/reaper/`.

## 7. Resultado de la demostración (2026-12-13)

En una pestaña vacía de Reaper, en una sesión MCP en `agent`:
1. `list_patterns` devuelve `riser-16` y `hardcore-riser`.
2. `hardcore-2` a 190 BPM y `fill_structure` `hardcore-riser` en `G#`: pista `Riser` con `vital_riser` y 1 item (Build-up, 1 nota de `riser-16`); desfase con la región 0,000 ms.
3. `verify_task` (objetivo 190 BPM, 16 compases): `duration` 20,2105 s en `pass`. El criterio derivado `tempo` da `fail` (240 BPM): un riser sin golpes no tiene pulso que detectar, y el plan solo exige `duration`.
4. Script de tramos: A (2 primeros compases) −61,0 dB y centroide 2094 Hz; B (2 últimos) −17,6 dB y 10 048 Hz; B−A +43,3 dB y B/A 4,80 (criterios ≥ 12 dB y ≥ 2).
5. `analyze_audio`: `peakDb` −4,5 (≤ −1); −13,6 LUFS; `high` −23,8 y `highMid` −24,6 las bandas más fuertes.
6. Después se llenaron las capas del bombo, el hi-hat y la caja en `G#` para escuchar: pistas `Riser`, `Kick Click`, `Kick Punch`, `Kick Tail`, `Hat` y `Snare`.

**Añadido tras la demostración (decisión del usuario).** Patrón `hat-offbeat-fill` y `hardcore-hat` con él en los drops (commit `9ac21d7`). Es trabajo de la parte `hat` (F10), fuera de las secciones 1 y 3; se acepta en la fase como cambio pequeño. Cubierto por pruebas de datos (`patterns.test.ts`, `fill-structure.test.ts`), sin medir ni escuchar en Reaper.

**Cifras.** Las de esta sección son del render de la demostración; las del documento maestro y del CHANGELOG (`peakDb` −4,1, −13,7 LUFS, centroide x4,9) son de la medición de T3.
