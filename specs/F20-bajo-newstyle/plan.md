# F20-bajo-newstyle: plan

Rama: `fase/F20-bajo-newstyle`, desde `main` (F19 fusionada en la pull request #28). Fecha: 2026-12-14.

## 1. Alcance

**El bajo por estilo.** Medimos el reparto de graves dentro de cada golpe en los drops de las referencias (sección 2). El resultado:
- **Solo el newstyle tiene un bajo propio.** Suena en el contratiempo, entre golpe y golpe del bombo, sobre la nota raíz.
- **En hardstyle, rawstyle y uptempo no hay bajo aparte.** La cola larga del bombo llena todo el golpe y hace de bajo.

Decisión del usuario (2026-12-14): **solo bajo de newstyle.** En los otros tres estilos se documenta que la cola del bombo hace de bajo y no se añade pista. Los presets son aproximaciones que el usuario retoca después. Live sigue aplazado.

**Criterio de salida (se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. **Filtros:**
   - `list_patterns` con `part` `bass` y `style` `newstyle` devuelve el patrón `bass-offbeat-root` y el arreglo `newstyle-bass`, y no `hardcore-bass`.
   - `list_presets` con `style` `newstyle` incluye `vital_bass_newstyle`.
2. **Llenado:**
   - Tras `set_tempo` 170, `create_song_structure` `newstyle-1` y `fill_structure` `newstyle-kick` en `G`, `fill_structure` `newstyle-bass` en `G` crea la pista `Bass` con `vital_bass_newstyle`.
   - Hay 4 items, uno por drop y ninguno en los cortes cantados, cada uno alineado con su región (±1 ms).
   - La primera nota del Drop 1 es 31 (G1) en el tiempo 0,5.
3. **Medida del bajo solo** (render del item del Drop 1 con la pista `Kick` muteada, o antes de llenar el bombo):
   - `bands.sub` es la banda más fuerte;
   - `peakDb` ≤ −1;
   - el tercer armónico (~147 Hz) queda entre −12 y −4 dB respecto a la fundamental (~49 Hz), como en la referencia (−8,3 y −8,7 dB);
   - `verify_task` sin origen da `duration` en `pass`.
4. **Medida de bombo y bajo juntos** (render del Drop 1 con las dos pistas):
   - en el perfil de energía por golpe, el sub en la segunda mitad del golpe (pasos 4–7 de 8) queda a ≤ 6 dB del máximo del golpe (en la referencia, de 0 a −2,4 dB);
   - (Retirado por decisión del usuario el 2026-12-14: «la banda 100–300 Hz tiene su máximo en la segunda mitad del golpe». Ver sección 8.)
5. **Mezcla:**
   - `newstyle-1-loud` gana el nivel de `Bass`;
   - con bombo y bajo, `apply_mix` da `missing` vacío;
   - el Drop 1 queda a −7,1 ± 1 LUFS, con `peakDb` ≤ −1 y `bands.sub` como la banda más fuerte.
6. **Escucha:** el usuario escucha el Drop 1 con bombo, bajo y receta, y lo acepta como aproximación.

**Entra:**
- Patrón `bass-offbeat-root`.
- Preset `vital_bass_newstyle`.
- Arreglo `newstyle-bass`.
- Nivel de `Bass` en `newstyle-1-loud` y reajuste de su master.
- Medida con Reaper real.
- Documento maestro (5.2 y 13; v2.28), `CHANGELOG.md` y `estado.md`.

**No entra:**
- Bajo en hardstyle, rawstyle y uptempo (decisión del usuario; la cola del bombo hace de bajo).
- Reverse bass.
- Bajo en las secciones que no son drop.
- Cambios de contrato, herramientas o puente.
- Herramienta de análisis por golpe (el perfil se mide con un script local, como la caída del bombo en F17).

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar.
- Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés; documentos en español.

**Constitución que aplica:**
- una prueba por contrato (4);
- las entradas son datos (14);
- la verificación se hace con código (17);
- audio de referencia solo en local (16).

**Medidas de las referencias** (2026-12-14).

Scripts en `/tmp/claude-1000/s/111664695755/scratchpad`, que se ejecutan con `python/analysis/.venv/bin/python -I` y los argumentos `<archivo> <inicioSeg> <largoSeg> <bpm>`:
- `beatprof.py`: energía media por octavos de golpe en las bandas sub (< 100 Hz), bass (100–300 Hz) y mid (300–2000 Hz), en dB respecto al máximo, con la rejilla anclada en el pico del sub del primer golpe;
- `offspec.py`: picos del espectro de la primera y la segunda mitad del golpe.

El perfil está medido sobre 8 compases del primer drop. Columnas: pasos 0 a 7 de cada golpe; el 0 es el golpe del bombo y el 4 el contratiempo.

| Referencia | Banda | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|---|
| Newstyle (Bondia Masia, 170) | sub | −2,3 | −0,6 | −1,6 | −17,6 | −2,4 | 0,0 | −0,8 | −1,5 |
| | bass | −11,6 | −14,7 | −17,1 | **0,0** | −2,3 | −4,0 | −3,8 | −6,7 |
| Hardstyle (160) | sub | −8,0 | −2,3 | −0,9 | −1,2 | −1,4 | −0,8 | 0,0 | −5,2 |
| | bass | −6,6 | −2,7 | −1,3 | −1,0 | −1,7 | −1,9 | −1,6 | 0,0 |
| Rawstyle (160) | sub | −1,3 | −2,8 | −3,0 | −1,7 | 0,0 | −1,0 | −2,1 | −2,1 |
| Uptempo (175) | sub | −9,8 | −2,4 | 0,0 | −0,5 | −3,7 | −4,6 | −4,3 | −4,3 |

Qué se lee en la tabla:
- **Newstyle:** el sub del bombo cae casi 18 dB justo antes del contratiempo (paso 3); ahí arranca el bajo (la banda bass tiene su máximo) y su sub vuelve a llenar la segunda mitad del golpe.
- **Hardstyle, rawstyle y uptempo:** la energía es casi plana en todo el golpe, sin un hueco ni un segundo ataque. Es la cola del bombo.

**Espectro del newstyle** (Bondia Masia, dos drops):
- primera mitad del golpe (bombo): fundamental en 48 Hz (G1) y el segundo armónico 18–20 dB por debajo;
- segunda mitad (bajo): fundamental en 51 Hz (G1, algo alta) y **tercer armónico en 151 Hz a −8,3 y −8,7 dB**, con los armónicos pares débiles (100 Hz a −22 dB).

Es una onda de armónicos impares, cuadrada o seno recortado, en Sol1. El croma de los graves en el contratiempo da G como nota principal en los dos drops: el bajo **no sigue una línea de acordes**, se queda en la raíz.

**Lo que hay hoy.**
- Patrones de bajo: `bass-offbeat` (octava 2, línea i-i-VI-VII, corcheas en el contratiempo), `bass-rolling` y `bass-long`.
- Modelo de patrón: `reaper/patterns/kick-4x4.json`. Con `octave` 1 y raíz `G`, `semitones` 0 suena en G1 (MIDI 31).
- Modelo de arreglo: `reaper/arrangements/hardcore-bass.json` (pista `Bass`) y `newstyle-kick.json` (con `styles`).
- Modelos de preset:
  - `vital_hardcore_bass.json` (sierra con filtro y envolvente seca);
  - `vital_kick_newstyle.json` (claves de Vital de una capa).
- Wavetables válidas de Vital (`libs/core/src/vital.ts`): `sine`, `triangle`, `square`, `saw` y `basic_shapes`.
- `reaper/mixes/newstyle-1-loud.json`: `levels { Kick: 0 }`, master `master_loud` (drive 90, threshold −12, ceiling −2,4). Medido con solo el bombo: −6,9 LUFS.
- `apply_mix` empareja por nombre de pista; los nombres sin pista salen en `missing`.

**Datos nuevos.**

Patrón `reaper/patterns/bass-offbeat-root.json`:
- `part` `bass`, 1 compás, `octave` 1;
- 4 notas en los tiempos 0,5, 1,5, 2,5 y 3,5, con `length` 0,5, `semitones` 0 y `velocity` 110;
- descripción: bajo de contratiempo en la raíz, sin línea, para estilos donde el bajo rellena el hueco entre golpes.

Preset `reaper/presets/vital_bass_newstyle.json`:
- `styles` `["newstyle"]`, instrumento de una capa;
- `osc1` con la wavetable `square` (armónicos impares);
- envolvente de amplitud con ataque 0, que cae antes del siguiente golpe;
- filtro paso bajo para dejar el tercer armónico y apagar los altos;
- algo de distorsión de Vital.
- Knobs, como mínimo:
  - `length`: decaimiento de la nota;
  - `cutoff`: brillo, que regula el tercer armónico;
  - `drive`.
- Descripción «provisional, sin medir» hasta T4. Después, lo medido y el efecto de cada knob.

Arreglo `reaper/arrangements/newstyle-bass.json`:
- `part` `bass`, `trackName` «Bass», `presets: ["vital_bass_newstyle"]`, `styles` `["newstyle"]`;
- `drop` → `bass-offbeat-root`, los demás roles en `null`;
- descripción: raíz `G`, contratiempo entre los golpes de `newstyle-kick`.

Receta `newstyle-1-loud`:
- `levels` gana `"Bass"` (el valor de partida lo fija T4 midiendo);
- los knobs del master se reajustan en T4;
- la descripción se actualiza con lo medido.

**Medida (T4).** La hace el hilo principal en Reaper real, en una pestaña vacía (File → New project tab, Ctrl+Alt+N), con un script MCP de una sola sesión. Modelos: `t18.mjs` y `t19.mjs` del scratchpad. Para el criterio 3:
- se renderiza el item del Drop 1 del bajo antes de llenar el bombo (el render del item es la mezcla maestra);
- el tercer armónico se mide con `offspec.py` (pico de 140–160 Hz frente al de 45–55 Hz), sobre el render entero porque no hay bombo.

## 3. Qué cambia, por carpeta

- `reaper/patterns/bass-offbeat-root.json`.
- `reaper/presets/vital_bass_newstyle.json`.
- `reaper/arrangements/newstyle-bass.json`.
- `reaper/mixes/newstyle-1-loud.json`.
- Pruebas en `libs/tools/src`, donde ya se prueban los patrones, presets, arreglos, `fill_structure` y recetas (busca `newstyle-kick` y `newstyle-1-loud`).
- `docs/reaper-copilot.md` (v2.28), `docs/CHANGELOG.md` y `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Solo newstyle** (decisión del usuario; descartado: un bajo en los cuatro, o un reverse bass que no sale de las referencias).
2. **Bajo en la raíz, sin línea** (descartado: reutilizar `bass-offbeat`, con la línea i-i-VI-VII). El croma de la referencia da G en el contratiempo.
3. **Octava 1, como el bombo** (descartado: la octava 2 de `bass-offbeat`). La fundamental medida está en G1 (51 Hz).
4. **Onda cuadrada con paso bajo** (descartado: sierra, que tiene armónicos pares). La referencia tiene impares fuertes y pares débiles.
5. **Solo en los drops** (descartado: también en intro y outro). En los cortes la referencia no tiene sub.

**Riesgos:**
- **Solapamiento con el bombo.** El bombo newstyle cae a −12 dB en 146 ms, y el contratiempo llega a los 176 ms a 170 BPM, así que hay poco margen. Si se nota el choque, se acorta `length` del bombo o se retrasa el ataque del bajo (son datos).
- **Una sola referencia clara.** Drogotest da un perfil ambiguo (la rejilla puede estar desplazada), así que el bajo se basa en Bondia Masia.
- **Sonoridad.** Con el bajo, el Drop 1 sube; el master `master_loud` se reajusta para no pasar de −6,1 LUFS ni del pico −1.

## 5. Tareas

- [x] **T1. Patrón y arreglo.**
  - `bass-offbeat-root.json` y `newstyle-bass.json`, este último con un preset provisional (T2) en el mismo commit si hace falta para que cargue.
  - Pruebas:
    - carga;
    - `list_patterns` con `part` `bass` y `style` `newstyle`;
    - `fill_structure` en `FakeDaw` con `newstyle-1` y `newstyle-bass` en `G`: 4 items alineados y primera nota 31 en el tiempo 0,5 del Drop 1.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Preset provisional.**
  - `vital_bass_newstyle.json` según la sección 2, con valores de partida razonables y la descripción «provisional, sin medir».
  - Prueba de carga y filtro por `newstyle`.
  - Si T1 ya lo creó, esta tarea solo completa knobs y pruebas.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Receta con el bajo.**
  - `"Bass"` en `newstyle-1-loud` con un nivel de partida de −6 dB.
  - Pruebas de carga y de `apply_mix` en `FakeDaw` con `Kick` y `Bass`: `missing` vacío.
  - Actualizar las pruebas que fijan los niveles de la receta, en el mismo commit.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Medida y ajuste** (Reaper real, pestaña vacía; la hace el hilo principal).
  - Criterios 3, 4 y 5: ajustar los knobs del bajo, el nivel de `Bass` y el master de la receta.
  - Actualizar las pruebas que fijan valores en el mismo commit que los datos.
  - Descripciones con lo medido y tabla en la sección 7 de este plan.
  - Dejar montado el Drop 1 con bombo, bajo y receta para la escucha (criterio 6).
  - Hecho cuando: criterios 3, 4 y 5 en `pass` y `pnpm check` en verde.
- [x] **T5. Documentos.**
  - Documento maestro v2.28:
    - 5.2: ampliación con el bajo de newstyle, y que en hardstyle, rawstyle y uptempo la cola del bombo hace de bajo, según la medida;
    - 13: criterio de F20.
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. `list_patterns` y `list_presets` con `newstyle` (criterio 1).
2. 170 BPM y `newstyle-1`:
   - `fill_structure` `newstyle-bass` en `G` y render del Drop 1 del bajo solo (criterios 2 y 3);
   - después, `newstyle-kick` y render de los dos juntos, con el perfil por golpe (criterio 4).
3. `apply_mix` `newstyle-1-loud` y render del Drop 1 (criterio 5).
4. El usuario escucha (criterio 6).

Después: `pnpm check:full` y `reviewer`. No toca el puente, el adaptador ni rutas, así que sin `reviewer-security`.

## 7. Medidas de T4

Reaper real, 170 BPM, `newstyle-1` en `G`. Pasos:
1. `fill_structure` `newstyle-bass`;
2. render del item del Drop 1 con solo el bajo;
3. `fill_structure` `newstyle-kick` y render del Drop 1 con los dos;
4. `apply_mix` `newstyle-1-loud` y otro render.

Script: `/tmp/claude-1000/s/111664695755/scratchpad/t20.mjs`, con `offspec.py` y `beatprof.py`. El llenado da 4 items alineados (desviación 0 ms) y `verify_task` da `duration` en `pass`.

| Variante (bajo: length / cutoff / drive / Volume; Bass en la receta; drive del master) | Bajo solo: pico / LUFS | 3.er armónico | Bombo+bajo: sub en los pasos 4–7 | Bass (100–300) paso 3 / paso 0 | Mezcla: LUFS / pico |
|---|---|---|---|---|---|
| Provisional: 0,15 / −12 / 6 / −6; −6; 90 | −11,1 / −27,3 | −8,8 | −25,3 / −40,0 / −9,5 / 0,0 | −10,0 / −15,3 | −6,4 / −2,3 |
| 0,3 / −12 / 12 / 0; 0; 90 | −1,0 / −13,4 | −9,1 | −1,6 / −3,5 / −6,9 / −4,1 | −3,0 / 0,0 | −4,4 / −2,2 |
| 0,4 / −12 / 16 / 0; 0; 90 | −0,2 / −9,5 | −9,5 | −4,9 / −6,5 / −9,8 / −6,9 | −5,1 / 0,0 | −4,0 / −1,3 |
| **0,3 / −6 / 12 / −2; 0; 30 (final)** | **−2,9 / −14,8** | **−6,7** | **0,0 / −1,8 / −5,2 / −4,2** | **−3,3 / 0,0** | **−7,5 / −2,2** |
| 0,3 / 0 / 12 / −2; 0; 30 | −2,9 / −14,8 | −8,3 | 0,0 / −1,6 / −5,0 / −5,0 | −3,4 / 0,0 | −7,5 / −2,1 |
| 0,3 / −6 / 20 / −2; 0; 30 | −2,0 / −10,3 | −7,4 | −3,6 / −5,6 / −9,0 / −5,1 | −5,3 / 0,0 | −6,6 / −2,2 |
| 0,25 / 6 / 20 / −2; 0; 30 | −2,0 / −10,9 | −9,2 | −3,7 / −5,3 / −8,6 / −7,1 | −6,2 / 0,0 | −6,8 / −2,2 |

**Criterios con la versión final:**
- **Criterio 3:** se cumple. Con el bajo solo, `sub` es la banda más fuerte (−12,1 frente a bass −17,6), el pico es −2,9 y el tercer armónico queda a −6,7 dB.
- **Criterio 4, el sub:** se cumple. En la segunda mitad del golpe queda a 0 / −1,8 / −5,2 / −4,2 dB del máximo.
- **Criterio 4, la banda de 100–300 Hz:** no se cumple en ninguna variante. Su máximo cae en el golpe del bombo, porque el bombo newstyle (con drive 12) tiene más energía en esa banda que el de la referencia, y el bajo queda unos 3 dB por debajo. El usuario decidió retirar este punto (sección 8).
- **Criterio 5:** se cumple. −7,5 LUFS (objetivo −7,1 ± 1), pico −2,2, `sub` como la banda más fuerte y `missing` vacío.

## 8. Decisiones del usuario

2026-12-14:
- **Retira** la segunda parte del criterio 4: que la banda 100–300 Hz tenga su máximo en la segunda mitad del golpe. Basta con que el sub rellene el contratiempo.
- **Criterio 6:** escuchó el Drop 1 con bombo, bajo y la receta `newstyle-1-loud` y lo aceptó como aproximación («sí, me vale»).
