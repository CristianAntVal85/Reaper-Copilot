# F15-limitador: plan

Rama: `fase/F15-limitador`, desde `fix/nx-reaper-json-inputs` (lleva el arreglo de la caché de Nx y la línea de F14 en `estado.md`; van en la misma pull request). Fecha: 2026-12-14.

## 1. Alcance

**Limitador de master.** Con la receta `hardcore-2-clean` (F14) el Drop 1 queda en −11,9 LUFS con pico −1,8 dB: sin limitador, las capas del bombo suman sus picos y no se puede subir más. El copiloto no ve hoy la pista master de Reaper. **Cambio de alcance:** la excepción de mezcla de la sección 5.2 del documento maestro (v2.22) deja fuera «el master (fader y limitador final)»; esta fase lo añade (decisión del usuario, 2026-12-14). Siguen fuera paneo, mute y solo, envíos, buses, EQ o compresión de mezcla, automatización y medida de true peak.

Decisiones del usuario (2026-12-14):
- Objetivo: Drop 1 entre **−8 y −6 LUFS** con **pico ≤ −1 dB**.
- El master se trata **como una pista más**: `get_project_state` lo devuelve y `apply_fx_chain` y `set_track_volume` aceptan su id.
- La receta de mezcla gana un campo **`master` opcional** (preset y knobs); `apply_mix` pone faders y limitador en **un solo paso de deshacer**. Receta nueva `hardcore-2-loud`; `hardcore-2-clean` no cambia.
- Limitador: **ReaLimit** (de serie, ya en la lista blanca; preset `limiter_loud`).

