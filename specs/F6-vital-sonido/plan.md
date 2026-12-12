# F6-vital-sonido: plan

Rama: `fase/F6-vital-sonido`, desde `fase/F5-midi-vital` (pull request #12 abierto). Cuando se fusione #12, se rebasa sobre `main`. Fecha: 2026-12-12.

## 1. Alcance

Segunda ampliación MIDI de la fase 5 (sección 13 del documento maestro, fila «5. Ampliaciones», apartado «MIDI»). Es el «nivel 2» del spike `midi-vital` (`specs/spikes/midi-vital.md`, decisión 4), que F5 dejó fuera. El usuario cambia esa decisión el 2026-12-12: los presets por parámetros solo dan variaciones de «sierra filtrada».

**Criterio de salida (nuevo, se añade a la fila de la fase 5):** desde Claude Code en modo `agent`:
1. Crear 4 compases MIDI a 120 BPM y aplicar `vital_pluck` con la modulación del filtro baja.
2. Renderizar. Ese render es el `source` de una tarea con un criterio `delta` de `bands.highMid` ≥ +3 dB.
3. Deshacer, aplicar `vital_pluck` con la modulación alta, renderizar y obtener `pass` en `verify_task` (`duration`, `tempo` y el `delta`).
4. `vital_sub` con la wavetable seno da `bands.high` al menos 30 dB por debajo de `bands.bass`.

**Entra:**
- Estado de Vital en los presets (`state`), siempre fijo en el JSON del preset; el LLM no lo elige (decisión del usuario):
  - conexiones de modulación (`modulations`), con fuentes y destinos de listas cerradas;
  - wavetables básicas generadas por el puente (`wavetables`): `sine`, `triangle`, `square`, `saw` y `basic_shapes` (las cuatro en una tabla que se recorre con `wave frame`).
- El puente escribe el estado por `vst_chunk`: lo lee, lo modifica, lo escribe y lo relee para comprobarlo.
- Topes de tamaño en `FxChain` y en el puente. Cierra el hallazgo medio de seguridad de F5.
- Script `pnpm presets:measure`: renderiza un clip fijo con un preset y sus knobs, y mide bandas, sonoridad y factor de cresta.
- Presets nuevos: `vital_pluck`, `vital_pad`, `vital_reese`, `vital_sub`, `vital_wobble` y `vital_hard_lead`. Se revisan `vital_bass`, `vital_lead` y `reasynth_basic` (nivel y descripciones medidas).
- Documento maestro (5.2, 7, 8.2 y 13) y `CHANGELOG.md`.

**No entra:**
- Conexiones o wavetables elegidas por el LLM, que siguen siendo datos del preset (decisión del usuario, 2026-12-12).
- Wavetables arbitrarias, importadas de archivos o de presets de fábrica.
- Cola de render (`RENDER_TAILFLAG`), por decisión del usuario del 2026-12-12. Los presets con reverb o release larga lo avisan.
- Muestras del oscilador de muestras (se queda el ruido blanco del estado inicial).
- Criterios de evolución en el tiempo (movimiento del LFO): las bandas son medias del archivo.
- Los demás pendientes bajos de F5 (`pcall` en `create_midi_clip`, controles C1 y bidi en el nombre, prueba del protocolo antiguo).

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar.
- Imports relativos con `.ts` y solo sintaxis borrable (sin `enum`, `namespace` ni propiedades de parámetro).
- Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.** Si crees que hace falta una, para y pregunta.
- Código, identificadores y commits en inglés; comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows y Vital 1.6.4 VST2. `pnpm reaper:bridge` recarga el puente; `pnpm test:reaper` necesita Reaper abierto.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores y `testing` solo dependen de `core`, y `core` solo importa `zod`.

**Constitución que aplica:**
- Contrato primero en zod (3) y una prueba por contrato tocado (4).
- Conjunto cerrado de comandos hacia Reaper (11): el puente no acepta estado arbitrario, solo nombres de listas cerradas.
- Cada cambio en un bloque `Copilot: <acción>` (12).
- Las entradas son datos (14).
- La verificación es código (17): las descripciones de los presets solo citan efectos medidos.

**Lo que hay hoy** (tras F5):
- `libs/core/src/daw.ts`:
  - `optionText = z.string().min(1).max(64)`.
  - `FxChainSchema = z.array(z.strictObject({ plugin, params: z.array(union({ name, value }, { name, option })), config: z.array({ name, value: string }).default([]) }))`, sin topes de longitud.
  - `AppliedFxChainSchema = { trackId, fx: [{ plugin, params: [{ name, text }], config: [{ name, value }] }] }`.
  - `PresetSchema = { id, description, fx: [{ plugin, params: record(name → { knob } | { value } | { option }), config? }].min(1), knobs }`, con `superRefine` que exige que los knobs usados existan y que los definidos se usen.
  - `ALLOWED_FX_PLUGINS` incluye `"Vital (Vital Audio)"`. `ALLOWED_FX_CONFIG` solo tiene ReaEQ.
- `libs/tools/src/apply-fx-chain.ts`:
  - Entrada `{ trackId, preset, knobs? }`.
  - Traduce el preset a `FxChain` (los knobs omitidos toman su valor por defecto) y llama a `ctx.daw.applyFxChain(trackId, chain)`.
  - Devuelve `{ trackId, preset, fx }`.
- `libs/tools/src/presets.ts` (`loadPresets`): valida con `PresetSchema`, `ALLOWED_FX_PLUGINS` y `ALLOWED_FX_CONFIG`. Un preset inválido impide el arranque.
- `libs/adapters/reaper/src/protocol.ts`: `BRIDGE_PROTOCOL_VERSION = 2`, `BRIDGE_METHODS`, `BRIDGE_ERROR_CODES` y la traducción bridge → dominio (`fx_not_allowed`, `invalid_params`, `param_not_found` → `daw_error`). `fx-allowlist.test.ts` lee `bridge.lua` y compara `FX_ALLOWED` con `ALLOWED_FX_PLUGINS`.
- `reaper/bridge/bridge.lua` (817 líneas):
  - `PROTOCOL = 2`.
  - JSON propio: `encode`/`decode`. `decode` devuelve los arrays con la metatabla `ARRAY`, para que `encode` los vuelva a escribir como arrays. `encode` escribe los números no enteros con `%.14g`.
  - `apply_fx_chain(params)` valida toda la cadena antes de tocar la pista. Después, dentro de `undoable("apply_fx_chain")` y un `pcall`, por cada entrada: `TrackFX_AddByName`, parámetros (`set_param_displayed` por bisección, o `set_param_option` recorriendo 1024 pasos) y `config`. Si algo falla, borra los FX añadidos.
  - No hay base64 en el puente.

**Medidas del estado de Vital** (spike `midi-vital` y `spikes/midi-vital/out/vital-init.json`, leído el 2026-12-12):
- **Lectura del estado.** `TrackFX_GetNamedConfigParm(track, fx, "vst_chunk")` en la VST2 devuelve base64 (≈ 238 000 caracteres). Decodificado, es el preset `.vital` en JSON (≈ 179 000 bytes) más un byte `\0` final, que hay que quitar al leer y añadir al escribir.
- **Escritura del estado.** `TrackFX_SetNamedConfigParm(track, fx, "vst_chunk", base64(json .. "\0"))` tardó 14 ms. Los parámetros VST pasan a los valores del estado escrito, y el cambio entra en el bloque de deshacer.
- **Raíz del JSON:** `author`, `comments`, `macro1..4`, `preset_name`, `preset_style`, `settings`, `synth_version`, `tuning`. `settings` tiene 909 claves.
- **Conexiones de modulación.** `settings.modulations` es un array de **64** objetos `{ "destination": "", "source": "" }`; en el estado inicial están todos vacíos. La cantidad de cada hueco no está ahí: es la clave `modulation_<n>_amount` (0 por defecto), expuesta como el parámetro VST `Modulation <n> Amount`. También están `Bipolar`, `Bypass`, `Power` y `Stereo` de cada hueco. El hueco *n* del array (base 1) corresponde a `Modulation <n> …`.
- **Fuentes y destinos.** Las fuentes son nombres internos de Vital (`env_2`, `lfo_1`, `velocity`, …). Los destinos son claves de `settings` (`filter_1_cutoff`, `osc_1_wave_frame`, …). **Las listas de la sección «Contratos» no están verificadas en Reaper:** T4 las comprueba una a una y quita las que Vital no acepte.
- **Wavetables.** `settings.wavetables` es un array de 3 (osciladores 1, 2 y 3). Cada uno tiene esta forma:

  ```json
  { "author": "", "full_normalize": true, "name": "Init", "remove_all_dc": true, "version": "1.6.4",
    "groups": [{ "components": [{ "type": "Wave Source", "interpolation": 1, "interpolation_style": 1,
      "keyframes": [{ "position": 0, "wave_data": "<base64>" }] }] }] }
  ```

  `wave_data` son 2048 `float32` little-endian en base64 (10 924 caracteres), en [−1, 1]. La de `Init` es una sierra. `position` es el índice del fotograma (0..255), y el parámetro `Oscillator <n> Wave Frame` (clave `osc_<n>_wave_frame`) recorre la tabla.
- **Otros valores del estado inicial:**
  - `osc_2_on` y `osc_3_on` 0; `filter_1_on` 0 y `filter_1_cutoff` 60;
  - `env_2`: ataque 0,15, decay 1, sustain 1 y release 0,55;
  - `lfo_1`: forma `Triangle`, `lfo_1_sync` 1 y `lfo_1_tempo` 7;
  - efectos internos (`chorus_on`, `reverb_on`, `delay_on`, `distortion_on`, `compressor_on`, `eq_on`, `flanger_on`, `phaser_on`) a 0;
  - `sample` es ruido blanco (`sample_on` 0) y `polyphony` 8.
- **Parámetros VST.** Los 906 parámetros con nombre siguen siendo el camino para todo lo numérico y las opciones: efectos internos (`Reverb Switch`, `Chorus Mix`, …), envolventes, LFO, macros (`Macro 1..4`), `Modulation <n> Amount`, osciladores 2 y 3, etc. Los textos mostrados de `Modulation <n> Amount`, `LFO <n> Tempo` y `Oscillator <n> Wave Frame` no están medidos: T4 los mide.
- **Demostración de F5:** `vital_bass` con notas en La2 dio −19 LUFS, pico −13 dB y `sub` −48 dB. Los presets nuevos fijan `Volume`, y los bajos se tocan una octava más abajo (lo dice la descripción).

**Contratos que fija este plan** (en zod, en `libs/core`):

```ts
// vital.ts (new). Closed lists; bridge.lua repeats them (VITAL_SOURCES, VITAL_DESTINATIONS, VITAL_WAVETABLES).
export const VITAL_PLUGIN = "Vital (Vital Audio)";
export const VITAL_MOD_SOURCES = ["env_2", "env_3", "lfo_1", "lfo_2", "lfo_3", "lfo_4",
  "velocity", "note", "random_1", "macro_control_1", "macro_control_2", "macro_control_3", "macro_control_4"] as const;
export const VITAL_MOD_DESTINATIONS = ["filter_1_cutoff", "filter_1_resonance", "filter_1_drive",
  "filter_2_cutoff", "osc_1_wave_frame", "osc_2_wave_frame", "osc_1_level", "osc_2_level",
  "osc_1_transpose", "osc_1_unison_detune", "osc_2_unison_detune", "osc_1_distortion_amount", "osc_1_pan"] as const;
export const VITAL_WAVETABLES = ["sine", "triangle", "square", "saw", "basic_shapes"] as const;
export const VitalStateSchema = z.strictObject({
  modulations: z.array(z.strictObject({ source: z.enum(VITAL_MOD_SOURCES),
    destination: z.enum(VITAL_MOD_DESTINATIONS) })).max(16).default([]),   // written to slots 1..n
  wavetables: z.strictObject({ osc1: z.enum(VITAL_WAVETABLES).optional(),
    osc2: z.enum(VITAL_WAVETABLES).optional(), osc3: z.enum(VITAL_WAVETABLES).optional() }).default({}),
});
// daw.ts
FX_CHAIN_MAX = 8; FX_PARAMS_MAX = 64; FX_CONFIG_MAX = 16;   // also enforced by bridge.lua
FxChainSchema entry: params .max(FX_PARAMS_MAX), config .max(FX_CONFIG_MAX), + state: VitalStateSchema.optional();
  array .max(FX_CHAIN_MAX); superRefine: state only when plugin === VITAL_PLUGIN
AppliedFxChainSchema fx[]: + state: z.strictObject({ modulations: [{ source, destination }],
  wavetables: { osc1?, osc2?, osc3? } }).nullable()   // read back from the plugin; null without state
PresetSchema fx[]: + state: VitalStateSchema.optional() (same superRefine), same max limits
```

Las listas de fuentes y destinos son una propuesta. T4 las confirma en Reaper, y lo que Vital no acepte se quita de los dos lados.

**Protocolo del puente v3** (`BRIDGE_PROTOCOL_VERSION` = 3, porque `apply_fx_chain` acepta y devuelve `state`):
- Validación previa, antes de tocar la pista:
  - topes `#chain ≤ 8`, `#params ≤ 64`, `#config ≤ 16` y `#option ≤ 64` bytes;
  - `state` solo en Vital, `#modulations ≤ 16`, y nombres en `VITAL_SOURCES`, `VITAL_DESTINATIONS` y `VITAL_WAVETABLES`.
  - Cualquier fallo da `invalid_params`; un nombre fuera de lista da `fx_not_allowed`.
- Orden por entrada: `TrackFX_AddByName` → **estado** → parámetros → `config`. El estado va antes porque escribir `vst_chunk` reinicia los parámetros a los valores del estado.
- Escritura del estado:
  1. Leer `vst_chunk` y rechazar con `internal` si mide más de 1 MiB.
  2. Decodificar el base64, quitar el `\0` y decodificar el JSON.
  3. Exigir `settings.modulations` (64 objetos) y `settings.wavetables` (3).
  4. Escribir las conexiones en los huecos 1..n y vaciar los demás.
  5. Sustituir las wavetables pedidas por las generadas.
  6. Codificar, añadir `\0`, pasar a base64 y escribir.
  7. Releer, decodificar y comparar conexiones y nombres de wavetable. Si no coinciden, `param_not_found`.
- El puente necesita funciones nuevas:
  - `base64_encode` y `base64_decode`;
  - generación de wavetables: 2048 muestras por fotograma, `string.pack("<f", x)`, nombre `Copilot <forma>`. Una forma simple es un fotograma en la posición 0; `basic_shapes` son cuatro, seno, triangular, sierra y cuadrada, en las posiciones 0, 85, 170 y 255;
  - `encode` con `%.17g`, para que el viaje de ida y vuelta no pierda precisión.
- La respuesta incluye `state` (o `null`) por FX, con lo releído.

**Presets nuevos** (valores en unidades mostradas; los rangos y valores exactos se ajustan con `presets:measure` en T6 y T7):
- `vital_pluck`:
  - `state.modulations`: `env_2 → filter_1_cutoff`;
  - filtro 1 encendido con corte bajo; envolvente 2 con decay corto y sustain 0;
  - knobs `brightness` → `Modulation 1 Amount`, `decay` → `Envelope 2 Decay` y `cutoff`.
- `vital_pad`:
  - `wavetables.osc1: basic_shapes`;
  - `lfo_1 → osc_1_wave_frame` y `lfo_2 → filter_1_cutoff`;
  - ataque lento; chorus y reverb de Vital encendidos;
  - knobs `attack`, `movement` (cantidades), `reverb` y `cutoff`.
- `vital_reese`:
  - dos osciladores de sierra desafinados y unison;
  - `lfo_1 → osc_1_unison_detune` y filtro bajo;
  - knobs `detune`, `movement` y `cutoff`.
- `vital_sub`:
  - `wavetables.osc1: sine`, mono (1 voz) y sin filtro;
  - knobs `drive` (distorsión de Vital, para añadir armónicos) y `release`.
- `vital_wobble`:
  - `lfo_1 → filter_1_cutoff`, con el LFO sincronizado (`option`);
  - knobs `rate` (`option` fijo por preset; el knob es la cantidad), `depth` y `cutoff`.
- `vital_hard_lead`:
  - supersierra con distorsión de Vital y `env_3 → osc_1_transpose` (caída de tono en el ataque);
  - knobs `drive`, `pitch_drop`, `detune` y `cutoff`.

Cada `description` dice:
- que es un sinte y va primero en una pista MIDI;
- en qué octava tocarlo;
- qué cambia cada knob, **con las cifras medidas por `presets:measure`** (por ejemplo: «`brightness` de 0 a 60: `bands.highMid` +9,4 dB»);
- si tiene reverb o release larga, que la cola se corta al final del item.

**Script `pnpm presets:measure <presetId> [knob=valor …]`** (`apps/mcp-server/scripts/presets-measure.ts`):
1. Con Reaper abierto, `set_tempo` 120 y un clip fijo de 4 compases: La1, Do2 y Mi2 en corcheas.
2. Aplica el preset tres veces: knobs por defecto, cada knob pedido al mínimo y al máximo (o a los valores pasados).
3. Renderiza y analiza cada versión.
4. Imprime una tabla: `integratedLufs`, `peakDb`, las seis bandas, `crestFactorDb` y el delta frente a los valores por defecto.
5. Deshace todo lo que hizo, en `finally`.

Usa `ReaperDaw` y el analizador de Python directamente, sin MCP.

## 3. Qué cambia, por carpeta

- `libs/core`:
  - `vital.ts` (nuevo): listas y `VitalStateSchema`;
  - `daw.ts`: topes, `state` en `FxChain`, `AppliedFxChain` y `Preset`;
  - `index.ts`;
  - pruebas.
- `libs/tools`:
  - `apply-fx-chain.ts`: pasa `state` y devuelve el `state` releído;
  - `presets.ts` (topes);
  - pruebas.
- `libs/testing`: `FakeDaw.applyFxChain` devuelve el `state` recibido.
- `libs/adapters/reaper`:
  - `protocol.ts`: v3 y `state` en la respuesta;
  - `reaper-daw.ts`, `fake-bridge.ts` y pruebas;
  - prueba de paridad de las listas de Vital, que amplía `fx-allowlist.test.ts`;
  - `reaper-daw.reaper.test.ts`.
- `reaper/bridge/bridge.lua`: topes, base64, wavetables, estado y v3.
- `reaper/presets/`: seis presets nuevos y tres revisados.
- `apps/mcp-server/scripts/presets-measure.ts` y el script raíz `presets:measure` en `package.json`.
- Documentos:
  - `docs/reaper-copilot.md`, secciones 5.2, 7, 8.2 y 13, con una versión nueva;
  - `docs/CHANGELOG.md`;
  - `CLAUDE.md` (comando `presets:measure`).

## 4. Decisiones y riesgos

**Decisiones** (alternativa descartada entre paréntesis):
1. **El estado de Vital va fijo en el preset** (descartado: que el LLM elija conexiones). Decisión del usuario. El LLM sigue eligiendo un preset y sus knobs, y las cantidades de modulación son knobs normales.
2. **El puente parchea el estado y genera las wavetables a partir de nombres** (descartado: que el servidor envíe el JSON o el base64 completos). El puente se defiende solo: nunca escribe estado que no haya construido él a partir de listas cerradas. Además, los 238 KB no viajan por el IPC.
3. **Se parte del estado que trae Vital al cargarse** (descartado: guardar un `init.vital` en el repositorio). No se copia contenido de Vital y sigue funcionando si cambia la versión.
4. **Se decodifica y codifica el JSON entero, con `%.17g`** (descartado: sustituir texto del array `modulations`). Sustituir texto no sirve para las wavetables, que están anidadas. T4 comprueba que el viaje de ida y vuelta conserva los parámetros.
5. **Cinco wavetables con nombre**, `basic_shapes` incluida (descartado: datos de wavetable en el preset). Con `basic_shapes`, `Oscillator 1 Wave Frame` pasa a ser un knob útil, que recorre seno, triangular, sierra y cuadrada.
6. **Topes de tamaño en zod y en Lua** (cierra el hallazgo medio de F5). Con presets más largos, el coste de `option` (1024 pasos) crece.
7. **Las descripciones solo citan efectos medidos**, con `presets:measure`. Cierra el hallazgo bajo de F5 y aplica la constitución 17.
8. **Sin cola de render.** Decisión del usuario: el criterio `duration` ±20 ms no cambia.
9. **Protocolo v3:** con un puente antiguo, el error sale en el `ping`.

**Riesgos:**
- **Nombres de fuentes y destinos sin verificar.** Vital podría ignorar en silencio un nombre que no conoce. T4 comprueba cada nombre de la lista: la conexión se relee y el render cambia con la cantidad. Los que fallen se quitan.
- **Rendimiento de Lua.** Decodificar y codificar 180 KB en Lua (el decodificador va carácter a carácter) y el base64 de 238 KB pueden tardar. T4 lo mide; si pasa de 500 ms por FX, se anota y se optimiza el decodificador de cadenas.
- **Wavetables generadas con forma o nivel inesperados** (`full_normalize`, `remove_all_dc`). T4 mide que la seno deje `bands.high` muy por debajo de la sierra.
- **El orden importa:** si los parámetros se aplicaran antes del estado, se perderían. Lo cubre una prueba real.
- **La calidad del sonido no se mide del todo.** Las bandas son medias y no captan el movimiento ni el «carácter». En la demostración, el usuario escucha los renders y da el visto bueno.
- Vital sigue sin estar en el CI: las pruebas de Vital solo corren en `test:reaper`, y se saltan si Vital no carga.

## 5. Tareas

- [x] **T1. Topes de tamaño en `FxChain`, en los presets y en el puente.**
  - Qué incluye: `FX_CHAIN_MAX`, `FX_PARAMS_MAX` y `FX_CONFIG_MAX` en `core`, aplicados en `FxChainSchema` y `PresetSchema`. En `bridge.lua`, la misma revalidación más `#option ≤ 64`.
  - Hecho cuando: hay pruebas en verde de que se rechazan 9 entradas, 65 parámetros, 17 `config` y un `option` de 65 caracteres (esquema), y de que el puente falso o la prueba de protocolo rechazan lo mismo. `pnpm check` en verde.
- [ ] **T2. Contrato del estado de Vital de punta a punta con fakes.**
  - Qué incluye:
    - `vital.ts` en `core`;
    - `state` en `FxChain`, `AppliedFxChain` y `PresetSchema`, solo en Vital;
    - `apply-fx-chain.ts` pasa y devuelve `state`;
    - `loadPresets`;
    - `FakeDaw`;
    - adaptador, puente falso y `BRIDGE_PROTOCOL_VERSION` 3.
  - Hecho cuando: hay pruebas en verde de que (a) un preset con `state` en ReaEQ se rechaza; (b) un destino fuera de la lista se rechaza; (c) 17 conexiones se rechazan; (d) un preset de Vital con `state` llega al `FxChain` y la salida de `apply_fx_chain` trae el `state` releído; (e) un FX sin `state` devuelve `state: null`; (f) el adaptador exige el protocolo 3. `pnpm check` en verde.
- [ ] **T3. El puente escribe el estado de Vital.**
  - Qué incluye:
    - base64, generación de las cinco wavetables y `encode` con `%.17g` en `bridge.lua`;
    - escritura y relectura del estado en `apply_fx_chain`, en el orden AddByName → estado → parámetros → `config`;
    - tope de 1 MiB, y `PROTOCOL = 3`;
    - prueba de paridad que lee `bridge.lua` y compara `VITAL_SOURCES`, `VITAL_DESTINATIONS` y `VITAL_WAVETABLES` con `core`.
  - Hecho cuando: la prueba de paridad falla si se borra un nombre de un solo lado; `pnpm check` en verde; `pnpm reaper:bridge` carga el puente sin error.
- [ ] **T4. Pruebas con Reaper real del estado de Vital** (`reaper-daw.reaper.test.ts`, limpiando con `try/finally`; se saltan si Vital no carga):
  - (a) Conexión `env_2 → filter_1_cutoff`: con `Modulation 1 Amount` al máximo, `bands.highMid` sube al menos 3 dB frente a la cantidad 0. Se anota el texto mostrado de `Modulation 1 Amount`.
  - (b) Wavetable `sine` frente a la `Init`: `bands.high` baja al menos 20 dB.
  - (c) Cada nombre de `VITAL_MOD_SOURCES` y `VITAL_MOD_DESTINATIONS` se relee igual tras escribirlo. Los que no se releen se quitan de las listas, de los dos lados.
  - (d) Con estado y parámetros en la misma entrada, los parámetros quedan con su valor.
  - (e) `undo` devuelve Vital al estado anterior.
  - (f) Se mide el tiempo de escritura del estado.
  - Hecho cuando: `pnpm test:reaper` en verde. Los tiempos, los textos medidos y los nombres quitados se anotan en el commit.
- [ ] **T5. Script `pnpm presets:measure`.**
  - Qué incluye: `apps/mcp-server/scripts/presets-measure.ts` y el script raíz.
  - Hecho cuando: hay una prueba unitaria del cálculo de la tabla con un `FakeDaw` y un analizador falso. `pnpm presets:measure vital_bass` imprime la tabla con Reaper y deja el proyecto como estaba (`get_project_state` igual antes y después). `pnpm check` en verde.
- [ ] **T6. Presets `vital_pluck`, `vital_sub`, `vital_reese` y `vital_pad`.**
  - Qué incluye: los cuatro JSON, con valores y rangos ajustados midiendo, y las descripciones con cifras de `presets:measure`.
  - Hecho cuando: `loadPresets` los carga y `list_presets` los devuelve, y además se cumple esto con `presets:measure`:
    - `vital_pluck` con `brightness` máximo da `bands.highMid` al menos 3 dB por encima del mínimo;
    - `vital_sub` da `bands.high` al menos 30 dB por debajo de `bands.bass`;
    - los cuatro dan `integratedLufs` entre −16 y −10 con sus valores por defecto.
    
    Las tablas medidas van en el commit. `pnpm check` en verde.
- [ ] **T7. Presets `vital_wobble` y `vital_hard_lead`, y revisión de `vital_bass`, `vital_lead` y `reasynth_basic`.**
  - Qué incluye: `Volume` fijado y descripciones con cifras medidas. Si `vital_bass` y `vital_lead` ganan conexiones o efectos, se anota en el commit.
  - Hecho cuando: se cumplen los mismos criterios de carga y de `integratedLufs` que en T6. Ninguna descripción de `reaper/presets/` cita un efecto por banda sin cifra medida (revisión con `grep "bands\."`). `pnpm check` en verde.
- [ ] **T8. Documentos.**
  - `docs/reaper-copilot.md`:
    - 5.2: el estado de Vital entra, con las wavetables básicas; siguen fuera las conexiones elegidas por el LLM y las wavetables arbitrarias;
    - 7: `state` en presets y en la salida de `apply_fx_chain`, topes y presets nuevos;
    - 8.2: protocolo v3, escritura del estado, wavetables generadas, listas cerradas con paridad, topes y medidas de T4;
    - 13: criterio de salida de F6.
  - Versión nueva del documento, `docs/CHANGELOG.md` y `CLAUDE.md` (`presets:measure`).
  - Hecho cuando: ningún texto del documento contradice el código (revisión con `grep` de «vst_chunk», «protocolo v2» y «solo se usan presets por parámetros»). `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto, `pnpm reaper:bridge` y el servidor en `agent`:
1. «Haz un pluck de 4 compases a 120 BPM en La menor con Vital.»
   - `set_tempo` 120, `create_midi_clip`, y `apply_fx_chain` con `vital_pluck` y `brightness` bajo.
   - `render_selection`: el render A.
2. «Hazlo más brillante y verifícalo.»
   - `start_task` con `source` = render A, `target { bpm: 120, bars: 4 }` y el criterio `delta` `bands.highMid` `min: 3`.
   - `undo_last` del `apply_fx_chain`, `apply_fx_chain` con `brightness` alto y render B.
   - `verify_task`: `duration`, `tempo` y el `delta` en `pass`.
3. «Ahora un sub en la misma progresión.»
   - `undo_last`, `create_midi_clip` una octava más abajo, `apply_fx_chain` con `vital_sub` y render.
   - `analyze_audio`: `bands.high` al menos 30 dB por debajo de `bands.bass`.
4. **El usuario escucha** los renders de los seis presets (generados con `presets:measure`, en `workspace/renders/`) y da el visto bueno o pide ajustes.
5. `undo_last` hasta dejar el proyecto como estaba.

Después: `pnpm check:full`, `pnpm test:reaper`, `reviewer` y `reviewer-security` (el diff toca `reaper/bridge/` y `libs/adapters/reaper/`).
