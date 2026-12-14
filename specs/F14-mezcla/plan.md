# F14-mezcla: plan

Rama: `fase/F14-mezcla`, desde `main` (afinado del bombo y el bajo fusionado en el pull request #22). Fecha: 2026-12-14.

## 1. Alcance

Primer paso de **mezcla**: niveles de pista (faders). Hoy la suma de las 9 partes de `hardcore-2` satura en el Drop 1 (pico 0 dB, −3,4 LUFS) y el copiloto no puede mover un fader. **Cambio de alcance:** la sección 5.2 del documento maestro deja «mezcla y master completos» fuera del MVP; esta fase añade una excepción acotada a niveles de pista (decisión del usuario, 2026-12-14). Siguen fuera paneo, envíos, buses, EQ o compresión de mezcla, automatización y el master (limitador final).

Decisiones del usuario: **faders más una receta de mezcla como datos**, con un objetivo de **margen limpio** (pico ≤ −1 dB; el drop queda en unos −11 LUFS, ver decisión 6).

**Criterio de salida (nuevo, se añade a la fila de la fase 5).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. `set_track_volume` sobre una pista pone su fader al valor pedido: `get_project_state` da su `volumeDb` (±0,1 dB) y `undo_last` lo devuelve al anterior.
2. `list_mixes` devuelve la receta `hardcore-2-clean`.
3. Con `hardcore-2` a 190 BPM llena en `G#` con las 9 partes (bombo en 3 capas, bajo, hi-hat, caja, riser, lead y pad), `apply_mix` `hardcore-2-clean` pone los 9 faders en un solo paso de deshacer y no da pistas sin encontrar.
4. Render de los items del Drop 1, del Build-up y del Breakdown 1 (la mezcla maestra en cada tramo): `peakDb` ≤ −1 en los tres; el Drop 1 entre −12 y −10 LUFS (antes −9..−7: cambio de alcance aprobado por el usuario el 2026-12-14, ver sección 4).
5. El usuario escucha la canción y da por bueno el equilibrio (si no, se cambian los niveles de la receta: son datos).
6. Un `undo_last` devuelve los 9 faders a 0 dB.

**Entra:**
- Contrato: `volumeDb` de cada pista en `ProjectState`; `DawPort.setTrackVolumes`; esquema `MixSchema`.
- Puente (protocolo v6): método `set_track_volumes` (varias pistas en un bloque de deshacer) y `volumeDb` en `get_project_state`.
- Herramientas: `set_track_volume` (`agent`), `apply_mix` (`agent`) y `list_mixes` (`mentor` y `agent`).
- Recetas en `reaper/mixes/` (`COPILOT_MIXES` cambia la carpeta), con `hardcore-2-clean` medida.
- Documento maestro (5.2, 7, 8 y 13; v2.22), `CHANGELOG.md`, `estado.md` y `CLAUDE.md` (variable nueva).

**No entra:**
- Fader del master, paneo, mute o solo, envíos, buses, efectos de mezcla, automatización, limitador final o loudness de master.
- Recetas para `hardcore-1` (se añaden como datos después).
- Ajuste automático de niveles hasta un objetivo: la receta se fija midiendo (T6) y el copiloto la aplica.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable. Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés. Comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows. `pnpm reaper:bridge` recarga el puente (necesario tras cambiar `bridge.lua`). `pnpm test:reaper` exige un proyecto vacío.
- Las herramientas MCP de una sesión de Claude Code cargan datos al arrancar: medidas y demostración, con un script de una sola sesión MCP que arranca su propio servidor (modelo: `specs/F12-lead/plan.md`, sección 7).

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; los adaptadores solo dependen de `core`; `core` solo importa `zod`.

**Constitución que aplica:** contrato primero (3), una prueba por contrato (4), validación en la frontera y en el puente (las entradas son datos, 14), la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/daw.ts:154`: `ProjectStateSchema` con `tracks: [{ id, name, fx, items }]`. `libs/core/src/ports.ts:56`: `DawPort` (`setTempo`, `applyFxChain`, `createRegions`, `undo`…).
- `reaper/bridge/bridge.lua`: `PROTOCOL = 5`; `methods.set_tempo` valida tipo y rango con `fail("invalid_params" | "out_of_range", …)` y cambia dentro de `undoable("set_tempo", fn)` (un bloque de deshacer «Copilot: …»); `find_track(id)` busca por GUID y da `track_not_found`; `get_project_state` arma `tracks[#tracks + 1] = { id, name, fx, items }` (línea ~275).
- `libs/adapters/reaper/src/protocol.ts`: `BRIDGE_PROTOCOL_VERSION = 5` y `BRIDGE_METHODS`; `reaper-daw.ts` llama con `this.call(method, params, ResultSchema)`.
- `libs/tools/src/set-tempo.ts` es el modelo de herramienta (`defineTool`, `risk: "write"`, sin `daw` → `daw_unavailable`). `libs/tools/src/tools.ts`: `ALL_TOOLS` (hoy 20 en `agent` y 10 en `mentor`). Los cargadores de datos (`loadStructures`, `loadPatterns`) y `apps/mcp-server/src/config.ts` (`COPILOT_STRUCTURES`…) son el modelo para `COPILOT_MIXES`.
- `libs/testing/src/fake-daw.ts`: el doble de `DawPort`; hay que darle `setTrackVolumes` y `volumeDb`.
- `undo_last` deshace el último bloque «Copilot: …».

**Contratos nuevos.**

```ts
// libs/core/src/daw.ts
export const TRACK_VOLUME_DB_MIN = -60;
export const TRACK_VOLUME_DB_MAX = 6;
export const TRACK_VOLUMES_MAX = 64;
// ProjectState: cada pista gana volumeDb: number (fader en dB; −150 si está a −inf).
export const TrackVolumeSpecSchema = z.strictObject({
  trackId: TrackIdSchema,
  volumeDb: finite.min(TRACK_VOLUME_DB_MIN).max(TRACK_VOLUME_DB_MAX),
});
// DawPort.setTrackVolumes(specs: TrackVolumeSpec[] /* 1..64, sin trackId repetido */):
//   Promise<{ tracks: { id, name, volumeDb }[] }>   // releído de Reaper tras escribir

// libs/core/src/mix.ts
export const MixSchema = z.strictObject({
  id, description,              // como las estructuras: id = nombre del archivo
  structure: z.string(),        // informativo: la estructura para la que se pensó
  levels: z.record(trackName, finite.min(-60).max(6)).refine(1..64 entradas),
});
```

**Herramientas.**
- `set_track_volume` `{ trackId, volumeDb }` → `{ track: { id, name, volumeDb } }`. Un paso de deshacer «Copilot: set_track_volumes».
- `list_mixes` `{}` → `{ mixes: [{ id, description, structure, levels }] }`.
- `apply_mix` `{ mix }` → `{ mix, tracks: [{ id, name, volumeDb }], missing: string[], undoSteps: 1 }`. Empareja por nombre de pista (sin distinguir mayúsculas ni espacios alrededor, como `track_exists`); aplica las que existen en una sola llamada a `setTrackVolumes`; `missing` lista los nombres de la receta sin pista; si no coincide ninguna, `out_of_range` y no cambia nada; un id desconocido, `out_of_range`. Si dos pistas tienen el mismo nombre, se ajustan las dos.

**Puente (`set_track_volumes`).** Valida en Lua: `tracks` es una lista de 1 a 64, cada `trackId` existe (`find_track`), sin repetidos, `volumeDb` número finito en [−60, 6] (`out_of_range` si no); valida todo antes de escribir; escribe `D_VOL = 10^(dB/20)` en un `undoable("set_track_volumes", …)`; relee `D_VOL` y devuelve dB. `get_project_state` añade `volumeDb` (de `D_VOL`; −150 si es 0).

## 3. Qué cambia, por carpeta

- `libs/core`: `daw.ts` (`volumeDb`, `TrackVolumeSpec`), `ports.ts` (`setTrackVolumes`), `mix.ts` nuevo y pruebas.
- `libs/adapters/reaper`: protocolo v6, `setTrackVolumes`, esquemas de respuesta, pruebas (y `reaper-daw.reaper.test.ts`).
- `reaper/bridge/bridge.lua`: `set_track_volumes`, `volumeDb`, `PROTOCOL = 6`.
- `libs/testing`: `FakeDaw`.
- `libs/tools`: `set-track-volume.ts`, `apply-mix.ts`, `list-mixes.ts`, cargador de recetas, `tools.ts` y pruebas.
- `apps/mcp-server`: `config.ts` (`COPILOT_MIXES`), arranque y pruebas del servidor (recuentos de herramientas).
- `reaper/mixes/hardcore-2-clean.json`.
- `docs/reaper-copilot.md` (v2.22), `docs/CHANGELOG.md`, `docs/estado.md`, `CLAUDE.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Faders más receta como datos** (decisión del usuario; descartado: bajar el `Volume` de los presets, que mezcla dentro del sonido, o añadir ya un limitador de master).
2. **Margen limpio** (decisión del usuario; descartado: −5 a −6 LUFS con limitador).
3. **Un método de puente para varias pistas** (descartado: uno por pista). `apply_mix` queda en un solo paso de deshacer y una sola ida y vuelta.
4. **Emparejar por nombre de pista** (descartado: por arreglo). Los nombres los fijan los arreglos y el usuario los ve; una pista renombrada a mano queda en `missing`.
5. **Rango −60..+6 dB** (descartado: permitir −inf). El silencio es mute, que queda fuera.
6. **Drop a unos −11 LUFS** (decisión del usuario tras T6; descartado: limitador de master en esta fase, o dejar que el pico toque 0 dB). Las tres capas del bombo golpean a la vez y sus picos se suman: con el pico ≤ −1 dB y sin limitador, el drop no pasa de unos −11 LUFS. La sonoridad final la dará un limitador de master en otra fase.

**Riesgos:**
- **Saturación dentro de las pistas.** El fader va después de los efectos: si un Vital ya recorta en su salida, bajar el fader baja el nivel pero no quita esa distorsión. T6 lo comprueba escuchando; si pasa, se anota y va a otra fase.
- **Seguridad del puente.** Entrada nueva desde el LLM hasta Reaper: validación completa en zod y en Lua, tope de 64, sin repetidos. Revisa `reviewer-security`.
- **Escribir el valor que ya tenía (hallado en Reaper real en T4).** Reaper no crea punto de deshacer si el fader no cambia, así que `undoSteps: 1` podía ser falso y un `undo_last` posterior deshacía otra cosa. Arreglo: `TrackVolumesResult.changed`; el puente solo abre bloque si algún fader cambia y las herramientas devuelven `undoSteps` 0 o 1.
- **Gusto.** Los niveles se fijan midiendo y escuchando; cambiarlos es cambiar datos.

## 5. Tareas

- [x] **T1. Contratos.**
  - `volumeDb` en `ProjectState`, `TrackVolumeSpecSchema`, `DawPort.setTrackVolumes`, `MixSchema` y sus pruebas (rango, repetidos, tope de 64, receta vacía o con nivel fuera de rango).
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Puente y adaptador.**
  - Protocolo v6, `set_track_volumes` y `volumeDb` en `bridge.lua`; `setTrackVolumes` en `reaper-daw.ts`; `FakeDaw` con `setTrackVolumes` y `volumeDb` (0 por defecto). Pruebas del adaptador con respuestas simuladas, incluidas las de error.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Herramientas.**
  - `set_track_volume`, `list_mixes`, `apply_mix`, el cargador de `reaper/mixes/` y `COPILOT_MIXES`; recuentos de herramientas (23 en `agent`, 11 en `mentor`). Pruebas con `FakeDaw`: fader puesto, `missing`, ninguna coincidencia → `out_of_range` sin cambios, dos pistas con el mismo nombre, mayúsculas y espacios.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Pruebas con Reaper real.**
  - En `reaper-daw.reaper.test.ts`: dos pistas, `setTrackVolumes` a −6 y −12, `getProjectState` los relee (±0,1 dB), `undo` los devuelve a 0; `out_of_range` y `track_not_found` no cambian nada.
  - Hecho cuando: `pnpm test:reaper` en verde con el puente recargado.
- [x] **T5. Receta provisional.**
  - `reaper/mixes/hardcore-2-clean.json` con las 9 pistas (provisional, sin medir, y lo dice) y la prueba de carga.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_mixes '{}'` la devuelve.
- [x] **T6. Receta medida** (Reaper real).
  - Llenar `hardcore-2` con las 9 partes en `G#` a 190 BPM, aplicar la receta, renderizar Drop 1, Build-up y Breakdown 1 y ajustar los niveles hasta cumplir el criterio 4; el usuario escucha y da por bueno el equilibrio.
  - Hecho cuando: criterio 4 con la receta, descripción con lo medido y `pnpm check` en verde.
- [x] **T7. Documentos.**
  - Documento maestro v2.22: 5.2 (excepción: niveles de pista), 7 (herramientas y recetas), 8 (protocolo v6 y `set_track_volumes`) y 13 (criterio de F14); `CHANGELOG.md`, `estado.md` (≤ 30 líneas) y `CLAUDE.md` (`COPILOT_MIXES`).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y `pnpm reaper:bridge`, en una sola sesión MCP en `agent`:
1. `list_mixes`: `hardcore-2-clean`.
2. Una pista de prueba: `set_track_volume` −6, `get_project_state`, `undo_last`.
3. `set_tempo` 190, `create_song_structure` `hardcore-2` y las 9 partes en `G#`.
4. `apply_mix` `hardcore-2-clean`: 9 pistas, `missing` vacío.
5. Render de Drop 1, Build-up y Breakdown 1, `analyze_audio` (`peakDb` e `integratedLufs`).
6. El usuario escucha; después, un `undo_last` y los faders vuelven a 0 dB (se rehace con `apply_mix` si quiere conservarla).

Después: `pnpm check:full`, `pnpm test:reaper`, `reviewer` y **`reviewer-security`** (el diff toca `reaper/bridge/` y `libs/adapters/reaper/`).

## 7. Resultado de la demostración (2026-12-14)

En una pestaña vacía de Reaper, con un script de una sola sesión MCP en `agent` (scratchpad):
1. `list_mixes` devuelve `hardcore-2-clean` (`hardcore-2`, 9 niveles).
2. Pista de prueba: `set_track_volume` −6 da `undoSteps` 1 y `get_project_state` relee −6,0; `undo_last` deshace «Copilot: set_track_volumes» y el fader vuelve a 0.
3. `hardcore-2` a 190 BPM llena en `G#` con las 9 partes; `apply_mix` pone los 9 faders (Kick Click −14, Kick Punch −15, Kick Tail −9, Bass −13, Hat −12, Snare −16, Riser −17, Lead −9, Pad −6), `missing` vacío, `undoSteps` 1.
4. Mezcla maestra: Drop 1 −11,9 LUFS y pico −2,38 dB; Build-up −11,2 LUFS y −1,28 dB; Breakdown 1 −17,3 LUFS y −6,54 dB. Criterio 4 en `pass`. (Las cifras de la receta y del CHANGELOG, pico de −1,8 a −2,1 dB en el drop y de −1,7 a −2,1 en el Build-up, son de tres renders de medida con la misma receta; estas, del render de la demostración: el ruido mueve el pico unos 0,6 dB.)
5. El usuario escuchó la mezcla (con la primera versión de la receta) y dio por bueno el equilibrio.
6. Un `undo_last` devuelve los 9 faders a 0 dB; se vuelve a aplicar la receta para escuchar.

**Hallazgos durante la fase.**
- Reaper no crea punto de deshacer si un fader recibe el valor que ya tenía: arreglado (`changed` y `undoSteps` 0 o 1, commit 60bd688).
- La primera receta medida (Kick Tail −8, Bass −12, Snare −14, Riser −15) llegó a −0,44 dB en el Build-up en la primera demostración: el ruido del riser, la caja y el hi-hat mueve el pico unos 0,6 dB entre renders. Se bajó la receta y se midió tres veces.
- `pnpm check` no detectó una descripción de receta de más de 500 caracteres ni una prueba que fijaba los niveles provisionales: la caché de Nx no cuenta los JSON de `reaper/` como entrada de las pruebas (`--skip-nx-cache` lo destapa).