**Criterio de salida (nuevo, se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `get_project_state` devuelve `master` con `id`, `volumeDb` y `fx`; `apply_fx_chain` con `limiter_loud` sobre el id del master añade ReaLimit al master y `undo_last` lo quita; `create_midi_clip` con el id del master da `track_not_found`.
2. `list_mixes` devuelve `hardcore-2-clean` y `hardcore-2-loud` (esta con `master`).
3. Con `hardcore-2` a 190 BPM llena en `G#` con las 9 partes, `apply_mix` `hardcore-2-loud` pone los 9 faders y el limitador del master con `undoSteps` 1 y `missing` vacío; una segunda llamada da `out_of_range` («el master ya tiene efectos») y no cambia nada.
4. Render de los items del Drop 1, del Build-up y del Breakdown 1: `peakDb` ≤ −1 en los tres y el Drop 1 entre −8 y −6 LUFS (`integratedLufs` de `analyze_audio`).
5. El usuario escucha el Drop 1 y da por bueno que el bombo no queda aplastado (si no, se cambian los knobs o los niveles de la receta: son datos).
6. Un `undo_last` quita el limitador y devuelve los 9 faders a 0 dB.

**Entra:**
- Contrato: `master` en `ProjectState`; `DawPort.applyMix`; campo `master` en `MixSchema`.
- Puente (protocolo v7): `get_project_state` con `master`; `apply_fx_chain` y `set_track_volumes` aceptan el GUID del master; método nuevo `apply_mix` (faders y cadena del master en un bloque de deshacer).
- Herramientas: `get_project_state` (salida con `master`), `apply_fx_chain` y `set_track_volume` (descripciones), `apply_mix` (master).
- Cargador de recetas: valida el preset y los knobs del master contra los presets.
- Receta `reaper/mixes/hardcore-2-loud.json`, medida.
- Documento maestro (5.2, 7, 8.2 y 13; v2.23), `CHANGELOG.md`, `estado.md`.

**No entra:**
- Medir true peak (el criterio usa `peakDb`, pico de muestra del WAV renderizado).
- Quitar o sustituir efectos del master (se hace con `undo_last`); el fader del master en las recetas.
- Ajuste automático del umbral hasta un LUFS objetivo: la receta se fija midiendo (T6).
- Recetas para `hardcore-1`.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable. Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows. `pnpm reaper:bridge` recarga el puente (necesario tras cambiar `bridge.lua`). `pnpm test:reaper` exige un proyecto vacío.
- Las herramientas MCP de una sesión de Claude Code cargan datos al arrancar: medidas y demostración, con un script de una sola sesión MCP que arranca su propio servidor (modelo: `specs/F12-lead/plan.md`, sección 7).

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; los adaptadores solo dependen de `core`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), conjunto cerrado de comandos hacia Reaper (11), cada cambio en un bloque de deshacer (12), las entradas son datos (14), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/daw.ts`: `ProjectStateSchema` `{ tempo, lengthSec, regions, tracks: [{ id, name, volumeDb, fx, items }] }`; `TrackVolumeSpecsSchema` (1..64, sin `trackId` repetido); `TrackVolumesResultSchema` `{ tracks: [{ id, name, volumeDb }], changed }`; `TRACK_VOLUME_DB_SILENT = −150`.
- `libs/core/src/ports.ts`: `DawPort` con `applyFxChain(track, chain): Promise<AppliedFxChain>` y `setTrackVolumes(specs): Promise<TrackVolumesResult>`.
- `libs/core/src/mix.ts`: `MixSchema` `{ id, description, structure, levels }` (estricto).
- `reaper/bridge/bridge.lua`: `PROTOCOL = 6`. `find_track(id)` (línea ~696) busca por GUID entre `CountTracks` y da `track_not_found`; **solo lo usan `set_track_volumes` y `apply_fx_chain`**. `methods.apply_fx_chain` valida la cadena entera (lista blanca `FX_ALLOWED`, topes, `config`, estado de Vital) y después añade dentro de `undoable("apply_fx_chain", …)` con `pcall` que borra lo añadido si falla. `methods.set_track_volumes` valida todo, solo abre bloque si algún fader cambia (Reaper no crea punto de deshacer si el valor no cambia) y devuelve `changed`. `undoable(action, fn)` = `Undo_BeginBlock` + `pcall` + `Undo_EndBlock("Copilot: " .. action, -1)`. `vol_to_db`. `get_project_state` arma `tracks` en un bucle.
- `libs/adapters/reaper/src/protocol.ts`: `BRIDGE_PROTOCOL_VERSION = 6` y `BRIDGE_METHODS`; `reaper-daw.ts` llama con `this.call(method, params, ResultSchema)`.
- `libs/tools/src/apply-mix.ts`: empareja `mix.levels` con las pistas por nombre normalizado (`trim().toLowerCase()`), `missing`, `out_of_range` si no coincide ninguna o pasan de 64, y llama a `setTrackVolumes`; `undoSteps` 0 o 1 según `changed`.
- `libs/tools/src/apply-fx-chain.ts`: `presetChain(preset, knobs)` construye la `FxChain` de un preset; el handler valida knobs (`out_of_range`) antes.
- `libs/tools/src/mixes.ts`: `loadMixes(dir)`; `apps/mcp-server/src/main.ts` carga `presets` antes que `mixes` (`loadArrangements(dir, patterns, presets)` es el modelo de validación cruzada).
- `libs/tools/src/get-project-state.ts`: `ProjectStateOutputSchema` (estricto) y la descripción para el LLM.
- `libs/testing/src/fake-daw.ts`: el doble de `DawPort`.
- `reaper/presets/limiter_loud.json`: ReaLimit con knobs `threshold` (−12..0, por defecto −6) y `ceiling` (−3..0, por defecto −0,3).
- `reaper/mixes/hardcore-2-clean.json`: Kick Click −14, Kick Punch −15, Kick Tail −9, Bass −13, Hat −12, Snare −16, Riser −17, Lead −9, Pad −6.
- `render_selection` renderiza la mezcla maestra (`RENDER_SETTINGS` 0), que incluye los efectos del master.

**Contratos nuevos.**

```ts
// libs/core/src/daw.ts
// ProjectState gana:
master: z.strictObject({ id: TrackIdSchema, volumeDb: finite, fx: z.array(z.string()) }),

export const MixResultSchema = z.strictObject({
  tracks: TrackVolumesResultSchema.shape.tracks,
  changed: z.number().int().nonnegative(),
  master: AppliedFxChainSchema.nullable(),   // lo que devuelve applyFxChain hoy
});
// libs/core/src/ports.ts
// DawPort.applyMix(specs: TrackVolumeSpec[] /* 1..64 */, masterChain: FxChain | null): Promise<MixResult>
//   Faders y cadena del master en un solo bloque de deshacer «Copilot: apply_mix»; sin bloque si changed = 0 y masterChain = null.

