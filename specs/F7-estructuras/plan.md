# F7-estructuras: plan

Rama: `fase/F7-estructuras`, desde `fase/F6-vital-sonido` (pull requests #12 y #13 abiertos, apilados). Cuando se fusionen, se rebasa sobre `main`. Fecha: 2026-12-12.

## 1. Alcance

Primera parte de las «recetas por género» de la fase 5 (secciones 5.3 y 13 del documento maestro, fila «5. Ampliaciones»). Una **estructura de canción** es un archivo de datos versionado, como los presets: secciones con nombre, compases y rol. Una herramienta la convierte en regiones de Reaper. Otra herramienta propone la estructura de una canción a partir de su audio. El origen es el análisis a mano de «KCKPRN» (Deadly Guns & Irradiate) hecho el 2026-12-12.

**Criterio de salida (nuevo, se añade a la fila de la fase 5):** desde Claude Code en modo `agent`:
1. `list_structures` devuelve `hardcore-1`.
2. Con un proyecto vacío a 190 BPM, `create_song_structure` con `hardcore-1` crea 10 regiones.
   - En `get_project_state`, cada región empieza en su compás con un margen de ±1 ms. El total es de 100 compases: 126,316 s.
   - Una segunda llamada falla con `regions_exist`.
   - `undo_last` quita todas las regiones.
3. `analyze_structure` sobre `demo/<KCKPRN>.mp3` propone dos secciones con rol `drop`. Sus inicios quedan a ±4 compases de los del análisis a mano: compases 37 y 81.

**Entra:**
- Contrato `Structure` en zod y carpeta `reaper/structures/` con `hardcore-1.json`. Se valida al arrancar; una estructura inválida impide el arranque, como los presets.
- Herramientas:
  - `list_structures` (lectura);
  - `create_song_structure` (modifica): crea las regiones con el **tempo del proyecto**;
  - `analyze_structure` (lectura): propone una estructura a partir de un audio del workspace.
- Regiones en `get_project_state`, y método `create_regions` en el puente (protocolo v4).
- Subcomando de Python `structure` y su contrato.
- Documento maestro y `CHANGELOG.md`.

**No entra:**
- Qué suena en cada sección (elementos o instrumentos). Decisión del usuario: solo nombre, compases y rol. El «llenado» con sonidos es otra fase.
- Fijar el tempo desde la estructura. Decisión del usuario: se usa el del proyecto. La estructura lleva un `suggestedBpm` solo informativo.
- Añadir regiones a un proyecto que ya tiene. Decisión del usuario: la herramienta se niega.
- Guardar estructuras desde una herramienta. `analyze_structure` devuelve una propuesta con la forma del archivo, y guardarla es editar un archivo del repositorio con la aprobación del usuario (decisión 6).
- Otras plantillas además de `hardcore-1`: se añaden después, cada una con un cambio pequeño.
- Marcadores sueltos, compases de compás distinto dentro de una canción y cambios de tempo.
- Publicar nada de KCKPRN. No es audio propio (constitución 16): se usa solo en local y no entra en pruebas del repositorio.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar.
- Imports relativos con `.ts` y solo sintaxis borrable (sin `enum`, `namespace` ni propiedades de parámetro).
- Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna**, ni en Node ni en Python (`librosa` ya está). Si crees que hace falta una, para y pregunta.
- Código, identificadores y commits en inglés; comentarios solo cuando el motivo no es obvio.
- Reaper 7.86 en Windows. `pnpm reaper:bridge` recarga el puente.
- `pnpm test:reaper` necesita una pestaña de proyecto **vacía**: las pruebas reales fallan con «needs an empty Reaper project» si no lo está, y deshacen solo sus propios pasos.
- `pnpm py:test` y `pnpm test:contract` usan `python/analysis/.venv`.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores y `testing` solo dependen de `core`, y `core` solo importa `zod`.

**Constitución que aplica:**
- Contrato primero en zod (3) y una prueba por contrato tocado (4).
- Herramientas definidas una sola vez en `libs/tools` (8).
- Conjunto cerrado de comandos hacia Reaper (11).
- Cada cambio en un bloque `Copilot: <acción>` (12).
- Rutas restringidas al workspace (13).
- Las entradas son datos (14): los nombres de sección se guardan tal cual, acotados y sin caracteres de control.
- La verificación es código (17).
- Resúmenes compactos en JSON hacia el LLM (18).

**Lo que hay hoy.**
- `libs/core/src/daw.ts`:
  - `ProjectStateSchema = { tempo, lengthSec, tracks: [{ id, name, fx, items }] }`, estricto.
  - `DawPort` (en `ports.ts`): `getProjectState`, `setTempo`, `importAudio`, `createMidiClip`, `sliceByBars`, `stretchToTempo`, `applyFxChain`, `render`, `getJob` y `undo`.
- `libs/core/src/errors.ts`: `COPILOT_ERROR_CODES`, lista cerrada.
- `libs/core/src/audio-features.ts`: `AudioFeaturesSchema`, `ANALYSIS_REVISION = "2"`. `AnalyzerPort` tiene `analyze(path, options)` y `replayAssets(input, output)`.
- `libs/tools`:
  - `defineTool({ name, description, risk, inputSchema, outputSchema, handler })`.
  - `ALL_TOOLS` en `tools.ts`, con 15 herramientas (7 en `mentor`).
  - `ToolContext = { workspaceRoot, analyzer, storage, daw?, presets?, log, trace? }`.
  - `loadPresets(dir)` en `presets.ts` es el modelo a copiar para `loadStructures`.
  - `list-presets.ts` es el modelo para `list_structures`.
  - La validación de rutas de audio está en la misma librería; la usan `analyze-audio.ts` y `compare-audio.ts`.
- `apps/mcp-server`:
  - `config.ts`: `presetsDir` con `COPILOT_PRESETS` y `DEFAULT_PRESETS_DIR`. Hay que añadir `structuresDir` igual.
  - `main.ts`: carga los presets y construye el contexto.
  - Las pruebas del servidor cuentan herramientas.
- `libs/adapters/analysis-py`: proceso hijo sin shell, límite de 120 s, stdout de 1 MB como máximo; valida la salida con zod. Tiene `analyze` y `replayAssets`; `structure` va igual.
- `python/analysis/src/analysis/cli.py`:
  - subcomandos `analyze` y `replay-assets` con argparse (`_Parser` convierte los errores de argumentos en `analysis_failed`);
  - códigos de salida: 2 `file_not_found`, 3 `unsupported_format`, 1 `analysis_failed`.
  - `load(path)` devuelve el audio con `sha256`, `duration_sec`, etc.; `estimate_tempo(mono, target_bpm)` y `SAMPLE_RATE` están en `tempo.py`; las bandas en `levels.py`.
- `libs/adapters/reaper/src/protocol.ts`:
  - `BRIDGE_PROTOCOL_VERSION = 3`, `BRIDGE_METHODS`, `BRIDGE_ERROR_CODES` y la traducción bridge → dominio;
  - `fx-allowlist.test.ts` compara constantes de `bridge.lua` con `core` (paridad por texto).
- `reaper/bridge/bridge.lua`:
  - `get_project_state` devuelve `{ tempo = Master_GetTempo(), lengthSec, tracks }`;
  - `undoable(action, fn)` crea el bloque `Copilot: <action>`;
  - `fail(code, message)` lanza el error.

**Análisis a mano de KCKPRN** (`workspace/demo/Deadly Guns & Irradiate - KCKPRN (Official Videoclip) - Deadly Guns.mp3`):
- 133,9 s, 190 BPM y Fa menor.
- Energía medida por bloques de 4 compases: total, sub (30-100 Hz), medios (300-3000 Hz), agudos y golpes por segundo.

| Compases | Segundos | Sección | Señal |
|---|---|---|---|
| 1-8 | 0-10 | Intro | Graves al principio y luego casi vacío |
| 9-16 | 10-20 | Intro melódica | Sin bombo (sub −17 dB); entran medios y agudos |
| 17-32 | 20-40 | Parte con bombo | Sub −8 dB; los medios suben poco a poco |
| 33-36 | 40-45 | Pre-drop | Los medios caen a −14 dB y hay el máximo de golpes |
| 37-52 | 45-66 | Drop 1 | Total +3 a +5 dB y sub al máximo |
| 53-60 | 66-76 | Breakdown | Sub −13 dB |
| 61-76 | 76-96 | Build-up | La energía y los medios crecen |
| 77-80 | 96-101 | Pre-drop 2 | El mismo dibujo que el compás 33 |
| 81-96 | 101-121 | Drop 2 | La máxima energía |
| 97-100 | 121-126 | Outro | Baja la energía |
| — | 126-134 | Final | Casi silencio (−27 dB) |

Los cortes de novedad (croma y MFCC, agrupación aglomerativa en 10 segmentos) cayeron en 0; 10,2; 20,2; 39,5; 45,5; 65,0; 86,0; 96,1; 103,6 y 122,9 s.

**Contratos que fija este plan** (en zod, en `libs/core`):

```ts
// structure.ts (new)
export const SECTION_ROLES = ["intro", "groove", "build", "pre_drop", "drop", "breakdown", "bridge", "outro"] as const;
const sectionName = z.string().min(1).max(40).regex(/^[^\p{Cc}]*$/u);
export const StructureSectionSchema = z.strictObject({
  name: sectionName, bars: z.number().int().min(1).max(64), role: z.enum(SECTION_ROLES),
});
export const StructureSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/).max(40),
  description: z.string().min(1).max(500),
  beatsPerBar: z.number().int().min(1).max(12).default(4),
  suggestedBpm: z.number().min(40).max(320).optional(),       // informative only
  sections: z.array(StructureSectionSchema).min(1).max(32),
}).superRefine(/* total bars <= 256 */);
export const STRUCTURE_MAX_BARS = 256;

// daw.ts
RegionSchema = z.strictObject({ name: z.string(), startSec: finite.min(0), endSec: finite.positive() });
ProjectStateSchema: + regions: z.array(RegionSchema)        // ordered by start
RegionSpecSchema = z.strictObject({ name: sectionName, role: z.enum(SECTION_ROLES),
  startQn: finite.min(0), endQn: finite.positive() });       // quarter notes from the project start
// ports.ts
DawPort.createRegions(regions: RegionSpec[]): Promise<{ regions: Region[] }>
// errors.ts
COPILOT_ERROR_CODES: + "regions_exist"

// structure-analysis.ts (new): output of `python -m analysis structure`
StructureAnalysisSchema = z.strictObject({
  schemaVersion: z.literal(1),
  file: z.strictObject({ sha256, durationSec }),
  bpm: finite.positive(), beatsPerBar: z.literal(4), firstDownbeatSec: finite.min(0),
  sections: z.array(z.strictObject({
    role: z.enum(SECTION_ROLES), startBar: int >= 1, bars: int >= 1,
    startSec, endSec, energyDb: finite, subDb: finite, midDb: finite,   // relative to the song mean
  })).min(1).max(32),
});
AnalyzerPort.analyzeStructure(path: AssetPath, options?: { targetBpm?: number }): Promise<StructureAnalysis>
```

**Herramientas:**
- `list_structures` (lectura): `{}` → `{ structures: [{ id, description, beatsPerBar, suggestedBpm, totalBars, sections: [{ name, bars, role }] }] }`.
- `create_song_structure` (modifica): `{ structure: id }` → `{ tempo, suggestedBpm, regions: [{ name, role, startBar, bars, startSec, endSec }] }`.
  - Calcula las negras de cada sección: `bars × beatsPerBar`, acumuladas desde el compás 1, en la posición 0.
  - Llama a `daw.createRegions`.
  - Los segundos se leen de vuelta del puente.
  - La descripción para el LLM dice:
    - que usa el tempo del proyecto (si se quiere otro, `set_tempo` antes);
    - que se niega si ya hay regiones (`regions_exist`);
    - que se deshace con `undo_last`;
    - que una región es solo una franja con nombre y no crea sonido.
- `analyze_structure` (lectura): `{ path, targetBpm? }` → `{ file, bpm, firstDownbeatSec, sections: [{ role, startBar, bars, startSec, endSec, energyDb, subDb, midDb }], proposal }`.
  - `proposal` tiene la forma de `StructureSchema`, con `id: "proposal"`, nombres generados (`Drop 1`, `Drop 2`, `Breakdown`…) y `suggestedBpm` igual al tempo medido.
  - La ruta se valida como en `analyze_audio`.
  - La descripción dice que es una propuesta heurística a revisar escuchando, y que para guardarla hay que pedir al usuario crear `reaper/structures/<id>.json`.

**Puente, protocolo v4** (`create_regions` y `regions` en `get_project_state`):
- `get_project_state` añade las regiones (`EnumProjectMarkers3`, solo `isrgn`): `{ name, startSec, endSec }`, ordenadas por inicio.
- Validación previa de `create_regions { regions: [...] }`:
  - de 1 a 32 regiones;
  - nombre de 1 a 40 bytes, sin `%c`;
  - rol en `SECTION_ROLES` (repetida en Lua como `SECTION_ROLES`, con prueba de paridad);
  - `0 ≤ startQn < endQn`, finitos y crecientes sin solaparse;
  - si el proyecto ya tiene alguna región, error `regions_exist` (el adaptador lo traduce al código de dominio del mismo nombre).
- Dentro de `undoable("create_regions")`:
  - por cada región, `TimeMap2_QNToTime(0, qn)` para inicio y fin, y `AddProjectMarker2(0, true, start, end, name, -1, color)`;
  - el color sale de una tabla fija por rol (por ejemplo, drop rojo, breakdown azul, build naranja), con `ColorToNative(r, g, b) | 0x1000000`;
  - se relee con `EnumProjectMarkers3`, y si no hay las regiones esperadas se devuelve `internal`.
- La respuesta es `{ regions: [{ name, startSec, endSec }] }`.

**Subcomando de Python** `python -m analysis structure [--target-bpm N] -- <ruta>` (`analysis/structure.py`):
1. Carga el audio. Calcula el tempo con `estimate_tempo` (con `target_bpm` si se da) y la rejilla de pulsos con `librosa.beat.beat_track(start_bpm=bpm)`.
2. Toma como primer tiempo fuerte el pulso con más energía de graves entre los cuatro primeros.
3. Por compás de 4 pulsos mide la energía total, el sub (30-100 Hz), los medios (300-3000 Hz) y los golpes (`onset_strength` medio), en dB relativos a la media de la canción.
4. Fronteras: los picos de novedad de croma y MFCC (`librosa.segment`), redondeados al múltiplo de 4 compases más cercano, más los cambios de sub mayores de 6 dB entre bloques de 4 compases. Ninguna sección dura menos de 4 compases.
5. Roles por reglas, en este orden:
   - `drop`: los bloques con energía total y sub en el cuartil superior.
   - `pre_drop`: una sección de 4 compases o menos, justo antes de un `drop`, con los medios al menos 4 dB por debajo de la sección anterior.
   - `breakdown`: sub al menos 8 dB por debajo de la media de los drops, después del primer drop.
   - `build`: entre un `breakdown` o una `groove` y un `pre_drop` o `drop`, con energía creciente.
   - `intro`: la primera sección, si no es `drop`.
   - `outro`: la última, si no es `drop`; se descarta el silencio final por debajo de −20 dB.
   - `groove`: el resto.
6. Imprime el JSON de `StructureAnalysisSchema`. Usa los mismos errores y códigos de salida que `analyze`.

Las reglas son una propuesta. Se ajustan en T5 con audio sintético y se comprueban con KCKPRN en la demostración.

**`hardcore-1.json`** (`reaper/structures/`):
- `suggestedBpm` 190 y `beatsPerBar` 4.
- `description`: «Hardcore at about 190 BPM, two drops, from a reference track analysis (KCKPRN)», sin cifras de audio.
- Secciones (100 compases):

  | Sección | Compases | Rol |
  |---|---|---|
  | Intro | 8 | `intro` |
  | Melodic intro | 8 | `intro` |
  | Kick section | 16 | `groove` |
  | Pre-drop 1 | 4 | `pre_drop` |
  | Drop 1 | 16 | `drop` |
  | Breakdown | 8 | `breakdown` |
  | Build-up | 16 | `build` |
  | Pre-drop 2 | 4 | `pre_drop` |
  | Drop 2 | 16 | `drop` |
  | Outro | 4 | `outro` |

## 3. Qué cambia, por carpeta

- `libs/core`:
  - `structure.ts` y `structure-analysis.ts` (nuevos);
  - `daw.ts` (`RegionSchema`, `regions`, `RegionSpecSchema`), `ports.ts` (`createRegions`, `analyzeStructure`), `errors.ts` (`regions_exist`) e `index.ts`;
  - pruebas.
- `libs/tools`:
  - `structures.ts` (`loadStructures`);
  - `list-structures.ts`, `create-song-structure.ts` y `analyze-structure.ts`;
  - `tools.ts`: 18 herramientas, 9 en `mentor`;
  - `ToolContext.structures`;
  - pruebas.
- `libs/testing`: `FakeDaw` (`createRegions`, `regions` en el estado, `regions_exist`, undo) y `FakeAnalyzer` (`analyzeStructure`).
- `libs/adapters/reaper`:
  - `protocol.ts`: v4, método `create_regions` y error `regions_exist`;
  - `reaper-daw.ts`, `fake-bridge.ts` y pruebas;
  - paridad de `SECTION_ROLES`;
  - `reaper-daw.reaper.test.ts`.
- `libs/adapters/analysis-py`: `analyzeStructure` y su prueba de contrato (`test:contract`) con un audio sintético generado en la prueba.
- `python/analysis`: `structure.py`, el subcomando en `cli.py` y `tests/test_structure.py` (audio sintético).
- `reaper/bridge/bridge.lua`: `regions` en `get_project_state`, `create_regions` y `PROTOCOL = 4`.
- `reaper/structures/hardcore-1.json` (nuevo).
- `apps/mcp-server`:
  - `config.ts` (`structuresDir`, `COPILOT_STRUCTURES`) y `main.ts`;
  - recuentos en las pruebas;
  - `presets-measure.ts`, si compara el estado del proyecto (ahora incluye `regions`).
- Documentos:
  - `docs/reaper-copilot.md`, secciones 5.3, 6.4, 7, 8.1, 8.2, 9.3 (si cita trazas de herramientas) y 13;
  - `docs/CHANGELOG.md`;
  - `CLAUDE.md` (`reaper/structures`, `COPILOT_STRUCTURES`).

## 4. Decisiones y riesgos

**Decisiones** (alternativa descartada entre paréntesis):
1. **Estructuras como datos versionados con herramientas MCP** (descartado: una skill de Claude Code). Funcionan también en Live, se validan con zod y su resultado se verifica.
2. **Secciones con solo nombre, compases y rol** (decisión del usuario). Qué suena en cada una se decide en la fase de llenado.
3. **Se usa el tempo del proyecto** (decisión del usuario; descartado: que la herramienta fije el tempo). `suggestedBpm` es informativo, y la salida devuelve los dos para que el LLM avise si no coinciden.
4. **Se niega si ya hay regiones** (decisión del usuario; descartado: añadirlas al final). Nunca pisa trabajo previo.
5. **Las posiciones van en negras y las convierte el puente con el mapa de tempo** (`TimeMap2_QNToTime`), no en segundos calculados en TypeScript (descartado), porque así se respeta el mapa de tempo de Reaper.
6. **`analyze_structure` propone y no guarda** (descartado: una herramienta `save_structure`). Escribir en el repositorio desde una herramienta abriría una vía de escritura de archivos al LLM. La propuesta ya tiene la forma del archivo, y guardarla es una edición normal con la aprobación del usuario.
7. **Roles por reglas sobre energía, sub y medios** (descartado: un modelo entrenado, que sería una dependencia nueva). Es explicable y se ajusta con datos. Su precisión se mide, no se supone.
8. **Sin caché para `analyze_structure`** (descartado: reutilizar la caché de `analyze_audio`). Se llama poco, y la clave de caché está pensada para `AudioFeatures`. T6 mide cuánto tarda.
9. **Protocolo v4**, porque cambian el estado del proyecto y los métodos.

**Riesgos:**
- **Precisión de la propuesta.** Sin verdad de referencia más allá del análisis a mano de KCKPRN. Las reglas pueden fallar en otros subgéneros. El criterio de salida solo exige los dos drops a ±4 compases. La descripción de la herramienta dice que hay que revisarla escuchando.
- **Rejilla de compases.** `beat_track` dio 184,6 BPM en KCKPRN, frente a 189,9 del análisis. El primer tiempo fuerte puede caer desplazado un pulso o más. T5 usa el tempo de `estimate_tempo` como `start_bpm` y comprueba la deriva con audio sintético a tempo conocido.
- **Tempo y regiones.** Si el usuario cambia el tempo después, las regiones pueden no seguir a los compases; depende de la base de tiempo de marcadores del proyecto. Se dice en la descripción de la herramienta y no se corrige en esta fase.
- **Compás del proyecto.** Si no es de 4/4, las negras siguen siendo correctas, pero la regla de Reaper mostrará otros compases. Se documenta.
- **Duración del análisis.** Una canción de 2 a 5 minutos con croma CQT y novedad puede acercarse al límite de 120 s del adaptador. T5 lo mide; si pasa de 60 s, se baja la frecuencia de muestreo o el número de bins.
- **Material de terceros.** KCKPRN solo se usa en local; las pruebas del repositorio usan audio sintético.

## 5. Tareas

- [x] **T1. Contrato `Structure`, carga y `list_structures`.**
  - Qué incluye:
    - `structure.ts` en `core`;
    - `loadStructures(dir)` en `tools`, que valida y rechaza ids duplicados o un id distinto del nombre del archivo;
    - `ToolContext.structures`;
    - `structuresDir` y `COPILOT_STRUCTURES` en el servidor;
    - herramienta `list_structures`;
    - `reaper/structures/hardcore-1.json`.
  - Hecho cuando: hay pruebas en verde de que (a) se rechazan una sección de 65 compases, 33 secciones, 257 compases en total, un rol desconocido y un nombre con carácter de control; (b) `beatsPerBar` vale 4 por defecto; (c) `loadStructures` carga `hardcore-1` con 100 compases y falla al arrancar con un archivo inválido. `pnpm mcp:call list_structures '{}'` lo muestra. `pnpm check` en verde.
- [x] **T2. Regiones de punta a punta con fakes y en el puente.**
  - Qué incluye:
    - `RegionSchema`, `regions` en `ProjectStateSchema`, `RegionSpecSchema`, `DawPort.createRegions` y `regions_exist` en `core`;
    - `FakeDaw`;
    - adaptador, puente falso y protocolo v4;
    - en `bridge.lua`, `regions` en `get_project_state` y `create_regions` con `SECTION_ROLES` y su paridad.
  - Hecho cuando: hay pruebas en verde de que (a) `get_project_state` devuelve `regions` (vacío en un proyecto sin ellas); (b) `createRegions` en el `FakeDaw` y en el puente falso crea, ordena y se niega con `regions_exist`; (c) se rechazan regiones solapadas o con `startQn ≥ endQn`; (d) la prueba de paridad de roles falla si se borra uno de un solo lado; (e) el adaptador exige el protocolo 4. `pnpm reaper:bridge` carga el puente. `pnpm check` en verde.
- [x] **T3. Herramienta `create_song_structure`.**
  - Qué incluye: cálculo de negras por sección, llamada a `createRegions` y salida con compases y segundos; `ALL_TOOLS` con 18 herramientas (9 en `mentor` cuando exista `analyze_structure`, en T6; hasta entonces, 17 y 8).
  - Hecho cuando: con el `FakeDaw`, `hardcore-1` da 10 regiones; la sección *n* empieza en la negra `4 × (compases anteriores)`; el `Drop 1` empieza en el compás 37 y la salida trae `tempo` y `suggestedBpm`; un id desconocido da error de entrada; con regiones existentes, `regions_exist`. `pnpm check` en verde.
- [ ] **T4. Pruebas con Reaper real de las regiones** (`reaper-daw.reaper.test.ts`, proyecto vacío y limpieza propia):
  - (a) a 190 BPM, `createRegions` de `hardcore-1`: cada inicio es `(compás − 1) × 4 × 60 / 190` s ±1 ms, y el final del Outro es 126,316 s ±1 ms;
  - (b) una segunda llamada da `regions_exist` y no cambia nada;
  - (c) `undo` quita todas las regiones (`regions: []`);
  - (d) `get_project_state` lista las regiones con sus nombres.
  
  La prueba restaura el tempo que había.
  - Hecho cuando: `pnpm test:reaper` en verde dos veces seguidas.
- [x] **T5. Subcomando de Python `structure`.**
  - Qué incluye: `structure.py`, el subcomando en `cli.py`, `StructureAnalysisSchema` en `core` y su prueba de esquema.
  - `tests/test_structure.py` genera audio sintético a 170 BPM: 8 compases de seno suave, 16 con bombo de ruido grave y medios, 4 sin graves con golpes rápidos, 16 a máxima energía con sub, 8 sin bombo y 4 de cola.
  - Hecho cuando:
    - las secciones propuestas para el audio sintético tienen las fronteras a ±1 compás de las reales;
    - el bloque de máxima energía sale como `drop` y el de 4 compases anterior como `pre_drop`;
    - los errores (archivo inexistente, formato) dan los códigos de `analyze`;
    - con KCKPRN en local (fuera del repositorio), el tiempo de análisis se anota en el commit y debe estar por debajo de 60 s.
    
    `pnpm py:test` en verde.
- [x] **T6. Adaptador y herramienta `analyze_structure`.**
  - Qué incluye: `AnalyzerPort.analyzeStructure`, el adaptador `analysis-py` y la prueba de contrato contra Python real con audio sintético; `FakeAnalyzer`; herramienta `analyze_structure` con validación de ruta y `proposal` (nombres por rol y número: `Drop 1`, `Drop 2`…).
  - Hecho cuando:
    - `proposal` pasa `StructureSchema`;
    - una ruta fuera del workspace da `path_outside_workspace`;
    - el registro da 18 herramientas en `agent` y 9 en `mentor`;
    - `pnpm check` y `pnpm test:contract` en verde;
    - `pnpm mcp:call analyze_structure` sobre KCKPRN, en local, devuelve dos `drop`, y su salida resumida va en el commit.
- [ ] **T7. Documentos.**
  - `docs/reaper-copilot.md`:
    - 5.3: estructuras como primera receta por género;
    - 6.4: `createRegions` y `analyzeStructure`;
    - 7: las tres herramientas, recuento 18/9, `regions` en `get_project_state` y la carpeta `reaper/structures`;
    - 8.1: subcomando `structure` y su contrato;
    - 8.2: protocolo v4, `create_regions` y colores por rol;
    - 13: criterio de salida de F7.
  - Versión nueva del documento, `docs/CHANGELOG.md`, `docs/estado.md` y `CLAUDE.md`.
  - Hecho cuando: ningún texto contradice el código (revisión con `grep` de «15 herramientas», «protocolo v3» y `ProjectState`). `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía, `pnpm reaper:bridge` y el servidor en `agent` (reiniciado con `/mcp` para cargar el código nuevo):
1. «¿Qué estructuras tengo?»: `list_structures` devuelve `hardcore-1` (100 compases, 10 secciones).
2. «Prepárame una canción hardcore-1 a 190.»
   - `set_tempo` 190 y `create_song_structure` con `hardcore-1`: 10 regiones de colores en la regla de Reaper.
   - `get_project_state`: el `Drop 1` empieza en 45,474 s y el final está en 126,316 s (±1 ms).
3. Una segunda `create_song_structure` da `regions_exist`.
4. «Analiza la estructura de KCKPRN.»
   - `analyze_structure` sobre `demo/<KCKPRN>.mp3`: dos `drop` cuyos inicios quedan a ±4 compases de los compases 37 y 81.
   - Se compara la propuesta con `hardcore-1`, sección por sección.
5. El usuario mira las regiones en Reaper, salta entre ellas y comprueba de oído la propuesta.
6. `undo_last` hasta dejar el proyecto como estaba.

Después: `pnpm check:full`, `pnpm test:reaper`, `reviewer` y `reviewer-security` (el diff toca `reaper/bridge/`, `libs/adapters/reaper/` y la validación de rutas de una herramienta nueva).
