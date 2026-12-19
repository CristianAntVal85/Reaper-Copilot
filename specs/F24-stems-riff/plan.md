# F24-stems-riff: plan

Rama: `fase/F24-stems-riff`, desde `main` (F23 fusionada en la pull request #32). Fecha: 2026-12-19. Plan aprobado por el usuario el 2026-12-19.

## 1. Alcance

**La melodía primero.** En la T7 de F23, el usuario puntuó con un 2 los 8 pares de referencia y render del Drop 1, porque las melodías eran otras por completo. Ninguna métrica mide la melodía. Esta fase lleva la melodía de una referencia a nuestro arreglo en dos pasos:

1. **Separar la referencia en stems con Demucs (E).** Se separa el tramo de la referencia en batería, bajo, otros y voces. El lead queda en `other`, sin el bombo ni el bajo que lo tapan.
2. **Transcribir el riff con basic-pitch (G).** Del stem se sacan las notas y se convierten en una línea, cuantizada a la rejilla, con la forma de `sections` de `fill_structure`. El agente la pasa tal cual para que nuestro lead toque el riff de la referencia.

Es la fase F24 de la hoja de ruta de la sección 13 del documento maestro.

**Decisiones del usuario (2026-12-19):**
- La propuesta F (perfil de un golpe de bombo → knobs de Vital) pasa a F25, con el ajuste de timbre. F24 queda en stems y riff.
- Se aprueban Demucs (MIT) y basic-pitch (Apache 2.0). Van en un entorno de Python aparte, y la fase empieza con una tarea de prueba que hace de puerta.
- La transcripción devuelve una sola línea, la voz más aguda, cuantizada a la rejilla.

**Entra:**
- Un paquete de Python nuevo, `python/separation/`, con su propio venv y los subcomandos `separate` y `transcribe`.
- Un puerto nuevo, `StemsPort`, con su adaptador `libs/adapters/separation-py`.
- Dos herramientas de lectura: `separate_stems` y `transcribe_riff`.
- La conversión de notas crudas a la forma de `sections`, en `libs/core` (pura, con pruebas).
- `pnpm stems:setup`, que crea el venv y descarga los pesos del modelo, y `pnpm stems:test`, que entra en `check:full`.

**No entra:**
- El perfil del golpe de bombo (F25).
- El criterio `reference`, `eq_match`, el espectro en tercios y `tune_preset` (F25 y F26).
- Guardar el riff como patrón en `reaper/patterns/`. La herramienta solo propone, como `analyze_structure`: guardarlo lo decide una persona.
- Separar o transcribir la canción entera. El tramo es obligatorio y dura como mucho 60 s.
- Polifonía, acordes y transcripción de la batería o del bajo.
- Cambios en el puente de Reaper, en `DawPort`, en `AudioFeatures` o en el Replay.

**Criterio de salida (se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con las referencias en `workspace/refs/` (solo en local):
1. **Prueba de puerta (T1):**
   - Demucs y basic-pitch se instalan en `python/separation/.venv` con Python 3.12, sin tocar el venv del analizador.
   - En CPU, separar un Drop 1 de unos 20 s tarda menos de 120 s.
   - El usuario escucha el stem `other` de una referencia y reconoce el riff.
2. **Transcripción en señales sintéticas** (pytest): una melodía de senos con 8 notas conocidas a 150 BPM da las 8 notas con su altura exacta, y cada inicio cae a un paso de rejilla (1/16) o menos del real.
3. **Separación real:** `separate_stems` sobre el Drop 1 de una referencia devuelve las rutas de los 4 stems en `stems/`.
   - Con `analyze_audio`, el stem `drums` da `envelope.hits` > 0 (el bombo aislado, que la mezcla no daba).
   - El stem `other` da `bands.sub` al menos 10 dB por debajo de la mezcla del mismo tramo.
   - Repetir la llamada reutiliza los stems (`cached: true`).
   - Un tramo de más de 60 s da `out_of_range`.
4. **Riff real:** `transcribe_riff` sobre el stem `other` (4 compases, con el BPM y el inicio que da `analyze_structure`) devuelve notas que `fill_structure` acepta tal cual en `sections`. Al llenar el lead del estilo con esas notas en el Drop 1, el render tiene la misma tonalidad (`key`) que el tramo de la referencia.
5. **Escucha:** el usuario escucha el Drop 1 de al menos 3 estilos, cada uno con el riff transcrito, y lo puntúa en `pairs.json` con pares nuevos. La media de las notas sube por encima del 2 de la línea base de F23. `pnpm evals:similarity` imprime la tabla.

## 2. Contexto para el implementador

**Reglas (constitución):**
- Contrato primero: cada frontera cambia antes en su esquema zod.
- Una prueba por contrato tocado.
- Núcleo sin dependencias externas: `libs/core` solo importa `zod`.
- Lo externo, detrás de puertos. Los adaptadores solo dependen de `core`.
- El LLM recibe resúmenes JSON, nunca audio ni arrays de muestras.
- Rutas restringidas al workspace, validadas en el servidor de herramientas (`resolveAssetPath`).
- Los originales no se modifican.
- Mensajes de error fijos, sin rutas.
- Una dependencia nueva necesita aprobación explícita (ya dada para Demucs y basic-pitch) y ninguna puede ser AGPL.
- Las referencias son canciones comerciales: van solo en `workspace/` (ignorado por git) y con nombres neutros (`refs/<estilo>-ref-1.mp3`). En el repositorio no puede aparecer ningún título ni artista (constitución 16).

**Cómo funciona hoy el analizador (8.1), que sirve de modelo:**
- `python -m analysis <subcomando>` imprime JSON por stdout. Los errores van por stderr con el código al principio. Códigos de salida: 1 `analysis_failed`, 2 `file_not_found`, 3 `unsupported_format` y 4 `out_of_range`.
- El adaptador `PythonAnalyzer` (`libs/adapters/analysis-py/src/python-analyzer.ts`) lanza el proceso con `spawn` sin shell, con un tiempo límite (120 s por defecto, error `analysis_timeout`) y stdout de 1 MB como máximo. Valida la salida con zod (`invalid_analysis_output` si no cumple).
- `replay-assets --out <archivo>` es el precedente de Python escribiendo archivos: la salida no debe existir.
- Códigos de error cerrados en `libs/core/src/errors.ts` (`COPILOT_ERROR_CODES`).
- Herramientas:
  - se definen con `defineTool` en `libs/tools`, con `risk: "read"` si no tocan el proyecto de Reaper;
  - se añaden a `ALL_TOOLS` y su contexto (`ToolContext`, `tool-definition.ts`) recibe los puertos;
  - el cableado está en `apps/mcp-server/src/main.ts`.
- `segment-input.ts` (`segmentShape`, `refineSegment`) ya valida `startSec`/`endSec`: los dos o ninguno, `startSec ≥ 0` y al menos 0,5 s.
- `analyze_structure` devuelve `bpm`, `firstDownbeatSec` y secciones con `startSec`/`endSec` sobre la rejilla de compases.

**Forma de `sections` de `fill_structure`** (`PatternBodySchema`, `libs/core/src/pattern.ts`):

```jsonc
{ "bars": 4,            // 1-16
  "octave": 4,          // 0-8; MIDI = 12 × (octave + 1) + raíz + semitones
  "notes": [ { "beat": 0, "length": 0.5, "semitones": 3, "velocity": 100 } ] }
  // beat ≥ 0 en negras; length > 0; semitones de -24 a 24; velocity 1-127 (opcional);
  // como mucho 128 notas; ninguna nota pasa del final de bars × 4 negras
```

**Contrato nuevo de Python** (paquete `separation`, venv `python/separation/.venv`):

```
python -m separation separate --start-sec S --end-sec E --out <carpeta> -- <ruta>
  → escribe drums.wav, bass.wav, other.wav, vocals.wav en <carpeta> (que no debe existir; la crea)
  → stdout: { "schemaVersion": 1, "model": "htdemucs", "segment": { "startSec", "endSec" },
              "stems": ["drums", "bass", "other", "vocals"], "sampleRate": 44100 }

python -m separation transcribe --start-sec S --end-sec E -- <ruta>
  → stdout: { "schemaVersion": 1, "segment": { … },
              "notes": [ { "startSec": 0.512, "endSec": 0.731, "pitch": 70, "amplitude": 0.62 } ] }
  // tiempos relativos al inicio del tramo, 3 decimales; como mucho 1024 notas (las de más amplitud)
```

- Mismos códigos de salida que el analizador, más el 5 `stems_unavailable`: faltan los pesos del modelo o una dependencia. El tramo es obligatorio en los dos subcomandos y dura como mucho 60 s; si no, sale con el 4.
- Los pesos de Demucs los descarga `pnpm stems:setup`. En tiempo de ejecución no hay red: si faltan, sale con el 5.
- WAV de 16 bits a la frecuencia del modelo, en estéreo.

**Puerto nuevo** (`libs/core/src/ports.ts`):

```ts
export interface StemsPort {
  /** Separates a segment into 4 stems inside `outDir` (must not exist). */
  separate(path: AssetPath, segment: Segment, outDir: string): Promise<SeparationResult>;
  /** Raw polyphonic notes of a segment, times relative to its start. */
  transcribe(path: AssetPath, segment: Segment): Promise<TranscriptionResult>;
}
```

## 3. Qué cambia, por carpeta

- `python/separation/` (nuevo):
  - `pyproject.toml` con `demucs`, `basic-pitch`, `torch` (CPU), `soundfile` y `numpy`, en versiones fijadas tras la T1;
  - `src/separation/cli.py`, `separate.py`, `transcribe.py`, `errors.py`, `audio.py` (carga y recorte);
  - `tests/`.
- `package.json`:
  - `stems:setup`: crea el venv, instala y descarga los pesos de `htdemucs`;
  - `stems:test`: pytest de `python/separation`, añadido a `check:full`.
- `libs/core`:
  - `stems.ts`: `SegmentSchema`, `SeparationResultSchema`, `TranscriptionResultSchema` y `riffToSections()` (pura);
  - `StemsPort` en `ports.ts`;
  - `stems_unavailable` en `errors.ts`.
- `libs/testing`: `FakeStems`.
- `libs/adapters/separation-py` (nuevo):
  - `PythonStems` (spawn, 300 s para `separate` y 120 s para `transcribe`, códigos de salida 2 a 5);
  - pruebas y `test:contract` con Python real.
- `libs/tools`:
  - `separate-stems.ts` y `transcribe-riff.ts`;
  - `stems` en `ToolContext`;
  - las dos en `ALL_TOOLS`.
- `apps/mcp-server/src/main.ts`: cablea `PythonStems`, con `COPILOT_STEMS_PYTHON` para la ruta del intérprete y por defecto `python/separation/.venv/bin/python`.
- `docs/`: documento maestro v2.32, `CHANGELOG.md`, `estado.md`, y el puerto nuevo en la lista de la constitución (7).

## 4. Decisiones y riesgos

| Decisión | Alternativa descartada | Por qué |
|---|---|---|
| Paquete y venv aparte (`python/separation`) | Añadir los modelos al venv del analizador | PyTorch y el runtime de basic-pitch fijan versiones de numpy que chocan con `numpy>=2.5.5` del analizador. Además, `check:full` y la caché del analizador no dependen de 1 GB de modelos |
| Puerto nuevo `StemsPort` | Ampliar `AnalyzerPort` | Es otro proceso, con otro venv y otros tiempos. Un fake propio mantiene limpias las pruebas del analizador |
| Cuantizar en TypeScript (`riffToSections`, `libs/core`) | Cuantizar en Python | Es lógica musical pura, se prueba con zod y sin modelos, y su salida es justo el esquema de `sections` |
| Tramo obligatorio, de 60 s como máximo | La canción entera | Una canción en CPU tarda minutos y ocupa 4 × 30 MB. Un drop basta para el riff |
| Caché de stems en disco: `stems/<sha256 de 12>-<inicio>-<fin>/` | Una tabla nueva en SQLite | Los stems ya son archivos. Si la carpeta existe y tiene los 4 WAV, se reutiliza (`cached: true`) |
| Las dos herramientas con `risk: "read"` | `risk: "write"` | No tocan el proyecto de Reaper. `separate_stems` solo escribe archivos derivados en `workspace/stems/`, que nunca sobrescriben un original |
| Una línea: la voz más aguda | Polifonía | Decisión del usuario. Los acordes de supersaw meten ruido |
| Raíz por defecto: la tonalidad de `analyze_audio` en el mismo tramo de la referencia | Pedir siempre la raíz | Es lo que hará el agente de todas formas. Así se ahorra un paso y no se equivoca de raíz |
| Pesos descargados en `stems:setup` | Descarga en la primera llamada | Así una herramienta nunca usa la red ni tarda de forma inesperada |

**`riffToSections(notes, { startSec, bpm, bars, rootPitchClass, grid: 0.25 })`:**
- Pasa los segundos a negras con `beat = (t − 0) × bpm / 60`. El tramo empieza en el compás.
- Descarta las notas que empiezan fuera de `bars × 4` negras.
- Redondea el inicio a la rejilla y la duración a un múltiplo de la rejilla, con un mínimo de una rejilla.
- Línea única: en cada inicio se queda con la nota más aguda. Una nota nueva corta la anterior.
- `octave` = la octava de la nota mediana. `semitones` = altura − (12 × (octave + 1) + raíz). Las notas fuera de −24…24 se descartan.
- `velocity` = `round(1 + 126 × amplitude)`.
- Si quedan más de 128 notas, se queda con las primeras 128.
- Devuelve `{ bars, octave, notes }` y un `dropped` con cuántas descartó y por qué.

**Riesgos:**
1. **basic-pitch y Python 3.12.** Algunas versiones fijan TensorFlow o numpy antiguos. La T1 lo decide: si no instala, se prueba el runtime ONNX o una versión de Python del venv aparte (3.11). Si nada funciona, se para y se replantea.
2. **Tiempo en CPU.** Separar 20 s con `htdemucs` debería tardar unos 20-60 s en 12 núcleos. Si pasa de 120 s, se usa un modelo más ligero o un tramo más corto.
3. **Calidad del riff.** Los screech de rawstyle y los leads distorsionados tienen armónicos fuertes que basic-pitch puede leer una octava arriba. La voz más aguda lo empeora. Se mide en la T7 y, si hace falta, se cambia la regla de la línea (por ejemplo, la nota más fuerte en lugar de la más aguda).
4. **Alineación con la rejilla.** Si el tramo de `analyze_structure` no empieza justo en el tiempo 1, todo el riff se desplaza. La entrada admite un `offsetBeats` opcional para corregirlo.
5. **Disco.** Cada separación de 20 s ocupa unos 15 MB en `workspace/stems/`. No hay limpieza automática; se documenta.

## 5. Tareas

- [x] **T1. Prueba de puerta** (hilo principal, con el usuario). Hecha el 2026-12-19: ver `specs/spikes/stems-riff.md`. basic-pitch va con `--no-deps` sobre ONNX. Separar 20 s tarda unos 9 s y el usuario puntuó la transcripción con un 5.
  - Qué incluye:
    - crear un venv de prueba e instalar Demucs y basic-pitch con Python 3.12 en CPU;
    - separar el Drop 1 de dos referencias y transcribir el stem `other`, con un script desechable en `spikes/`;
    - medir tiempos y tamaños, y que el usuario escuche el stem `other`;
    - anotar el resultado y las versiones exactas en `specs/spikes/stems-riff.md`.
  - Hecho cuando la nota existe y el criterio 1 se cumple, o la fase se para con la causa anotada.
- [x] **T2. Paquete `separation` en Python.**
  - Qué incluye:
    - el paquete con `separate` y `transcribe`, el recorte del tramo, los códigos de salida 1 a 5 y el límite de 60 s;
    - `stems:setup` y `stems:test` en `package.json`, y `stems:test` en `check:full`.
  - Hecho cuando:
    - `pytest` pasa con la melodía sintética del criterio 2, una separación real de 5 s de señal sintética (4 WAV con la forma esperada), los argumentos que faltan (código 1), un archivo inexistente (2), un tramo de más de 60 s o fuera del audio (4), una carpeta de salida que ya existe (1) y la falta de pesos simulada (5);
    - la salida cumple el JSON de la sección 2.
- [x] **T3. Contratos en el núcleo.**
  - Qué incluye:
    - `stems.ts` con los esquemas y `riffToSections`;
    - `StemsPort`;
    - el código `stems_unavailable`;
    - `FakeStems` en `libs/testing`.
  - Hecho cuando:
    - las pruebas de `riffToSections` cubren la cuantización, la línea única, la octava y los semitonos, los descartes fuera de rango, el tope de 128 notas y `offsetBeats`;
    - su salida cumple `PatternBodySchema`;
    - los esquemas rechazan las salidas inválidas;
    - `pnpm check` está en verde.
- [x] **T4. Adaptador `separation-py`.**
  - Qué incluye `PythonStems` con los argumentos, los tiempos límite, la traducción de los códigos 2 a 5 y la validación zod.
  - Hecho cuando:
    - las pruebas con un intérprete falso cubren los argumentos, cada código de salida, el tiempo límite y la salida inválida;
    - `test:contract` valida la salida real de los dos subcomandos con el venv de verdad;
    - `pnpm check` está en verde.
- [x] **T5. Herramienta `separate_stems`.**
  - Qué incluye:
    - la entrada `{ path, startSec, endSec }`, con el tramo obligatorio y 60 s como máximo;
    - la carpeta de salida calculada por el servidor dentro de `workspace/stems/`, con la reutilización si están los 4 WAV;
    - la salida `{ stems: { drums, bass, other, vocals }, segment, cached }`, con rutas relativas al workspace;
    - la descripción (cuándo usarla, que `other` suele llevar el lead y que tarda decenas de segundos);
    - el cableado en `main.ts`.
  - Hecho cuando:
    - las pruebas con `FakeStems` cubren la ruta fuera del workspace, la carpeta calculada, la reutilización, el tramo inválido y `stems_unavailable`;
    - `pnpm mcp:call separate_stems` sobre una referencia devuelve los 4 stems;
    - `pnpm check` está en verde.
- [x] **T6. Herramienta `transcribe_riff`.**
  - Qué incluye:
    - la entrada `{ path, startSec, endSec, bpm, bars (1-16, por defecto 4), root?, offsetBeats? }`;
    - la raíz por defecto sale de `analyze_audio` en el mismo tramo, con caché;
    - la salida `{ root, bpm, section: { bars, octave, notes }, dropped }`, con `section` lista para `fill_structure.sections`;
    - la descripción explica la cadena `analyze_structure` → `separate_stems` → `transcribe_riff` → `fill_structure`.
  - Hecho cuando:
    - las pruebas con fakes cubren la raíz dada y la detectada, el paso a `riffToSections` y los errores;
    - la salida pasa `PatternBodySchema`;
    - `pnpm check` está en verde.
- [x] **T7. Medida real y escucha** (hilo principal, con Reaper).
  - Qué incluye los criterios de salida 3 a 5 con las referencias de `workspace/refs/`, y ajustar la regla de la línea si se cumple el riesgo 3.
  - Hecho cuando las medidas están anotadas en este plan y `pairs.json` tiene los pares nuevos con su nota.
  - **Resultado (2026-12-19).** Drop 1 de cada referencia, con el tramo y el BPM de `analyze_structure`. newstyle queda fuera: no tiene arreglo con lead.

    | Estilo | Tramo (s) | BPM | sub mezcla → `other` (dB) | golpes `drums` | Raíz y octava | Notas | `key` referencia → render |
    |---|---|---|---|---|---|---|---|
    | uptempo | 45.558–65.780 | 189.89 | −1.5 → −31.6 | 11 | F, 6 | 24 | F menor → F menor |
    | hardcore | 81.589–101.794 | 190.05 | −9.9 → −42.2 | 49 | G#, 3 | 18 | G# menor → G# menor |
    | hardstyle | 114.068–138.075 | 159.95 | −6.5 → −35.5 | 67 | A#, 4 | 60 | F# mayor → A# menor |
    | rawstyle | 66.458–90.470 | 159.92 | −2.5 → −45.1 | 33 | F, 5 | 18 | F menor → F menor |

    - Criterio 3: cumple. La segunda llamada da `cached: true` (11.4 s la primera, 0.34 s la segunda) y más de 60 s da `out_of_range`.
    - Criterio 4: cumple en 3 de 4. En hardstyle la referencia se lee F# mayor y el render A# menor; comparten casi todas las notas, y el render anterior sin riff daba D# menor.
    - Se transcribieron 16 compases (el drop entero) en lugar de 4: en hardcore el riff empieza tarde y con 4 compases no salía ninguna nota.
    - Las velocidades transcritas quedaban entre 34 y 87; para la escucha se pusieron a 100.
    - Criterio 5: **no se cumple.** El usuario puntúa los 4 pares con un 2, igual que la línea base. Su diagnóstico: solo quedan las crestas. Un sonido que sube y baja poco a poco se corta de golpe cuando queda por debajo de otro, y un glide se convierte en un golpe en el pico. Dos causas: la regla de la línea más aguda corta la nota anterior, y una nota MIDI fija no representa una curva de tono (haría falta pitch bend, que ni `fill_structure` ni el puente escriben).
    - Decisión del usuario: la fase se cierra con el criterio 5 sin cumplir. El siguiente paso es comparar capa por capa (los stems de la referencia como pistas silenciadas en paralelo, con `import_audio`, sin código nuevo). La curva de tono queda como candidata para una fase posterior.
- [x] **T8. Documentos.**
  - Qué incluye:
    - documento maestro v2.32: 5.2, 8.1 (el contrato de `separation`), la lista de puertos, 14.1 (stack: Demucs, basic-pitch, PyTorch CPU en un venv aparte) y la fila de la fase 5 en 13;
    - constitución 7 (`StemsPort`);
    - `CHANGELOG.md` y `estado.md`.
  - Hecho cuando `pnpm check:full` está en verde y `estado.md` no pasa de 30 líneas.

## 6. Demostración de la fase

Desde Claude Code en modo `agent`, con `pnpm stems:setup` hecho y las referencias en `workspace/refs/` (solo en local):

1. Ejecutar `pnpm stems:test`: pasa la melodía sintética (criterio 2).
2. `analyze_structure` sobre `refs/uptempo-ref-1.mp3` da el tramo del Drop 1. Con ese tramo, `separate_stems` devuelve 4 stems. `analyze_audio` del stem `drums` da golpes y la del stem `other` tiene el sub hundido. Repetir la llamada da `cached: true`.
3. `transcribe_riff` sobre el stem `other`, con el BPM del análisis y 4 compases, devuelve `section`.
4. En un proyecto vacío al tempo del estilo: `create_song_structure`, el bombo, `fill_structure` del lead con `sections: { "Drop 1": section }` y la receta. El render del Drop 1 tiene la tonalidad de la referencia.
5. Repetir el paso 2 y el 3 con al menos otros dos estilos. El usuario escucha cada par (referencia y render) y lo puntúa. Las notas van a `pairs.json` y `pnpm evals:similarity` imprime la tabla. La media sube por encima de 2.
6. `pnpm check:full` y `pnpm test:reaper` en verde.