// libs/core/src/mix.ts: MixSchema gana
master: z.strictObject({
  preset: z.string().min(1).max(40),
  knobs: z.record(z.string(), z.number().finite()).optional(),
}).optional(),
```

**Herramientas.**
- `get_project_state`: salida con `master: { id, volumeDb, fx }`; la descripción dice que `master.id` vale como `trackId` en `apply_fx_chain` y `set_track_volume`, y en ninguna otra herramienta.
- `apply_mix` `{ mix }` → `{ mix, tracks, missing, master: { preset, fx } | null, undoSteps: 0 | 1 }`. Si la receta tiene `master` y el master ya tiene efectos (`state.master.fx.length > 0`), `out_of_range` («the master already has FX; undo_last or remove them first») sin cambios. La cadena se construye con `presetChain`. `undoSteps` 1 si `changed > 0` o hay cadena del master.
- `loadMixes(dir, presets)`: un `master.preset` desconocido o un knob inexistente o fuera de rango hace fallar la carga.

**Puente (protocolo v7).**
- `find_track_or_master(id)`: como `find_track` pero acepta también `reaper.GetTrackGUID(reaper.GetMasterTrack(0))`. Lo usan **solo** `apply_fx_chain` y `set_track_volumes` (y `apply_mix`). Las demás herramientas siguen sin ver el master.
- `get_project_state`: `master = { id, volumeDb, fx }` del `GetMasterTrack(0)`.
- `methods.apply_mix { tracks, masterChain }` (`masterChain` lista o `null`): reutiliza la validación de `set_track_volumes` y de `apply_fx_chain` (sacarlas a funciones locales `validate_volumes(specs)` y `validate_chain(chain)`, y la escritura a `write_volumes(changing)` y `add_chain(track, chain)`, sin cambiar el comportamiento de los métodos existentes); valida todo antes de escribir; un solo `undoable("apply_mix", …)`; si `add_chain` falla, el `pcall` de dentro borra lo añadido y el error sube (el bloque queda vacío o con los faders: ver riesgos).

## 3. Qué cambia, por carpeta

- `libs/core`: `daw.ts` (`master`, `MixResult`), `ports.ts` (`applyMix`), `mix.ts` (`master`) y pruebas.
- `reaper/bridge/bridge.lua`: `PROTOCOL = 7`, `find_track_or_master`, `master` en el estado, refactor de validación y escritura, método `apply_mix`.
- `libs/adapters/reaper`: protocolo v7, `apply_mix` en `BRIDGE_METHODS`, `applyMix`, esquemas, pruebas y `reaper-daw.reaper.test.ts`.
- `libs/testing`: `FakeDaw` (master con id fijo, `applyFxChain` y `setTrackVolumes` sobre él, `applyMix`).
- `libs/tools`: `get-project-state.ts`, `apply-mix.ts`, `mixes.ts`, descripciones de `apply-fx-chain.ts` y `set-track-volume.ts`, y pruebas.
- `apps/mcp-server`: `main.ts` (`loadMixes(dir, presets)`) y pruebas.
- `reaper/mixes/hardcore-2-loud.json`.
- `docs/reaper-copilot.md` (v2.23), `docs/CHANGELOG.md`, `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Master como pista más** (decisión del usuario; descartado: herramienta `apply_master_fx`, que duplica `apply_fx_chain`).
2. **El master solo vale en `apply_fx_chain` y `set_track_volume`** (descartado: aceptarlo en `find_track` para todo). Un clip MIDI, un corte o un render sobre el master no tienen sentido; el puente usa una función aparte.
3. **Limitador en la receta, un paso de deshacer** (decisión del usuario; descartado: limitador aparte con `apply_fx_chain`, que deja dos pasos). Exige un método de puente nuevo, `apply_mix`, que reutiliza la validación existente.
4. **`apply_mix` se niega si el master ya tiene efectos** (descartado: añadir otro ReaLimit detrás, que limita dos veces, o borrar los efectos del usuario, que es destructivo).
5. **ReaLimit con `limiter_loud`** (decisión del usuario; descartado: true peak, fuera de alcance). El techo de la receta deja margen al pico de muestra (≈ −1,5 dB) para cumplir `peakDb` ≤ −1.
6. **Receta nueva `hardcore-2-loud`** (decisión del usuario; descartado: cambiar `hardcore-2-clean`, que sigue sirviendo para escuchar sin limitar).

