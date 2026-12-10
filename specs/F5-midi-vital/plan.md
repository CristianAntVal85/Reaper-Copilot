# F5-midi-vital: plan

Rama: `fase/F5-midi-vital`, desde `main` (con el spike `midi-vital` fusionado, pull request #11). Fecha: 2026-12-10.

## 1. Alcance

Primera ampliación de la fase 5 (sección 13 del documento maestro, fila «5. Ampliaciones», apartado «MIDI»). Se adelanta a la fase 4 (Live) por decisión del usuario. Origen: `specs/spikes/midi-vital.md`.

**Criterio de salida (nuevo, se añade a la fila de la fase 5):** desde Claude Code en modo `agent`, crear 4 compases MIDI a 120 BPM, aplicar un preset de Vital, renderizar y verificar con `start_task` sin audio de origen y `verify_task`: `duration` (±20 ms) y `tempo` (±1 BPM) en `pass`, y `analyze_audio` da la tonalidad de las notas.

**Entra:**
- Herramienta `create_midi_clip` (pista nueva con un item MIDI y sus notas).
- Items con `kind` (`audio` o `midi`); `slice_loop` y `time_stretch` rechazan los MIDI.
- Sintes en la lista blanca: Vital (VST2) y ReaSynth.
- Parámetros de preset por texto mostrado (`option`), para interruptores y listas.
- Tres presets de sinte: `vital_bass`, `vital_lead` y `reasynth_basic`.
- `start_task` con `source` opcional.
- Documento maestro y `CHANGELOG.md` al día.

**No entra:**
- Nivel 2 del spike: escribir el estado de Vital por `vst_chunk` (wavetables, modulaciones). **Decisión del usuario (2026-12-10):** solo presets por parámetros.
- Presets de fábrica de Vital.
- Cola de render (`RENDER_TAILFLAG`).
- Criterio de tonalidad (no es una métrica numérica: sección 9.2).
- Replay de tareas sin origen: `replay:export` las rechaza.
- Timebase en `get_project_state` (pendiente aparte).
- Patrones MIDI por género.
- Los pendientes bajos de `docs/estado.md`.

**Decisión del usuario (2026-12-10):** `source` opcional en `start_task`. Sin `source` no se admiten criterios `delta`.

## 2. Contexto para el implementador

**Entorno.** WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar: imports relativos con `.ts` y solo sintaxis borrable (sin `enum`, `namespace` ni propiedades de parámetro). Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo. **Dependencias nuevas: ninguna**; si crees que hace falta una, para y pregunta. Código, identificadores y commits en inglés; comentarios solo cuando el motivo no sea obvio.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores y `testing` solo dependen de `core`, y `core` solo importa `zod`.

**Reglas de la constitución que aplican:**
- Contrato primero en zod (3) y una prueba por contrato tocado (4).
- Herramientas definidas una sola vez en `libs/tools` (8).
- Conjunto cerrado de comandos hacia Reaper; ninguno ejecuta código arbitrario (11).
- Cada comando que cambia el proyecto va en un bloque de deshacer `Copilot: <acción>` (12).
- Las entradas son datos (14): el nombre de pista que llega del LLM se guarda tal cual, acotado, y nunca se interpreta.
- La verificación es código (17).

**Lo que hay hoy.**
- `libs/core/src/daw.ts`:
  - `DawItemSchema` = `{ id, trackId, positionSec, lengthSec, startOffsetSec, playRate, source }`, estricto.
  - `FxChainSchema`: `[{ plugin, params: [{ name, value: number }], config: [{ name, value: string }] }]`.
  - `PresetSchema`: `fx[].params` es `record(nombre → { knob } | { value: number })`; `knobs` lleva `{ description, unit, min, max, default }`. Un `knob` usado ha de estar definido, y uno definido ha de usarse.
  - `ALLOWED_FX_PLUGINS`: `JS: Waveshaping Distortion`, `ReaLimit (Cockos)`, `ReaEQ (Cockos)` y `ReaComp (Cockos)`.
  - `ALLOWED_FX_CONFIG`: solo ReaEQ, `BANDENABLEDn`.
- `libs/core/src/ports.ts`: `DawPort` con `getProjectState`, `setTempo`, `importAudio(path) → { track: TrackRef, item: DawItem }`, `sliceByBars`, `stretchToTempo`, `applyFxChain`, `render`, `getJob` y `undo`.
- `libs/core/src/errors.ts`: `COPILOT_ERROR_CODES`, lista cerrada.
- `libs/core/src/task.ts`:
  - `StartTaskInputSchema` con `source: z.string().min(1)` y la misma línea en `TaskSchema`.
  - `evaluateCriteria(criteria, render, source: AudioFeatures | null)` lanza un error si hay un `delta` sin origen.
- `libs/tools`:
  - `defineTool({ name, description, risk, inputSchema, outputSchema, handler })`.
  - `ALL_TOOLS` en `tools.ts`, con 14 herramientas. `createToolRegistry(tools, mode)`: en `mentor`, solo las de riesgo `read` (7).
  - `item-info.ts` (`ItemInfoSchema`, `createItemInfoMapper`) convierte `source` a una ruta relativa al workspace.
  - `presets.ts` (`loadPresets`) valida con `PresetSchema`, `ALLOWED_FX_PLUGINS` y `ALLOWED_FX_CONFIG`.
  - `apply-fx-chain.ts` traduce preset y `knobs` a `FxChain`.
  - `verify-task.ts` analiza el origen solo si hay algún criterio `delta`.
- `libs/adapters/reaper/src`:
  - `protocol.ts`: `BRIDGE_PROTOCOL_VERSION = 1`, `BRIDGE_METHODS`, `BRIDGE_ERROR_CODES` y la tabla bridge → dominio. `invalid_params`, `fx_not_found`, `fx_not_allowed` y `param_not_found` se traducen a `daw_error`.
  - `BridgeItemSchema` deriva de `DawItemSchema`.
  - `reaper-daw.ts`: `ReaperDaw implements DawPort`.
  - `fake-bridge.ts`: puente falso para las pruebas del adaptador.
  - `reaper-daw.reaper.test.ts`: pruebas reales (`pnpm test:reaper`).
- `libs/testing/src/fake-daw.ts`: `FakeDaw`.
- `reaper/bridge/bridge.lua`:
  - `FX_ALLOWED` y `FX_CONFIG_ALLOWED` repiten las listas de `core`.
  - `item_info` construye el item.
  - `import_audio` crea pista e item y fija `C_BEATATTACHMODE = 0`.
  - `apply_fx_chain` valida todo antes de tocar la pista y borra los FX añadidos si falla a medias.
  - `set_param_displayed` hace la bisección sobre `TrackFX_FormatParamValueNormalized` y `display_number` lee el primer número del texto.
  - `undoable(action, fn)`.
- `apps/mcp-server/src/replay-export.ts:162` resuelve `task.source` sin comprobar que exista.

**Medidas en Reaper 7.86 (spike y sondeo del 2026-12-10).**
- **MIDI.** `CreateNewMIDIItemInProj(track, 0, beats, true)` crea el item en negras (QN). Las notas se insertan con `MIDI_GetPPQPosFromProjQN(take, qn)` y `MIDI_InsertNote(take, false, false, ppqStart, ppqEnd, chan, pitch, vel, true)`; después, `MIDI_Sort(take)`. Al releer con `MIDI_CountEvts` y `MIDI_GetNote` salen idénticas. El item queda con `C_BEATATTACHMODE = -1` (el del proyecto, tiempos) y la fuente sin archivo (`GetMediaSourceFileName` = `""`). `TakeIsMIDI(take)` lo distingue.
- **Plugins.** `TrackFX_AddByName(track, "Vital (Vital Audio)")` carga la VST2: `VSTi: Vital (Vital Audio)`, 906 parámetros. `"ReaSynth (Cockos)"` carga `VSTi: ReaSynth (Cockos)`, 18 parámetros. Ninguno trae presets de host.
- **Valor mostrado de los parámetros de Vital** al normalizado 0 / 0,25 / 0,5 / 0,75 / 1:

  | Parámetro | Valores mostrados |
  |---|---|
  | `Filter 1 Switch`, `Distortion Switch` | `Off` / `Off` / `On` / `On` / `On`; cambia entre 0,49 y 0,51 |
  | `Filter 1 Cutoff` | -52 … 76 `semitones` (0 = Do4, 261,6 Hz; Hz = 261,63 · 2^(st/12)) |
  | `Filter 1 Resonance` | 0 … 100 % |
  | `Filter 1 Drive` | 0 … 20 dB |
  | `Filter 1 Model` | `Analog`, `Ladder`, `Diode`, `Formant`, `Phaser` |
  | `Envelope 1 Attack`, `Decay`, `Release` | 0 / 0,125 / 2,0 / 10,1 / 32 `secs` (curva no lineal) |
  | `Envelope 1 Sustain` | 0 … 1 |
  | `Oscillator 1 Unison Voices` | `1v` … `16v` |
  | `Oscillator 1 Unison Detune` | 0 … 100 % (curva cuadrática) |
  | `Oscillator 1 Level` | 0 … 1 (curva cuadrática) |
  | `Oscillator 1 Transpose` | -48 … 48 |
  | `Volume` | -80 … 6,02 dB |
  | `Distortion Drive` | -30 … 30 dB |
  | `Oscillator 1 Destination` | `FILTER 1`, `DIRECT OUT`, `DELAY`, … (por defecto `FILTER 1`) |

  Por defecto: oscilador 1 encendido (sierra), filtro 1 apagado, `Envelope 1 Release` 0,09 s y `Volume` -6,02 dB.
- **ReaSynth:** `Attack` (3.0), `Release` (8), `Square mix`, `Saw mix` y `Triangle mix` (0 a 1), `Volume` (-6.00) y `Decay` (1000), entre otros.
- **Render y análisis.** El render de un item MIDI por la selección de tiempo funciona como con audio. Con 4 compases a 120 BPM sale `durationSec` 8,0, `tempo.bpm` 120 y la tonalidad correcta. La release del sinte más allá del final del item se corta, porque `RENDER_TAILFLAG` es 0.

**Contratos que fija este plan** (en zod, en `libs/core`):

```ts
// daw.ts
DawItemSchema: + kind: z.enum(["audio", "midi"])
MidiNoteSchema = z.strictObject({
  beat: finite.min(0),                       // start, in quarter notes from the item start
  length: finite.positive(),                 // quarter notes
  pitch: z.number().int().min(0).max(127),
  velocity: z.number().int().min(1).max(127).default(100),
});
MidiClipSpecSchema = z.strictObject({
  name: z.string().min(1).max(64).regex(/^[^\p{Cc}]*$/u).optional(),  // track name, data only
  bars: z.number().int().min(1).max(64),
  beatsPerBar: z.number().int().min(1).max(12).default(4),
  notes: z.array(MidiNoteSchema).min(1).max(512),
}).superRefine(/* every note ends at or before bars * beatsPerBar */);
FxChainSchema params: z.union([{ name, value: number }, { name, option: string(1..64) }])
PresetParamSchema: + z.strictObject({ option: z.string().min(1).max(64) })   // fixed, never a knob
ALLOWED_FX_PLUGINS: + "Vital (Vital Audio)", + "ReaSynth (Cockos)"
// ports.ts
DawPort.createMidiClip(spec: MidiClipSpec): Promise<{ track: TrackRef; item: DawItem }>
// errors.ts
COPILOT_ERROR_CODES: + "item_not_audio"     // slice/stretch on a MIDI item
// task.ts
StartTaskInputSchema.source: z.string().min(1).optional()
TaskSchema.source: z.string().min(1).nullable()   // stored null when absent
// superRefine: a delta criterion without source is rejected
```

Herramienta `create_midi_clip` (riesgo `write`). Entrada: `MidiClipSpecSchema`. Salida: `{ track: TrackRef, item: ItemInfo }`. Crea una pista nueva al final, con el nombre dado o `MIDI`, y un item MIDI en la posición 0 de `bars × beatsPerBar` negras. El item sigue al tempo del proyecto (timebase de tiempos), al revés que el audio importado. La descripción para el LLM debe decir:
- que las notas van en negras desde el inicio del item;
- que `pitch` 60 es Do4;
- que después hay que aplicar un preset de sinte (`list_presets`) antes de cualquier preset de FX;
- que la release se corta al final del item;
- que se deshace con `undo_last`.

**Protocolo del puente v2.** `BRIDGE_PROTOCOL_VERSION` pasa a 2 porque cambian el item y los parámetros. El adaptador ya rechaza otra versión al hacer `ping`.
- Método nuevo `create_midi_clip { name, beats, notes: [{ beat, length, pitch, velocity }] }`. El puente:
  - revalida tipos, rangos y el tope de 512 notas;
  - crea pista e item en el bloque `Copilot: create_midi_clip`;
  - inserta las notas, ordena y comprueba que `MIDI_CountEvts` devuelve el número enviado (si no, borra la pista y devuelve `internal`);
  - responde `{ track, item }`.
- `item_info` añade `kind` según `TakeIsMIDI`.
- `slice` y `stretch` sobre un item MIDI dan el error nuevo `item_not_audio`, que el adaptador traduce al código de dominio del mismo nombre.
- `apply_fx_chain` acepta `{ name, option }`. Recorre el normalizado de 0 a 1 en 1024 pasos con `TrackFX_FormatParamValueNormalized`, fija el primer valor cuyo texto coincide exactamente y relee el texto. Si ninguno coincide, `out_of_range`. Todo se valida antes de tocar la pista, como hoy.
- `FX_ALLOWED` añade los dos sintes.

**Presets nuevos** (`reaper/presets/`, valores en unidades mostradas; los rangos de los `knobs`, más estrechos que los del plugin):
- `vital_bass`, bajo de sierra filtrado:
  - fijos: `Filter 1 Switch` `option: "On"` y `Oscillator 1 Unison Voices` `value: 1`;
  - knob `cutoff` → `Filter 1 Cutoff`: semitones, -24..36, por defecto 0;
  - knob `resonance` → `Filter 1 Resonance`: %, 0..80, por defecto 20;
  - knob `release` → `Envelope 1 Release`: s, 0,01..1, por defecto 0,1.
- `vital_lead`, supersierra:
  - fijo: `Filter 1 Switch` `option: "On"`;
  - knob `voices` → `Oscillator 1 Unison Voices`: voces, 1..16, por defecto 7;
  - knob `detune` → `Oscillator 1 Unison Detune`: %, 0..100, por defecto 30;
  - knob `cutoff` → `Filter 1 Cutoff`: semitones, 0..60, por defecto 36;
  - knob `attack` → `Envelope 1 Attack`: s, 0..1, por defecto 0,01;
  - knob `release` → `Envelope 1 Release`: s, 0,01..2, por defecto 0,3.
- `reasynth_basic`, alternativa sin Vital:
  - knob `saw` → `Saw mix`: 0..1, por defecto 0,5.

  Cada `description` dice que es un sinte, que va primero en una pista MIDI, y qué banda o rasgo cambia cada knob.

## 3. Qué cambia, por carpeta

- `libs/core`:
  - `daw.ts`: `kind`, `MidiNoteSchema`, `MidiClipSpecSchema`, `option` en `FxChain` y en `PresetParam`, y la lista blanca.
  - `ports.ts`: `createMidiClip`.
  - `errors.ts`: `item_not_audio`.
  - `task.ts`: `source` opcional o nulo, con la regla de `delta`.
  - Pruebas de cada esquema.
- `libs/tools`:
  - `create-midi-clip.ts` (nueva) y su prueba;
  - `tools.ts` (15 herramientas; 7 en `mentor`);
  - `item-info.ts` (`kind`);
  - `apply-fx-chain.ts` y `presets.ts` (`option`);
  - `start-task.ts` y `verify-task.ts` (sin `source`).
- `libs/testing`: `FakeDaw` con `createMidiClip`, `kind` e `item_not_audio`; `storage-behaviour.ts` con una tarea sin `source`. Está duplicado en `libs/adapters/storage-sqlite`: cambia los dos.
- `libs/adapters/reaper`: `protocol.ts` (v2, método y error nuevos), `reaper-daw.ts`, `fake-bridge.ts` y pruebas, incluida `reaper-daw.reaper.test.ts`.
- `reaper/bridge/bridge.lua`: los cambios del protocolo v2.
- `reaper/presets/`: los tres presets.
- `apps/mcp-server`: `replay-export.ts` rechaza la tarea sin `source` (mensaje claro, código de salida 1), con su prueba; los recuentos de herramientas en las pruebas del servidor.
- Documentos (detalle en T7):
  - `docs/reaper-copilot.md`, secciones 5.2, 6.4, 7, 8.1, 8.2, 9.2 y 13;
  - `docs/CHANGELOG.md`, `docs/estado.md` y `CLAUDE.md` (si cita el número de herramientas).

## 4. Decisiones y riesgos

**Decisiones** (alternativa descartada entre paréntesis):
1. **Una herramienta, `create_midi_clip`, que crea pista e item a la vez** (descartado: `add_midi_track` + `insert_notes`). Es el mismo patrón que `import_audio`, con un solo bloque de deshacer. Para cambiar notas: `undo_last` y crearlo otra vez.
2. **Notas en negras, no en segundos ni en ticks.** Son independientes del tempo, el LLM razona en tiempos y Reaper las convierte con `MIDI_GetPPQPosFromProjQN`.
3. **El item MIDI sigue al tempo** (descartado: timebase de tiempo, como el audio). Una nota en el tiempo 3 debe seguir en el tiempo 3 tras `set_tempo`.
4. **El sonido se elige con presets de `apply_fx_chain`** (descartado: una herramienta `set_synth`). Se reutilizan la lista blanca, los `knobs` y la bisección por valor mostrado.
5. **`option` para textos mostrados, siempre fijo y nunca knob** (descartados: valores normalizados en el preset, que romperían la regla de unidades mostradas, y knobs de texto). Basta para los interruptores y deja los knobs numéricos.
6. **Vital por nombre sin prefijo, `Vital (Vital Audio)`,** como los demás plugins (descartado: forzar `VST2:`). En esta máquina carga la VST2; T6 lo comprueba en Reaper.
7. **ReaSynth en la lista blanca y con preset** (descartado: solo Vital). Viene con Reaper, así que `test:reaper` y quien no tenga Vital pueden probar el flujo MIDI.
8. **Vital es el primer plugin de terceros.** La sección 5.2 lo dejaba fuera del MVP: se anota como excepción en el documento maestro y en `CHANGELOG.md`.
9. **`kind` en el item y `item_not_audio`** (descartado: dejar que `slice` y `stretch` actúen sobre MIDI). Cortar por desplazamiento de toma o cambiar la tasa de un item MIDI no tiene sentido para el LLM.
10. **Protocolo del puente v2:** con un puente antiguo cargado, el error sale en el `ping` y no a mitad de una operación.

**Riesgos:**
- La bisección sobre curvas no lineales (envolventes, `Unison Detune`) y la cuantización del texto (`1v`) pueden dejar el valor algo lejos del pedido. Se devuelve el texto final y T6 lo mide.
- El recorrido de 1024 pasos de `option` cuesta 1024 llamadas de formato en Lua; T6 mide cuánto tarda.
- Vital no está en el CI. Las pruebas unitarias usan fakes, y en `test:reaper` las pruebas de Vital se saltan si `fx_not_found`.
- Un preset de sinte aplicado después de otros FX queda detrás de ellos y no suena bien. Solo lo avisa la descripción; no se bloquea.
- Licencias: Vital se usa como plugin instalado, no es una dependencia del repositorio. Un render con Vital es audio propio (constitución 16).
- En Live (fase 4), Vital tendría que instalarse en Linux sin pantalla: no está probado.

## 5. Tareas

- [x] **T1. `source` opcional en las tareas.** `StartTaskInputSchema` y `TaskSchema` en `core` (con la regla de `delta`), `start_task`, `verify_task`, `storage-behaviour.ts` (las dos copias) y `replay-export.ts` (rechazo claro).
  - Hecho cuando: hay pruebas en verde de que (a) una tarea sin `source` y con `target { bpm, bars }` se guarda con `source: null` y `verify_task` la evalúa sin analizar ningún origen; (b) un `delta` sin `source` da error de entrada; (c) `replay:export` de una tarea sin `source` falla con un mensaje claro; (d) las tareas con `source` siguen igual. `pnpm check` en verde.
- [x] **T2. `kind` en los items e `item_not_audio`.** `DawItemSchema`, `COPILOT_ERROR_CODES`, `item-info.ts`, `FakeDaw` y adaptador (traducción del error). En el puente: `item_info` con `kind`, rechazo en `slice` y `stretch`, y `BRIDGE_PROTOCOL_VERSION` 2 en los dos lados.
  - Hecho cuando: `get_project_state`, `import_audio`, `slice_loop` y `time_stretch` devuelven `kind` en sus pruebas; `slice_loop` sobre un item MIDI del `FakeDaw` y del puente falso da `item_not_audio`; la prueba del adaptador exige el protocolo 2. `pnpm check` en verde.
- [ ] **T3. `create_midi_clip` de punta a punta con fakes.** `MidiNoteSchema`, `MidiClipSpecSchema` y `DawPort.createMidiClip` en `core`; `FakeDaw`; método del adaptador y del puente falso; método `create_midi_clip` en `bridge.lua`; herramienta en `libs/tools` y en `ALL_TOOLS`.
  - Hecho cuando: hay pruebas de esquema (nota que acaba después del item, 513 notas, `pitch` 128, nombre con carácter de control: rechazados; `velocity` por defecto 100), de la herramienta (devuelve `kind: "midi"` y `source: null`) y del adaptador (envía `beats = bars × beatsPerBar`). El registro da 15 herramientas en `agent` y 7 en `mentor`. `pnpm check` en verde.
- [ ] **T4. Parámetros `option` y sintes en la lista blanca.** `option` en `PresetParamSchema` y `FxChainSchema`; `loadPresets` y `apply-fx-chain.ts` lo pasan; recorrido de 1024 pasos en `bridge.lua`; `ALLOWED_FX_PLUGINS` y `FX_ALLOWED` con los dos sintes. Prueba de paridad que lee `bridge.lua` y compara `FX_ALLOWED` con `ALLOWED_FX_PLUGINS` (cierra un pendiente de F2a).
  - Hecho cuando: hay pruebas en verde de que un preset con `{ option: "On" }` llega al `FxChain` como `{ name, option }`; un `knob` apuntando a `option` es imposible por esquema; la prueba de paridad falla si se borra un plugin de un solo lado. `pnpm check` en verde.
- [ ] **T5. Presets `vital_bass`, `vital_lead` y `reasynth_basic`.** Los tres JSON de la sección 2.
  - Hecho cuando: `loadPresets` los carga en la prueba de presets y `list_presets` los devuelve con sus `knobs`; `pnpm mcp:call list_presets '{}'` los muestra. `pnpm check` en verde.
- [ ] **T6. Pruebas con Reaper real** (`reaper-daw.reaper.test.ts`, limpiando con `try/finally`):
  - (a) `createMidiClip` de 4 compases a 120 BPM con ReaSynth y `reasynth_basic`, y render de 8,0 s ±20 ms;
  - (b) `vital_bass` con `cutoff` 12: el texto releído es `12 semitones` y `Filter 1 Switch` es `On`; se salta si Vital no carga;
  - (c) `sliceByBars` sobre el item MIDI da `item_not_audio`;
  - (d) se mide el tiempo de `apply_fx_chain` con `option`.
  - Hecho cuando: `pnpm reaper:bridge` y después `pnpm test:reaper` en verde en local, con Reaper abierto. El tiempo medido se anota en el commit.
- [ ] **T7. Documentos.**
  - `docs/reaper-copilot.md`:
    - 5.2: Vital, excepción a «plugins de terceros»;
    - 6.4: `createMidiClip`;
    - 7: `create_midi_clip`, recuento 15/7, presets de sinte y `option`;
    - 8.1: `item_not_audio`;
    - 8.2: lista blanca, protocolo v2, operación MIDI y `option`, citando el spike `midi-vital`;
    - 9.2: `source` opcional;
    - 13: criterio de salida de MIDI.
  - Versión nueva del documento y entrada en `docs/CHANGELOG.md`.
  - `CLAUDE.md`, si cita recuentos.
  - Hecho cuando: ningún texto del documento contradice el código (revisión con `grep` de «14 herramientas», `source` y `ALLOWED_FX_PLUGINS`). `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto, `pnpm reaper:bridge` y el servidor registrado en `agent`, se pide a Claude Code: «Haz un bajo de 4 compases a 120 BPM en La menor con Vital y verifícalo».
1. `start_task` sin `source`, con `target { bpm: 120, bars: 4 }`: devuelve los criterios derivados `duration` y `tempo`.
2. `set_tempo` 120 y `create_midi_clip` con las notas (por ejemplo, La2, Do3 y Mi3 en corcheas).
3. `apply_fx_chain` con `vital_bass` y `cutoff` a 12: los textos releídos muestran el filtro encendido.
4. `render_selection` y `get_job_status`, hasta `done`.
5. `verify_task`: `duration` 8,0 s (±20 ms) y `tempo` 120 (±1) en `pass`.
6. `analyze_audio` del render: `key` La menor.
7. `undo_last` repetido, hasta dejar el proyecto como estaba.

Después, `pnpm check:full` y `pnpm test:reaper` en verde. Revisión con `reviewer` y `reviewer-security` (el diff toca `reaper/bridge/` y `libs/adapters/reaper/`).
