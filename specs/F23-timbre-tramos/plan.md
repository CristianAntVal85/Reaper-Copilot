# F23-timbre-tramos: plan

Rama: `fase/F23-timbre-tramos`, desde `main` (F22 fusionada en la pull request #31). Fecha: 2026-12-18. Plan aprobado por el usuario el 2026-12-18.

## 1. Alcance

**Medir lo que importa para el parecido.** Es la primera de cuatro fases que salen de la parte III del documento «Reaper Copilot · arquitectura y flujo de datos» (diciembre de 2026). Su diagnóstico: el sistema no puede perseguir el parecido con una referencia porque no lo mide. `analyze_audio` mide la mezcla entera y no mide el timbre: ni el brillo, ni el ataque, ni la caída. Las medidas que sirvieron para comparar bombos (caída a −12 dB, centroide) vivían en scripts locales.

Orden aprobado por el usuario (2026-12-18), que se anota en la sección 13 del documento maestro:

| Fase | Contenido (letras del PDF) |
|---|---|
| **F23** (esta) | A: descriptores de timbre y envolvente en `AudioFeatures` v3 · B: analizar y comparar un tramo (`startSec`/`endSec`) · I: pares de evaluación con la nota de oído del usuario |
| F24 | E: separación en stems (Demucs, con aprobación de la dependencia) · F: perfil de un golpe de bombo → knobs de Vital · G: transcripción del riff (basic-pitch) → `sections` |
| F25 | C: criterio `basis: "reference"` · D: preset `eq_match` · espectro en tercios de octava · primer `tune_preset` (EQ y drive) |
| F26 | H: `tune_preset` sobre todos los knobs de un arreglo, con presupuesto de renders |

**Decisiones del usuario (2026-12-18):**
- F22 se cierra antes de empezar F23.
- La «puntuación» de I es la nota de oído del usuario, de 1 a 5, por par referencia/render. Sirve para comprobar en F24 que la distancia ordena los pares igual que el oído.
- El espectro en tercios de octava se deja para F24: en F23 solo entran escalares, para no gastar contexto del LLM antes de tiempo.
- **Cambio de orden (2026-12-19), tras la escucha de la T7:** la melodía va primero. Las fases E-F-G del PDF (stems, perfil de golpe, riff) pasan a F24, y C-D (criterio `reference`, `eq_match`, espectro en tercios, primer `tune_preset`) a F25. En el PDF iban al revés. Donde este plan dice F24 para el espectro, el criterio `reference` o la calibración de la distancia, hay que leer F25.

**Entra:**
- `AudioFeatures` v3: bloques `timbre` (`centroidHz`, `rolloffHz`, `flatness`) y `envelope` (`hits`, `attackMs`, `decayMs`), y `segment` (el tramo medido o `null`).
- Cinco métricas nuevas en la lista cerrada de criterios y en `compare_audio`.
- `analyze_audio` y `compare_audio` aceptan `startSec` y `endSec` (en `compare_audio`, por lado), con la caché por tramo.
- Pares de evaluación en `evals/similarity/pairs.json` y el comando `pnpm evals:similarity`.

**No entra:**
- El espectro en tercios, cualquier medida de distancia o de parecido y el criterio `reference` (F24).
- Una medida propia de distorsión. La «suciedad» de F18 ((`mid` + `highMid`) frente a `sub`) ya sale de `bands`, y `flatness` mide el ruido.
- Tramos en `verify_task` y `start_task`: siguen midiendo el archivo entero, que es un render del tramo.
- Cambios en el puente de Reaper, en `DawPort` o en el Replay (más allá de los datos de ejemplo).

**Criterio de salida (se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`:
1. **Descriptores en señales sintéticas** (pytest):
   - el centroide de un seno de 1 kHz cae a ±2 % de 1000 Hz;
   - `flatness` es mayor que 0,5 en ruido blanco y menor que 0,01 en un seno;
   - un golpe con caída exponencial de constante τ da `decayMs` a ±5 % de 1,3816·τ (−12 dB) y `attackMs` a ±2 ms del ataque sintético;
   - en silencio o en un pad sin ataques, `hits` vale 0.
2. **Descriptores en renders reales:**
   - en renders del Drop 1 con solo el bombo, `decayMs` del newstyle es menor que el del hardstyle (orden medido en F18: 146 frente a 342 ms);
   - en renders de una sola parte de `hardcore-2`, el centroide queda ordenado hi-hat > caja > bombo.
3. **Tramos:**
   - `analyze_audio` con `startSec` y `endSec` del Drop 1 que propone `analyze_structure` sobre una referencia devuelve `segment` con esos valores y bandas distintas de las del archivo entero;
   - un `endSec` mayor que la duración da `out_of_range`;
   - la misma llamada repetida sale de la caché (`cacheHits` 1 en `pnpm mcp:traces`).
4. **Comparación:** `compare_audio` entre el drop de la referencia (tramo) y el render del Drop 1 devuelve las 16 métricas con su `delta`.
5. **Criterios:** una tarea con un criterio `absolute` sobre `timbre.centroidHz` se verifica con `verify_task`. Un criterio sobre `envelope.decayMs` en el render de un pad da `unmeasured`.
6. **Evaluación:** de 3 a 5 pares, uno por estilo si se puede, con la nota del usuario. `pnpm evals:similarity` imprime, por par, la nota y el `delta` de cada métrica, y por métrica la correlación de Spearman entre su |delta| y la nota. Es informativo y no tiene umbral.

## 2. Contexto para el implementador

**Reglas (constitución):**
- Contrato primero: cada frontera cambia antes en su esquema zod.
- Una prueba por contrato tocado.
- El LLM recibe resúmenes JSON, nunca arrays.
- Sin dependencias nuevas: librosa, numpy y scipy ya calculan todo esto.
- Rutas validadas con `resolveAssetPath` antes de tocar el analizador.
- Mensajes de error fijos, sin rutas.

**Contrato actual (documento maestro 8.1):**
- `python -m analysis analyze [--target-bpm N] -- <ruta>` imprime `AudioFeatures` por stdout.
- Errores por stderr con el código al principio. Códigos de salida: 2 `file_not_found`, 3 `unsupported_format`, 1 `analysis_failed`.
- `AudioFeaturesSchema` (`libs/core/src/audio-features.ts`) es estricto, con `schemaVersion` literal 2, y tiene `file`, `tempo`, `key`, `loudness`, `bands` y `dynamics`.
- Las bandas son dB relativos a un seno de fondo de escala, calculados con Welch sobre la mezcla mono (`levels.py`).
- Redondeo: dB y BPM a 2 decimales, confianzas a 3. Lo que sería −∞ se limita a −120.
- La caché (`analyze-with-cache.ts`, `StoragePort`) tiene la clave `{ sha256, targetBpm | null, revision }`, con `revision = "<schemaVersion>.<ANALYSIS_REVISION>"`. En SQLite, `analysis_cache` tiene la clave primaria `(sha256, target_bpm, revision)` y `target_bpm` usa 0 como «sin objetivo». Las migraciones de `sqlite-storage.ts` (`MIGRATIONS`) solo se añaden, nunca se editan.
- Criterios (9.2):
  - `metric` sale de `FEATURE_METRICS` (`libs/core/src/feature-diff.ts`) y `readMetric` lee su valor;
  - `evaluateCriteria` (`libs/core/src/task.ts`) da `unmeasured` en `tempo.bpm` con confianza < 0,10;
  - `measured` es siempre un número.
- `compareFeatures` recorre `FEATURE_METRICS`.

**Contrato nuevo:**

```jsonc
{
  "schemaVersion": 3,
  "file": { … },                          // del archivo entero, como hoy
  "segment": { "startSec": 45.0, "endSec": 67.1 } | null,   // null = archivo entero
  "tempo": { … }, "key": { … }, "loudness": { … }, "bands": { … }, "dynamics": { … },  // del tramo
  "timbre":   { "centroidHz": 2140.5, "rolloffHz": 6120.0, "flatness": 0.042 },
  "envelope": { "hits": 32, "attackMs": 4.4, "decayMs": 212.7 }
}
```

- **Tramo.** Se pasa con `--start-sec S --end-sec E`, los dos o ninguno. Debe cumplir `0 ≤ S`, `E − S ≥ 0,5 s` y `E ≤ durationSec + 0,001`; si no, sale con el código 4 `out_of_range`, que es un error de dominio nuevo en Python. El adaptador traduce el 4 al `out_of_range` de `CopilotError`. Las muestras se recortan tras cargar el archivo. `sha256` y `file.durationSec` siguen siendo los del archivo, y el resto se mide sobre el tramo. Se redondea a 3 decimales.
- **Timbre.** Sobre la mono a la frecuencia original, con tramas de 2048 y salto de 512 (`librosa.feature.spectral_centroid`, `spectral_rolloff` con `roll_percent=0.85` y `spectral_flatness`):
  - es la media ponderada por el RMS de cada trama;
  - excluye las tramas a más de 60 dB por debajo de la más fuerte;
  - en silencio, todo vale 0;
  - redondeo: Hz a 1 decimal y `flatness` a 3.
- **Envolvente.** Con la envolvente RMS de la mono (salto de 64 muestras) y los ataques de `librosa.onset.onset_detect(backtrack=True)`:
  - por cada ataque, el pico es el máximo entre el ataque y el siguiente (como mucho 500 ms después);
  - se descartan los golpes con el pico a más de 20 dB por debajo del pico más fuerte;
  - `attackMs` es el tiempo del ataque al pico;
  - `decayMs` es el tiempo del pico hasta que la envolvente cae 12 dB por debajo de él, acotado al siguiente ataque;
  - se da la mediana de los golpes válidos y `hits` es su número;
  - sin golpes, `hits` vale 0 y los dos tiempos valen 0;
  - redondeo a 1 decimal.
- **Métricas nuevas** (al final de `FEATURE_METRICS`): `timbre.centroidHz`, `timbre.rolloffHz`, `timbre.flatness`, `envelope.attackMs` y `envelope.decayMs`. En `evaluateCriteria`, un criterio sobre `envelope.*` es `unmeasured` si `envelope.hits` es 0 en el render, o también en el origen si es `delta`. Sigue la misma regla que la confianza del tempo.
- **Puerto.** `AnalyzeOptions` gana `startSec?` y `endSec?`. `analyzeStructure` no los usa. La clave de la caché gana `startSec` y `endSec`, que valen `null` sin tramo. En SQLite, la migración nueva borra y recrea `analysis_cache` con `start_sec` y `end_sec` (−1 como «sin tramo») dentro de la clave primaria. Es una caché: perderla no importa, y la nueva `schemaVersion` la invalidaría igual.

## 3. Qué cambia, por carpeta

- `libs/core/src/`:
  - `audio-features.ts`: v3, `timbre`, `envelope` y `segment`;
  - `feature-diff.ts`: las 5 métricas;
  - `task.ts`: la regla de `unmeasured`;
  - `storage.ts`: la clave de la caché;
  - `ports.ts`: `AnalyzeOptions`;
  - `errors.ts`: sin códigos nuevos, porque `out_of_range` ya existe.
- `python/analysis/src/analysis/`:
  - `timbre.py` (nuevo): timbre y envolvente;
  - `cli.py`: v3, `--start-sec`/`--end-sec`;
  - `audio.py`: el recorte;
  - `errors.py`: `out_of_range` con el código 4.
  - Pruebas en `tests/`.
- `libs/adapters/analysis-py/`: los argumentos del tramo y el código 4.
- `libs/adapters/storage-sqlite/`: la migración y la clave.
- `libs/tools/src/`:
  - `analyze-audio.ts` y `compare-audio.ts`: la entrada y las descripciones;
  - `analyze-with-cache.ts`: la clave.
- `libs/testing/`: `FakeAnalyzer` y los datos de ejemplo en v3.
- `apps/web/src/app/run-fixture.ts`: los datos de ejemplo en v3.
- `evals/similarity/`:
  - `pairs.json`: lista de pares, solo con rutas neutras del workspace;
  - `README.md`: cómo añadir un par y poner la nota.
- `apps/mcp-server/src/`: `evals-similarity.ts`, su prueba y el script `pnpm evals:similarity`.
- `docs/`: documento maestro v2.31 (5.2, 8.1, 9.2 y 13), `CHANGELOG.md` y `estado.md`.

## 4. Decisiones y riesgos

**Decisiones:**

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| `envelope` sin golpes vale 0 y da `unmeasured` en los criterios | `null` en los tiempos | `measured` es siempre un número (9.2), y repite la regla de la confianza del tempo |
| Medianas por golpe | Media | Un golpe tapado por otro instrumento no arrastra el valor |
| La caída se acota al siguiente ataque | Seguir midiendo dentro del golpe siguiente | Así no se mezclan dos golpes. En una mezcla densa la caída queda acotada por el compás (riesgo 1) |
| El tramo se recorta en Python | Recortar el audio en Reaper antes (como en el PDF, «pedir de otra forma») | Una referencia se mide sin tocar Reaper ni crear archivos |
| Pares con la nota del usuario | Puntuación calculada | Todavía no hay medida de parecido: la nota de oído es la verdad con la que se calibra F24 |
| Rutas neutras en `pairs.json` (`refs/uptempo-ref-1.wav`) | El nombre del archivo original | Sin títulos de canciones comerciales en el repositorio (constitución 16, práctica de F17-F22) |

**Riesgos:**
1. **En una mezcla, la caída no baja de −12 dB antes del siguiente golpe** (bombo a 175 BPM y bajo debajo), así que `decayMs` queda en el intervalo entre golpes. Hay que documentarlo en la descripción de la herramienta. La separación en stems de F25 lo resuelve.
2. `onset_detect` puede contar golpes del hi-hat o la caja además de los del bombo. El umbral de −20 dB respecto al pico más fuerte los filtra en parte. Medir en T7 y, si hace falta, ajustar el umbral antes de documentarlo.
3. Una `schemaVersion` nueva rompe `run.json` exportados con la v2. Hoy no hay ninguno (solo `index.json`), pero hay que comprobarlo en T1.
4. Cinco métricas más hacen más larga la salida de `compare_audio`. Son 16 entradas: se acepta.

## 5. Tareas

- [x] **T1. Contrato v3 en el núcleo.**
  - Qué incluye:
    - `AudioFeaturesSchema` v3 (`timbre`, `envelope`, `segment`);
    - las 5 métricas en `FEATURE_METRICS` y `readMetric`;
    - la regla `unmeasured` para `envelope.*` en `evaluateCriteria`;
    - `AnalysisCacheKeySchema` con `startSec`/`endSec`, y `AnalyzeOptions`;
    - `FakeAnalyzer`, `run-fixture.ts` y las demás fixtures en v3.
  - Hecho cuando:
    - las pruebas de `audio-features`, `feature-diff`, `task` y `storage` cubren los campos nuevos, la regla de `hits` 0 y el rechazo de la v2;
    - `pnpm check` está en verde.
- [x] **T2. Timbre y envolvente en Python.**
  - Qué incluye: `timbre.py` y `cli.py` en v3 con `segment: null`.
  - Hecho cuando:
    - `pytest` pasa las pruebas sintéticas del criterio 1 (seno, ruido, caída exponencial, silencio, pad);
    - la salida de `analyze` cumple `AudioFeaturesSchema` (`pnpm check:full` → `test:contract`).
- [x] **T3. Tramo en Python.**
  - Qué incluye: `--start-sec`/`--end-sec`, el recorte y el error `out_of_range` con el código 4.
  - Hecho cuando hay pruebas en `test_cli.py` para:
    - un tramo válido, que da `segment` y una duración medida coherente;
    - un argumento que falta, que da el código 1;
    - un fin pasado de la duración, un tramo menor de 0,5 s o un inicio negativo, que dan el código 4.
- [x] **T4. Adaptador y caché.**
  - Qué incluye: el adaptador pasa el tramo y traduce el 4 a `out_of_range`; la migración de `analysis_cache`; `analyzeWithCache` usa la clave nueva.
  - Hecho cuando:
    - las pruebas del adaptador (argumentos y código 4) y de `sqlite-storage` (la migración desde una base v1 conserva las tareas y las trazas; dos tramos del mismo archivo son entradas distintas) están en verde;
    - `pnpm check` está en verde.
- [x] **T5. Herramientas.**
  - Qué incluye:
    - `analyze_audio` con `startSec`/`endSec` y `compare_audio` con ellos por lado;
    - validación zod: los dos o ninguno, `startSec ≥ 0`, `endSec − startSec ≥ 0,5`;
    - descripciones que explican las métricas nuevas, el uso con las secciones de `analyze_structure` y el riesgo 1.
  - Hecho cuando:
    - las pruebas con `FakeAnalyzer` cubren el paso del tramo, el error de entrada y el acierto de caché por tramo;
    - `pnpm mcp:call analyze_audio` sobre un audio del workspace devuelve la v3.
- [x] **T6. Pares de evaluación.**
  - Qué incluye:
    - el esquema zod del archivo `pairs.json`: `{ id, style, reference: { path, startSec, endSec }, render: { path, startSec?, endSec? }, rating: 1-5, notes? }`;
    - `evals-similarity.ts`, que analiza cada par con la caché y saca la tabla y Spearman;
    - el script `pnpm evals:similarity`;
    - `evals/similarity/README.md`.
  - Hecho cuando:
    - la prueba con `FakeAnalyzer` comprueba la tabla, Spearman con valores conocidos y el rechazo de un par inválido;
    - `pnpm check` está en verde.
- [x] **T7. Medida real y notas de oído** (hilo principal, con Reaper).
  - Qué incluye:
    - criterios de salida 2 a 5 con Reaper real y las referencias en local;
    - ajustar el umbral de golpes si el riesgo 2 se cumple;
    - el usuario elige de 3 a 5 pares, escucha y pone la nota (criterio 6), y se ejecuta `pnpm evals:similarity`.
  - Hecho cuando las medidas están anotadas en este plan y `pairs.json` tiene las notas.
  - Medidas (2026-12-19), con renders del Drop 1 de cada estructura y su receta `-loud` en `workspace/evals-renders/` y las referencias en `workspace/refs/` (solo en local):
    - **Criterio 2:** `decayMs` del bombo solo: newstyle 162,5 ms y hardstyle 316,4 ms (63 golpes cada uno). Centroide en `hardcore-2`: hi-hat 9124 Hz > caja 4245 Hz > bombo 537 Hz. La caja se midió en el Build-up y el bombo en el Kick section, donde suenan solos.
    - **Riesgo 2 cumplido:** el pad real de Vital daba 42 golpes, por el batido de sus voces desafinadas (de 6 a 10 dB en la envolvente de 256 muestras). La prueba de golpe pasa a una envolvente de 2048 muestras con 100 ms hacia atrás y pide 6 dB de subida y 6 dB de caída (antes, 3). El ataque y la caída se siguen midiendo con la envolvente fina. Con eso, el bombo, la caja y el hi-hat sueltos conservan todos sus golpes y el pad da 0. Las mezclas completas también dan 0: la envolvente solo se mide en partes sueltas hasta los stems de F25. `ANALYSIS_REVISION` pasa a 3, y hay una prueba con un pad desafinado (con el código anterior daba 4 golpes).
    - **Criterio 3:** el Drop 1 de la referencia hardcore (81,589-101,794 s, de `analyze_structure`) devuelve `segment`. La segunda llamada da `cacheHits=1` (39 ms frente a 2,8 s) y un tramo de 190 a 200 s, sobre un audio de 192,6 s, da `out_of_range`.
    - **Criterio 4:** `compare_audio` entre ese tramo y el render del Drop 1 de `hardcore-2` devuelve 16 métricas con `delta`.
    - **Criterio 5:** con una tarea de dos criterios, el de `timbre.centroidHz` (1000-3000 Hz) da `pass` sobre el render del pad (2185 Hz) y el de `envelope.decayMs` da `unmeasured`.
    - **Criterio 6:** 8 pares en `pairs.json`, 5 del mismo estilo y 3 cruzados (el plan decía de 3 a 5 pares; se subió a 8 para que Spearman tuviera algo de base). El usuario les puso a todos un 2: «muy poco parecido; las melodías son otras por completo». Con las notas iguales, Spearman da `n/a` en todas las métricas. La evaluación queda como línea base para repetirla tras F24.
    - **Hallazgo para F24:** los 8 renders salen más oscuros que su referencia (centroide de −470 a −4270 Hz, banda `high` de −6 a −29 dB) y de 1 a 2 dB más bajos. La melodía no la mide ninguna métrica: es la propuesta G (F25).
- [x] **T8. Documentos.**
  - Qué incluye:
    - documento maestro v2.31: 5.2 (ampliación), 8.1 (contrato v3, tramo, código 4), 9.2 (métricas y la regla de `hits`) y 13 (fila de la fase 5 y la hoja F23-F26);
    - `CHANGELOG.md` y `estado.md`.
  - Hecho cuando `pnpm check:full` está en verde y `estado.md` no pasa de 30 líneas.

## 6. Demostración de la fase

Desde Claude Code en modo `agent`, con las referencias en `workspace/refs/` (solo en local):

1. Ejecutar `pytest`: pasan las pruebas sintéticas (criterio 1).
2. Llenar el Drop 1 de `newstyle-1` y de `hardstyle-1`, solo con el bombo y su receta. Renderizar cada uno y llamar a `analyze_audio`: el `decayMs` del newstyle es menor que el del hardstyle.
3. Llenar `hardcore-2` con el hi-hat, la caja y el bombo, cada parte en su propio render (o con solo esa pista sonando). El centroide queda ordenado hi-hat > caja > bombo.
4. Llamar a `analyze_structure` sobre una referencia y después a `analyze_audio` con el tramo de su Drop 1: devuelve `segment`. Repetir la llamada da un acierto de caché, y un `endSec` pasado de la duración da `out_of_range`.
5. Llamar a `compare_audio` entre el drop de la referencia (con su tramo) y el render: devuelve 16 métricas con su `delta`.
6. Llamar a `start_task` con un criterio de `timbre.centroidHz` y verificar el render: el criterio se evalúa. Un criterio de `envelope.decayMs` sobre el render del pad de `hardcore-2` da `unmeasured`.
7. Ejecutar `pnpm evals:similarity`: imprime la tabla con las notas del usuario y Spearman por métrica.