**Riesgos:**
- **Seguridad del puente.** Entrada nueva desde el LLM hasta el master y un método nuevo: validación completa en zod y en Lua, misma lista blanca de plugins, topes y sin escritura antes de validar. Revisa `reviewer-security`.
- **Refactor de Lua.** Sacar la validación de `apply_fx_chain` y `set_track_volumes` puede cambiar su comportamiento: las pruebas existentes del adaptador y `pnpm test:reaper` deben seguir en verde sin tocarlas.
- **Fallo a medias en `apply_mix`.** Si ReaLimit no carga tras escribir los faders, el bloque queda con los faders cambiados y el error sube: la herramienta lo dice en su error y un `undo_last` lo deshace. Alternativa más limpia si sale fácil: añadir la cadena antes de los faders.
- **Otras mediciones con el master limitado.** `presets:measure` y los renders de prueba miden la mezcla maestra: con el limitador puesto, sus cifras cambian. La demostración termina con `undo_last`; se anota en `estado.md`.
- **Latencia del limitador.** ReaLimit tiene lookahead; Reaper compensa la latencia al renderizar, pero T4 comprueba que la duración del render no cambia (±20 ms).
- **Gusto.** −8..−6 LUFS con ~5 dB de reducción puede aplastar el bombo; lo decide la escucha (criterio 5) y se corrige en datos.

## 5. Tareas

- [x] **T1. Contratos.**
  - `master` en `ProjectStateSchema`, `MixResultSchema`, `DawPort.applyMix`, `master` en `MixSchema`, y sus pruebas (master obligatorio en el estado, receta con y sin `master`, campos extra rechazados).
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Puente, adaptador y doble.**
  - Protocolo v7, `find_track_or_master`, `master` en `get_project_state`, refactor de validación y escritura, `methods.apply_mix`; `applyMix` en `reaper-daw.ts`; `FakeDaw` con master. Pruebas del adaptador con respuestas simuladas, incluidas las de error.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Herramientas y cargador.**
  - `get_project_state` con `master`; `apply_mix` con master (negativa si ya tiene efectos, `undoSteps`); `loadMixes(dir, presets)` con la validación cruzada; descripciones de `apply_fx_chain` y `set_track_volume`. Pruebas con `FakeDaw`: master en el estado, limitador en el master, receta sin master igual que antes, master con efectos → `out_of_range` sin cambios, preset o knob inválido en la receta → la carga falla.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Pruebas con Reaper real.**
  - En `reaper-daw.reaper.test.ts`: `getProjectState` da el master; `applyFxChain` sobre el master añade ReaLimit y `undo` lo quita; `applyMix` con dos pistas y cadena del master en un paso, `undo` lo devuelve todo; un plugin fuera de la lista no cambia nada; la duración de un render con el limitador puesto no cambia (±20 ms).
  - Hecho cuando: `pnpm test:reaper` en verde con el puente recargado.
- [x] **T5. Receta provisional.**
  - `reaper/mixes/hardcore-2-loud.json`: los niveles de `hardcore-2-clean` y `master: { preset: "limiter_loud", knobs: { threshold: -6, ceiling: -1.5 } }` (provisional, sin medir, y lo dice); prueba de carga.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_mixes '{}'` devuelve las dos recetas.
- [x] **T6. Receta medida** (Reaper real).
  - Llenar `hardcore-2` con las 9 partes en `G#` a 190 BPM, aplicar `hardcore-2-loud`, renderizar Drop 1, Build-up y Breakdown 1 y ajustar umbral, techo y, si hace falta, niveles hasta cumplir el criterio 4; el usuario escucha el Drop 1 (criterio 5).
  - Hecho cuando: criterio 4 con la receta, descripción con lo medido y `pnpm check` en verde.
- [x] **T7. Documentos.**
  - Documento maestro v2.23: 5.2 (el master entra), 7 (`get_project_state`, `apply_mix`, recetas con `master`), 8.2 (protocolo v7, `apply_mix`, master en `apply_fx_chain` y `set_track_volumes`) y 13 (criterio de F15); `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, en una sola sesión MCP en `agent`:
1. `get_project_state`: `master` con `fx` vacío. `apply_fx_chain` `limiter_loud` sobre `master.id`; `get_project_state` lo muestra; `undo_last` lo quita. `create_midi_clip` con `master.id` da `track_not_found`.
2. `list_mixes`: `hardcore-2-clean` y `hardcore-2-loud`.
3. `set_tempo` 190, `create_song_structure` `hardcore-2` y las 9 partes en `G#`.
4. `apply_mix` `hardcore-2-loud`: 9 pistas, `missing` vacío, master con ReaLimit, `undoSteps` 1. Otra vez: `out_of_range`.
5. Render de Drop 1, Build-up y Breakdown 1, `analyze_audio` (`peakDb` e `integratedLufs`).
6. El usuario escucha el Drop 1; después, un `undo_last` y el master queda sin efectos y los faders a 0 dB.

