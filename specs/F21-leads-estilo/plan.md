# F21-leads-estilo: plan

Rama: `fase/F21-leads-estilo`, desde `main` (F20 fusionada en la pull request #29). Fecha: 2026-12-14.

## 1. Alcance

**Leads por estilo.** Medimos en las referencias, por sección, dónde suena el lead, en qué registro, con qué notas y con qué ritmo (sección 2). Las conclusiones:

| Estilo | Qué hay |
|---|---|
| Hardstyle | Melodía en los breakdowns (registro de 4.ª octava, notas de Re# menor) y lead agudo en los drops (5.ª octava). |
| Rawstyle | Screech agudo y sucio en los drops (5.ª y 6.ª octava, cromatismo alrededor de la raíz). Melodía oscura y grave en el breakdown (3.ª y 4.ª octava). |
| Uptempo | Riff cromático alrededor de la raíz en drops y breaks (4.ª octava), como el del hardcore. |
| Newstyle | Lead débil en los drops (−9 a −10 dB respecto al total, casi sin tono detectable). Lo llevan las voces. |

**Propuesta:**
- leads para hardstyle, rawstyle y uptempo;
- **newstyle sin lead** en esta fase (sus cortes son cantados; un elemento para los cortes sería otra fase).
- Las melodías no se transcriben (no es fiable sacarlas de una mezcla): se escriben patrones propios con las notas, el registro y el ritmo medidos.
- Los presets son aproximaciones que el usuario retoca después. Live sigue aplazado.

**Criterio de salida (se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. **Filtros:** `list_patterns` con `part` `lead` y `style` de cada estilo devuelve su arreglo `<estilo>-lead`, y no `hardcore-lead` (salvo que el estilo lo comparta). `list_presets` con `style` incluye su preset de lead.
2. **Llenado:** por estilo, tras tempo, estructura `<estilo>-1` y `fill_structure` `<estilo>-lead` en su raíz, la pista `Lead` tiene un item por cada sección con lead (sección 2), cada uno alineado con su región (±1 ms).
3. **Lead solo** (render del Drop 1 y de un breakdown, antes de llenar otras partes):
   - la banda más fuerte es `mid` o `highMid`, y `bands.sub` queda al menos 30 dB por debajo de ella;
   - `peakDb` ≤ −1;
   - `duration` en `pass`;
   - la nota mediana (pyin, script local) cae a una octava o menos de la de la referencia en esa sección;
   - las 3 notas más presentes del croma están en la escala del estilo.
4. **Con la mezcla** (bombo, bajo si lo hay, lead y receta `<estilo>-1-loud` con su nivel de `Lead`):
   - el Drop 1 sigue a ±1 LUFS del objetivo de F19, con `peakDb` ≤ −1 y `sub` como la banda más fuerte;
   - la banda del lead (400–5000 Hz) respecto al total queda a ±3 dB de la referencia en el drop (hardstyle −6,4, rawstyle −9,3, uptempo −8,3 dB).
5. **Escucha:** el usuario escucha un drop y un breakdown de cada estilo y los acepta como aproximación.

**Entra:**
- 4 patrones nuevos:
  - `lead-hardstyle-melody` y `lead-hardstyle-drop`;
  - `lead-rawstyle-screech` y `lead-rawstyle-melody`.
- 2 presets nuevos: `vital_lead_hardstyle` y `vital_screech_rawstyle`.
- Para uptempo se reutiliza `vital_hard_lead`, con `styles` `["hardcore", "uptempo"]`, y los patrones cromáticos que ya existen.
- 3 arreglos: `hardstyle-lead`, `rawstyle-lead` y `uptempo-lead`.
- Nivel de `Lead` y reajuste del master en `hardstyle-1-loud`, `rawstyle-1-loud` y `uptempo-1-loud`.
- Medida con Reaper real.
- Documento maestro (5.2 y 13; v2.29), `CHANGELOG.md` y `estado.md`. Además se corrige en `estado.md` la línea que da F20 como pendiente.

**No entra:**
- Lead de newstyle.
- Transcripción de melodías.
- Leads por capas.
- Leads en intro, build, groove o pre-drop.
- Cambios de contrato, herramientas o puente.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar.
- Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés; documentos en español.
- **Toda prueba que fije un valor de datos va en el mismo commit que el dato.** Ningún commit con `pnpm check` en rojo.

**Constitución que aplica:**
- una prueba por contrato (4);
- las entradas son datos (14);
- la verificación se hace con código (17);
- audio de referencia solo en local (16).

**Medidas de las referencias** (2026-12-14). Script `/tmp/claude-1000/s/111664695755/scratchpad/leadsec.py` con el Python del venv. Para cada sección mide:
- la banda del lead: paso banda de 400 a 5000 Hz;
- su nivel en dB respecto al total;
- el centroide;
- los ataques por golpe;
- las 5 notas más presentes en el croma (C3–C7);
- la nota mediana y los percentiles 10–90 con pyin (110–1760 Hz, primeros 20 s).

| Estilo, sección | Lead re total | Centroide | Ataques/golpe | Croma (top 5) | Nota mediana (p10–p90) |
|---|---|---|---|---|---|
| Hardstyle, melodía (bar 33–72) | −4,0 | 1938 | 1,42 | A# F# C# G# D# | F#3 (D#3–D#4) |
| Hardstyle, drop 1 | −6,4 | 2171 | 1,41 | A# F# F B G# | F5 (F5–F#5) |
| Hardstyle, break | −2,5 | 2271 | 1,52 | A# D# G# B A | A#4 (A#2–F5) |
| Hardstyle, drop 2 | −7,3 | 2239 | 1,55 | A# G# A G B | A#2 (A#2–C#4) |
| Rawstyle, intro | −3,1 | 2329 | 1,47 | C F G B G# | C4 (F3–C4) |
| Rawstyle, drop 1 | −9,3 | 2331 | 1,14 | F# F G C B | F#5 (C#4–F#5) |
| Rawstyle, breakdown | −3,3 | 2369 | 1,68 | C F G B G# | C4 (F3–C4) |
| Rawstyle, drop 3 | −9,9 | 2401 | 1,14 | C C# B A A# | C#6 (C#5–F6) |
| Uptempo, intro | −0,4 | 1516 | 1,69 | G# G F C B | G#4 (F4–C5) |
| Uptempo, drop 1 | −8,3 | 1846 | 1,16 | F G F# A G# | F#4 (C4–A4) |
| Uptempo, break | −3,4 | 1873 | 1,37 | G# G F E F# | G#4 (F4–G#5) |
| Uptempo, drop 2 | −7,8 | 2180 | 0,89 | G G# A F D# | G#5 (F5–D#6) |
| Newstyle, drop 1 | −9,1 | 2224 | 1,89 | A B C# A# D | D5 (31 tramos con tono) |
| Newstyle, drop 2 | −9,8 | 2321 | 1,86 | G B C# D# C | C#5 |

Avisos sobre estas medidas:
- En los drops el bombo ensucia el croma y pyin.
- Las cifras orientan el registro y las notas; no transcriben.
- El centroide del lead sale entre 1,5 y 2,4 kHz en todos los estilos.

**Escalas de los criterios** (las 3 notas más presentes del croma deben estar en ellas):
- **Hardstyle**, Re# menor: D# F G# A# B C# F#. En la tabla, F es E#.
- **Rawstyle**, Fa menor con cromatismo: F G G# A# C C# D# más F# y B, que el screech usa.
- **Uptempo**, cromatismo alrededor de F: F F# G G# A C C# D# E.

**Lo que hay hoy.**
- `vital_hard_lead`: sierra de 7 voces, soft clip y caída de tono; knobs `drive`, `pitch_drop`, `detune` y `cutoff`; `styles` `["hardcore"]`.
- Patrones del hardcore, con 8 compases cada uno:
  - `lead-chromatic-drop`: octava 4, corcheas cromáticas sobre las raíces i-i-VI-VII;
  - `lead-chromatic-breakdown`: su versión lenta.
- Modelo de screech: `reaper/presets/vital_wobble.json`. Usa LFO 1 → `filter_1_cutoff` y los parámetros `LFO 1 Tempo` / `LFO 1 Sync`, `Filter 1 Resonance` y `Modulation 1 Amount`. Copia nombres y formatos de ahí.
- Fuentes y destinos de modulación válidos: `libs/core/src/vital.ts`.
- Roles de las estructuras:
  - `hardstyle-1`: Breakdown 1 (16), Breakdown 2 (8), Drop 1 (16) y Drop 2 (24);
  - `rawstyle-1`: Drop 1 (16), Breakdown (28), Drop 2 (8), Break (4, rol `breakdown`) y Drop 3 (20);
  - `uptempo-1`: Drop 1 (16), Break (12, rol `breakdown`) y Drop 2 (32).
- Raíces: hardstyle `D#`, rawstyle `F` y uptempo `F`.

**Patrones nuevos.** En los cuatro, `part` `lead`, 8 compases salvo `lead-rawstyle-screech` (4) y velocity 100 salvo donde se indique. Las notas se dan como `tiempo:duración:semitonos`.

`lead-hardstyle-melody` (octava 4; progresión i–VI–III–VII, 2 compases por acorde; unos 1,3 ataques por golpe):
- c1 `0:1:7, 1:0.5:5, 1.5:0.5:3, 2:1:5, 3:1:3`
- c2 `4:2:0, 6:1:3, 7:1:5`
- c3 `8:1:3, 9:0.5:0, 9.5:0.5:-2, 10:1:0, 11:1:-4`
- c4 `12:2:0, 14:1:-2, 15:1:0`
- c5 `16:1:10, 17:0.5:7, 17.5:0.5:5, 18:1:7, 19:1:3`
- c6 `20:2:7, 22:1:5, 23:1:3`
- c7 `24:1:5, 25:0.5:2, 25.5:0.5:3, 26:1:5, 27:1:7`
- c8 `28:2:3, 30:2:0`

`lead-hardstyle-drop`: las mismas notas en la octava 5, velocity 110.

`lead-rawstyle-screech` (octava 5, 4 compases, velocity 120; notas largas, porque el LFO del preset da el movimiento):
- c1 `0:1.5:0, 1.5:0.5:1, 2:1:0, 3:1:7`
- c2 `4:1.5:0, 5.5:0.5:1, 6:2:2`
- c3 `8:1.5:0, 9.5:0.5:1, 10:1:0, 11:1:7`
- c4 `12:1:7, 13:1:6, 14:2:0`

`lead-rawstyle-melody` (octava 3; Fa menor oscuro, entre Fa3 y Do4):
- c1 `0:1:7, 1:0.5:3, 1.5:0.5:2, 2:2:0`
- c2 `4:1:3, 5:1:2, 6:1:-1, 7:1:0`
- c3 `8:1:7, 9:1:8, 10:2:7`
- c4 `12:4:3`
- c5 a c7: las notas de c1 a c3 desplazadas 16 tiempos
- c8 `28:4:0`

**Presets nuevos** (Vital, instrumento primero en su pista). La descripción empieza por «Provisional, not measured.» hasta T5.

`vital_lead_hardstyle` (`styles` `["hardstyle"]`): lead tipo supersaw.
- `osc1` `saw`, 7 voces de unísono, filtro paso bajo y soft clip;
- envolvente con ataque 0,005 s, sustain alto y release de unos 0,2 s;
- knobs `detune`, `cutoff`, `drive` y `release`.

`vital_screech_rawstyle` (`styles` `["rawstyle"]`): sierra con distorsión fuerte.
- filtro paso banda o paso bajo con resonancia alta;
- `lfo_1 → filter_1_cutoff` sincronizado a 1/8 o 1/16, que da el «chillido»;
- knobs `drive`, `cutoff`, `resonance` y `wobble` (cantidad de la modulación).

**Arreglos** (`part` `lead`, `trackName` «Lead», `styles` de su estilo; los roles no listados van a `null`):

| Arreglo | Preset | `drop` | `breakdown` | Items |
|---|---|---|---|---|
| `hardstyle-lead` | `vital_lead_hardstyle` | `lead-hardstyle-drop` | `lead-hardstyle-melody` | 4 (Breakdown 1, Drop 1, Breakdown 2, Drop 2) |
| `rawstyle-lead` | `vital_screech_rawstyle` | `lead-rawstyle-screech` | `lead-rawstyle-melody` | 5 (Drop 1, Breakdown, Drop 2, Break, Drop 3) |
| `uptempo-lead` | `vital_hard_lead` | `lead-chromatic-drop` | `lead-chromatic-breakdown` | 3 (Drop 1, Break, Drop 2) |

**Recetas:** `"Lead"` en `hardstyle-1-loud`, `rawstyle-1-loud` y `uptempo-1-loud`, con −10 dB de partida. El master se reajusta en T5.

**Medida (T5).** La hace el hilo principal en Reaper real, en una pestaña vacía, con scripts MCP de una sola sesión. Modelos en el scratchpad: `t18.mjs`, `t19.mjs` y `t20.mjs`, y los scripts `leadsec.py` (sobre el render) y `beatprof.py`.

## 3. Qué cambia, por carpeta

- `reaper/patterns/`: 4 patrones nuevos.
- `reaper/presets/`:
  - `vital_lead_hardstyle.json` y `vital_screech_rawstyle.json`, nuevos;
  - `vital_hard_lead.json`, que gana `uptempo` en `styles`.
- `reaper/arrangements/`: 3 arreglos nuevos.
- `reaper/mixes/`: las 3 recetas de hardstyle, rawstyle y uptempo.
- Pruebas en `libs/tools/src`, donde ya se prueban patrones, presets, arreglos, `fill_structure` y recetas.
- `docs/reaper-copilot.md` (v2.29), `docs/CHANGELOG.md` y `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Newstyle sin lead** (descartado: inventar uno). En la referencia, el lead de los drops apenas aparece y los cortes son cantados. Esta decisión necesita la confirmación del usuario al aprobar el plan.
2. **Patrones propios con notas, registro y ritmo medidos** (descartado: transcribir la melodía de la mezcla, que no es fiable y además copiaría una obra ajena).
3. **Uptempo reutiliza el lead y los riffs cromáticos del hardcore** (descartado: un preset nuevo). Las notas medidas (cromatismo alrededor de F en la 4.ª octava) coinciden con esos riffs.
4. **El screech de rawstyle se hace con un LFO al filtro** (descartado: automatización, que no existe en el copiloto).
5. **Leads solo en drops y breakdowns** (descartado: también en intro y build).

**Riesgos:**
- **Mezcla.** El lead añade medios y puede mover el LUFS del drop. Se reajustan el nivel de `Lead` y el master de cada receta (son datos).
- **Medidas con ruido.** pyin y el croma en mezclas son aproximados. El criterio usa una octava de margen y el top 3 dentro de una escala amplia.
- **Gusto.** Hardstyle y rawstyle dependen mucho del sonido del lead. La escucha decide, y el usuario lo retoca después.

## 5. Tareas

- [x] **T1. Patrones.**
  - Los 4 patrones según la sección 2, con pruebas de carga: número de notas, octava, compases y que ninguna nota sale del patrón.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T2. Presets provisionales.**
  - `vital_lead_hardstyle` y `vital_screech_rawstyle`, y `uptempo` en `vital_hard_lead`.
  - Pruebas de carga y de filtro por estilo.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Arreglos.**
  - Los 3 arreglos.
  - Pruebas:
    - `list_patterns` por estilo;
    - `fill_structure` en `FakeDaw` por estilo: número de items de la tabla y alineación;
    - actualizar los recuentos.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Recetas con el lead.**
  - `"Lead": -10` en las 3 recetas.
  - Pruebas de carga y de `apply_mix` con `Kick` y `Lead`: `missing` vacío.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T5. Medida y ajuste** (Reaper real, pestaña vacía; la hace el hilo principal).
  - Criterios 2 a 4 por estilo: ajustar los knobs de los presets, el nivel de `Lead` y el master de las recetas.
  - Pruebas actualizadas en el mismo commit que los datos.
  - Descripciones con lo medido y tabla en la sección 7.
  - Escucha del usuario (criterio 5), estilo a estilo.
  - Hecho cuando: criterios 2 a 4 en `pass` y `pnpm check` en verde.
- [x] **T6. Documentos.**
  - Documento maestro v2.29:
    - 5.2: ampliación con los leads por estilo y newstyle sin lead;
    - 13: criterio de F21.
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas; F20 fusionada en #29).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. `list_patterns` y `list_presets` por estilo (criterio 1).
2. Para cada estilo:
   - tempo, estructura y `fill_structure` `<estilo>-lead`;
   - render del Drop 1 y de un breakdown del lead solo (criterios 2 y 3);
   - después, bombo y receta, y render del Drop 1 (criterio 4).
3. El usuario escucha (criterio 5).

Después: `pnpm check:full` y `reviewer`. No toca el puente, el adaptador ni rutas, así que sin `reviewer-security`.

## 7. Medidas de T5

Reaper real. Para cada estilo: tempo, estructura `<estilo>-1` y `fill_structure` `<estilo>-lead` en su raíz. Después:
1. render del Drop 1 y de un breakdown con el lead solo, medidos con `analyze_audio`, `verify_task` y `leadsec.py`;
2. `fill_structure` `<estilo>-kick`, `apply_mix` `<estilo>-1-loud` y render del Drop 1.

Script: `/tmp/claude-1000/s/111664695755/scratchpad/t21.mjs`. Los items quedan alineados (desviación 0 ms) y `duration` da `pass` en todos los renders.

**Valores finales:**
- `vital_lead_hardstyle`: `cutoff` 60 y `drive` 6.
- `vital_screech_rawstyle`: `cutoff` 60.
- `vital_hard_lead`: sin cambios; es el preset del hardcore.
- Recetas:

| Receta | Lead (dB) | drive del master | threshold | ceiling |
|---|---|---|---|---|
| `hardstyle-1-loud` | 0 | 75 | −12 | −2,1 |
| `rawstyle-1-loud` | −7 | 75 | −12 | −2,2 |
| `uptempo-1-loud` | 0 | 80 | −12 | −2,0 |

| Estilo, render | Banda más fuerte | Separación con el sub | Pico | Nota mediana (p10–p90) | Croma top 3 | Lead re total |
|---|---|---|---|---|---|---|
| Hardstyle, Drop 1 lead solo | mid | 39,3 | −5,8 | F#5 (D5–A#5) | F# D# G | |
| Hardstyle, Breakdown 1 lead solo | lowMid | 35,7 | −6,3 | F#4 (D#4–A#4) | A# F# D# | |
| Hardstyle, Drop 1 mezcla | sub | | −1,8 | | | −8,0 (ref −6,4) |
| Rawstyle, Drop 1 lead solo | mid | 34,6 | −1,6 | F5 (F5–C6) | F F# E | |
| Rawstyle, Breakdown lead solo | bass | 35,3 | −1,9 | G#3 (F3–C4) | C G# B | |
| Rawstyle, Drop 1 mezcla | sub | | −1,3 | | | −11,0 (ref −9,3) |
| Uptempo, Drop 1 lead solo | mid | 32,5 | −6,3 | F4 (C#4–A4) | F F# G# | |
| Uptempo, Break lead solo | lowMid | 33,6 | −6,2 | E4 (C#4–F#4) | F E F# | |
| Uptempo, Drop 1 mezcla | sub | | −1,4 | | | −8,2 (ref −8,3) |

LUFS del Drop 1 con la mezcla:
- hardstyle −4,6 (objetivo −4,7);
- rawstyle −4,8 (−4,7);
- uptempo −4,2 (−4,5).

En los tres, `sub` es la banda más fuerte y `missing` sale vacío.

**Ajustes:**
- **Con los valores provisionales** (Lead −10, master de F19), el lead quedaba de 15 a 16 dB por debajo del total, y el pico del uptempo era −0,7.
- **Con Lead a 0** se pasaba: la sonoridad subía hasta −1,4 LUFS. Se bajó la distorsión del master y se reajustó cada estilo.
- **Hardstyle:** con `drive` 12, la separación con el sub en el breakdown bajaba a 29,3 dB (por debajo de 30). Con `drive` 6 y el Lead a 0 dB cumple.
- **Subir `cutoff` a 60** aclara el lead, pero no cambia la banda más fuerte en los breakdowns.

**Criterio 3:**
- se cumple en los drops, salvo la escala en el de rawstyle (sección 8);
- croma de los drops, revisado el 2026-12-15 con la energía por nota de una FFT larga (300–1200 Hz) sobre los renders del lead solo, porque el croma CQT de la tabla mezcla notas vecinas:
  - hardstyle: D#, F# y G# o A# (casi empatadas), en la escala; el G de la tabla es un artefacto del método;
  - rawstyle: F, F# y E (E con cerca de la mitad de energía que F), y E no está en la escala ni en el patrón. Causa probable, sin comprobar: el unísono desafinado y la distorsión del preset;
- en los breakdowns, la banda más fuerte es `lowMid` o `bass`, porque las melodías van en el registro de la referencia (F3–A#4) y su fundamental cae en esas bandas. El usuario cambió el criterio (sección 8).

**Criterio 4:** se cumple en los tres estilos.

## 8. Decisiones del usuario

2026-12-14:
- **Cambio del criterio 3 en los breakdowns.** En lugar de «la banda más fuerte es `mid` o `highMid`», basta con que `bands.sub` quede al menos 30 dB por debajo de la banda más fuerte y que el registro coincida con el de la referencia. En los drops se mantiene el criterio original.
- **Criterio 5, hardstyle:** escuchó el Drop 1 y el Breakdown 1 con lead, bombo y receta, y lo aceptó («está bien»).

2026-12-15:
- **Criterio 5, rawstyle y uptempo:** escuchó cada estilo con lead, bombo y receta, y los aceptó. Montados de nuevo, el Drop 1 medía −4,8 LUFS y pico −1,5 dB (rawstyle) y −4,2 y −1,6 (uptempo), con `sub` como la banda más fuerte (el pico varía unas décimas entre renders; las recetas citan el de T5).
- **Excepción del criterio 3, rawstyle:** acepta que E esté entre las 3 notas más presentes del Drop 1, fuera de la escala: es un screech sucio a propósito y una base para retocar.
