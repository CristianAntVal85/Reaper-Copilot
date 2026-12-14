# F16-variantes: plan

Rama: `fase/F16-variantes`, desde `fase/F15-limitador` (pull request #24 sin fusionar: el documento maestro parte de v2.23; si #24 se fusiona antes, se rebasa sobre `main`). Fecha: 2026-12-14.

## 1. Alcance

**Variantes en paralelo en `fill_structure`.** Para comparar dos sonidos de una parte de oído, el usuario prefiere una sola canción con la variante en una pista paralela (p. ej. «Bass B» con otros knobs) y comparar con mute, no pestañas de Reaper. Hoy `fill_structure` usa siempre el `trackName` del arreglo (`track_exists` si ya está) y los knobs por defecto de los presets, así que una variante exige copiar arreglos y presets a mano. Esta fase lo añade a la herramienta (decisión del usuario, 2026-12-14). **Sin cambios en el puente** (protocolo v7).

Decisiones del usuario (2026-12-14):
- **Knobs por preset:** `knobs: { "<presetId>": { "<knob>": valor } }`, para cualquier preset del arreglo.
- **Sin mute automático:** la variante nace sonando; el usuario la mutea en Reaper (botón M). El puente no cambia.
- **Copiar el fader del original:** opción `variantOf` con el nombre de una pista existente, cuyo `volumeDb` toma la variante.

**Criterio de salida (nuevo, se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. Con `hardcore-2` a 190 BPM llena en `G#` con las 9 partes y `apply_mix` `hardcore-2-loud`, `fill_structure` `hardcore-bass` en `G#` con `trackName` «Bass B», `knobs` `{ vital_hardcore_bass: { cutoff: 0, decay: 0.3 } }` y `variantOf` «Bass» crea la pista `Bass B` con 6 items, cada uno alineado con su región (±1 ms), su fader a −13 dB (±0,1, el de `Bass`) y los parámetros de Vital que leen esos knobs distintos de los de `Bass` (el `text` que devuelve el plugin).
2. La misma llamada otra vez da `track_exists` y no cambia nada; un preset que no está en el arreglo, un knob desconocido o fuera de rango, o un `variantOf` sin pista dan `out_of_range` y no cambian nada.
3. `undo_last` `undoSteps` veces quita solo `Bass B`; `Bass` y los demás faders siguen igual.
4. El usuario mutea `Bass` y luego `Bass B` en el Drop 1 y oye la diferencia.

**Entra:**
- `fill_structure`: entradas opcionales `trackName`, `knobs` y `variantOf`; salida con `knobs` aplicados y `variantOf`.
- Validación de knobs compartida con `apply_fx_chain` (misma función).
- Documento maestro (5.2, 7 y 13; v2.24), `CHANGELOG.md`, `estado.md`.

**No entra:**
- Mute, solo o cualquier cambio en el puente.
- Knobs por sección (el mismo timbre en todas las secciones de la pista, como hoy).
- Que `apply_mix` reconozca variantes (empareja por nombre: «Bass B» no está en la receta y no se toca).
- Variantes de `create_midi_clip` o de `apply_fx_chain` (ya admiten knobs).

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable. Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows; `pnpm reaper:bridge` carga el puente. La demostración necesita una pestaña vacía (File → New project tab, Ctrl+Alt+N) y se hace con un script de una sola sesión MCP en el scratchpad (modelo: `/tmp/claude-1000/s/111664695755/scratchpad/demo-f15.mjs` si existe; si no, `specs/F15-limitador/plan.md` sección 8 describe los pasos).

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; los adaptadores solo dependen de `core`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), cada cambio en bloques de deshacer (12), las entradas son datos (14).

**Lo que hay hoy.**
- `libs/tools/src/fill-structure.ts`: `inputSchema` `{ structure, arrangement, root (default "A"), sections? }`. El handler carga estructura, arreglo y presets (`arrangement.presets`, 1..4 ids; el primero es el instrumento), valida `sections`, lee `getProjectState()`, `checkRegions`, y comprueba `track_exists` comparando `arrangement.trackName.trim().toLowerCase()` con las pistas. Después `daw.createMidiClips({ name: arrangement.trackName, clips })` (1 paso), y por cada preset `daw.applyFxChain(track.id, presetChain(preset, {}))` (1 paso cada uno), con rollback: si algo falla, `daw.undo()` tantas veces como pasos hechos y, si no puede, el error dice cuántos quedan. Devuelve `{ structure, arrangement, root, tempo, track, sections, presets, undoSteps }`.
- `libs/tools/src/apply-fx-chain.ts`: `presetChain(preset, knobs)`; el handler valida los knobs así (sacarlo a una función exportada, p. ej. `validateKnobs(preset, knobs)`, y usarla en los dos sitios):
  ```ts
  for (const [name, value] of Object.entries(knobs)) {
    const knob = Object.hasOwn(preset.knobs, name) ? preset.knobs[name] : undefined;
    if (!knob) throw new CopilotError("out_of_range", `the preset has no knob "${name}"`);
    if (value < knob.min || value > knob.max) throw new CopilotError("out_of_range", `knob "${name}" must lie within [${knob.min}, ${knob.max}]`);
  }
  ```
  `apply_fx_chain` devuelve `fx: [{ plugin, params: [{ name, text }], … }]`: `text` es lo que muestra el plugin.
- `libs/core/src/pattern.ts`: `TrackNameSchema = z.string().min(1).max(40).regex(/^[^\p{Cc}]*$/u)`.
- `DawPort.setTrackVolumes(specs)` → `{ tracks, changed }`: **si el fader ya tiene ese valor, `changed` es 0 y no hay paso de deshacer** (lección de F14: no contar un paso que no existe). `TRACK_VOLUME_DB_MIN = −60`, `TRACK_VOLUME_DB_MAX = 6`, `TRACK_VOLUME_DB_SILENT = −150` (fader a −inf).
- `getProjectState().tracks[]` trae `{ id, name, volumeDb, fx, items }`.
- `reaper/arrangements/hardcore-bass.json`: `trackName` «Bass», `presets: ["vital_hardcore_bass"]`. `vital_hardcore_bass` tiene knobs `cutoff` (−24..36, por defecto 15), `decay` (0,03..0,5, 0,12) y `drive` (0..20, 14).
- `libs/testing/src/fake-daw.ts`: `FakeDaw` con `createMidiClips`, `applyFxChain`, `setTrackVolumes` y pila de deshacer.

**Contrato nuevo de `fill_structure`.**

```ts
inputSchema: z.strictObject({
  structure, arrangement, root, sections,           // como hoy
  trackName: TrackNameSchema.optional(),            // por defecto, el del arreglo
  knobs: z.record(z.string().min(1).max(40),        // id de preset del arreglo
           z.record(z.string(), z.number().finite())).optional(),
  variantOf: TrackNameSchema.optional(),            // nombre de una pista existente
})
// salida: lo de hoy más
knobs: z.record(z.string(), z.record(z.string(), z.number())),   // los pedidos, por preset ({} si ninguno)
variantOf: z.strictObject({ name: z.string(), volumeDb: z.number() }).nullable(),
```

**Reglas** (todas antes de crear nada, en este orden tras lo que ya se valida):
- `trackName` sustituye al del arreglo en la creación y en la comprobación `track_exists` (sin distinguir mayúsculas ni espacios en los extremos).
- Cada clave de `knobs` debe ser un preset del arreglo (si no, `out_of_range` «the arrangement has no preset "x"»); cada knob se valida con `validateKnobs`; se aplica con `presetChain(preset, knobs[preset.id] ?? {})`.
- `variantOf` se busca entre las pistas igual que `track_exists` (mayúsculas y espacios); si no hay ninguna, `out_of_range`; si hay varias, la primera. Su `volumeDb` se acota a [−60, 6] (−150 → −60). Tras los presets, `setTrackVolumes([{ trackId: nueva, volumeDb }])`; suma un paso a `undoSteps` **solo si `changed > 0`**. Entra en el rollback como los presets.
- Sin las opciones nuevas, el comportamiento y la salida son los de hoy más `knobs: {}` y `variantOf: null`.

## 3. Qué cambia, por carpeta

- `libs/tools`: `fill-structure.ts` (contrato y lógica), `apply-fx-chain.ts` (`validateKnobs` exportada), `fill-structure.test.ts`, y las pruebas de `apply_fx_chain` si cambian mensajes.
- `docs/reaper-copilot.md` (v2.24: 5.2, 7 y 13), `docs/CHANGELOG.md`, `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Knobs por preset** (decisión del usuario; descartado: solo el instrumento, que no deja variar el EQ o la distorsión de las capas del bombo).
2. **Sin mute en el puente** (decisión del usuario; descartado: opción `muted`, protocolo v8). Al crearla, original y variante suenan sumadas hasta que el usuario pulsa M.
3. **`variantOf` copia el fader** (decisión del usuario; descartado: dejar la variante a 0 dB, que sesga la comparación por volumen).
4. **El fader en un paso aparte** (descartado: meterlo en `createMidiClips`, que cambiaría el puente). `undoSteps` lo cuenta solo si existe.
5. **Función de validación compartida** (descartado: copiar el bucle), para que `apply_fx_chain` y `fill_structure` den los mismos errores.

**Riesgos:**
- **Variante sumada.** Sin mute, crearla sube el nivel de la mezcla en esa parte; con el limitador del master (F15) puede notarse. Lo dice la descripción de la herramienta.
- **`apply_mix` posterior.** No conoce «Bass B»: se queda con el fader copiado. Se anota.
- **Rollback.** Un paso más en la cadena de deshacer: la prueba con `FakeDaw` debe cubrir un fallo en el fader con los presets ya puestos.

## 5. Tareas

- [x] **T1. Validación de knobs compartida.**
  - `validateKnobs(preset, knobs)` exportada desde `apply-fx-chain.ts` (o un módulo propio en `libs/tools`) y usada por `apply_fx_chain`, sin cambiar sus mensajes.
  - Hecho cuando: `pnpm check` en verde con las pruebas de `apply_fx_chain` intactas.
- [x] **T2. `trackName` y `knobs` en `fill_structure`.**
  - Contrato, validación y aplicación; salida con `knobs`. Pruebas con `FakeDaw`: nombre propio, `track_exists` con el nombre propio, knobs aplicados (el `FakeDaw` registra la cadena), preset ajeno, knob desconocido y fuera de rango sin cambios, sin opciones igual que hoy.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. `variantOf` en `fill_structure`.**
  - Copia del fader con su paso de deshacer solo si cambia, acotado a [−60, 6]; rollback incluido; salida `variantOf`. Pruebas: fader copiado, original a 0 dB (sin paso extra), original a −inf (−60), pista inexistente sin cambios, fallo del fader deshace todo, `undoSteps` correcto.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Demostración con Reaper real** (pestaña vacía).
  - Script de una sola sesión MCP con los pasos de la sección 6; deja el proyecto lleno con `Bass B` para la escucha (criterio 4). Resultado en la sección 7 de este plan.
  - Hecho cuando: criterios 1 a 3 en `pass` y `pnpm check` en verde.
- [x] **T5. Documentos.**
  - Documento maestro v2.24: 5.2 (ampliación: variantes), 7 (fila de `fill_structure`) y 13 (criterio de F16); `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. `set_tempo` 190, `create_song_structure` `hardcore-2`, las 9 partes en `G#` y `apply_mix` `hardcore-2-loud`.
2. `fill_structure` `hardcore-bass` en `G#` con `trackName` «Bass B», `knobs` `{ vital_hardcore_bass: { cutoff: 0, decay: 0.3 } }` y `variantOf` «Bass»: 6 items alineados, `get_project_state` da `Bass B` a −13 dB, la salida lleva los knobs y `undoSteps` 3.
3. La misma llamada: `track_exists`. Con `knobs` `{ eq_lowcut: {…} }`: `out_of_range`. Con `variantOf` «Nada»: `out_of_range`. `get_project_state` sin cambios.
4. `undo_last` 3 veces: sin `Bass B`, el resto igual. Se vuelve a crear `Bass B` para la escucha.
5. El usuario mutea `Bass` y después `Bass B` en el Drop 1 y compara.

Después: `pnpm check:full` y `reviewer` (el diff no toca el puente, el adaptador ni rutas: sin `reviewer-security`).

## 7. Resultado de la demostración (2026-12-14)

Reaper 7.86 real, pestaña vacía, puente v7, una sola sesión MCP en `agent` (script en el scratchpad).

- **Paso 1:** `set_tempo` 190, `hardcore-2`, 9 partes en `G#` y `apply_mix` `hardcore-2-loud` (`Bass` −13 dB).
- **Criterio 1 (pass):** `Bass B` con `knobs` `{ cutoff: 0, decay: 0.3 }` y `variantOf` «Bass»: 6 items, todos con inicio y duración idénticos a su región (desviación 0 ms, tolerancia ±1 ms); fader −13,00 dB; salida `knobs` `{ vital_hardcore_bass: { cutoff: 0, decay: 0.3 } }`, `variantOf` `{ name: "Bass", volumeDb: -13 }`, `undoSteps` 3. Textos de Vital leídos con `apply_fx_chain` sobre `Bass B` y deshecho después (`fill_structure` no devuelve los textos): por defecto Filter 1 Cutoff «15 semitones», Envelope 1/2 Decay «0.12 secs»; con los knobs, «0 semitones» y «0.3 secs». Distintos.
- **Criterio 2 (pass):** la misma llamada da `track_exists`; `eq_lowcut` da `out_of_range` («the arrangement has no preset»); knob `nope` y `cutoff: 99` dan `out_of_range`; `variantOf` «Nada» da `out_of_range`. `get_project_state` igual (mismas pistas, faders y items).
- **Criterio 3 (pass):** `undo_last` x3 (`set_track_volumes`, `apply_fx_chain`, `create_midi_clips`) deja el proyecto idéntico al de antes de la variante (sin `Bass B`, faders iguales, master con ReaLimit).
- **Estado final:** `Bass B` recreada con la misma llamada (`undoSteps` 3), proyecto dejado lleno para la escucha.
- **Criterio 4 (pass, decisión del usuario):** el 2026-12-14 el usuario muteó `Bass` y `Bass B` en el Drop 1 y oyó la diferencia.