Después: `pnpm check:full`, `pnpm test:reaper`, `reviewer` y **`reviewer-security`** (el diff toca `reaper/bridge/` y `libs/adapters/reaper/`).

## 7. Medidas de T6

Script de una sola sesión MCP en `agent` (scratchpad), pestaña vacía, 190 BPM, `hardcore-2` llena en `G#` con las 9 partes, receta `hardcore-2-loud` aplicada con `apply_mix` (un paso de deshacer). Mezcla maestra, tres renders con la receta final:

| Región | LUFS | Pico (dB) |
|---|---|---|
| Drop 1 | −7,71 / −7,70 / −7,69 | −1,87 / −1,86 / −1,71 |
| Build-up | −5,73 / −5,71 / −5,74 | −1,61 / −1,76 / −1,88 |
| Breakdown 1 | −11,65 / −11,68 / −11,68 | −2,37 / −2,41 / −2,40 |

Criterio 4 cumplido: picos ≤ −1,6 dB y Drop 1 en −7,7 LUFS.

**Receta final.** Umbral −8, techo −2,4; Kick Click −8, Kick Punch −9, Kick Tail −3 (+6 dB sobre `clean`), el resto igual.

**Hallazgos.**
- El pico medido queda 0,4 a 0,7 dB por encima del techo de ReaLimit (muestra frente a lo que mide el análisis): con techo −1,5 el pico era −0,7 a −1,1, fuera del criterio.
- Con el limitador a fondo la sonoridad del drop depende del techo y del peso del bombo, no del umbral (−8 y −12 dan lo mismo en el drop; el umbral solo cambia el Breakdown). Con los niveles de `clean` el drop no pasaba de −8,0 con pico válido; se subió el bombo 6 dB.
- Pico entre renders: varía hasta 0,4 dB (Build-up, ruido del riser).
- Mezcla muy plana y caliente (el Build-up a −5,7 LUFS): la escucha del Drop 1 (criterio 5) decide si se afloja.

**Decisión del usuario (2026-12-14).** El usuario escuchó el Drop 1 y la transición del Build-up al Drop con `hardcore-2-loud` y dio por bueno el resultado («doy por bueno»): criterio 5 cumplido. El Build-up (−5,7 LUFS) más fuerte que el Drop 1 (−7,7) queda aceptado.

## 8. Resultado de la demostración (2026-12-14)

En una pestaña vacía de Reaper, con un script de una sola sesión MCP en `agent` (scratchpad):
1. `get_project_state`: `master` con id, `volumeDb` 0 y `fx` vacío, y no aparece en `tracks`. `apply_fx_chain` `limiter_loud` sobre `master.id` lo añade («VST: ReaLimit (Cockos)» en el estado) y `undo_last` deshace «Copilot: apply_fx_chain». `create_midi_clip` no recibe `trackId` (crea siempre una pista nueva): el paso del plan no aplica, y ninguna otra herramienta acepta un id de pista.
2. `list_mixes`: `hardcore-2-clean` (`master` null) y `hardcore-2-loud` (`limiter_loud`, umbral −8, techo −2,4).
3. `hardcore-2` a 190 BPM llena en `G#`: Kick Click 6, Kick Punch 6, Kick Tail 6, Bass 6, Hat 3, Snare 1, Riser 1, Lead 6 y Pad 5 items.
4. `apply_mix` `hardcore-2-loud`: 9 faders (−8, −9, −3, −13, −12, −16, −17, −9, −6), `missing` vacío, ReaLimit en el master (Threshold −8,00, Ceiling −2,40), `undoSteps` 1. La segunda llamada da `out_of_range` («the master already has FX») sin cambios.
5. Renders: Drop 1 −7,69 LUFS, pico −1,75 dB; Build-up −5,73 LUFS, −1,92 dB; Breakdown 1 −11,68 LUFS, −2,40 dB. Criterio 4 en `pass`.
6. `undo_last` deshace «Copilot: apply_mix»: master sin efectos y los 9 faders a 0 dB.

Validación: `pnpm check:full` en verde (Python 43/43), `pnpm test:reaper` 26/26 (T4), `reviewer` y `reviewer-security` aprobados con hallazgos bajos (anotados en `estado.md`).
