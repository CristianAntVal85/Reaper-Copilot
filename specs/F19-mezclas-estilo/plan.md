# F19-mezclas-estilo: plan

Rama: `fase/F19-mezclas-estilo`, desde `main` (F17 y F18 fusionadas en las pull requests #26 y #27). Fecha: 2026-12-14.

## 1. Alcance

**Mezclas por estilo.** Hay recetas de mezcla para hardcore (`hardcore-2-clean` y `hardcore-2-loud`). Los otros cuatro estilos tienen su estructura y su bombo, pero ninguna receta. Esta fase hace dos cosas:
- etiqueta las recetas por estilo y permite filtrarlas, igual que F17 hizo con presets, arreglos y estructuras;
- añade una receta «loud» por estilo, que lleva el Drop 1 al volumen de su canción de referencia.

Decisiones del usuario (2026-12-14):
- **Volumen como las referencias.** Hardstyle y rawstyle a −4,7 LUFS, uptempo a −4,5 y newstyle a −7,1. En newstyle se toma *Bondia Masia*: las otras dos referencias dan −4,0 y −12,8 y se descartan como extremos. El usuario sabe que, con solo el bombo, el limitador lo aplasta.
- Los presets y las recetas son aproximaciones que el usuario retoca después.
- Live sigue aplazado.

**Prueba de viabilidad hecha al planificar** (2026-12-14, Reaper real). Se usó el `uptempo-1` lleno con `uptempo-kick` a 175 BPM y se renderizó el Drop 1.

| Master | LUFS | Pico | Crest |
|---|---|---|---|
| Sin nada | −13,9 | −5,9 | 6,4 |
| `limiter_loud` (threshold −12, ceiling −2,4) | −7,9 | −2,1 | 4,1 |
| Igual, ceiling −1,5 | −7,0 | −1,1 | 4,2 |
| Waveshaper 30 % + ReaLimit (−12, −2,4) | −7,5 | −2,1 | 3,6 |
| Waveshaper 60 % + ReaLimit (−12, −2,4) | −6,7 | −2,2 | 2,8 |
| Waveshaper 90 % + ReaLimit (−12, −2,4) | −5,1 | −2,3 | 1,3 |

Qué se ve en la tabla:
- **El limitador solo no llega:** con el bombo solo, se queda en unos −7 LUFS con pico −1.
- **Subir el fader no ayuda:** +6 dB en el fader del bombo no cambia nada, porque el limitador absorbe la ganancia.
- **Hace falta un recorte antes del limitador:** con la distorsión waveshaping de Reaper delante de ReaLimit sí se alcanza −4,5 subiendo algo el techo.

Esa cadena se probó con un preset temporal que ya se ha borrado.

**Criterio de salida (se añade a la fila de la fase 5 de la sección 13).** Desde Claude Code en modo `agent`, con un proyecto vacío:
1. **Filtros de recetas:**
   - `list_mixes` con `style` `uptempo` devuelve `uptempo-1-loud` y las recetas genéricas (las que no llevan `styles`), y no `hardcore-2-loud`;
   - sin filtro devuelve las 6 recetas, con su campo `styles`;
   - `list_presets` incluye `master_loud` sin estilo.
2. **Aplicar la receta:**
   - para cada uno de los cuatro estilos: tempo, estructura `<estilo>-1`, `fill_structure` `<estilo>-kick` en su raíz y `apply_mix` `<estilo>-1-loud`;
   - pone el fader de `Kick` y la cadena del master, con `undoSteps` 1 y `missing` vacío;
   - un `undo_last` deja el master sin efectos y el fader a 0 dB.
3. **Medida:** en el render del item del Drop 1 de cada estilo:
   - `integratedLufs` queda a ±1 de su objetivo (newstyle −7,1, hardstyle −4,7, rawstyle −4,7, uptempo −4,5);
   - `peakDb` ≤ −1;
   - `bands.sub` sigue siendo la banda más fuerte.
4. **Escucha:** el usuario escucha el Drop 1 de un estilo con la receta y lo acepta como aproximación.

**Entra:**
- Contrato: `styles` opcional en `MixSchema` y filtro `style` opcional en `list_mixes`, con `styles` en la salida, igual que en F17.
- Preset genérico de master `master_loud`: waveshaper seguido de limitador, con los knobs `drive`, `threshold` y `ceiling`.
- Datos:
  - etiqueta `hardcore` en `hardcore-2-clean` y `hardcore-2-loud`;
  - recetas `newstyle-1-loud`, `hardstyle-1-loud`, `rawstyle-1-loud` y `uptempo-1-loud`.
- Medida con Reaper real.
- Documento maestro v2.27 (5.2, 7 y 13), `CHANGELOG.md` y `estado.md`. En `estado.md` se corrige además la línea que da F17 y F18 como pendientes de pull request.

**No entra:**
- Recetas con más pistas: los estilos nuevos solo tienen bombo. Al añadir partes se amplía cada receta (son datos).
- Recetas «clean» por estilo: una receta con solo el fader del bombo no aporta nada.
- Más de un preset en el master. Una receta admite un solo preset de master, y por eso la cadena va dentro de `master_loud`.
- Cambios en el puente, compresión, EQ de master o medida de LUFS por tramos.
- Live.

## 2. Contexto para el implementador

**Entorno.**
- WSL, Node 24, pnpm 12 (Corepack) y TypeScript 6.0 sin compilar. Imports relativos con `.ts`; solo sintaxis borrable.
- Si `pnpm check` da un `EPIPE` del demonio de Nx, repítelo.
- **Dependencias nuevas: ninguna.**
- Código, identificadores y commits en inglés; documentos en español.

**Regla de dependencias.** `core` ← `tools` ← `agent` ← `apps`; `core` solo importa `zod`.

**Constitución que aplica:**
- contrato primero (3);
- una prueba por contrato (4);
- las entradas son datos (14);
- la verificación se hace con código (17).

**Lo que hay hoy.**
- `libs/core/src/mix.ts`: `MixSchema` estricto, con los campos:
  - `id`;
  - `description`, de hasta 500 caracteres;
  - `structure`, informativo;
  - `levels`: nombre de pista → dB en [−60, 6], de 1 a 64 entradas;
  - `master?`: `{ preset, knobs? }`.
- `libs/core/src/style.ts`: `StylesSchema` (F17). Mira cómo `PresetSchema` añade `styles: StylesSchema.optional()`.
- `libs/tools/src/list-mixes.ts`: `inputSchema: z.strictObject({})`, devuelve todas las recetas. El patrón del filtro está en `list-presets.ts` y `list-structures.ts` (F17): `style` incluye lo que lleva ese estilo y lo genérico, y la salida añade `styles` (lista vacía si es genérico).
- `libs/tools/src/mixes.ts`: `loadMixes(dir, presets)` valida que el preset de master exista y que sus knobs estén en rango.
- `libs/tools/src/apply-mix.ts`: empareja por nombre de pista y añade la cadena del preset de master; da `out_of_range` si el master ya tiene efectos.
- Pruebas: `libs/core/src/mix.test.ts`, `libs/tools/src/mixes.test.ts` y las de `list_mixes` y `apply_mix` (búscalas con `grep -rn "list_mixes\|listMixes" libs apps --include=*.test.ts`).
- Presets de master que ya existen:
  - `limiter_loud`: ReaLimit con `threshold` [−12, 0] y `ceiling` [−3, 0].
  - `distortion_hard`: `JS: Waveshaping Distortion` con `Distortion (%)` como `drive` [0, 90], y ReaLimit con techo fijo −0,3. No sirve, porque su techo deja el pico en 0 dB.

**Preset nuevo `reaper/presets/master_loud.json`** (sin `styles`, genérico). Es la cadena probada en la viabilidad:

```json
{
  "id": "master_loud",
  "description": "… (qué hace, para el master, y lo medido en T4)",
  "fx": [
    { "plugin": "JS: Waveshaping Distortion", "params": { "Distortion (%)": { "knob": "drive" } } },
    { "plugin": "ReaLimit (Cockos)", "params": { "Threshold": { "knob": "threshold" }, "Ceiling": { "knob": "ceiling" } } }
  ],
  "knobs": {
    "drive":     { "description": "Waveshaping before the limiter; more is louder and flatter", "unit": "%",  "min": 0,   "max": 90, "default": 60 },
    "threshold": { "description": "Limiter threshold", "unit": "dB", "min": -12, "max": 0,  "default": -12 },
    "ceiling":   { "description": "Maximum output level (ReaLimit lands 0.4-0.7 dB above it)", "unit": "dB", "min": -3, "max": 0, "default": -2.4 }
  }
}
```

**Recetas** (`reaper/mixes/<estilo>-1-loud.json`). Cada una lleva:
- `styles` de su estilo;
- `structure` `<estilo>-1`;
- `levels` `{ "Kick": 0 }`;
- `master` `{ preset: "master_loud", knobs }`.

Los knobs de partida, que T4 ajusta:

| Receta | drive | threshold | ceiling | Objetivo (LUFS) |
|---|---|---|---|---|
| `newstyle-1-loud` | 20 | −12 | −2,4 | −7,1 |
| `hardstyle-1-loud` | 90 | −12 | −1,6 | −4,7 |
| `rawstyle-1-loud` | 90 | −12 | −1,6 | −4,7 |
| `uptempo-1-loud` | 90 | −12 | −1,5 | −4,5 |

La descripción de cada receta dice:
- el objetivo y de dónde sale (la canción de referencia del estilo, sin título);
- que con solo el bombo queda aplastado;
- que se amplía al añadir partes.

Después de T4 añade lo medido.

**Medida (T4).** Se hace en Reaper real, en una pestaña vacía que abre el usuario (File → New project tab, Ctrl+Alt+N). Las herramientas MCP se llaman desde un script de una sola sesión en el scratchpad `/tmp/claude-1000/s/111664695755/scratchpad`. Modelos:
- `t18.mjs`: tempo, estructura, llenado y render del Drop 1, con deshacer entre estilos;
- `feas2.mjs`: master y render.

Las raíces y tempos de cada estilo son:
- newstyle: `G`, 170 BPM;
- hardstyle: `D#`, 155 BPM;
- rawstyle: `F`, 165 BPM;
- uptempo: `F`, 175 BPM.

## 3. Qué cambia, por carpeta

- `libs/core`: `mix.ts` (`styles`) y `mix.test.ts`.
- `libs/tools`: `list-mixes.ts` (`style` y `styles`) y sus pruebas, y las pruebas de `mixes.ts` y de `apply_mix` con la receta nueva.
- `reaper/presets/master_loud.json`.
- `reaper/mixes/`:
  - etiquetas en `hardcore-2-clean` y `hardcore-2-loud`;
  - las 4 recetas nuevas.
- `apps/mcp-server`: pruebas que cuenten presets, recetas o campos de salida, si las hay.
- `docs/reaper-copilot.md` (v2.27), `docs/CHANGELOG.md` y `docs/estado.md`.

## 4. Decisiones y riesgos

**Decisiones.** Entre paréntesis, la alternativa descartada.
1. **Volumen como las referencias** (decisión del usuario; descartado: −8 a −6 LUFS como `hardcore-2-loud`, y esperar a tener más partes).
2. **Un preset de master con recorte y limitador** (descartado: cambiar el contrato para admitir varios presets en el master, o usar `distortion_hard`, cuyo techo fijo de −0,3 deja el pico en 0 dB). La viabilidad mostró que el limitador solo no pasa de unos −7 LUFS con el bombo solo.
3. **Solo recetas «loud»** (descartado: una «clean» por estilo, que con una pista no aporta nada).
4. **`styles` en las recetas, con la misma regla que F17** (descartado: deducir el estilo de `structure`). Es coherente con el resto del catálogo y deja recetas genéricas posibles.
5. **El fader del bombo a 0 dB** (descartado: subirlo). En la viabilidad, +6 dB no cambió el resultado.

**Riesgos:**
- **Bombo aplastado.** Con el recorte al 90 %, el crest baja a ~1,3 dB. Es lo que pidió el usuario, y la escucha (criterio 4) lo confirma o pide bajar `drive`.
- **Recetas incompletas.** Al añadir bajo o lead, el volumen del Drop 1 sube y hay que reajustar faders y master. Las descripciones lo dicen.
- **Waveshaper en el master.** Afecta a todo lo que suene: con más partes, distorsiona la mezcla entera. Para entonces se puede bajar `drive` o mover el recorte al bombo, como datos.

## 5. Tareas

- [x] **T1. Contrato de estilo en recetas.**
  - `styles` opcional en `MixSchema`.
  - `list_mixes { style? }`: devuelve lo que lleva ese estilo y lo genérico; la salida lleva `styles` (vacío si es genérico) y la descripción de la herramienta explica el filtro.
  - Etiqueta `hardcore` en las dos recetas de hardcore.
  - Pruebas: estilo desconocido o repetido rechazado; el filtro `hardcore` devuelve las dos de hardcore; sin filtro, todas.
  - Hecho cuando: `pnpm check` en verde y `pnpm mcp:call list_mixes '{"style":"hardcore"}'` devuelve las dos.
- [x] **T2. Preset `master_loud`.**
  - `reaper/presets/master_loud.json` según la sección 2, con la descripción «provisional, sin medir».
  - Prueba de carga; actualizar las pruebas que cuenten presets.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T3. Recetas provisionales.**
  - Las 4 recetas según la sección 2.
  - Pruebas:
    - carga con el preset de master y knobs en rango;
    - `list_mixes` con `style` `uptempo` devuelve `uptempo-1-loud` y no `hardcore-2-loud`;
    - `apply_mix` `uptempo-1-loud` en `FakeDaw` con una pista `Kick` pone el fader, la cadena de 2 efectos en el master, `undoSteps` 1 y `missing` vacío.
  - Hecho cuando: `pnpm check` en verde.
- [x] **T4. Medida y ajuste** (Reaper real, pestaña vacía; la hace el hilo principal).
  - Para cada estilo: llenado, `apply_mix`, render del Drop 1 y `analyze_audio`, y después `undo_last` y comprobar que el master queda sin efectos y el fader a 0 dB.
  - Ajustar los knobs de cada receta hasta el criterio 3; descripciones de las recetas y de `master_loud` con lo medido.
  - Tabla de medidas en la sección 7 de este plan.
  - Dejar un estilo montado con su receta para la escucha (criterio 4).
  - Hecho cuando: el criterio 3 da `pass` en los cuatro y `pnpm check` en verde.
- [x] **T5. Documentos.**
  - Documento maestro v2.27:
    - 5.2: ampliación con las mezclas por estilo;
    - 7: `list_mixes` con `style` y `styles`, recetas con `styles`, preset `master_loud`;
    - 13: criterio de F19.
  - `CHANGELOG.md` y `estado.md` (≤ 30 líneas; corregir F17 y F18 como fusionadas en #26 y #27).
  - Hecho cuando: `pnpm check` en verde.

## 6. Demostración de la fase

Con Reaper abierto en una pestaña vacía y el puente cargado, en una sola sesión MCP en `agent`:
1. `list_mixes` con y sin `style` (criterio 1).
2. Para cada estilo:
   - llenado, `apply_mix` `<estilo>-1-loud` y render del Drop 1;
   - LUFS a ±1 del objetivo, pico ≤ −1 y sub la banda más fuerte;
   - `undo_last` deja el master limpio (criterios 2 y 3).
3. El usuario escucha un Drop 1 con su receta (criterio 4).

Después: `pnpm check:full` y `reviewer`. No toca el puente, el adaptador ni rutas, así que sin `reviewer-security`.

## 7. Medidas de T4

Reaper real. Para cada estilo: tempo, estructura `<estilo>-1`, `fill_structure` `<estilo>-kick` en su raíz y `apply_mix` `<estilo>-1-loud`; render del item del Drop 1 (solo suena el bombo) y `analyze_audio`. Script: `/tmp/claude-1000/s/111664695755/scratchpad/t19.mjs` (los ajustes intermedios ponen `master_loud` con `apply_fx_chain` en lugar de la receta).

| Estilo | drive | threshold | ceiling | LUFS | Objetivo | Pico | Crest | Banda más fuerte |
|---|---|---|---|---|---|---|---|---|
| Newstyle (provisional) | 20 | −12 | −2,4 | −9,6 | −7,1 | −2,1 | 6,7 | sub |
| Newstyle | 50 | −12 | −2,4 | −8,9 | −7,1 | −2,2 | 5,8 | sub |
| Newstyle | 70 | −12 | −2,4 | −8,1 | −7,1 | −2,1 | 5,1 | sub |
| Newstyle | 90 | −12 | −1,7 | −6,2 | −7,1 | −1,3 | 4,2 | sub |
| **Newstyle final** | **90** | **−12** | **−2,4** | **−6,9** | **−7,1** | **−2,3** | **3,9** | **sub** |
| Hardstyle (provisional) | 90 | −12 | −1,6 | −4,8 | −4,7 | **−0,8** | 1,7 | sub |
| **Hardstyle final** | **90** | **−12** | **−2,1** | **−5,3** | **−4,7** | **−1,6** | **1,4** | **sub** |
| Rawstyle (provisional) | 90 | −12 | −1,6 | −3,7 | −4,7 | **−0,7** | 1,6 | sub |
| **Rawstyle final** | **80** | **−12** | **−2,2** | **−4,7** | **−4,7** | **−1,5** | **1,7** | **sub** |
| **Uptempo final** (= provisional) | **90** | **−12** | **−1,5** | **−4,2** | **−4,5** | **−1,4** | **1,2** | **sub** |

**Criterio 3:** se cumple en los cuatro.
- LUFS a ±1 del objetivo: +0,2, −0,6, 0,0 y +0,3.
- Pico ≤ −1.
- `sub` es la banda más fuerte.

**Criterio 2:** se cumple en los cuatro.
- `apply_mix` da `undoSteps` 1, `missing` vacío y 2 efectos en el master.
- Un `undo_last` deja el master sin efectos y el fader de `Kick` en 0 dB.

**Lo que se ve en las medidas:**
- ReaLimit queda de 0,4 a 0,9 dB por encima de su techo.
- El bombo newstyle, corto, conserva más crest (3,9 dB) que los de cola larga (1,2 a 1,7 dB).
- Queda montado el rawstyle con su receta para la escucha (criterio 4).

## 8. Decisión del usuario sobre el criterio 4

2026-12-14: el usuario escuchó el Drop 1 del rawstyle con `rawstyle-1-loud` y lo aceptó como aproximación («sí, me vale»).
