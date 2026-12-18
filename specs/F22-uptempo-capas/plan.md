# F22-uptempo-capas: plan

Rama: `fase/F22-uptempo-capas`, desde `main` (F21 fusionada en la pull request #30). Fecha: 2026-12-17.

## 1. Alcance

**Bombo de uptempo por capas, en pistas separadas, y una segunda estructura de uptempo a 160 BPM.** Amplía la sección 5.2 del documento maestro (datos por estilo, v2.26 a v2.29). Solo datos: no cambian contratos, herramientas ni el puente.

Origen:
- regla del usuario (2026-12-15): un bombo va siempre en pistas separadas, como mínimo click, punch y tail, en todos los estilos;
- referencia nueva de uptempo, solo en local (constitución 16), medida el 2026-12-17 (sección 2).

**Entra:**
- 2 patrones: `kick-4x4-long` y `kick-4x4-break`.
- 3 presets: `vital_kick_punch_uptempo`, `vital_kick_sub_uptempo` y `vital_kick_tail_uptempo`. El click reutiliza `vital_kick_click`.
- 4 arreglos: `uptempo-kick-click`, `uptempo-kick-punch`, `uptempo-kick-sub` y `uptempo-kick-tail`.
- 1 estructura: `uptempo-2` (160 BPM, 96 compases).
- 1 receta nueva, `uptempo-2-loud`, y `uptempo-1-loud` pasada a las cuatro pistas.
- Retirada del bombo de una capa: `uptempo-kick` y `vital_kick_uptempo`.
- Medida en Reaper real, escucha y documentos (maestro v2.30).

**No entra:**
- Capas para hardstyle, rawstyle y newstyle (otra fase, si esta convence).
- Lead nuevo. `uptempo-lead` sirve para `uptempo-2` por roles. La melodía en la 5.ª octava de la referencia queda apuntada.
- Sidechain, automatización, voces y relleno del compás de hueco.

**Criterio de salida** (se añade a la fila de la fase 5 de la sección 13). Desde Claude Code en modo `agent`, con un proyecto vacío:
1. **Filtros.** Con `style` `uptempo`:
   - `list_structures` devuelve `uptempo-1` y `uptempo-2`;
   - `list_patterns` con `part` `kick` devuelve los 4 arreglos y no `uptempo-kick`;
   - `list_presets` incluye los 3 presets nuevos y `vital_kick_click`.
2. **Llenado.** En `uptempo-2` a 160 BPM en `F`, cada arreglo crea su pista con 3 items (Drop 1, Drop 2 y Outro), alineados con su región (±1 ms). En `uptempo-1` a 175 son 4 (Drop 1, Anti-climax, Drop 2 y Outro).
3. **Forma del golpe.** Render del Drop 1 de `uptempo-2` con las 4 pistas, sin lead y sin master, medido con `kick_phases.py` (mediana de los golpes):

   | Fase (desde el golpe) | Medida | Referencia | Se acepta |
   |---|---|---|---|
   | Ataque, 0–100 ms | mid − sub | +3,4 dB | ≥ 0 |
   | Sub, 125–235 ms | mid − sub | −28,4 dB | ≤ −18 |
   | Cola, 260–365 ms | mid − sub | −1,0 dB | entre −12 y +3 |
   | Cola frente a fase de sub | sub − sub | −6,8 dB | entre −12 y −3 |

   Además, `peakDb` ≤ −1 y `duration` y `tempo` en `pass`.
4. **Mezcla.** Con `uptempo-lead` y su receta, el Drop 1 cumple `peakDb` ≤ −1, `sub` como banda más fuerte, `missing` vacío y sonoridad a ±1 LUFS del objetivo: −4,1 en `uptempo-2-loud` y −4,5 en `uptempo-1-loud`.
5. **Escucha.** El usuario escucha el Drop 1 de las dos estructuras y lo acepta como punto de partida para retocar a mano.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés; documentos en español.
- **Toda prueba que fije un dato va en el mismo commit que el dato.** Ningún commit con `pnpm check` en rojo.

**Constitución que aplica:** una prueba por contrato tocado (4); las entradas son datos (14); audio de referencia solo en local, sin títulos en el documento maestro (16); la verificación es código (17).

**Contratos que ya existen y no cambian** (`libs/core/src/pattern.ts`):
- Nota: `{ beat ≥ 0, length > 0, semitones −24..24, velocity 1..127 }`, con `beat` y `length` en negras. Ninguna nota acaba después del último compás del patrón.
- Patrón: `{ id, description (≤ 300), part, bars 1..16, octave, notes ≤ 128 }`. Octava 1 con raíz F = MIDI 29.
- Arreglo: `{ id, description (≤ 300), part, trackName, presets 1..4, roles, styles? }`. El primer preset es un instrumento. Un rol ausente o `null` es silencio. **No admite knobs**: los valores de un estilo van en su preset.
- Modulaciones de Vital permitidas: `libs/core/src/vital.ts`. Aquí solo hace falta `env_2 → osc_1_transpose`.
- Los parámetros se escriben por nombre y valor mostrado (`"Envelope 1 Decay": { "value": 0.03 }` o `{ "knob": "length" }`).

**Medidas de la referencia** (160 BPM; la negra dura 375 ms; Fa menor; −4,1 LUFS; pico +4,25). Primer golpe del Drop 1 en 37,51 s y del Drop 2 en 97,51 s. Medianas en dB, `sub` 35–120 Hz, `bass` 120–400, `mid` 400–2500 y `hi` 4000–15000:

| | sub | bass | mid | hi |
|---|---|---|---|---|
| Drop 1 (42 golpes), ataque | −10,7 | −9,8 | −7,3 | −18,2 |
| Drop 1, fase de sub | −1,6 | −12,3 | −30,0 | −34,3 |
| Drop 1, cola | −8,4 | −9,9 | −9,4 | −19,5 |
| Drop 2 (62 golpes), ataque | −11,1 | −11,1 | −6,4 | −18,0 |
| Drop 2, fase de sub | −2,5 | −12,6 | −21,5 | −30,7 |
| Drop 2, cola | −6,6 | −12,9 | −9,6 | −21,3 |

- La fase de sub es F1 (unos 43 Hz). En el ataque, lo más fuerte por debajo de 500 Hz está entre 300 y 380 Hz.
- **Aviso: la cola no es solo bombo.** En el Drop 1 su nota más fuerte es casi siempre F4, armónico de la raíz. En el Drop 2 es D#5 o E5 y cambia con la melodía, así que ahí hay lead mezclado. El ataque también varía entre golpes. Por eso el margen de la cola es ancho.
- **Patrón del drop:** suele ser 3 compases de bombo a negras y 1 de hueco o relleno. No es exacto en todo el tema.

**Forma medida.** `analyze_structure` situó los compases 0,86 s antes; aquí están corregidos con el primer golpe de cada drop. Los cortes fuera de los drops son aproximados.

`uptempo-2` (4/4, `suggestedBpm` 160, 96 compases, `styles` `["uptempo"]`):

| Sección | Compases | Rol |
|---|---|---|
| Intro | 20 | intro |
| Build-up | 4 | build |
| Drop 1 | 16 | drop |
| Break | 8 | breakdown |
| Melody | 12 | breakdown |
| Pre-drop | 4 | pre_drop |
| Drop 2 | 24 | drop |
| Outro | 8 | outro |

El outro no está en la referencia: se añade para poder mezclar, como en `uptempo-1`.

**Patrones** (`part` `kick`, octava 1, semitono 0, velocity 127, longitud **0,95**):
- `kick-4x4-long`: 1 compás, notas en 0, 1, 2 y 3.
- `kick-4x4-break`: 4 compases, notas en 0 a 11; el cuarto compás, en silencio.

La nota es larga a propósito: si acaba antes de que la capa arranque (la cola empieza a unos 245 ms), la capa no suena. Con 0,95 termina a 356 ms a 160 BPM y a 326 ms a 175, antes del golpe siguiente.

**Presets** (Vital, instrumento primero). La descripción empieza por «Provisional, not measured.» hasta T5. Modelos: `vital_kick_punch.json` y `vital_kick_tail.json`.

| Preset | Papel | Sonido de partida | Knobs |
|---|---|---|---|
| `vital_kick_click` (existe) | «Tic» agudo | Sin cambios; `styles` gana `uptempo` | — |
| `vital_kick_punch_uptempo` | Ataque lleno de medios, 0–110 ms | `sine`, `env_2 → osc_1_transpose`, drive alto; Envelope 1: hold 0,07, decay 0,04, sustain 0 | `length`, `pitch`, `drive` |
| `vital_kick_sub_uptempo` | Sub limpio, 110–245 ms | `sine` sin modulación ni distorsión; Envelope 1: delay 0,11, hold 0,12, decay 0,02, sustain 0 | `start`, `length` |
| `vital_kick_tail_uptempo` | Cola sucia, desde 245 ms hasta el fin de la nota | `saw`, distorsión fuerte y filtro paso bajo; Envelope 1: delay 0,245, sustain 1, release 0,01 | `start`, `drive`, `cutoff` |

`start` es `Envelope 1 Delay`. Las cuatro pistas llevan así **las mismas notas en el mismo sitio**, y quien edite el bombo a mano mueve los golpes igual en todas.

**Arreglos** (`part` `kick`, `styles` `["uptempo"]`). Los cuatro llevan los mismos roles: `drop` → `kick-4x4-break`, `groove` y `outro` → `kick-4x4-long`, y el resto `null`.

| Arreglo | Pista | Presets |
|---|---|---|
| `uptempo-kick-click` | `Kick Click` | `vital_kick_click`, `eq_lowcut` |
| `uptempo-kick-punch` | `Kick Punch` | `vital_kick_punch_uptempo`, `eq_lowcut` |
| `uptempo-kick-sub` | `Kick Sub` | `vital_kick_sub_uptempo` |
| `uptempo-kick-tail` | `Kick Tail` | `vital_kick_tail_uptempo` |

**Recetas.** Niveles provisionales en las dos: `Kick Click` −9, `Kick Punch` −6, `Kick Sub` −3, `Kick Tail` −9 y `Lead` 0. Master `master_loud`, como `uptempo-1-loud` hoy (drive 80, threshold −12, ceiling −2,0). ReaLimit queda entre 0,4 y 0,9 dB por encima del techo.

**Raíz.** Se mide en `F` para comparar con la referencia. El usuario también trabaja en `G`: la raíz es un parámetro de `fill_structure` y debe ser la misma en las cuatro pistas.

## 3. Qué cambia, por carpeta

- `reaper/patterns/`: 2 archivos nuevos.
- `reaper/presets/`: 3 nuevos; `vital_kick_click.json` gana `uptempo`; se borra `vital_kick_uptempo.json`.
- `reaper/arrangements/`: 4 nuevos; se borra `uptempo-kick.json`.
- `reaper/structures/`: `uptempo-2.json`.
- `reaper/mixes/`: `uptempo-2-loud.json` nueva y `uptempo-1-loud.json` modificada.
- `libs/tools/src/`, solo pruebas: `patterns`, `presets`, `fx-tools`, `fill-structure`, `structures`, `mixes` y `mix-tools`. Ahí están los recuentos y las menciones a `uptempo-kick`, a `vital_kick_uptempo` y a la pista `Kick` de uptempo.
- `specs/F22-uptempo-capas/kick_phases.py`: script de medida, sin datos de audio.
- `docs/`: `reaper-copilot.md` (5.2 y 13), `CHANGELOG.md` y `estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada. Las dos primeras necesitan el sí del usuario al aprobar el plan.
1. **Cuatro pistas: click, punch, sub y tail** (descartado: las tres de la propuesta, ataque, sub y cola). Con tres, click y punch irían juntos, contra la regla del usuario.
2. **Se retira el bombo de una capa de uptempo** (descartado: dejarlo como alternativa). Si sigue en el catálogo, se puede volver a elegir por error. Queda en el historial de git.
3. **El momento de cada capa va en el preset, con `Envelope 1 Delay`** (descartado: desplazar las notas en el patrón, que obliga a cuidar cuatro posiciones al editar a mano).
4. **`uptempo-1` usa también las capas nuevas** (descartado: dos bombos de uptempo).
5. **El script de medida se guarda en la carpeta de la fase** (descartado: el directorio temporal, donde ya se han perdido los de fases anteriores).

**Riesgos:**
- **`Envelope 1 Delay` y `Envelope 1 Hold` no se han usado nunca en el repositorio.** T1 lo comprueba antes de escribir datos. Si fallan, se pasa a notas desplazadas en negras (sub en 0,29 y cola en 0,65), con un patrón por capa, y se actualiza este plan antes de seguir.
- **Tiempos fijos en ms.** A 175 BPM la negra dura 343 ms y la cola se queda en unos 80 ms. Si suena corta, `start` se ajusta por llamada con `knobs`.
- **Cortes bruscos entre capas.** Pueden sonar a chasquido: se suavizan con el decay del sub y el ataque de la cola.
- **Master.** Cuatro capas más el lead empujan el limitador. Se ajustan primero los niveles y después el drive.
- **Gusto.** Los números solo acercan; decide la escucha, y el usuario retoca después.

## 5. Tareas

- [x] **T1. Prueba de los parámetros y script de medida** (hilo principal, Reaper real, pestaña vacía).
  - Aplicar a un clip un preset temporal fuera del repositorio (`COPILOT_PRESETS`) con `Envelope 1 Delay` 0,11 y `Envelope 1 Hold` 0,12.
  - `kick_phases.py`: recibe archivo, BPM, segundo del primer golpe y número de golpes; imprime la mediana por banda y fase y las cuatro diferencias del criterio 3.
  - Hecho cuando: en el render, el sonido arranca a 110 ± 10 ms de la nota, y el script reproduce la fila del Drop 1 de la referencia (±1 dB).
- [x] **T2. Patrones y estructura.**
  - `kick-4x4-long`, `kick-4x4-break` y `uptempo-2`, con pruebas de carga: notas, compases, secciones, total de 96 y filtro por estilo.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Presets y arreglos por capas.**
  - Los 3 presets provisionales, `uptempo` en `vital_kick_click` y los 4 arreglos.
  - Pruebas: carga, filtros por estilo y `fill_structure` en `FakeDaw` para las dos estructuras (3 y 4 items, alineados).
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Recetas y retirada del bombo de una capa.**
  - `uptempo-2-loud`, `uptempo-1-loud` con las cuatro pistas, y borrado de `uptempo-kick` y `vital_kick_uptempo`.
  - Pruebas: `apply_mix` de cada receta con las 5 pistas (`missing` vacío, `undoSteps` 1) y `list_mixes` con `style` `uptempo`, que devuelve las dos.
  - Hecho cuando: `pnpm check` en verde y ningún archivo de `reaper/` ni de `libs/` menciona los dos identificadores retirados.
- [x] **T5. Medida, ajuste y escucha** (hilo principal, Reaper real).
  - Criterios 2 a 4 en las dos estructuras: ajustar knobs, niveles y master.
  - Descripciones con lo medido, pruebas en el mismo commit y tabla en la sección 7 de este plan.
  - Escucha del usuario (criterio 5).
  - Hecho cuando: criterios 2 a 5 cumplidos y `pnpm check` en verde.
- [x] **T6. Documentos.**
  - Documento maestro v2.30: ampliación en 5.2 (con la regla de las capas y la retirada) y criterio de F22 en 13.
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas; F21 fusionada).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. `list_structures`, `list_patterns` y `list_presets` con `style` `uptempo` (criterio 1).
2. A 160 BPM: `uptempo-2` y los 4 arreglos en `F`; render del Drop 1, `verify_task` y `kick_phases.py` (criterios 2 y 3).
3. `uptempo-lead`, `apply_mix` `uptempo-2-loud`, render del Drop 1 y `analyze_audio` (criterio 4).
4. En otra pestaña vacía, a 175 BPM: `uptempo-1`, los 4 arreglos, el lead y `uptempo-1-loud` (criterios 2 y 4).
5. El usuario escucha los dos Drop 1 (criterio 5).

Después: `pnpm check:full`, `pnpm test:reaper` y `reviewer`. No toca el puente, el adaptador ni rutas, así que va sin `reviewer-security`.

## 7. Medidas de T5

Reaper real, 2026-12-17, raíz `F`. Se renderiza el item del Drop 1 (16 compases) y se mide con `kick_phases.py --all`, `analyze_audio` y `verify_task`. Items alineados (desviación 0 ms): 3 por pista en `uptempo-2` y 4 en `uptempo-1`. `duration` y `tempo` en `pass` en los tres renders finales.

**Criterio 3** (bombo solo, `uptempo-2` a 160 BPM; faders −9, −6, −3 y −6; pico −1,5 dB):

| Medida | Provisional | Final | Se acepta |
|---|---|---|---|
| Ataque, mid − sub | −8,4 | **+7,7** | ≥ 0 |
| Sub, mid − sub | −54,6 | **−56,1** | ≤ −18 |
| Cola, mid − sub | −15,6 | **−4,7** | −12 a +3 |
| Cola − sub, en sub | −2,6 | **−6,1** | −12 a −3 |

**Cambios en los presets:**
- **Punch:** sierra una octava arriba en vez de seno, `pitch` 0,6, `drive` 20 y caída de tono de 90 ms. Con dos octavas perdía el cuerpo (+22 dB).
- **Cola:** segunda sierra dos octavas arriba, `cutoff` 60 y `drive` 20. Solo con abrir el filtro no ganaba medios (−15,6).
- **Sub y click:** sin cambios.

**Criterio 4** (con lead y receta; `missing` vacío; `sub` la banda más fuerte):

| Receta | Click / Punch / Sub / Tail / Lead (dB) | drive / threshold / ceiling | LUFS (objetivo) | Pico |
|---|---|---|---|---|
| `uptempo-1-loud` | −12 / −9 / 2 / −8 / −6 | 80 / −9 / −3 | −4,8 (−4,5) | −1,4 |
| `uptempo-2-loud` | −14 / −11 / 1 / −9 / −7 | 82 / −9 / −3 | −4,7 (−4,1) | −1,8 |

Con los valores provisionales, las mezclas daban −2,8 LUFS y un pico de −0,1 a −0,2 dB.

**Criterio 5 (escucha).** 2026-12-18: el usuario escuchó el Drop 1 de `uptempo-2` (160 BPM) y de `uptempo-1` (175 BPM), en `F`, con las cuatro capas, el lead y su receta, y aceptó los dos como punto de partida para retocar a mano.
