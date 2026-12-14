# F18-estilos: plan

Rama: `fase/F18-estilos`, apilada sobre `fase/F17-newstyle` (pull request #26 abierta). Fecha: 2026-12-14.

## 1. Alcance

**Primeros datos de hardstyle, rawstyle y uptempo:** una estructura, un bombo de una capa y su arreglo por estilo, sacados de una canción de referencia por estilo. Solo datos: no cambian contratos, herramientas ni el puente (F17 ya añadió `styles` y los filtros).

Decisiones del usuario (2026-12-14):
- **Una canción por estilo** en `workspace/referencias/` (ignorado por git; constitución 16).
  - Hardstyle: *Act of Rage & E-Life – Uncharted*.
  - Rawstyle: *Dual Damage & The Dark Horror – Angel & Demon*.
  - Uptempo: *The Dark Horror & Lekkerfaces – Psycho Mode*, que sustituye a *KCKPRN*.
  - Hardcore: *Angerfist – Solid Stigma* solo confirma `hardcore-2` (190 BPM, Sol# menor, forma parecida) y no genera datos.
- **Tempos:** hardstyle 155, rawstyle 165 y uptempo 175 («así le damos un poco más de alegría»). Las referencias se midieron a 160, 160 y 175.
- **Los presets son aproximaciones:** el usuario los edita a mano. Basta con que cumplan el criterio medido y una escucha rápida, sin rondas largas de ajuste.
- **Live (fase 4) sigue aplazado.**

**Criterio de salida (se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. **Filtros:**
   - `list_structures` con `style` igual a `hardstyle`, `rawstyle` o `uptempo` devuelve solo `<estilo>-1`.
   - `list_patterns` con `part` `kick` y ese `style` devuelve solo `<estilo>-kick` como arreglo.
   - `list_presets` con ese `style` incluye `vital_kick_<estilo>` y los genéricos, y no los bombos de otros estilos.
2. **Llenado:** para cada estilo, tras `set_tempo` (155, 165 o 175) y `create_song_structure` `<estilo>-1`, `fill_structure` `<estilo>-kick` en su raíz crea la pista `Kick` con `vital_kick_<estilo>`. Hay un item MIDI por cada sección con bombo (sección 2), cada uno alineado con su región (±1 ms).
3. **Medida:** el render del item del Drop 1 de cada estilo cumple:
   - en `analyze_audio`, `bands.sub` es la banda más fuerte y `peakDb` ≤ −1;
   - `duration` en `pass` con `verify_task` (±20 ms);
   - la caída a −12 dB, medida con el script de F17, es al menos 200 ms en uptempo y al menos 250 ms en hardstyle y rawstyle, en todos los casos más larga que la de `vital_kick_newstyle` (146 ms);
   - el rawstyle tiene más `bands.mid` + `bands.highMid` respecto a `bands.sub` que el hardstyle (más sucio).
4. **Escucha:** el usuario escucha el Drop 1 de cada estilo y lo acepta como aproximación de partida. Si no, se cambian los knobs: son datos.

**Entra:**
- `reaper/structures/hardstyle-1.json`, `rawstyle-1.json` y `uptempo-1.json`.
- `reaper/presets/vital_kick_hardstyle.json`, `vital_kick_rawstyle.json` y `vital_kick_uptempo.json`.
- `reaper/arrangements/hardstyle-kick.json`, `rawstyle-kick.json` y `uptempo-kick.json`.
- Pruebas de carga y de llenado con `FakeDaw`.
- Medida con Reaper real.
- Documento maestro (5.2 y 13; v2.26), `CHANGELOG.md` y `estado.md`.

**No entra:**
- Bajo, leads, screeches, melodías, voces ni otras partes de estos estilos (después, como datos).
- Bombo de varias capas: se añade como datos si la escucha lo pide.
- Recetas de mezcla por estilo.
- Cambios de contrato, herramientas o puente.
- Live.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar.
- Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés; documentos en español.
- Reaper 7.86 en Windows, puente protocolo v7 (`pnpm reaper:bridge`).
- Para medir con Reaper hace falta una pestaña vacía: el usuario la abre con File → New project tab (Ctrl+Alt+N).
- Las herramientas MCP se llaman desde un script de una sola sesión en el scratchpad `/tmp/claude-1000/s/111664695755/scratchpad` (modelo: `t6.mjs` o `demo-f16.mjs`).
- El script de caída es `/tmp/claude-1000/s/111664695755/scratchpad/kick_decay.py`; su método está en la sección 7 de `specs/F17-newstyle/plan.md`.
  - Uso: `python/analysis/.venv/bin/python -I kick_decay.py <archivo> <inicioSeg> <largoSeg> <bpm>`.

**Constitución que aplica:** una prueba por contrato (4), las entradas son datos (14), la verificación se hace con código (17), audio de referencia solo en local (16).

**Lo que hay (F17).**
- Los presets, arreglos y estructuras aceptan `styles` (de `MUSIC_STYLES`); sin `styles`, el elemento es genérico.
- Los cargadores validan al arrancar; Nx cuenta `reaper/**/*.json` como entrada de las pruebas.
- **Modelos a copiar:**
  - `reaper/presets/vital_kick_newstyle.json`: bombo de una capa con caída corta. Tiene las mismas claves de Vital que hay que usar: seno, `env_2 → osc_1_transpose`, `Envelope 1 Decay` = `length`, `Distortion Drive` = `drive` y `Modulation 1 Amount` = `pitch`.
  - `reaper/presets/vital_kick_tail.json`: cola larga; usa `Envelope 1 Release` también con `length`, para que suene más allá de la nota.
  - `reaper/arrangements/newstyle-kick.json`.
  - `reaper/structures/newstyle-1.json`.
- Medida de `vital_kick_newstyle` en F17: −12 dB a 146 ms. `vital_kick_tail` con su cadena (`eq_sub_boost` y `distortion_hard`) da 305 ms a 170 BPM.
- Patrones: `kick-4x4` (un golpe por negra) y `kick-8ths`. Raíces válidas: `NOTE_NAMES` (`C` … `B`, con `#`).
- Roles: `intro`, `groove`, `build`, `pre_drop`, `drop`, `breakdown`, `bridge`, `outro`.

**Medidas de las referencias** (`analyze_audio`, `analyze_structure`, el script de caída y la energía del sub por cada 4 compases; 2026-12-14):

| | Hardstyle (Uncharted) | Rawstyle (Angel & Demon) | Uptempo (Psycho Mode) |
|---|---|---|---|
| Tempo medido (videoclip) | 159,95 | 159,95 | 175,2 (separación entre bombos 342 ms en los dos drops) |
| Tempo elegido | 155 | 165 | 175 |
| Tonalidad | Re# menor | Fa menor | Fa menor |
| LUFS / pico | −4,7 / +3,7 | −4,7 / +4,4 | −4,5 / +3,9 |
| Bandas | sub la más fuerte | sub −7,0 (la más fuerte) | sub −6,3, bass −14,7, lowMid −10,8, mid −11,2 |
| −12 dB / −24 dB (8 compases del Drop 1) | 316 / 337 ms | 338 / 346 ms | 221 / 285 ms (Drop 2: 284 / 284) |
| Centroide | 6013 Hz | 4447 Hz | 224 Hz en el Drop 1, 3769 Hz en el Drop 2 |

Los valores de −12 y −24 dB del hardstyle y el rawstyle quedan casi en el tope (el siguiente golpe, 375 ms a 160 BPM): son colas largas con tono.

**Formas detectadas** (compás de inicio × longitud):
- **Uncharted (131 compases):**
  - 1–20: intro;
  - 21–32: melodía sin sub;
  - 33–72: melodía y subida;
  - 73–76: pre-drop (sub −22 dB);
  - drop 77×16;
  - break 93×12;
  - drop 105×24;
  - outro desde 129.

  La versión de videoclip tiene la intro alargada.
- **Angel & Demon (120 compases):**
  - intro 1×24;
  - bombo 25×12;
  - subida 37×8;
  - drop 45×16;
  - breakdown 61×28;
  - drop 89×8;
  - corte 97×4;
  - drop 101×20.
- **Psycho Mode (106 compases):**
  - intro 1×8;
  - subida 9×24 (bloques de 4 con el sub variable);
  - drop 33×16;
  - break 49×12;
  - groove o anti-clímax 61×8;
  - pre-drop 69×4;
  - drop 73×34 hasta el final, sin outro.

**Estructuras (4/4; el `suggestedBpm` es el tempo elegido; cada una con `styles` de su estilo).**

`hardstyle-1` (155 BPM, 112 compases):

| Sección | Compases | Rol |
|---|---|---|
| Intro | 16 | intro |
| Breakdown 1 | 16 | breakdown |
| Build-up | 16 | build |
| Pre-drop 1 | 4 | pre_drop |
| Drop 1 | 16 | drop |
| Breakdown 2 | 8 | breakdown |
| Pre-drop 2 | 4 | pre_drop |
| Drop 2 | 24 | drop |
| Outro | 8 | outro |

`rawstyle-1` (165 BPM, 128 compases):

| Sección | Compases | Rol |
|---|---|---|
| Intro | 24 | intro |
| Kick section | 12 | groove |
| Build-up | 8 | build |
| Drop 1 | 16 | drop |
| Breakdown | 28 | breakdown |
| Drop 2 | 8 | drop |
| Break | 4 | breakdown |
| Drop 3 | 20 | drop |
| Outro | 8 | outro |

`uptempo-1` (175 BPM, 112 compases):

| Sección | Compases | Rol |
|---|---|---|
| Intro | 8 | intro |
| Build-up | 24 | build |
| Drop 1 | 16 | drop |
| Break | 12 | breakdown |
| Anti-climax | 8 | groove |
| Pre-drop | 4 | pre_drop |
| Drop 2 | 32 | drop |
| Outro | 8 | outro |

El outro de 8 compases de `uptempo-1` no está en la referencia: se añade para poder mezclar.

**Arreglos (`part` `kick`, `trackName` «Kick», `presets: ["vital_kick_<estilo>"]`, `styles` del estilo).**
- Todos los roles en `null` salvo:
  - hardstyle: `drop` → `kick-4x4`;
  - rawstyle: `drop` y `groove` → `kick-4x4`;
  - uptempo: `drop` y `groove` → `kick-4x4`.
- Items esperados:
  - hardstyle: 2 (Drop 1 y Drop 2);
  - rawstyle: 4 (Kick section y Drops 1 a 3);
  - uptempo: 3 (Drop 1, Anti-climax y Drop 2).
- Raíz en la descripción: hardstyle `D#`, rawstyle `F` y uptempo `F`.

**Bombos (Vital, una capa, mismas claves que `vital_kick_newstyle`; knobs `length`, `pitch` y `drive` con descripción, unidad, mínimo, máximo y valor por defecto).**
- `vital_kick_hardstyle`: cola larga y con tono (Release ligado a `length`, como `vital_kick_tail`), caída de tono marcada (el «punch») y distorsión media.
- `vital_kick_rawstyle`: igual de largo, más distorsión (más mid y highMid) y algo más de caída de tono.
- `vital_kick_uptempo`: algo más corto (la negra a 175 BPM dura 343 ms), muy distorsionado y con mucha caída de tono.
- La descripción de cada uno dice «provisional, sin medir» hasta T5. Después documenta lo medido y el efecto de cada knob, como los demás bombos.

## 3. Qué cambia, por carpeta

- `reaper/structures/`, `reaper/presets/` y `reaper/arrangements/`: 9 JSON nuevos.
- Pruebas de carga y de llenado donde ya se prueban `newstyle-1` y `newstyle-kick`: búscalas con `grep -rn "newstyle-kick" libs apps`.
- `docs/reaper-copilot.md` (v2.26), `docs/CHANGELOG.md` y `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Tempos del usuario, no los medidos** (descartado: 160 en hardstyle y rawstyle). Las referencias solo dan la forma y el carácter.
2. **Bombo de una capa por estilo** (descartado: capas click, punch y tail como en hardcore). Es una aproximación, y las capas se añaden como datos si hacen falta.
3. **Psycho Mode sustituye a KCKPRN** como referencia de uptempo (decisión del usuario).
4. **Formas regularizadas a bloques de 4 u 8 compases** (descartado: copiar el videoclip tal cual, con intros alargadas para el vídeo).
5. **El criterio compara con newstyle y entre rawstyle y hardstyle** (descartado: un rango absoluto ajustado). Con una referencia por estilo y el bajo mezclado con el bombo, la caída absoluta es aproximada; las comparaciones en el mismo clip sí discriminan.

**Riesgos:**
- **Una referencia por estilo:** las estructuras son un primer punto de partida.
- **Caída en el tope:** en hardstyle y rawstyle la caída llega casi al siguiente golpe. El criterio pide un mínimo, no un máximo.
- **Rawstyle frente a hardstyle:** en Vital la diferencia sale sobre todo de `drive` y `pitch`. Si la medida no los separa, se sube `drive` del rawstyle.

## 5. Tareas

- [x] **T1. Estructuras.**
  - Los tres JSON de estructura según la sección 2.
  - Prueba de carga de cada uno: compases totales, número de secciones y `styles`.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_structures '{"style":"rawstyle"}'` devuelve solo `rawstyle-1`.
- [x] **T2. Bombos y arreglos provisionales.**
  - Los tres presets (valores de partida razonables, descripción «provisional, sin medir») y los tres arreglos.
  - Pruebas de carga.
  - Prueba de `fill_structure` en `FakeDaw` por estilo: número de items y alineación con las regiones, según la sección 2.
  - Prueba de filtros: `list_presets` con `style` `uptempo` no incluye `vital_kick_hardstyle`, `vital_kick_rawstyle`, `vital_kick_newstyle` ni `vital_kick_tail`.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Bombos medidos** (Reaper real, pestaña vacía; la hace el hilo principal o el implementador con el usuario delante).
  - Efecto de cada knob con `pnpm presets:measure vital_kick_<estilo>`.
  - Por estilo, en una sesión MCP:
    - `set_tempo`, `create_song_structure`, `fill_structure` en su raíz;
    - render del item del Drop 1, `analyze_audio`, `verify_task` y script de caída.
  - Ajustar los knobs hasta el criterio 3.
  - Descripciones con lo medido y tabla de medidas en la sección 7 de este plan.
  - Entre estilos hace falta una pestaña vacía (o deshacer).
  - Dejar el último estilo lleno para la escucha (criterio 4).
  - Hecho cuando: criterio 3 en `pass` para los tres y `pnpm check` en verde.
- [x] **T4. Documentos.**
  - Documento maestro v2.26:
    - 5.2: ampliación con los datos de hardstyle, rawstyle y uptempo;
    - 13: criterio de F18.
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. Llamar a `list_structures`, `list_patterns` y `list_presets` con cada estilo nuevo (criterio 1).
2. Para cada estilo:
   - tempo, estructura y `fill_structure` `<estilo>-kick`: pista `Kick` con sus items alineados (criterio 2);
   - render del Drop 1, `analyze_audio`, `verify_task` y caída (criterio 3).
3. El usuario escucha el Drop 1 de cada estilo (criterio 4).

Después: `pnpm check:full` y `reviewer`. No toca el puente, el adaptador ni rutas, así que sin `reviewer-security`.

## 7. Medidas de T3

Reaper real, cada estilo con su tempo, su estructura y `fill_structure` `<estilo>-kick` en su raíz. Se renderiza el item del Drop 1 (16 compases) con solo la pista `Kick`. La caída se mide con `kick_decay.py` sobre los 8 primeros compases. Los items quedan alineados con su región (desviación 0 ms). `verify_task` (`target` con el BPM y 16 compases) da `duration` y `tempo` en `pass` en todos los renders. «Suciedad» = (`mid` + `highMid` en potencia) − `sub`, en dB: cuanto más alto, más sucio.

| Variante | length | pitch | drive | sub / bass / mid (dB) | pico | LUFS | −12 dB (ms) | −24 dB (ms) | Suciedad |
|---|---|---|---|---|---|---|---|---|---|
| Hardstyle provisional | 0,35 | 0,25 | 12 | −14,4 / −18,9 / −41,0 | −4,5 | −17,5 | 121 | 208 | −25,9 |
| Hardstyle | 0,6 | 0,25 | 12 | −11,4 / −18,6 / −40,7 | −4,4 | −15,8 | 223 | 342 | −28,6 |
| **Hardstyle final** (155 BPM, D#) | **0,8** | **0,25** | **16** | **−7,9 / −17,0 / −38,3** | **−4,0** | **−12,9** | **342** | **344** | **−29,9** |
| Rawstyle provisional | 0,35 | 0,3 | 18 | −13,2 / −18,1 / −34,8 | −6,1 | −16,0 | 144 | 242 | −21,5 |
| **Rawstyle final** (165 BPM, F) | **0,8** | **0,4** | **20** | **−8,4 / −16,8 / −30,4** | **−5,4** | **−12,3** | **324** | **324** | **−21,8** |
| Uptempo provisional | 0,25 | 0,35 | 18 | −14,6 / −19,1 / −33,9 | −6,2 | −17,0 | 99 | 149 | −19,2 |
| **Uptempo final** (175 BPM, F) | **0,5** | **0,35** | **20** | **−10,0 / −18,0 / −32,4** | **−5,9** | **−13,9** | **254** | **300** | **−22,3** |
| Uptempo | 0,6 | 0,5 | 20 | −9,2 / −18,1 / −27,9 | −5,7 | −13,1 | 300 | 300 | −18,4 |

**Criterio 3 con los valores por defecto:** se cumple en los tres.
- `sub` es la banda más fuerte.
- El pico queda en −4,0, −5,4 y −5,9 dB (≤ −1).
- La caída a −12 dB es de 342 ms (hardstyle) y 324 ms (rawstyle), los dos ≥ 250, y de 254 ms en uptempo, ≥ 200. Las tres son más largas que la de newstyle (146 ms).
- El rawstyle es más sucio que el hardstyle (−21,8 frente a −29,9 dB).

**Probado y descartado:** añadir `distortion_hard` al arreglo.
- Sube el sub a unos 0 dB, el pico a 0 dB (no cumple ≤ −1) y los LUFS a −3/−6.
- La relación entre bandas apenas cambia (centroide de 90 a 260 Hz).
- Los arreglos se quedan con solo el sinte, como dice la sección 2.

**Limitación:** los centroides de los renders (70–90 Hz) quedan muy por debajo de los de las referencias (4–6 kHz). En las referencias el bombo suena con screeches, leads y un procesado más duro. Los bombos son una aproximación de cuerpo y cola; el brillo se añade a mano o con otras capas (decisión del usuario: los presets son puntos de partida).

## 8. Decisión del usuario sobre el criterio 4

2026-12-14: el usuario escuchó el Drop 1 del hardstyle, del rawstyle y del uptempo y los aceptó como aproximación de partida («sí, está bien»). Los acercará a mano a las referencias; cuando lo haga, se miden los valores nuevos con el mismo método (sección 7) y se apuntan en las descripciones de los presets y aquí.
