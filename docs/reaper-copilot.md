# Reaper Copilot

Documento maestro del proyecto (v2.32, 2026-12-19). Es la fuente de verdad: sustituye a los borradores anteriores.

Lo leen tres públicos:

- **El autor**, como referencia de diseño.
- **Un reclutador o evaluador**, para entender qué es y cómo está hecho (secciones 1 a 4).
- **Claude Code**, como prompt inicial del planificador (leer primero la sección 2).

---

## 1. Resumen

Reaper Copilot es un copiloto de IA para el DAW [Reaper](https://www.reaper.fm/). El usuario describe en lenguaje natural lo que quiere hacer con un audio y el sistema lo analiza, lo ejecuta en Reaper y **verifica el resultado con medidas objetivas**.

Ejemplo de petición: *"De esta canción saca un loop de 4 compases, súbelo a 170 BPM y hazlo sonar más distorsionado."*

- **Género objetivo:** techno hardcore, uptempo y hardstyle (150-200 BPM o más).
- **Naturaleza:** proyecto didáctico y de portfolio, de un solo autor, diseñado para crecer sin deuda técnica.
- **Idea central:** el valor no está en el chat, sino en la capa de herramientas: análisis de audio, control seguro de Reaper, presets de efectos y verificación medible. El LLM nunca oye audio; razona sobre números.

El producto se entrega en **tres bloques** sobre un mismo núcleo:

| Bloque | Qué es | Quién lo usa | Dónde corre | Coste de IA |
|---|---|---|---|---|
| **MCP** | Servidor MCP con las herramientas | El autor, desde Claude Code; otros desarrolladores | PC de desarrollo (WSL) | Suscripción del usuario |
| **Replay** | Web que reproduce ejecuciones grabadas, con audio antes y después | Reclutadores | Hosting estático | Cero |
| **Live** | Agente en directo, restringido | Reclutadores con código de invitación | Portátil servidor | API de Claude, con tope |

---

## 2. Instrucciones para Claude Code (planificador)

1. Este documento es de **diseño**. Antes de implementar, produce un plan por fases a partir de la sección 13, con hitos verificables y criterios de salida medibles.
2. **Empieza por los spikes de la fase 0.** No des por hecho que algo funciona hasta comprobarlo. Lo marcado como *(a comprobar)* no está verificado.
3. Respeta las **reglas no negociables** de la sección 2.1.
4. Si algo es ambiguo o falta, añádelo a las preguntas abiertas (sección 15) y pregunta; no decidas en silencio.
5. Señala dependencias entre tareas, riesgos y qué se puede paralelizar.
6. Trabaja en incrementos pequeños, cada uno con sus pruebas. El autor está aprendiendo TypeScript, Angular y NestJS: prioriza código claro y explica las decisiones no obvias.
7. Código, identificadores y commits en inglés. README en inglés y español *(propuesta, pendiente de confirmar)*.

### 2.1 Reglas no negociables

- **Núcleo sin dependencias externas.** `libs/core` no importa NestJS, Angular, Reaper, Python ni SDKs de terceros. Única excepción: `zod`, para definir cada contrato una sola vez (esquema y tipo salen del mismo código).
- **Herramientas definidas una sola vez** en `libs/tools`, y reutilizadas por el servidor MCP y por el agente del modo Live.
- **Solo herramientas MCP estándar (tools).** No depender de prompts, elicitación, tareas ni sampling del protocolo.
- **Conjunto cerrado de comandos hacia Reaper.** No existe ninguna herramienta que ejecute código arbitrario (Lua, shell).
- **No destructivo.** Los archivos originales no se modifican. Cada comando que cambia el proyecto va en un bloque de deshacer de Reaper.
- **Rutas restringidas al workspace.** Toda ruta recibida se valida.
- **La verificación es código**, no opinión del LLM.
- **El LLM recibe resúmenes compactos en JSON**, nunca audio ni arrays de muestras.
- **Contratos tipados con zod** en cada frontera (Python, Reaper, LLM, HTTP).
- **Sin API de Claude en las fases 0 a 3.** La clave de API solo existe en el servidor del modo Live, en su `.env`. Nunca exportar `ANTHROPIC_API_KEY` en el entorno global: haría que Claude Code facturase por API en vez de usar la suscripción.
- **Evitar dependencias con licencia AGPL** (por ejemplo Essentia).

---

## 3. Usuarios y escenarios

1. **El autor.** Usa el servidor MCP desde Claude Code en WSL (terminal y extensión de VS Code) con su suscripción Pro. Quiere aprender producción y producir sus propios temas.
2. **Reclutadores y evaluadores.** Tienen pocos minutos, probablemente ningún cliente MCP y ninguna suscripción de IA. Necesitan verlo funcionar desde una URL, sin instalar nada.
3. **Desarrolladores.** Llegan por GitHub y quieren conectar el servidor a su propio cliente MCP.

---

## 4. Los tres bloques

### 4.1 Bloque MCP (producto central)

- Servidor MCP por **stdio** que expone las herramientas de la sección 7.
- Cada usuario aporta su cliente y su suscripción: el proyecto no gestiona claves ni costes.
- **Compatibilidad probada:** Claude Code en terminal y en la extensión de VS Code, ambos en WSL. Otros clientes (Claude Desktop, Cursor, etc.) deberían funcionar al usar solo herramientas estándar, pero no están probados y no se prometen.
- **Modos**, por variable de entorno `MODE`:
  - `mentor`: solo se exponen las herramientas de lectura. El LLM analiza y explica, no toca nada.
  - `agent`: se exponen todas.
  - Desde F2a, el `.mcp.json` del repositorio usa `mentor`; el autor registra `agent` en su ámbito local (`claude mcp add --scope local`). Sin reglas `ask` en `.claude/settings.json`: la protección vive en el servidor (sección 12.1).
- Instalación para terceros: `claude mcp add` y un `.mcp.json` en el repositorio *(a comprobar)*.

### 4.2 Bloque Replay (portfolio, siempre disponible)

- Aplicación Angular compilada como **sitio estático**.
- Reproduce **ejecuciones grabadas**: la petición, los pasos (llamadas a herramientas), los criterios y su resultado, con reproductores de audio antes y después, forma de onda y espectro.
- No es un vídeo: es una página interactiva alimentada por archivos JSON y de audio exportados desde las trazas reales (sección 9). Un vídeo corto en el README la complementa.
- Sin backend, sin API, sin Reaper. Coste cero.
- El indicador "demo en vivo disponible / no disponible" llega en la fase 4, con el servidor Live.
- La interfaz va en inglés, pero la petición original se muestra tal como la escribió el usuario (en su idioma), con la etiqueta «Original request», debajo del título en inglés. El sitio es una aplicación Angular 22.2 sin librerías de gráficas ni de audio: la forma de onda y el espectro son SVG propio sobre datos precalculados.
- **Audio público:** solo material propio o con licencia que permita publicarlo. No usar fragmentos de canciones comerciales en la demo.

### 4.3 Bloque Live (portfolio, restringido)

- Un agente propio (bucle con la API de Claude) que usa las mismas herramientas sobre un Reaper real en el portátil servidor.
- Restricciones:
  - **Código de invitación** que entrega el autor.
  - **Solo muestras preinstaladas.** Sin subida de archivos.
  - **Una ejecución a la vez** (cola), porque Reaper es de una sola instancia.
  - Límite de iteraciones, de tiempo y de peticiones por visitante.
  - **Tope de gasto mensual** en la consola de Anthropic y modelo económico.
- Si el portátil está apagado, el portfolio sigue funcionando con el Replay.

---

## 5. Alcance

### 5.1 MVP: "el loop a 170"

1. Analizar un archivo: BPM (con alternativas mitad y doble), tonalidad, LUFS, bandas de frecuencia y factor de cresta.
2. Importarlo a Reaper y cortar un loop por compases.
3. Time-stretch al BPM objetivo.
4. Aplicar una cadena de efectos desde presets (distorsión, EQ, limitador) con plugins de serie.
5. Renderizar, reanalizar y comparar con los criterios (verificación).
6. Modos mentor y agente.

### 5.2 Fuera del MVP

Composición MIDI, mezcla y master completos, RAG, varios usuarios simultáneos, LLM local, plugins de terceros.

**Excepción (v2.13, decisión del usuario, 2026-12-10).** La fase 5 adelanta un primer paso de MIDI (`create_midi_clip`, sección 7) y admite un plugin de terceros: Vital (Vital Audio), un sintetizador que el usuario tiene instalado; no es una dependencia del repositorio y un render con él es audio propio (constitución 16). ReaSynth, el otro sinte de la lista blanca, es de serie de Reaper. Siguen fuera los patrones MIDI por género, salvo lo que añade la ampliación siguiente.

**Ampliación (v2.16, decisión del usuario, 2026-12-12).** Los patrones de bombo entran como datos: `reaper/patterns/` y `reaper/arrangements/` (sección 7), y la herramienta `fill_structure` los convierte en clips MIDI alineados con las regiones. Origen: `specs/F8-llenado/plan.md`.

**Ampliación (v2.17, decisión del usuario, 2026-12-13).** El bajo entra también como datos (`part` vale `kick`, `bass`, `hat` o `snare`; `bass` desde v2.17): tres patrones de bajo, el arreglo `hardcore-bass` y el preset `vital_hardcore_bass`; se llena una parte por llamada y `fill_structure` se niega a llenar dos veces la misma pista (`track_exists`). Siguen fuera el lead, el pad, las muestras de audio y los samplers. Origen: `specs/F9-bajo/plan.md`.

**Excepción (v2.22, decisión del usuario, 2026-12-14).** La fase F14 adelanta un primer paso de mezcla: los niveles de pista (faders). Sin él, la suma de las 9 partes de `hardcore-2` satura en el Drop 1 (pico 0 dB, −3,4 LUFS) y el copiloto no puede mover un fader. Entran `volumeDb` en cada pista de `get_project_state`, `set_track_volume`, `apply_mix` y `list_mixes`, y las recetas de mezcla como datos en `reaper/mixes/` (sección 7); el puente pasa al protocolo v6 (sección 8.2). Siguen fuera el paneo, el mute y el solo, los envíos, los buses, los efectos de mezcla (EQ o compresión), la automatización y el master (fader y limitador final; entra en v2.23, ver abajo). Objetivo de margen limpio: pico ≤ −1 dB; sin limitador, el drop queda en unos −12 LUFS (decisión del usuario, aceptada tras medir en lugar de −9 a −7 LUFS); la sonoridad final la da el limitador de master de v2.23 (párrafo siguiente). Origen: `specs/F14-mezcla/plan.md`.

**Excepción (v2.23, decisión del usuario, 2026-12-14).** La fase F15 añade el master a la mezcla, con un limitador final. Entran: `master` (`{ id, volumeDb, fx }`) en `get_project_state`; `apply_fx_chain` y `set_track_volume` aceptan `master.id` como `trackId` (ninguna otra herramienta ve el master); las recetas de mezcla ganan un campo `master` opcional (`{ preset, knobs }`); `apply_mix` pone faders y cadena del master en un solo paso de deshacer y se niega (`out_of_range`) si el master ya tiene efectos; receta `hardcore-2-loud` (limitador ReaLimit, preset `limiter_loud`); el puente pasa al protocolo v7 (sección 8.2). Siguen fuera la medida de true peak, el paneo, el mute y el solo, los envíos, los buses, la EQ o compresión de mezcla y la automatización. Origen: `specs/F15-limitador/plan.md`.

**Ampliación (v2.24, decisión del usuario, 2026-12-14).** La fase F16 permite comparar dos sonidos de una parte de oído con variantes en paralelo en `fill_structure`: `trackName` opcional (sustituye al del arreglo), `knobs` por preset del arreglo (`{ "<presetId>": { "<knob>": valor } }`, validados con la misma función que `apply_fx_chain`) y `variantOf` (nombre de una pista existente cuyo fader copia la variante, acotado a [−60, 6] dB, con un paso de deshacer extra solo si el fader cambia). Sin cambios en el puente (protocolo v7). Siguen fuera el mute y el solo (la variante suena sumada a la original hasta que el usuario la mutea en Reaper), los knobs por sección y que `apply_mix` reconozca variantes. Origen: `specs/F16-variantes/plan.md`.

**Ampliación (v2.25, decisión del usuario, 2026-12-14).** La fase F17 organiza los datos por estilo musical, con una lista cerrada: `hardcore`, `hardstyle`, `rawstyle`, `uptempo` y `newstyle` (el estilo de club español de la discoteca La Masía, unos 170 BPM en club). Los presets, los arreglos y las estructuras ganan un campo `styles` opcional (sin `styles` = genérico, vale para cualquier estilo); `list_presets` y `list_structures` aceptan `style` y `list_patterns` acepta `part` y `style`; lo existente de hardcore queda etiquetado. Primeros datos de newstyle: la estructura `newstyle-1`, el preset `vital_kick_newstyle` (una sola capa, corto, con caída de tono rápida) y el arreglo `newstyle-kick`. Se eligen etiquetas y filtros en lugar de un RAG: los presets son datos con estructura y el filtro es exacto; la búsqueda semántica queda para más adelante (5.4). Siguen fuera las demás partes de newstyle, los datos de los otros estilos nuevos (solo existen en la lista) y la búsqueda por parecido de medidas. Origen: `specs/F17-newstyle/plan.md`.

**Ampliación (v2.26, decisión del usuario, 2026-12-14).** La fase F18 añade los primeros datos de hardstyle (155 BPM), rawstyle (165) y uptempo (175), con los tempos que eligió el usuario: las estructuras `hardstyle-1`, `rawstyle-1` y `uptempo-1`, los bombos de una sola capa `vital_kick_hardstyle`, `vital_kick_rawstyle` y `vital_kick_uptempo` (cola larga y con tono; el rawstyle, más distorsionado) y los arreglos `hardstyle-kick`, `rawstyle-kick` y `uptempo-kick`. Salen de una canción de referencia por estilo, solo en local (constitución 16); las formas se regularizan a bloques de 4 u 8 compases. Son aproximaciones de partida que el usuario edita a mano. Sin cambios de contrato, herramientas ni puente. Siguen fuera las demás partes de estos estilos, los bombos de varias capas y las recetas de mezcla por estilo. Origen: `specs/F18-estilos/plan.md`.

**Ampliación (v2.27, decisión del usuario, 2026-12-14).** La fase F19 etiqueta las recetas de mezcla por estilo (`styles` opcional en la receta y filtro `style` en `list_mixes`, con la misma regla que en v2.25) y añade el preset genérico de master `master_loud` (`JS: Waveshaping Distortion` seguido de `ReaLimit`): el limitador solo se queda en torno a −7 LUFS con solo el bombo, y hace falta recortar antes. Añade una receta «loud» por estilo nuevo, que lleva el Drop 1 a la sonoridad de su canción de referencia (sin títulos): `newstyle-1-loud` (−7,1 LUFS), `hardstyle-1-loud` (−4,7), `rawstyle-1-loud` (−4,7) y `uptempo-1-loud` (−4,5). Siguen fuera las recetas «clean» por estilo, más de un preset de master y las recetas con más partes (crecen como datos al añadir partes). Origen: `specs/F19-mezclas-estilo/plan.md`.

**Ampliación (v2.28, decisión del usuario, 2026-12-14).** La fase F20 añade el bajo de contratiempo del newstyle: patrón `bass-offbeat-root` (cuatro notas en la raíz, octava 1, en los tiempos 0,5, 1,5, 2,5 y 3,5), preset `vital_bass_newstyle` (onda cuadrada con paso bajo y algo de distorsión), arreglo `newstyle-bass` (pista `Bass`, solo en los drops) y nivel de `Bass` en `newstyle-1-loud`. Sale de medir la energía por golpe en los drops de las referencias (sin títulos): en el newstyle el sub del bombo cae casi 18 dB antes del contratiempo y ahí arranca un bajo en la raíz, de armónicos impares; en hardstyle, rawstyle y uptempo la cola del bombo llena todo el golpe y hace de bajo, así que no se añade pista de bajo (decisión del usuario). Siguen fuera el reverse bass y el bajo fuera de los drops. Origen: `specs/F20-bajo-newstyle/plan.md`.

**Ampliación (v2.29, decisión del usuario, 2026-12-15).** La fase F21 añade el lead de hardstyle, rawstyle y uptempo como datos, a partir del registro, las notas y el ritmo medidos por sección en las referencias (sin títulos; las melodías son propias, no transcritas). Patrones `lead-hardstyle-melody` y `lead-hardstyle-drop` (la misma melodía en las octavas 4 y 5), `lead-rawstyle-screech` (octava 5) y `lead-rawstyle-melody` (octava 3); presets `vital_lead_hardstyle` (supersaw) y `vital_screech_rawstyle` (sierra distorsionada con un filtro movido por un LFO a 1/16); arreglos `hardstyle-lead`, `rawstyle-lead` y `uptempo-lead` (pista `Lead`, en drops y breakdowns) y nivel de `Lead` en las tres recetas `<estilo>-1-loud`. El uptempo reutiliza `vital_hard_lead` y los riffs cromáticos del hardcore. El newstyle va sin lead (decisión del usuario): en sus referencias es débil y lo llevan las voces. Origen: `specs/F21-leads-estilo/plan.md`.

**Ampliación (v2.30, decisión del usuario, 2026-12-15 y 2026-12-17).** La fase F22 parte el bombo de uptempo en capas, en pistas separadas, y añade una segunda estructura de uptempo. Regla del usuario: un bombo va siempre en pistas separadas, como mínimo click, punch y tail, en todos los estilos. Entran los patrones `kick-4x4-long` (4 negras de 0,95 de largo) y `kick-4x4-break` (3 compases a negras y uno de hueco); los presets `vital_kick_punch_uptempo` (ataque de medios, 0–110 ms), `vital_kick_sub_uptempo` (seno limpio, 110–245 ms) y `vital_kick_tail_uptempo` (cola sucia desde 245 ms), cuyo momento de entrada es `Envelope 1 Delay` (las cuatro pistas llevan las mismas notas en el mismo sitio); `vital_kick_click` gana el estilo `uptempo`; los arreglos `uptempo-kick-click`, `uptempo-kick-punch`, `uptempo-kick-sub` y `uptempo-kick-tail` (pistas `Kick Click`, `Kick Punch`, `Kick Sub` y `Kick Tail`); la estructura `uptempo-2` (160 BPM, 96 compases: Intro 20, Build-up 4, Drop 1 16, Break 8, Melody 12, Pre-drop 4, Drop 2 24 y Outro 8) y la receta `uptempo-2-loud`; `uptempo-1-loud` pasa a las cuatro pistas. Se retiran el bombo de una capa `uptempo-kick` y `vital_kick_uptempo` (quedan en el historial de git). Salen de una referencia nueva de uptempo, solo en local (constitución 16), medida por fases del golpe con `specs/F22-uptempo-capas/kick_phases.py`. Sin cambios de contrato, herramientas ni puente. Siguen fuera las capas de hardstyle, rawstyle y newstyle, un lead nuevo, el sidechain y la automatización. Origen: `specs/F22-uptempo-capas/plan.md`.

**Ampliación (v2.31, decisión del usuario, 2026-12-18 y 2026-12-19).** La fase F23 mide lo que importa para el parecido con una referencia. `AudioFeatures` pasa a la versión 3 con tres campos nuevos (`timbre`, `envelope` y `segment`, sección 8.1); `analyze_audio` y `compare_audio` aceptan un tramo (`startSec` y `endSec`), de modo que se puede analizar el drop de una canción sin recortar el archivo; y `criteria` admite cinco métricas nuevas (sección 9.2). Se añaden pares de evaluación (`evals/similarity/pairs.json`: referencia, render y nota de oído del usuario de 1 a 5) y el comando `pnpm evals:similarity`, que imprime por par el `delta` de cada métrica y por métrica la correlación de Spearman entre su |delta| y la nota (informativo, sin umbral). Con 8 pares la línea base es un 2 en todos («muy poco parecido; las melodías son otras por completo»), así que Spearman da `n/a`. Decisión del usuario (2026-12-19): la melodía va primero, y las fases siguientes se reordenan (sección 13). Siguen fuera el espectro en tercios de octava, el criterio `reference` y cualquier distancia. Origen: `specs/F23-timbre-tramos/plan.md`.

**Ampliación (v2.32, decisión del usuario, 2026-12-19).** La fase F24 lleva la melodía de una referencia al arreglo en dos pasos y añade dos herramientas de lectura. `separate_stems` (`{ path, startSec, endSec }`, el tramo es obligatorio y dura entre 0,5 y 60 s) separa el tramo con Demucs (`htdemucs`) en cuatro stems y devuelve `{ stems: { drums, bass, other, vocals }, segment, cached }`, con rutas relativas al workspace. Los stems son WAV en `workspace/stems/<sha256 de 12>-<inicio>-<fin>/` (el nombre lo calcula el servidor; los puntos de los tiempos van como `p`); si la carpeta ya tiene los cuatro WAV se reutiliza y sale `cached: true`. Separar 20 s tarda unos 10 s en CPU. No hay limpieza automática (unos 15 MB por separación de 20 s). `transcribe_riff` (`{ path, startSec, endSec, bpm, bars?, root?, offsetBeats? }`; `bars` 1 a 16, por defecto 4; `offsetBeats` −4 a 4, por defecto 0) transcribe con basic-pitch las notas de un tramo y las reduce a una sola línea (en cada inicio, la nota más aguda; una nota nueva corta la anterior) cuantizada a la rejilla de 1/16, con la forma de `sections` de `fill_structure`: `{ root, rootSource, bpm, section: { bars, octave, notes: [{ beat, length, semitones, velocity }] }, dropped: { outsideBars, overlapped, outOfRange, overLimit }, transcribed }`. La raíz por defecto sale de `analyze_audio` sobre el mismo tramo (con caché) y `rootSource` dice si fue `given` o `detected`. La conversión es la función pura `riffToSections` de `libs/core`. La cadena es `analyze_structure` → `separate_stems` → `transcribe_riff` sobre el stem `other` → `fill_structure` con `sections: { "<sección>": section }`. Con un stem como `path`, el tramo es relativo al archivo del stem (`startSec` 0). Las dos herramientas no tocan el proyecto de Reaper y no guardan el riff como patrón: eso lo decide una persona. Nuevo código de error `stems_unavailable` (faltan los pesos o el entorno: `pnpm stems:setup`). Sin cambios en el puente, en `DawPort` ni en `AudioFeatures`. Medido (T7) con cuatro referencias, Drop 1 entero (16 compases): el stem `other` baja el sub de −1,5 a −45 dB respecto a la mezcla (de 10 a 43 dB menos), el stem `drums` da de 11 a 67 golpes donde la mezcla daba 0 y la tonalidad del render coincide con la de la referencia en 3 de 4 estilos. Siguen fuera la polifonía, los acordes, la curva de tono (pitch bend) y separar una canción entera. Origen: `specs/F24-stems-riff/plan.md`.

**Ampliación (v2.21, decisión del usuario, 2026-12-14).** El pad entra también como datos: un acorde por compás en las intros, los breakdowns y el outro. Hay una parte nueva, `pad` (`part` vale `kick`, `bass`, `hat`, `snare`, `fx`, `lead` o `pad`; `pad` desde v2.21), el patrón `pad-chords` (4 compases en la octava 3, las tríadas de los acordes del bajo i–i–VI–VII, una por compás) y el arreglo `hardcore-pad`, que usa `vital_pad` con sus valores por defecto: el mismo timbre en todas las secciones, cambia solo la sección donde suena. Sin cambios en el puente (protocolo v5). Siguen fuera las palmas, el crash, los impactos, el reverse, las voces, la automatización y la mezcla. Origen: `specs/F13-pad/plan.md`.

**Ampliación (v2.20, decisión del usuario, 2026-12-14).** El lead entra también como datos: un riff cromático en los drops y una versión lenta del mismo riff en los breakdowns. Hay una parte nueva, `lead` (`part` vale `kick`, `bass`, `hat`, `snare`, `fx` o `lead`; `lead` desde v2.20), los patrones `lead-chromatic-drop` y `lead-chromatic-breakdown` (8 compases cada uno, sobre las raíces del bajo) y el arreglo `hardcore-lead`, que usa `vital_hard_lead` con sus valores por defecto en los drops y los breakdowns: el mismo timbre en los dos, cambia solo el patrón. Sin cambios en el puente (protocolo v5). Siguen fuera el pad, las palmas, el crash, los impactos, el reverse, las voces, la automatización y la mezcla. Origen: `specs/F12-lead/plan.md`.

**Ampliación (v2.19, decisión del usuario, 2026-12-13).** El riser entra también como datos: sube durante todo el Build-up. Hay una parte nueva, `fx` (`part` vale `kick`, `bass`, `hat`, `snare` o `fx`; `fx` desde v2.19), y los patrones llegan a 16 compases (antes 4), porque los builds de `hardcore-1` y `hardcore-2` duran 16 compases; vale también para las notas propias por sección de `fill_structure`. El riser es el preset `vital_riser` (ruido del oscilador de muestras más una sierra que sube de tono y un filtro que se abre), con el patrón `riser-16` (una nota de 64 negras) y el arreglo `hardcore-riser`. La subida es `Envelope 2 Attack` en segundos (Vital admite 20,2 s, 16 compases a 190 BPM), así que a otro tempo hay que cambiar el knob `length`. Sin cambios en el puente (protocolo v5). Siguen fuera el lead, el pad, las palmas, el crash, los impactos, el reverse, las voces, la automatización y la mezcla. Origen: `specs/F11-riser/plan.md`.

**Ampliación (v2.18, decisión del usuario, 2026-12-13).** La percusión entra también como datos: `part` vale `kick`, `bass`, `hat` o `snare`, con los patrones `hat-offbeat` y `snare-roll`, los arreglos `hardcore-hat` y `hardcore-snare` y los presets `vital_hat_open` y `vital_snare`. El ruido sale del oscilador de muestras de Vital (el ruido blanco del estado inicial, F6): no es una muestra importada, así que las muestras de audio y los samplers siguen fuera y el puente no cambia. Entran también las capas del bombo, que ya estaban en la rama y no figuraban: los presets `vital_kick_click`, `vital_kick_punch` y `vital_kick_tail` y los arreglos `hardcore-kick-click` (click en los medios y agudos), `hardcore-kick-punch` (cuerpo en bass y lowMid, con `eq_lowcut`) y `hardcore-kick-tail` (sub, con `eq_sub_boost` y `distortion_hard`), cada uno en su pista; el patrón `kick-4x4-fill` (4x4 en dos compases con un golpe extra a contratiempo) y la estructura `hardcore-2` (sección 7). Siguen fuera el riser o barrido de ruido, el lead, el pad, las palmas, el crash, las voces y la mezcla. Origen: `specs/F10-percusion/plan.md`.

**Ampliación (v2.14, decisión del usuario, 2026-12-12).** El estado de Vital entra, escrito por `vst_chunk` (8.2): conexiones de modulación fijas en los presets y wavetables básicas generadas por el puente (`sine`, `triangle`, `square`, `saw` y `basic_shapes`). Siguen fuera las conexiones elegidas por el LLM (son datos del preset), las wavetables arbitrarias o importadas, los presets de fábrica de Vital y la cola de render (`RENDER_TAILFLAG`): la release y la reverb se cortan al final del item. Origen: `specs/F6-vital-sonido/plan.md`.

### 5.3 Después

Comparación con pista de referencia, patrones MIDI de hardstyle, búsqueda en la documentación de Reaper (sección 5.4), recetas por género sobre la misma infraestructura (la primera, desde v2.15, son las estructuras de canción: secciones con nombre, compases y rol como datos en `reaper/structures/`, que una herramienta convierte en regiones de Reaper y otra propone a partir de un audio; qué suena en cada sección entra desde v2.16 con los patrones de bombo, desde v2.17 con los de bajo, desde v2.18 con la percusión, desde v2.19 con el riser, desde v2.20 con el lead y desde v2.21 con el pad, sección 5.2), experimento con un LLM local (Ollama), soporte probado de otros clientes MCP.

### 5.4 Ampliación prevista: búsqueda en la documentación de Reaper (RAG)

Objetivo: que el usuario pregunte cómo se hace algo en Reaper y reciba una respuesta apoyada en la documentación, con cita. Refuerza el modo mentor y ayuda al propio desarrollo (referencia de ReaScript para escribir `bridge.lua`).

- **Solo se construye la recuperación.** La respuesta la genera el LLM del cliente (Claude Code) o el agente Live. No añade coste de API.
- **Herramienta nueva de lectura:** `search_reaper_docs(query, topK)` devuelve fragmentos con su fuente (documento, sección, página).
- **Puerto nuevo:** `KnowledgePort`, con un adaptador propio. No modifica el resto de la arquitectura.
- **Ingesta:** script que trocea la guía de usuario de Reaper y la referencia de ReaScript en fragmentos con metadatos.
- **Índice:** embeddings con un modelo pequeño ejecutado en local (CPU) y almacenamiento en SQLite con extensión vectorial *(modelo y extensión a comprobar)*. Búsqueda híbrida: palabras clave (FTS de SQLite) más vectorial.
- **Idioma:** la documentación está en inglés; el LLM formula la consulta en inglés y responde en el idioma del usuario.
- **Evaluación:** conjunto de preguntas con el fragmento esperado; medir si aparece entre los primeros resultados, comparando solo palabras clave, solo vectores e híbrido.
- **Derechos:** la documentación tiene copyright. El repositorio incluye solo el script de ingesta; cada usuario indexa su propia copia. Ni el texto ni el índice se publican en el repositorio ni en la demo pública sin revisar antes la licencia.
- **Fuera del MVP:** fase 5, o miniproyecto en paralelo que no bloquea las fases 1 a 4.

---

## 6. Arquitectura

### 6.1 Principios

Arquitectura hexagonal (puertos y adaptadores). El núcleo define **puertos** (interfaces) y todo lo externo se conecta con **adaptadores**. Hay dos **entradas** al mismo núcleo: el servidor MCP y la API del modo Live. Cambiar de DAW, de LLM o de almacenamiento es escribir un adaptador nuevo.

### 6.2 Capas

```mermaid
flowchart TD
    CC["Claude Code<br/>(terminal / VS Code)"] --> MCP["apps/mcp-server<br/>entrada MCP stdio"]
    WEB["apps/web (Angular)<br/>Replay + Live"] --> API["apps/api (NestJS)<br/>entrada HTTP/WebSocket"]
    API --> AGENT["libs/agent<br/>bucle del agente (solo Live)"]
    MCP --> TOOLS["libs/tools<br/>registro de herramientas (zod)"]
    AGENT --> TOOLS
    TOOLS --> CORE["libs/core<br/>dominio, tareas, puertos"]
    CORE --> P1["DawPort"]
    CORE --> P2["AnalyzerPort"]
    CORE --> P3["StoragePort"]
    CORE --> P5["StemsPort"]
    AGENT --> P4["LlmPort"]
    P1 --> A1["Reaper<br/>bridge.lua, IPC por archivos"]
    P2 --> A2["Python<br/>librosa, pyloudnorm"]
    P3 --> A3["SQLite + disco"]
    P5 --> A5["Python (venv aparte)<br/>Demucs, basic-pitch"]
    P4 --> A4["API de Claude"]
```

### 6.3 Estructura del monorepo (Nx)

```
reaper-copilot/
├─ apps/
│  ├─ mcp-server/      entrada MCP (stdio). Bloque MCP
│  ├─ api/             NestJS: agente Live, cola, salud, trazas
│  └─ web/             Angular: Replay (estático) y Live
├─ libs/
│  ├─ core/            dominio puro: tipos, puertos, Task, errores
│  ├─ tools/           definiciones (zod) y handlers de herramientas
│  ├─ agent/           bucle del agente para Live
│  ├─ adapters/
│  │  ├─ reaper/         DawPort sobre IPC por archivos
│  │  ├─ analysis-py/    AnalyzerPort (proceso hijo de Python)
│  │  ├─ separation-py/  StemsPort (proceso hijo de Python, venv aparte)
│  │  ├─ llm-anthropic/  LlmPort
│  │  └─ storage-sqlite/ StoragePort
│  └─ testing/         FakeDaw, FakeAnalyzer, FakeLlm
├─ python/analysis/    paquete Python + CLI + tests
├─ python/separation/  Demucs y basic-pitch (venv aparte) + CLI + tests
├─ reaper/
│  ├─ bridge/          bridge.lua
│  └─ presets/         cadenas de FX en JSON
├─ evals/              peticiones doradas y criterios
├─ deploy/             systemd, túnel, scripts del servidor
└─ docs/
```

**Regla de dependencias:** `core` ← `tools` ← `agent` ← `apps`. Los adaptadores solo dependen de `core`. `testing` solo depende de `core` y lo usan `tools`, `agent` y `apps` (solo en pruebas). Las `apps` cablean puertos y adaptadores.

### 6.4 Puertos

```ts
interface DawPort {
  getProjectState(): Promise<ProjectState>;
  setTempo(bpm: number): Promise<{ tempo: number }>;
  importAudio(path: AssetPath): Promise<{ track: TrackRef; item: DawItem }>;
  createRegions(regions: RegionSpec[]): Promise<{ regions: Region[] }>; // posiciones en negras desde el inicio del proyecto; regions_exist si ya hay alguna
  setTrackVolumes(specs: TrackVolumeSpec[]): Promise<{ tracks: { id: TrackId; name: string; volumeDb: number }[]; changed: number }>; // 1-64 pistas sin repetir, volumeDb en [−60, 6] (v2.22); `changed` es 0 si ningún fader cambió
  applyMix(specs: TrackVolumeSpec[], masterChain: FxChain | null): Promise<{ tracks: { id: TrackId; name: string; volumeDb: number }[]; changed: number; master: AppliedFxChain | null }>; // faders y cadena del master en un solo paso de deshacer (v2.23)
  createMidiClip(spec: MidiClipSpec): Promise<{ track: TrackRef; item: DawItem }>; // name?, bars, beatsPerBar, notes
  createMidiClips(spec: MidiClipsSpec): Promise<{ track: TrackRef; items: DawItem[] }>; // name, clips: [{ startQn, beats, notes }]; una pista, varios clips (v2.16)
  sliceByBars(item: ItemId, spec: SliceSpec): Promise<DawItem>;      // sourceBpm, startBar, bars, beatsPerBar, offsetSec
  stretchToTempo(item: ItemId, spec: StretchSpec): Promise<DawItem>; // sourceBpm, targetBpm
  applyFxChain(track: TrackId, chain: FxChain): Promise<AppliedFxChain>;
  render(item: ItemId, output: AssetPath): Promise<JobId>;
  getJob(job: JobId): Promise<JobStatus>;
  undo(): Promise<{ undone: string }>;
}

interface AnalyzerPort {
  analyze(path: AssetPath, options?: { targetBpm?: number }): Promise<AudioFeatures>;
  analyzeStructure(path: AssetPath, options?: { targetBpm?: number }): Promise<StructureAnalysis>; // sin caché
  replayAssets(input: AssetPath, output: string): Promise<ReplayAssets>; // escribe un MP3 en `output` (no puede existir) y devuelve forma de onda y espectro
}

interface StemsPort { // v2.32
  separate(path: AssetPath, segment: Segment, outDir: string): Promise<SeparationResult>; // `outDir` no puede existir; escribe 4 WAV
  transcribe(path: AssetPath, segment: Segment): Promise<TranscriptionResult>;          // notas crudas, tiempos relativos al inicio del tramo
}

// Trabajos y assets se añadirán en las fases siguientes.
interface AnalysisCacheKey { sha256: string; targetBpm: number | null; revision: string }
interface ToolCallTrace {
  sessionId: string; step: number; tool: string;
  taskId: string | null; // tarea activa de la sesión (sección 9.3)
  args: unknown; ok: boolean; result: unknown | null; errorCode: string | null;
  durationMs: number; startedAt: string; // ISO 8601
  cacheHits: number;
}
interface StoragePort {
  getCachedAnalysis(key: AnalysisCacheKey): Promise<AudioFeatures | null>;
  putCachedAnalysis(key: AnalysisCacheKey, features: AudioFeatures): Promise<void>;
  recordToolCall(trace: ToolCallTrace): Promise<void>;
  listToolCalls(options?: { limit?: number; taskId?: string }): Promise<ToolCallTrace[]>; // más recientes primero; con taskId, solo las de esa tarea
  createTask(task: Task): Promise<void>;
  getTask(taskId: string): Promise<Task | null>;
  recordVerification(verification: Omit<Verification, "attempt">): Promise<Verification>; // el almacenamiento asigna attempt = MAX + 1, atómico
  listVerifications(taskId: string): Promise<Verification[]>;    // en orden de attempt
}

interface LlmPort { runTurn(input: TurnInput): AsyncIterable<LlmEvent>; } // solo Live
```

Son un punto de partida; el planificador puede ajustarlos. Los tipos de `DawPort` salen de esquemas zod en `libs/core` (`ProjectState`, `DawItem`, `Region`, `RegionSpec`, `FxChain`, `AppliedFxChain`, `JobStatus`, `PresetSchema`); los de estructura (`Structure`, en `libs/core/src/structure.ts`, y `StructureAnalysis`, en `structure-analysis.ts`); los de tarea (`Task`, `Verification`, criterios y su evaluación) están en `libs/core/src/task.ts`. `DawItem.kind` es `audio` o `midi`; `DawItem.source` es la ruta absoluta de Linux de la fuente (o `null`, siempre en un item MIDI, que no tiene archivo); las herramientas la devuelven relativa al workspace, o `null` si está fuera de él, y nunca rutas absolutas ni UNC. `AnalyzerPort` no tiene `compare`: la comparación es una función pura de `core` (`compareFeatures`) sobre dos `AudioFeatures`, así reutiliza la caché y no vuelve a cargar librosa.

---

## 7. Herramientas

Conjunto cerrado. Pocas, de alto nivel y con descripciones claras.

| Herramienta | Riesgo | Descripción |
|---|---|---|
| `analyze_audio` | lectura | Analiza un archivo y devuelve JSON compacto. Caché por sha256 de los bytes del archivo, el `targetBpm` y la revisión del método de análisis (sección 9.3) |
| `compare_audio` | lectura | Diferencias entre dos análisis. Entrada `{ a: { path, targetBpm? }, b: { path, targetBpm? } }`. Salida `{ a, b, metrics, tempo, key }`: `a` y `b` con la ruta del cliente y el sha256; `metrics` con las 11 métricas de la sección 9.2, cada una con `a`, `b` y `delta = b − a` (2 decimales); `tempo` con `confidence` y `target` de cada lado; `key` con `a`, `b` y `same`. Usa la caché |
| `get_project_state` | lectura | Pistas, items, regiones y tempo del proyecto: `{ tempo, lengthSec, regions: [{ name, startSec, endSec }], master: { id, volumeDb, fx }, tracks: [{ id, name, volumeDb, fx, items: [{ id, trackId, kind, positionSec, lengthSec, startOffsetSec, playRate, source }] }] }`. `volumeDb` es el fader de la pista en dB (−150 si está a −inf; desde v2.22). Los ids son GUID de Reaper; `kind` es `audio` o `midi`; `source` es relativa al workspace o `null` (siempre `null` en MIDI); `master` es la pista master (desde v2.23): `id` vale como `trackId` solo en `apply_fx_chain` y `set_track_volume`, `fx` lista los nombres de sus efectos con el prefijo del puente (p. ej. `VST: ReaLimit (Cockos)`); `regions` va ordenada por inicio y vacía si no hay; el puente devuelve como máximo 64 regiones y recorta cada nombre a 64 bytes (sin partir un carácter UTF-8) |
| `list_structures` | lectura | `{ style? }` → `{ structures: [{ id, description, styles, beatsPerBar, suggestedBpm, totalBars, sections: [{ name, bars, role }] }] }`. Estructuras de canción de `reaper/structures/` (desde v2.15). `style` (uno de `hardcore`, `hardstyle`, `rawstyle`, `uptempo`, `newstyle`; desde v2.25) devuelve las que llevan ese estilo y las genéricas; `styles` es la lista de la estructura (vacía si es genérica) |
| `analyze_structure` | lectura | `{ path, targetBpm? }` → `{ file, bpm, firstDownbeatSec, durationSec, sections, proposal }`. Propone la estructura de un audio del workspace (sección 8.1): `sections` trae, por sección detectada, `role`, `startBar` (desde 1), `bars`, `startSec`, `endSec` y `energyDb`, `subDb` y `midDb` relativos a la media de la canción; `proposal` tiene la forma de un archivo de estructura (`id` `proposal-<sha8>`, nombres por rol y número solo si el rol se repite, como `Drop 1` y `Drop 2`; las secciones de más de 64 compases se parten). Es heurística: hay que revisarla escuchando. Solo propone: guardarla es editar un archivo del repositorio con la aprobación del usuario. Sin caché |
| `separate_stems` | lectura | `{ path, startSec, endSec }` → `{ stems: { drums, bass, other, vocals }, segment, cached }`. Separa un tramo de 0,5 a 60 s con Demucs (desde v2.32) y escribe cuatro WAV en `workspace/stems/<sha256 de 12>-<inicio>-<fin>/`; las rutas salen relativas al workspace. Reutiliza la carpeta si están los cuatro WAV (`cached: true`). Tarda decenas de segundos; `stems_unavailable` si falta el entorno |
| `transcribe_riff` | lectura | `{ path, startSec, endSec, bpm, bars?, root?, offsetBeats? }` → `{ root, rootSource, bpm, section: { bars, octave, notes }, dropped, transcribed }`. Transcribe el riff de un tramo (desde v2.32) en una sola línea cuantizada a 1/16; `section` es la forma de `fill_structure.sections`. La raíz por defecto es la tonalidad de `analyze_audio` en el mismo tramo |
| `list_patterns` | lectura | `{ part?, style? }` → `{ patterns: [{ id, description, part, bars, octave, notes }], arrangements: [{ id, description, styles, part, trackName, presets, roles }] }`. Patrones de `reaper/patterns/` y arreglos de `reaper/arrangements/` (desde v2.16); `roles` dice qué patrón suena en cada rol de sección (`null` o ausente es silencio). `part` (desde v2.25) filtra patrones y arreglos; `style` filtra los arreglos (los patrones no llevan estilo y se devuelven todos los de la `part`) e incluye los genéricos; `styles` es la lista del arreglo (vacía si es genérico) |
| `list_mixes` | lectura | `{ style? }` → `{ mixes: [{ id, description, structure, styles, levels, master? }] }`. `style` (desde v2.27) devuelve las recetas de ese estilo y las genéricas (sin `styles`, que salen con lista vacía); sin él, todas. Recetas de mezcla de `reaper/mixes/` (desde v2.22): `levels` da el fader en dB de cada pista por nombre; `structure` es informativo; `master` (desde v2.23, opcional) es `{ preset, knobs? }`, la cadena que se añade al master |
| `list_presets` | lectura | `{ style? }` → presets de FX con sus `knobs`: `{ presets: [{ id, description, styles, knobs: { <nombre>: { description, unit, min, max, default } } }] }`. `style` (desde v2.25) devuelve los que llevan ese estilo y los genéricos (sin `styles`, como `eq_lowcut` o `limiter_loud`); `styles` es la lista del preset (vacía si es genérico) |
| `get_job_status` | lectura | Entrada `{ jobId }`. Salida `{ jobId, status: "rendering" \| "done" \| "failed", output: { path, durationSec } \| null, errorCode \| null }`; `path` relativa al workspace. Responde sin preguntar a Reaper. No anuncia `outputSchema` por MCP (unión discriminada) |
| `start_task` | lectura | `{ request, source?, target?, criteria? }` → `{ taskId, criteria }`. Registra la petición literal, el audio de origen si lo hay (guardado relativo al workspace, con `/`; sin `source` se guarda `null` y no se admiten criterios `delta`, sección 9.2), el objetivo y los criterios (sección 9.2) y devuelve todos los que se evaluarán, los derivados primero. Máximo 100 tareas por sesión del servidor: la siguiente da `out_of_range`. No toca Reaper, solo guarda la tarea en SQLite: por eso es de lectura (decisión del usuario, 17-nov-2026; así, en `mentor`, el usuario renderiza a mano y Claude fija los criterios y verifica) |
| `verify_task` | lectura | `{ taskId, path }` → `{ taskId, attempt, render, pass, results }`. `taskId` es un uuid (otro valor da `invalid_input`). `path` es cualquier audio del workspace, no solo `renders/`; en la respuesta sale relativa al workspace aunque llegue absoluta. Máximo 50 verificaciones por tarea: la siguiente da `out_of_range` sin analizar nada. Mide ese audio y devuelve el resultado por criterio (sección 9.2). No acepta criterios; `task_not_found` si la tarea no existe; una tarea guardada que no pasa su esquema es `internal_error`, no `task_not_found` |
| `import_audio` | modifica | `{ path }` → `{ track, item }`. Importa desde el workspace en una pista nueva; el original no se toca |
| `create_song_structure` | modifica | `{ structure }` (id de `list_structures`) → `{ tempo, suggestedBpm, regions: [{ name, role, startBar, bars, startSec, endSec }] }`. Crea una región por sección, desde el compás 1, con el tempo del proyecto (para otro, `set_tempo` antes); `suggestedBpm` es solo informativo. Se niega con `regions_exist` si el proyecto ya tiene regiones, y se deshace con `undo_last`. Una región es una franja con nombre y color por rol: no crea sonido (desde v2.15) |
| `create_midi_clip` | modifica | `{ name?, bars, beatsPerBar?, notes }` → `{ track, item }`. Crea una pista nueva al final (con `name` o `MIDI`; el nombre se guarda tal cual, acotado y sin caracteres de control, y nunca se interpreta) con un item MIDI en la posición 0 de `bars × beatsPerBar` negras. `bars` 1-64, `beatsPerBar` 1-12 (4 por defecto) y `notes` de 1 a 512: `{ beat, length, pitch, velocity? }`, con `beat` y `length` en negras desde el inicio del item, `pitch` 0-127 (60 es Do4) y `velocity` 1-127 (100 por defecto); ninguna nota puede acabar después del item. Después hay que aplicar un preset de sinte (`list_presets`) antes de cualquier preset de FX. La release del sinte se corta al final del item. El item sigue al tempo del proyecto (al contrario que el audio importado). Se deshace con `undo_last` |
| `fill_structure` | modifica | `{ structure, arrangement, root?, sections?, trackName?, knobs?, variantOf? }` → `{ structure, arrangement, root, tempo, track, sections: [{ name, role, source, pattern?, itemId?, startSec?, endSec?, notes }], presets, knobs, variantOf, undoSteps }`. Llena una estructura ya creada con `create_song_structure`: una pista nueva (con el `trackName` del arreglo, o el `trackName` pedido) con un clip MIDI por sección con sonido, alineado con su región, y después los presets del arreglo con sus knobs por defecto o los de `knobs` (el primero ha de ser un sinte). `knobs` (`{ "<presetId>": { "<knob>": valor } }`, desde v2.24) cambia knobs de cualquier preset del arreglo; un preset ajeno, un knob desconocido o fuera de rango da `out_of_range` y no cambia nada; la salida devuelve `knobs` pedidos (`{}` si ninguno). `variantOf` (desde v2.24) es el nombre de una pista existente (la primera si hay varias; `out_of_range` si no hay ninguna) cuyo `volumeDb` copia la pista nueva, acotado a [−60, 6]; la salida lleva `variantOf: { name, volumeDb }` o `null`. La variante nace sonando (sin mute). `root` (`C` … `B` con sostenidos, `A` por defecto) es la nota de la que cuentan los semitonos del patrón. `sections` (hasta 32, por nombre de sección) cambia secciones sueltas: `{ pattern: id }` otro patrón, `{ pattern: null }` silencio, u objeto `{ bars, octave, notes: [{ beat, length, semitones, velocity? }] }` con notas propias de la IA, con la misma forma que un patrón. Las regiones del proyecto deben coincidir con la estructura (mismos nombres, orden y posiciones al tempo del proyecto, ±1 ms): si no, `structure_mismatch` y no cambia nada; un id o nombre de sección desconocido, o un resultado sin ningún clip, da `out_of_range`. Si un preset falla, deshace sus propios pasos. No llena sobre una pista existente: si el proyecto ya tiene una pista con el nombre efectivo (el `trackName` pedido o, si no, el del arreglo; sin distinguir mayúsculas ni espacios en los extremos), `track_exists` y no cambia nada (desde v2.17; comprobado tras `structure_mismatch` y antes de crear nada). Cada llamada llena una parte (`kick`, `bass`, `hat`, `snare` o `fx`). `undoSteps` = 1 + número de presets + (1 si `variantOf` cambió el fader): se deshace con `undo_last` esa cantidad de veces (desde v2.16) |
| `set_tempo` | modifica | `{ bpm }` (40-320) → `{ tempo }` |
| `set_track_volume` | modifica | `{ trackId, volumeDb }` (−60 a 6 dB) → `{ track: { id, name, volumeDb }, undoSteps }`. Pone el fader de una pista (desde v2.22); el valor se relee de Reaper. `undoSteps` es 1, o 0 si el fader ya tenía ese valor (Reaper no crea punto de deshacer si nada cambia) |
| `apply_mix` | modifica | `{ mix }` (id de `list_mixes`) → `{ mix, tracks: [{ id, name, volumeDb }], missing: string[], master: { preset, fx } | null, undoSteps }`. Aplica una receta de mezcla (desde v2.22): empareja por nombre de pista sin distinguir mayúsculas ni espacios alrededor y pone todos los faders en una sola llamada y un solo paso de deshacer; si dos pistas tienen el mismo nombre, ajusta las dos. `missing` lista los nombres de la receta sin pista; si no coincide ninguna, `out_of_range` y no cambia nada. Si la receta lleva `master` (desde v2.23), añade esa cadena al master en el mismo paso de deshacer y devuelve `master` con el preset y los efectos; si el master ya tiene efectos, `out_of_range` («the master already has FX; undo_last or remove them first») y no cambia nada. `undoSteps` es 0 o 1 (0 si todos los faders ya tenían su valor y no hay cadena del master) |
| `slice_loop` | modifica | `{ itemId, sourceBpm, startBar, bars, beatsPerBar?, offsetSec? }` → item. Corte absoluto (idempotente); `out_of_range` si se sale de la fuente; `item_not_audio` si el item es MIDI |
| `time_stretch` | modifica | `{ itemId, sourceBpm, targetBpm }` → item. Estirado absoluto (idempotente); la tasa debe quedar en [0,5, 2]; `item_not_audio` si el item es MIDI |
| `apply_fx_chain` | modifica | `{ trackId, preset, knobs? }` → `{ trackId, preset, fx: [{ plugin, params: [{ name, text }], config: [{ name, value }], state }] }`, con el valor de `config` releído de Reaper y `state` releído del plugin (`{ modulations: [{ source, destination }], wavetables: { osc1?, osc2?, osc3? } }`) o `null` si el FX no lo lleva (desde v2.14). Añade la cadena al final de la pista, sin tocar los FX existentes (nunca la reemplaza: para otra variante, `undo_last` o una pista nueva); los `knobs` fuera de rango o desconocidos se rechazan antes de llamar a Reaper y los omitidos toman su valor por defecto. Para reajustar: `undo_last` y aplicar otra vez |
| `render_selection` | modifica | `{ itemId }` → `{ jobId }`. Asíncrono. Renderiza la mezcla del master (otras pistas que suenen en ese tramo entran en el render) en los límites del item, a `workspace/renders/<AAAAMMDD-HHMMSS UTC>-<8 hex>.wav` (nombre generado por el servidor) |
| `undo_last` | modifica | `{}` → `{ undone }`. Deshace el último bloque solo si su etiqueta empieza por `Copilot: `; si no, `nothing_to_undo`. Nunca deshace trabajo del usuario |

En modo `mentor` solo se exponen las de lectura: trece (`get_project_state`, `list_presets`, `list_structures`, `list_patterns`, `list_mixes`, `get_job_status`, `analyze_audio`, `analyze_structure`, `compare_audio`, `start_task`, `verify_task`, `separate_stems` y `transcribe_riff`). En `agent`, las 25 (las trece de lectura y doce que modifican: `import_audio`, `create_song_structure`, `create_midi_clip`, `fill_structure`, `set_tempo`, `set_track_volume`, `apply_mix`, `slice_loop`, `time_stretch`, `apply_fx_chain`, `render_selection` y `undo_last`). `start_task` anuncia `readOnlyHint: true` aunque escribe en SQLite: solo registra la tarea y no cambia el proyecto del usuario.

**Presets de FX como datos.** Las cadenas son JSON versionado en `reaper/presets/` (un archivo por preset, validado con `PresetSchema` al arrancar el servidor; uno inválido impide el arranque), con plugins de serie de Reaper (y, desde v2.13, los sintes Vital y ReaSynth). Cada parámetro es un `knob` (ajustable dentro de su rango, con `description`, `unit`, `min`, `max` y `default`), un `value` fijo o una `option` fija; todo `knob` usado debe estar definido y `default` ha de caer en `[min, max]`. Los valores van en unidades mostradas (dB, Hz, %), no normalizados. Presets de F2a, provisionales: `distortion_hard` (`JS: Waveshaping Distortion` y `ReaLimit`; knobs `drive` 0-90 % y `threshold` −12..0 dB), `limiter_loud` (`ReaLimit`; `threshold` −12..0 dB y `ceiling` −3..0 dB; desde v2.27, además, `master_loud`, genérico para el master: `JS: Waveshaping Distortion` y `ReaLimit` con los knobs `drive` 0-90 %, `threshold` −12..0 dB y `ceiling` −3..0 dB) y `eq_lowcut` (`ReaEQ`, paso alto; `cutoff` 20-200 Hz). Desde la primera prueba con canciones reales, dos estantes de `ReaEQ`: `eq_sub_boost` (estante bajo, `Freq-Low Shelf` y `Gain-Low Shelf`; knobs `frequency` 30-150 Hz y `gain` 0-12 dB) y `eq_high_boost` (estante alto, `Freq-High Shelf 4` y `Gain-High Shelf 4`; `frequency` 2000-12000 Hz y `gain` 0-12 dB). Las bandas 1 y 4 de ReaEQ vienen activas, así que no necesitan `config`. Medido con Reaper 7.86 sobre un tramo de 14 s: +9 dB a 70 Hz subieron `bands.sub` 7,2 dB, y +6 dB a 5000 Hz subieron `bands.high` 5,1 dB, con `bands.mid` a menos de 0,5 dB. Cada FX puede llevar además `config` (ajustes de configuración del plugin, no parámetros), de una lista cerrada por plugin, `ALLOWED_FX_CONFIG` en `libs/core`; hoy solo ReaEQ, con `BANDENABLEDn` y valores `0` o `1`. Así `eq_lowcut` activa la banda 5 (`BANDENABLED4: "1"`), que ReaEQ trae apagada; sin ello el paso alto no filtraba. `COPILOT_PRESETS` cambia la carpeta. Desde v2.25 el preset lleva además `styles` opcional (de 1 a 5 estilos de la lista cerrada, sin repetidos; sin él es genérico).

**Estructuras de canción como datos (v2.15).** Son JSON versionado en `reaper/structures/` (un archivo por estructura, validado con `StructureSchema` al arrancar el servidor; una inválida, un `id` repetido o distinto del nombre del archivo impiden el arranque; `COPILOT_STRUCTURES` cambia la carpeta). Cada una lleva `id`, `description`, `beatsPerBar` (4 por defecto), `suggestedBpm` opcional e informativo y de 1 a 32 secciones `{ name, bars, role }`: `name` de 1 a 40 caracteres sin caracteres de control (se guarda tal cual, es dato), `bars` de 1 a 64 y `role` de la lista cerrada `SECTION_ROLES` (`intro`, `groove`, `build`, `pre_drop`, `drop`, `breakdown`, `bridge`, `outro`); como máximo 256 compases en total. Solo describen la forma: qué suena en cada sección queda fuera. Estructuras incluidas: `hardcore-1` (hardcore a unos 190 BPM, 100 compases en 10 secciones: Intro 8, Melodic intro 8, Kick section 16, Pre-drop 1 4, Drop 1 16, Breakdown 8, Build-up 16, Pre-drop 2 4, Drop 2 16 y Outro 4) y, desde v2.18, `hardcore-2` (hardcore a unos 190 BPM, 151 compases en 10 secciones: Intro 8, Kick section 32, Break 8, Build-up 16, Drop 1 16, Breakdown 1 20, Drop 2 16, Breakdown 2 8, Drop 3 20 y Outro 7, con una sección larga de bombo y tres drops). La primera sale del análisis a mano de una canción de referencia, y la segunda del análisis de otra referencia (sin audio ni cifras suyas en el repositorio). Si el proyecto no es 4/4, las posiciones en negras siguen siendo correctas, pero la regla de Reaper mostrará otros compases; y si luego se cambia el tempo, las regiones pueden no seguir a los compases según la base de tiempo de los marcadores. Desde v2.25 la estructura lleva además `styles` opcional (de 1 a 5 estilos de la lista cerrada, sin repetidos; sin él es genérico).

**Recetas de mezcla como datos (v2.22).** Son JSON versionado en `reaper/mixes/` (un archivo por receta, validado con `MixSchema` al arrancar el servidor; una inválida, un `id` repetido o distinto del nombre del archivo impiden el arranque; `COPILOT_MIXES` cambia la carpeta). Una receta lleva `id`, `description`, `structure` (informativo: la estructura para la que se pensó) y `levels`, de 1 a 64 entradas nombre de pista → fader en dB, entre −60 y 6. Incluida: `hardcore-2-clean`, medida con las 9 partes de `hardcore-2` llenas en `G#` a 190 BPM (mezcla maestra, sin limitador): Kick Click −14, Kick Punch −15, Kick Tail −9, Bass −13, Hat −12, Snare −16, Riser −17, Lead −9 y Pad −6 dB. Resultado, en tres renders (el ruido del riser, la caja y el hi-hat cambia el pico en torno a 0,6 dB entre renders): Drop 1 −11,9 LUFS y pico de −1,8 a −2,1 dB; Build-up −11,2 LUFS y de −1,7 a −2,1 dB; Breakdown 1 −17,3 LUFS y de −6,0 a −6,9 dB (una primera versión con Kick Tail −8, Bass −12, Snare −14 y Riser −15 dio −11,0 LUFS en el drop pero llegó a −0,44 dB de pico en el Build-up en la demostración) (antes de la receta, con todos los faders a 0 dB: −3,4 LUFS y pico 0 dB en el Drop 1). Las tres capas del bombo golpean a la vez y sus picos se suman: por eso Click y Punch quedan bajos y la cola lleva la sonoridad; sin limitador el drop limpio queda en unos −12 LUFS. El usuario escuchó la canción y aprobó el equilibrio. Cambiar la mezcla es cambiar datos. Desde v2.27 la receta lleva además `styles` opcional (de 1 a 5 estilos de la lista cerrada, sin repetidos; sin él es genérica y el filtro `style` de `list_mixes` la incluye); las dos de hardcore llevan `hardcore`.

**Recetas «loud» por estilo (v2.27).** `newstyle-1-loud`, `hardstyle-1-loud`, `rawstyle-1-loud` y `uptempo-1-loud` ponen el fader de `Kick` a 0 dB y `master_loud` en el master. Medidas con Reaper real (solo suena el bombo, Drop 1): newstyle (`drive` 90, `threshold` −12, `ceiling` −2,4) −6,9 LUFS y pico −2,3 dB; desde v2.28 la receta de newstyle lleva también `Bass` a 0 dB y el master reajustado (`drive` 30, `threshold` −12, `ceiling` −2,4), con bombo y bajo medidos en −7,5 LUFS y pico −2,2 dB; hardstyle (90, −12, −2,1) −5,3 y −1,6; rawstyle (80, −12, −2,2) −4,7 y −1,5; uptempo (90, −12, −1,5) −4,2 y −1,4. `sub` es la banda más fuerte en los cuatro. Con solo el bombo queda aplastado (crest de 1,2 a 3,9 dB); al añadir partes hay que reajustar faders y master. Desde v2.29, hardstyle, rawstyle y uptempo llevan también `Lead` (0, −7 y 0 dB) y el master reajustado (`threshold` −12 en los tres): hardstyle (`drive` 75, `ceiling` −2,1) −4,6 LUFS y pico −1,8 dB; rawstyle (75, −2,2) −4,8 y −1,3; uptempo (80, −2,0) −4,2 y −1,4, con `sub` como la banda más fuerte. Desde v2.30, las dos recetas de uptempo usan las cuatro capas del bombo en lugar de `Kick`, con `master_loud` a `threshold` −9 y `ceiling` −3: `uptempo-1-loud` (Kick Click −12, Kick Punch −9, Kick Sub 2, Kick Tail −8 y Lead −6 dB; `drive` 80) da −4,8 LUFS y pico −1,4 dB a 175 BPM, y `uptempo-2-loud` (−14, −11, 1, −9 y −7 dB; `drive` 82) −4,7 LUFS y −1,8 dB a 160 BPM, las dos en `F` y con `sub` como la banda más fuerte.

**Campo `master` y `hardcore-2-loud` (v2.23).** Una receta puede llevar `master: { preset, knobs? }`; `loadMixes` valida el preset y los knobs contra los presets cargados (uno desconocido o fuera de rango impide el arranque). `hardcore-2-loud`, medida con las 9 partes de `hardcore-2` en `G#` a 190 BPM (mezcla maestra con el limitador, tres renders): limitador `limiter_loud` con umbral −8 y techo −2,4 dB; Kick Click −8, Kick Punch −9 y Kick Tail −3 (6 dB más que en `clean`), el resto igual que `clean`. Resultado: Drop 1 −7,7 LUFS y pico de −1,7 a −1,9 dB; Build-up −5,7 LUFS y de −1,6 a −1,9 dB; Breakdown 1 −11,7 LUFS y −2,4 dB. El pico medido queda de 0,4 a 0,7 dB por encima del techo de ReaLimit (con techo −1,5 el pico era −0,7 a −1,1); con el limitador a fondo la sonoridad del drop depende del techo y del peso del bombo, no del umbral. El usuario escuchó el Drop 1 y la transición del Build-up al Drop y dio por bueno el resultado (2026-12-14). `hardcore-2-clean` no cambia. Las medidas de `presets:measure` y de los renders de prueba son de la mezcla maestra: con un limitador en el master cambian.

**Patrones y arreglos como datos (v2.16).** Son JSON versionado en `reaper/patterns/` y `reaper/arrangements/` (un archivo por elemento, validado con `PatternSchema` y `ArrangementSchema` al arrancar el servidor; uno inválido, un `id` repetido o distinto del nombre del archivo impiden el arranque; `COPILOT_PATTERNS` y `COPILOT_ARRANGEMENTS` cambian las carpetas). Un patrón lleva `id`, `description`, `part` (`kick`, `bass`, `hat`, `snare`, `fx`, `lead` o `pad`; `bass` desde v2.17, `hat` y `snare` desde v2.18, `fx` desde v2.19 y `lead` desde v2.20 y `pad` desde v2.21), `bars` (1-16, desde v2.19; antes 1-4), `octave` (0-8, la de la raíz; F1 es la nota MIDI 29 y Do4 la 60) y de 1 a 128 notas `{ beat, length, semitones, velocity }` (`semitones` −24..24 sobre la raíz; `velocity` 100 por defecto); ninguna nota acaba después de `bars × 4` negras. La nota MIDI es `12 × (octave + 1) + raíz + semitones` (`C` = 0) y debe caer en 0-127. Al llenar una sección, el patrón se repite hasta el final de la sección y se recorta lo que sobrepasa. Un arreglo lleva `id`, `description`, `part`, `trackName` (1-40 caracteres sin caracteres de control), de 1 a 4 `presets` (el primero ha de ser un sinte, Vital o ReaSynth) y `roles`, que asigna un patrón a cada rol de sección. Al cargar, un arreglo que cite un patrón o preset inexistente, o un patrón de otra parte, impide el arranque. Incluidos (v2.16): `kick-4x4` (una nota por negra, un compás), `kick-8ths` (corcheas) y el arreglo `hardcore-kick` (`vital_kick`; 4x4 en groove, drop y outro, corcheas en build y silencio en el resto). Desde v2.17, de bajo: `bass-offbeat` (contratiempo: una nota entre golpes de bombo), `bass-rolling` (rodante: tres semicorcheas entre golpes) y `bass-long` (una nota larga por compás), los tres de 4 compases en la octava 2 con la línea en menor i–i–VI–VII (semitonos 0, 0, −4, −2; en fa, F, D♭, E♭), y el arreglo `hardcore-bass` (pista `Bass`, `vital_hardcore_bass`; `bass-offbeat` en groove y outro, `bass-long` en build, `bass-rolling` en drop y silencio en el resto). `vital_hardcore_bass` (sierra de una voz con filtro paso bajo que se abre en cada nota con `env_2`, `Envelope 1` seco y distorsión) está medido con `pnpm presets:measure`: por defecto `bands.bass` es la banda más fuerte, con −14,2 LUFS y `peakDb` 0 (desde el afinado de oído del 2026-12-14: `cutoff` 15 y `drive` 14; antes −15,6 LUFS) (con los valores anteriores, una línea rodante en F2 a 190 BPM: `bands.sub` 13 dB bajo `bands.bass`, −11,8 LUFS; notas en el rango del sub, como La1, dejan `bands.sub` unos 4 dB bajo `bands.bass`). Los deltas de `cutoff`, `decay` y `drive` están en la descripción del preset. `vital_kick` (bombo de seno en Vital, una voz y sin filtro; caída de tono con `env_2` sobre `osc_1_transpose`, `Envelope 1` seco y distorsión) está medido con `pnpm presets:measure`: por defecto (`punch` 0,5, `decay` 0,25 s, `drive` 4 dB, volumen −1 dB) `bands.bass` es la banda más fuerte (−17,5 dB; `bands.sub` −29,7 dB) con −14,5 LUFS; el Drop 1 de `kick-4x4` en F a 190 BPM da −15,9 LUFS, tempo 190,05 y 20,2105 s. Los deltas de cada knob están en la descripción del preset. Desde v2.18, de percusión: `hat-offbeat` (un golpe corto en cada contratiempo, 1 compás, octava 4, velocidad 110) y `snare-roll` (redoble de 4 compases en la octava 3 que acelera de negras a fusas, 60 notas con velocidad de 70 a 127; en un build de 16 compases se repite cuatro veces); `hat-offbeat-fill` (desde v2.19, decisión del usuario: `hat-offbeat` en 2 compases más un golpe una semicorchea después del último contratiempo, en el tiempo 7,75, justo antes del bombo: 9 golpes cada 2 compases); los arreglos `hardcore-hat` (pista `Hat`, `vital_hat_open`; solo en los drops, con `hat-offbeat-fill` desde v2.19 y `hat-offbeat` antes) y `hardcore-snare` (pista `Snare`, `vital_snare`; `snare-roll` en el build); y, de las capas del bombo, el patrón `kick-4x4-fill` (4x4 en 2 compases con un golpe extra tras el octavo tiempo) y los arreglos `hardcore-kick-click` (pista `Kick Click`, `vital_kick_click` y `eq_lowcut`), `hardcore-kick-punch` (`Kick Punch`, `vital_kick_punch` y `eq_lowcut`) y `hardcore-kick-tail` (`Kick Tail`, `vital_kick_tail`, `eq_sub_boost` y `distortion_hard`), con los mismos roles que `hardcore-kick`; las tres capas se llenan con las mismas secciones para que golpeen juntas. Medido con `pnpm presets:measure` y con clips a 190 BPM: `vital_hat_open` (ruido blanco del oscilador de muestras por un paso alto del filtro 1, sin tono: la raíz no cambia el sonido) da `bands.high` como banda más fuerte, `bands.sub` y `bands.bass` más de 40 dB por debajo y `peakDb` en torno a −10 dB, así que es bajo y se sube con el fader; `vital_snare` (cuerpo de triángulo con caída de tono, ruido y distorsión, con paso alto fijo) con `snare-roll` en G#3 da `bands.highMid` como banda más fuerte (`bands.mid` casi igual), `bands.sub` unos 54 dB por debajo y `peakDb` en torno a −2,5 dB. El ruido cambia en torno a 1 dB entre renders. Los deltas de cada knob (`length` y `cutoff` en el hi-hat; `length`, `noise` y `drive` en la caja) están en la descripción del preset. El clip fijo de `presets:measure` (La1–Mi2) no representa ni el hi-hat ni la caja: sus medidas de criterio son con sus patrones. Desde v2.19, de efectos: `riser-16` (una nota de 64 negras en la octava 3, 16 compases) y el arreglo `hardcore-riser` (pista `Riser`, `vital_riser`; `riser-16` solo en el build). `vital_riser` (ruido del oscilador de muestras más una sierra, ambos por un filtro paso bajo que se abre con `env_2`, con la subida de tono también con `env_2`; `Envelope 1` y `Envelope 2` suben durante `length` segundos, con `length` = compases × 4 × 60 / BPM, 20,2 s por defecto) está medido con `riser-16` en G#3 a 190 BPM: 20,21 s, −13,7 LUFS, `peakDb` −4,1 dB, y los 2 últimos compases suben 43 dB de RMS frente a los 2 primeros con el centroide espectral multiplicado por 4,9 (criterio: al menos 12 dB y ×2). Con `noise` 1 el pico llega a −0,7 dB, por encima de −1. El clip fijo de `presets:measure` (4 compases a 120 BPM) no cubre la subida (sale a −120 LUFS): los deltas de los knobs, en la descripción del preset, vienen del clip de 16 compases a 190 BPM. Desde v2.20, de lead: `lead-chromatic-drop` (8 compases en la octava 4; 49 corcheas con un riff cromático sobre las raíces del bajo —G#, G#, E, F# en G#—, con velocidad 120 en la primera corchea de cada compás y 100 en las demás), `lead-chromatic-breakdown` (8 compases, 22 notas lentas con velocidad 90) y el arreglo `hardcore-lead` (pista `Lead`, `vital_hard_lead`; `lead-chromatic-drop` en los drops, `lead-chromatic-breakdown` en los breakdowns y silencio en el resto). `vital_hard_lead` (siete voces de sierra con distorsión suave y una caída de tono al inicio de cada nota) se midió con sus valores por defecto, sin cambiarlos, a 190 BPM en G#4: el drop da −11,5 LUFS, `peakDb` −6,3 dB y `bands.mid` como banda más fuerte (−16,3 dB) con `bands.sub` 33 dB por debajo; el breakdown da −10,6 LUFS, `peakDb` −6,3 dB y `bands.lowMid` como banda más fuerte (−15,7 dB); en ambos `analyze_audio` detecta G# menor. Los deltas de los knobs de su descripción vienen del clip grave de `presets:measure` (La1–Mi2), así que varían en la octava 4. Desde v2.21, de pad: `pad-chords` (4 compases en la octava 3; 12 notas, las tríadas de los acordes del bajo i–i–VI–VII, una por compás de cuatro negras, con velocidad 90; en G#: G#m, G#m, E y F#, y el primer acorde es 56, 59, 63) y el arreglo `hardcore-pad` (pista `Pad`, `vital_pad`; `pad-chords` en las intros, los breakdowns y el outro, y silencio en el resto; en `hardcore-2` da 5 clips y en `hardcore-1`, 4). `vital_pad` se midió con sus valores por defecto, sin cambiarlos, a 190 BPM con `pad-chords` en G#3 (8 compases): −15,1 LUFS, `peakDb` −3,7 dB y `bands.bass` como banda más fuerte (−20,7 dB) con `bands.sub` 61 dB por debajo; `analyze_audio` detecta G# menor (confianza 0,91). El criterio derivado `tempo` no aplica a un pad, que no tiene pulso (midió 187,9 BPM con confianza 0,14), como pasa con el riser. Los deltas de los knobs de su descripción vienen del clip corto de `presets:measure`. Desde v2.25 el arreglo (los patrones no llevan estilo) lleva además `styles` opcional (de 1 a 5 estilos de la lista cerrada, sin repetidos; sin él es genérico).

**Parámetros `option` y presets de sinte (v2.13).** Un parámetro con `option` lleva el texto mostrado por el plugin (por ejemplo `On` en `Filter 1 Switch` de Vital), siempre fijo: nunca puede ser un `knob`. Sirve para interruptores y listas, que no tienen valor numérico. En `FxChain` es `{ name, option }` en lugar de `{ name, value }`. Los sintes van primero en una pista MIDI, antes de cualquier preset de FX; cada `description` lo dice. Presets de sinte: `vital_bass` (bajo de sierra filtrado: `Filter 1 Switch` `option: "On"` y `Oscillator 1 Unison Voices` 1 fijos; knobs `cutoff` −24..36 semitonos (defecto 0), `resonance` 0-80 % (20) y `release` 0,01-1 s (0,1)), `vital_lead` (supersierra: `Filter 1 Switch` `option: "On"` fijo; knobs `voices` 1-16 (7), `detune` 0-100 % (30), `cutoff` 0-60 semitonos (36), `attack` 0-1 s (0,01) y `release` 0,01-2 s (0,3)) y `reasynth_basic` (alternativa de serie, sin Vital; knob `saw` 0-1 sobre `Saw mix`, defecto 0,5). Para `Filter 1 Cutoff` de Vital, 0 semitonos es Do4 (261,6 Hz).

**Estado de Vital en los presets y topes (v2.14).** Un FX de un preset puede llevar `state`, solo si el plugin es Vital: `{ modulations: [{ source, destination }], wavetables: { osc1?, osc2?, osc3? } }` (`VitalStateSchema`). Las listas son cerradas y viven en `libs/core/src/vital.ts`: 13 fuentes (`env_2`, `env_3`, `lfo_1` a `lfo_4`, `velocity`, `note`, `random_1`, `macro_control_1` a `4`), 13 destinos (`filter_1_cutoff`, `filter_1_resonance`, `filter_1_drive`, `filter_2_cutoff`, `osc_1_wave_frame`, `osc_2_wave_frame`, `osc_1_level`, `osc_2_level`, `osc_1_transpose`, `osc_1_unison_detune`, `osc_2_unison_detune`, `osc_1_distortion_amount`, `osc_1_pan`), hasta 16 conexiones y las cinco wavetables. El estado es siempre fijo en el JSON del preset: el LLM elige preset y knobs, y la cantidad de cada conexión es un knob normal (`Modulation N Amount`, el hueco N es la conexión N, en orden). Topes en el contrato y en el puente: `FX_CHAIN_MAX` 8 FX por cadena, `FX_PARAMS_MAX` 64 parámetros y `FX_CONFIG_MAX` 16 ajustes `config` por FX, y 64 caracteres por `option`.

**Presets de sinte nuevos (v2.14).** Todos fijan `Volume` y la cifra clave es medida con `pnpm presets:measure` (clip de 4 compases a 120 BPM con La1, Do2 y Mi2 en corcheas; ±1 dB entre ejecuciones; las descripciones solo citan lo medido, constitución 17): `vital_pluck` (`env_2 → filter_1_cutoff`; knobs `brightness` 0-1, `decay` 0,05-1,5 s y `cutoff` −24..36; `brightness` 0 a 1: `bands.highMid` de −71,3 a −36,3 dB (+35,0 dB); con `Volume` −3 la sonoridad por defecto es −19,4 LUFS), `vital_sub` (wavetable `sine`, mono; knobs `drive` 0-20 dB y `release` 0,01-1 s; `bands.high` 67,3 dB por debajo de `bands.bass`), `vital_reese` (dos sierras, `lfo_1 → osc_1_unison_detune`; knobs `detune` 0-100 %, `movement` 0-1 y `cutoff` −24..36; `cutoff` −24 a 36: `bands.highMid` +59,6 dB), `vital_pad` (`basic_shapes`, `lfo_1 → osc_1_wave_frame` y `lfo_2 → filter_1_cutoff`, chorus y reverb; knobs `attack` 0,01-2 s, `movement` 0-1, `reverb` 0-80 % y `cutoff` −12..48; `movement` 0 a 1: `bands.highMid` +15,8 dB; con `Volume` −6 la sonoridad por defecto es −21,1 LUFS), `vital_wobble` (`lfo_1 → filter_1_cutoff`, LFO sincronizado a 1/8 fijo; knobs `depth` 0-1, `cutoff` −12..48 y `resonance` 0-80 %; `depth` 0 a 1: `bands.highMid` +27,2 dB) y `vital_hard_lead` (supersierra de 7 voces con distorsión de Vital y `env_3 → osc_1_transpose`, caída de tono en el ataque; knobs `drive` 0-20 dB, `pitch_drop` 0-1, `detune` 0-100 % y `cutoff` 0-60; `drive` 0 a 20: `integratedLufs` de −18,8 a −6,4). Revisados: `vital_bass` y `vital_lead` fijan ahora `Volume` 0 (sonoridad por defecto −13,7 y −15,3 LUFS; antes −19,7 y −21,4) sin más conexiones ni efectos, `reasynth_basic` se midió (−12,0 LUFS; `saw` 0 a 1: `bands.lowMid` +30,2 dB) y las descripciones de `eq_high_boost` y `eq_sub_boost` ya no citan bandas sin cifra medida. Los presets con reverb o release larga avisan de que la cola se corta al final del item. `pnpm presets:measure <presetId> [knob=valor …]` renderiza el clip fijo con el preset por defecto y con cada knob al mínimo y al máximo, imprime `integratedLufs`, `peakDb`, las seis bandas y `crestFactorDb` con su delta, y deja el proyecto como estaba.

---

## 8. Contratos externos

### 8.1 TypeScript con Python

- CLI: `python -m analysis analyze [--target-bpm N] [--start-sec S --end-sec E] -- <ruta>` (v2.31: con las dos opciones analiza solo el tramo [S, E) del audio decodificado; una sola de ellas es un error de argumentos). No hay subcomando `compare`: la comparación se calcula en TypeScript (sección 6.4). El `--` evita que un nombre de archivo se lea como opción.
- `python -m analysis structure [--target-bpm N] -- <ruta>` (v2.15). Propone las secciones de una canción en una rejilla fija de compases de 4 pulsos. Rejilla: el tempo sale de `estimate_tempo` (no de `beat_track`, que dio 184,6 BPM frente a 189,9 en la canción de referencia) y el primer tiempo fuerte es el pulso con más graves entre los cuatro primeros. Se mide por bloques de 4 compases la energía total, el sub (30-100 Hz) y los medios (300-3000 Hz), en dB relativos a la media de la canción; las fronteras salen de picos de novedad de croma y MFCC y de cambios de sub de más de 6 dB; ninguna sección dura menos de 4 compases. Los roles salen de reglas (drop: energía y sub en el cuartil superior; pre_drop: 4 compases o menos antes de un drop con los medios 4 dB por debajo; breakdown, build, intro, outro y groove, en ese orden). Salida `StructureAnalysisSchema` (`libs/core/src/structure-analysis.ts`, estricta, `schemaVersion` 1): `{ file: { sha256, durationSec }, bpm, beatsPerBar: 4, firstDownbeatSec, sections: [{ role, startBar, bars, startSec, endSec, energyDb, subDb, midDb }] }` con 1 a 32 secciones. Mismos errores y códigos de salida que `analyze`. Tarda unos 3 s en una canción completa. No usa la caché de análisis. Las reglas son una propuesta que hay que revisar escuchando.
- `python -m analysis replay-assets --out <mp3> -- <entrada>` (F3). Escribe un MP3 CBR de unos 128 kbps con `soundfile` (`bitrate_mode=CONSTANT`, `compression_level=0.65`), sin sobrescribir: lo crea con un nombre temporal y lo renombra. Imprime por stdout un JSON `ReplayAssets` (esquema `ReplayAssetsSchema` en `libs/core/src/replay.ts`) y usa los mismos códigos de error y de salida que `analyze`. No hace falta ffmpeg.

```json
{
  "durationSec": 5.65,
  "waveform": { "min": [/* 800 valores en [-1, 1] */], "max": [/* 800 */] },
  "spectrum": { "freqHz": [/* 96, crecientes, 20-20000 */], "db": [/* 96, mínimo -120 */] }
}
```

- La forma de onda son 800 cubos con el mínimo y el máximo de cada uno. El espectro son 96 bandas logarítmicas de 20 Hz a 20 kHz, en dB con la misma referencia que `bands`.
- `python -m separation …` (v2.32, F24) es otro paquete, `python/separation/`, con su propio venv (`python/separation/.venv`), porque PyTorch y el runtime de basic-pitch chocan con las versiones de numpy del analizador. Dos subcomandos; el tramo (`--start-sec`, `--end-sec`) es obligatorio y dura de 0,5 a 60 s:
  - `separate --start-sec S --end-sec E --out <carpeta> -- <ruta>`: escribe `drums.wav`, `bass.wav`, `other.wav` y `vocals.wav` (16 bits, estéreo, 44,1 kHz) en `<carpeta>`, que no debe existir (la crea). Stdout: `{ schemaVersion: 1, model: "htdemucs", segment, stems: ["drums","bass","other","vocals"], sampleRate: 44100 }`.
  - `transcribe --start-sec S --end-sec E -- <ruta>`: stdout `{ schemaVersion: 1, segment, notes: [{ startSec, endSec, pitch, amplitude }] }`, con tiempos relativos al inicio del tramo (3 decimales) y como mucho 1024 notas (las de más amplitud).
  - Códigos de salida: 1 `analysis_failed` (cualquier otro error, también los de argumentos o una carpeta de salida que ya existe), 2 `file_not_found`, 3 `unsupported_format`, 4 `out_of_range` (tramo ausente, fuera del audio, de menos de 0,5 s o de más de 60 s) y 5 `stems_unavailable` (faltan los pesos del modelo o una dependencia). Los pesos de Demucs los descarga `pnpm stems:setup` en la caché de Hugging Face y en ejecución se cargan sin red.
  - El adaptador `PythonStems` (`libs/adapters/separation-py`) lo lanza con `spawn` sin shell (300 s para `separate`, 120 s para `transcribe`; error `analysis_timeout` si se pasa), valida la salida con zod (`SeparationResultSchema`, `TranscriptionResultSchema` en `libs/core`) y traduce los códigos 2 a 5 a `file_not_found`, `unsupported_format`, `out_of_range` y `stems_unavailable`. El intérprete lo fija `COPILOT_STEMS_PYTHON` (por defecto `python/separation/.venv/bin/python`).
- Salida JSON por stdout; errores por stderr con un código legible al principio (`file_not_found: …`) y código de salida distinto de cero: 2 `file_not_found` (inexistente o ilegible), 3 `unsupported_format` (formato no admitido, audio de menos de 0,5 s o fallo al decodificar), 1 `analysis_failed` (cualquier otro error, incluidos los de argumentos), y desde v2.31 4 `out_of_range` (tramo fuera del audio o de menos de 0,5 s).

```json
{
  "schemaVersion": 3,
  "file": { "sha256": "…", "durationSec": 12.4, "sampleRate": 44100, "channels": 2 },
  "tempo": { "bpm": 128.0, "confidence": 0.82, "alternatives": [64.0, 256.0],
             "target": { "bpm": 130, "deviationBpm": -2.0, "matches": false } },
  "key": { "tonic": "A", "mode": "minor", "confidence": 0.61 },
  "loudness": { "integratedLufs": -9.3, "peakDb": -0.4 },
  "bands": { "sub": -18.2, "bass": -12.1, "lowMid": -14.0, "mid": -15.3, "highMid": -17.8, "high": -22.5 },
  "dynamics": { "crestFactorDb": 7.9 },
  "timbre": { "centroidHz": 1850.4, "rolloffHz": 4210.0, "flatness": 0.042 },
  "envelope": { "hits": 16, "attackMs": 6.1, "decayMs": 162.5 },
  "segment": { "startSec": 81.589, "endSec": 101.794 }
}
```

- El esquema vive en zod (`AudioFeaturesSchema`, en `libs/core`) y es estricto: no admite campos extra. Hay tests de contrato contra la salida real de Python (`test:contract`).
- **Tempo.** `tempo.target` es `null` sin tempo objetivo; con él, `{ bpm, deviationBpm, matches }`, donde `deviationBpm = bpm − target.bpm` (con el `bpm` ya redondeado, 2 decimales) y `matches = |deviationBpm| ≤ 1`. `schemaVersion` es 2 desde F1b y 3 desde F23.
- **Archivo.** `sha256` son los bytes del archivo, en hexadecimal minúscula. `durationSec`, `sampleRate` y `channels` son los del archivo original y positivos.
- **Tonalidad.** `tonic` es una de `C, C#, D, D#, E, F, F#, G, G#, A, A#, B`; `mode`, `major` o `minor`; las confianzas van de 0 a 1. Se obtiene del croma CQT y los perfiles de Krumhansl-Kessler. En silencio sale `C major` con confianza 0.
- **Sonoridad y dinámica.** `integratedLufs` con pyloudnorm. `peakDb` es el pico de muestra del audio decodificado, entre todos los canales. No es pico real (*true peak*) y en formatos con pérdida puede superar 0 dBFS (medido: los MP3 de prueba, masterizados a ~−4 LUFS, tienen entre el 1 y el 3 % de muestras por encima de 0 dBFS y picos de hasta +5,45 dB). `crestFactorDb` es el pico menos el RMS global, con mínimo 0.
- **Bandas** (Hz, intervalos [bajo, alto)): `sub` 20-60, `bass` 60-250, `lowMid` 250-500, `mid` 500-2000, `highMid` 2000-6000, `high` 6000-20000. Se calculan sobre la mezcla mono con Welch, en dB relativos a un seno de fondo de escala: un seno a −12 dBFS da −12 en su banda.
- **Timbre (v3).** `timbre { centroidHz, rolloffHz, flatness }`: centroide espectral, frecuencia bajo la cual queda el 85 % de la energía y planitud espectral (0 a 1). Se calculan sobre la mezcla mono en tramas de 2048 muestras con salto de 512 y se promedian ponderando por el RMS de cada trama; las tramas más de 60 dB por debajo de la más fuerte no cuentan. En silencio, los tres valen 0.
- **Envolvente (v3).** `envelope { hits, attackMs, decayMs }`: número de golpes y medianas de su ataque y su caída. Los tiempos salen de un RMS rápido (ventana de 256 muestras, salto de 64) con los comienzos de `onset_detect`. Un comienzo cuenta como golpe solo si, en un RMS de 2048 muestras, sube al menos 6 dB sobre su mínimo de los 100 ms anteriores y después baja al menos 6 dB (así el batido de las voces desafinadas de un pad no cuenta como golpes). Se descartan los golpes más de 20 dB por debajo del más fuerte. `attackMs` va del 30 % de la subida hasta el 90 % del pico; `decayMs`, del pico a −12 dB, con tope en el siguiente comienzo o en 0,5 s. Sin golpes, los tres valores valen 0. Límites: `attackMs` tiene un suelo de unos 6 ms (se compara, no se lee como valor absoluto), y la envolvente solo tiene sentido en partes sueltas (bombo, caja, hi-hat): las mezclas completas y los pads dan `hits` 0 (la separación en stems queda para F24).
- **Tramo (v3).** `segment` es `{ startSec, endSec }` si se pidió un tramo y `null` si no. `file` sigue describiendo el archivo entero (`sha256` y `durationSec`), y el resto de campos se calcula solo sobre el tramo. Un tramo fuera del audio o de menos de 0,5 s da `out_of_range`. La clave de la caché incluye `startSec` y `endSec`.
- **Números finitos.** Lo que saldría como menos infinito (silencio) se limita a −120. Redondeo: dB y BPM a 2 decimales, confianzas a 3.
- **Errores de dominio** (`CopilotError`, lista cerrada de códigos): `path_outside_workspace`, `file_not_found`, `unsupported_format`, `analysis_failed`, `analysis_timeout`, `invalid_analysis_output`, y desde F2a los de Reaper: `daw_unavailable` (sin señal de vida reciente o puente no cargado), `daw_timeout`, `daw_busy` (render en curso), `daw_error` (fallo del puente sin código propio), `invalid_daw_output` (respuesta del puente fuera de su esquema), `item_not_found`, `item_not_audio` (`slice_loop` o `time_stretch` sobre un item MIDI), `track_not_found`, `preset_not_found`, `job_not_found`, `out_of_range` (corte fuera de la fuente, tasa fuera de [0,5, 2], valor fuera del rango del plugin o de un `knob`), `nothing_to_undo` y `render_failed`; y desde F2b, `task_not_found` (`verify_task` con un `taskId` desconocido); `out_of_range` cubre además los topes de 100 tareas por sesión y 50 verificaciones por tarea; y `regions_exist` (`create_song_structure` con regiones ya puestas, v2.15), `structure_mismatch` (`fill_structure` con regiones que no coinciden, v2.16) y `track_exists` (`fill_structure` con una pista del mismo nombre, v2.17). Las reglas de los criterios no tienen código propio: las aplica el esquema zod y el SDK rechaza la entrada y devuelve el mensaje de zod al cliente. El mensaje es fijo por código, sin rutas ni texto de Reaper; el detalle va al registro. El servidor MCP los devuelve con `isError: true` y el código al principio del mensaje. Hay además dos códigos de protocolo, fuera de la lista de dominio: `internal_error` (error inesperado o salida de una herramienta fuera de su esquema; antes esto último daba `invalid_analysis_output`), con el mensaje `internal_error: the tool failed unexpectedly`, e `invalid_input` (entrada que no cumple el esquema; mensaje fijo). El detalle de ambos solo va al registro (stderr).
- **Adaptador** (`libs/adapters/analysis-py`): proceso hijo sin shell, tiempo límite de 120 s por defecto, stdout de 1 MB como máximo y stderr truncado a 8 KiB. La salida se valida con el esquema antes de devolverla.
- **Rutas.** Relativas al workspace (`<repositorio>/workspace` por defecto, ignorado por git y que hay que crear; se cambia con `COPILOT_WORKSPACE`) o absolutas dentro de él. Se comprueba de forma léxica y otra vez tras `realpath`; extensiones admitidas: `.wav .flac .mp3 .aiff .ogg`.
- **Servidor MCP** (`apps/mcp-server`, stdio). Variables: `MODE` (`mentor` por defecto; un valor inválido hace fallar el arranque), `COPILOT_WORKSPACE` y `COPILOT_PYTHON` (por defecto `python/analysis/.venv/bin/python`); las de Reaper en la sección 8.2. El `.mcp.json` de la raíz lo registra con `MODE=mentor`; para `agent` se registra en ámbito local: `claude mcp add --scope local reaper-copilot -e MODE=agent -- node apps/mcp-server/src/main.ts`. `pnpm mcp:call <herramienta> '<json>'` llama a una herramienta desde la terminal. `COPILOT_DATA_DIR` fija dónde se guarda la base SQLite (sección 9.3). `pnpm mcp:traces [n]` imprime las últimas `n` trazas. Medido: `analyze_audio` tarda 1,7 s la primera vez (casi todo arranque de librosa) y 0,2 s desde la caché; `compare_audio`, 7,8 s frente a 0,25 s.
- **Método de tempo.** `librosa.feature.tempo` no se usa como medida final: sin pista cae a la mitad entre 180 y 210 BPM, y su resolución no permite afinar a ±1 BPM. El tempo se obtiene con una búsqueda fina (pasos de 0,05 BPM) sobre la autocorrelación de la envolvente de ataques, calculada con librosa y `hop_length=64`, puntuando cada candidato a 1, 2, 4 y 8 tiempos.
- **Rango de búsqueda.** Con tempo objetivo `t`, se busca en una octava centrada en él, `[t/√2, t·√2]`: el objetivo elige la octava (el tempo, su mitad o su doble) pero no arrastra la medida. Sin objetivo, una octava completa, 115-230 BPM, para que cada tempo tenga una sola lectura (antes era 140-230 y un tema real a 135 BPM salía a 180, su 4:3). En ambos casos `alternatives` da la mitad, el doble, 2/3, 3/2, 3/4 y 4/3 de la medida, ordenadas por la puntuación de la búsqueda, la más probable primero: una confusión 3:2 o 4:3 queda a la vista. Motivo del rango con objetivo: con ±4 % alrededor del objetivo, un tema a 160 con objetivo 190 salía a 182,9 (descubierto al usar F1a); `tempo.target.matches` dice si la medida coincide con el objetivo.
- **`tempo.confidence` es la puntuación de esa búsqueda** (0 a 1). Por debajo de 0,10 el tempo no se considera medible y el criterio de BPM devuelve `unmeasured` (sección 9.2). Umbral provisional.
- Fragmentos de 4 compases no son del todo fiables: por eso la comprobación principal del tempo es la duración (sección 9.2).
- Origen: `specs/spikes/librosa-bpm-alto.md`.

### 8.2 TypeScript con Reaper

- Un script `bridge.lua` corre dentro de Reaper y sondea con `reaper.defer`.
- IPC por archivos en `<repositorio>/.copilot/reaper-ipc/` (`COPILOT_REAPER_IPC` lo cambia): `inbox/` (peticiones) y `outbox/` (respuestas), con escritura atómica (archivo temporal y renombrado). El puente localiza la carpeta relativa a su propia ruta (`reaper/bridge/../../.copilot/reaper-ipc`), porque Reaper no ve las variables de entorno de WSL. No va en el workspace: mezclaría datos internos con el audio del usuario.
- Petición: `{ id, method, params, schemaVersion }`. Respuesta: `{ id, ok, result | error }`.
- **Protocolo v7** (`BRIDGE_PROTOCOL_VERSION` = 7, desde v2.23): `get_project_state` devuelve `master` (`{ id, volumeDb, fx }` de `GetMasterTrack(0)`; los efectos del master salen con el prefijo `VST: `, p. ej. `VST: ReaLimit (Cockos)`). `find_track_or_master(id)` busca por GUID entre las pistas y el master y lo usan solo `apply_fx_chain`, `set_track_volumes` y `apply_mix`; el resto de métodos siguen con `find_track` y dan `track_not_found` con el id del master. Aparece el método `apply_mix`, que recibe `{ tracks: [{ trackId, volumeDb }], masterChain }` (`masterChain` es una cadena de efectos o `null`): reutiliza la validación de `set_track_volumes` y de `apply_fx_chain` (misma lista blanca y topes), valida todo antes de escribir y hace faders y cadena en un solo bloque `Copilot: apply_mix`; devuelve `{ tracks, changed, master }`. El adaptador rechaza otra versión en el `ping`.
- **Antes, protocolo v6** (v2.22; hoy es el 7): `get_project_state` devuelve `volumeDb` en cada pista (de `D_VOL`; −150 si es 0) y aparece el método `set_track_volumes`. Recibe `{ tracks: [{ trackId, volumeDb }] }`: de 1 a 64 pistas, cada `trackId` existente (`track_not_found`), sin repetidos y `volumeDb` número finito en [−60, 6] (`out_of_range` si no). Valida todo antes de escribir; después escribe `D_VOL = 10^(dB/20)` solo en las pistas cuyo fader cambia, dentro de un bloque `Copilot: set_track_volumes`, relee `D_VOL` y devuelve `{ tracks: [{ id, name, volumeDb }], changed }`. Si ningún fader cambia no abre bloque de deshacer: Reaper no crea punto de deshacer cuando el valor no cambia, y un bloque vacío haría que `undo_last` deshiciera otra cosa (hallado en Reaper real en F14 T4; las herramientas devuelven `undoSteps` 0 o 1 según `changed`). Un `undo` devuelve todos los faders a su valor anterior. El adaptador rechaza otra versión en el `ping`.
- **Antes, protocolo v5** (v2.16; hoy es el 7): aparece el método `create_midi_clips`. Recibe `{ name, clips: [{ startQn, beats, notes }] }`: de 1 a 32 clips, hasta 512 notas por clip y 4096 en total, nombre acotado y sin caracteres de control; crea una pista nueva al final y un item MIDI por clip en su posición (en negras, convertidas con el mapa de tempo), todo en un solo bloque `Copilot: create_midi_clips`, y relee las notas de cada item. Si falla a medias, borra la pista. El adaptador rechaza otra versión en el `ping`. Medido con Reaper 7.86 a 190 BPM (F8 T6): tres clips en los compases 17, 37 y 81 empiezan en 20,211 s, 45,474 s y 101,053 s (±1 ms), con 16, 8 y 4 notas releídas, y un `undo` quita la pista entera.
- **Antes, protocolo v4** (v2.15; hoy es el 7): `get_project_state` devuelve `regions` y aparece el método `create_regions`. Recibe `{ regions: [{ name, role, startQn, endQn }] }`: de 1 a 32 regiones, nombre de 1 a 40 bytes sin caracteres de control, rol en `SECTION_ROLES` (repetida en `bridge.lua`, con prueba de paridad), `0 ≤ startQn < endQn` finitos, crecientes y sin solaparse; si el proyecto ya tiene alguna región, `regions_exist` (el adaptador lo traduce al código de dominio del mismo nombre). Dentro de un bloque `Copilot: create_regions`, convierte las negras a segundos con el mapa de tempo (`TimeMap2_QNToTime`), crea cada región con `AddProjectMarker2` y un color fijo por rol (intro azul claro, groove verde, build naranja, pre_drop amarillo, drop rojo, breakdown azul, bridge violeta y outro gris), y relee con `EnumProjectMarkers3`; si faltan regiones, `internal`. Responde `{ regions: [{ name, startSec, endSec }] }`. Al leer, el puente devuelve como máximo 64 regiones y recorta cada nombre a 64 bytes (los caracteres de control pasan a espacio), porque los nombres vienen del proyecto y llegan al modelo; `startQn` y `endQn` no pasan de 3072 (256 compases × 12). Las pruebas con el puente falso y el `FakeDaw` cubren el contrato; las pruebas con Reaper real (`reaper-daw.reaper.test.ts`) miden `hardcore-1` a 190 BPM: 10 regiones con cada inicio y final a menos de 1 ms de `(compás − 1) × 4 × 60 / 190` (Drop 1 empieza en 45,474 s y el Outro acaba en 126,316 s), la segunda llamada da `regions_exist` y un solo `undo` las quita. La v3, de v2.14, hizo que `apply_fx_chain` acepte y devuelva `state`; la v2, de v2.13, añadió `kind` en el item y `option` en los parámetros. El adaptador rechaza otra versión en el `ping`, así que un puente antiguo falla al conectar y no a mitad de una operación.
- Lista cerrada de métodos, validados a ambos lados. Cada método mutante se envuelve en un bloque de deshacer.
- Bloqueo solo en el puente, una instancia por `inbox/`: al arrancar, si hay un `heartbeat.json` reciente de otra instancia, el puente no arranca. No hay bloqueo del cliente: `pnpm mcp:call` y la sesión de Claude Code pueden convivir, y los ids únicos evitan respuestas cruzadas. Los nombres de archivo en `inbox/` y `outbox/` son únicos, porque en Windows el renombrado no sobrescribe.
- **Señal de vida.** El puente reescribe `heartbeat.json` (`{ state: "idle" | "rendering", instance }`) cada medio segundo y justo antes de renderizar. Si su `mtime` supera 3 s y el estado no es `rendering`, el adaptador responde `daw_unavailable` sin esperar al tiempo límite (10 s por comando, 300 s para el render).
- **Dónde corre Reaper.** En desarrollo, Reaper es nativo de Windows y el resto (servidor MCP, Node, Python) corre en WSL; la interfaz de Reaper por WSLg no es usable. En el servidor, Reaper para Linux comparte sistema de archivos con el backend.
- **El workspace y el IPC viven en el sistema de archivos de Linux.** En desarrollo, Reaper los alcanza por `\\wsl.localhost\<distribución>\...`.
- **Traducción de rutas en el adaptador de Reaper**, en los dos sentidos: de Linux a UNC en lo que envía y de UNC a Linux en lo que recibe (acepta `\\wsl.localhost\` y `\\wsl$\`, sin distinguir mayúsculas en el prefijo). Es configuración del adaptador: `COPILOT_REAPER_PATH_STYLE` vale `unc` (por defecto si existe `WSL_DISTRO_NAME`) o `identity` (si no; en el servidor); un valor inválido hace fallar el arranque. Una fuente que no traduce a Linux se devuelve como `source: null`; una ruta recibida no traducible es `invalid_daw_output`. El núcleo y las herramientas solo ven rutas de Linux.
- **El puente se defiende solo** (el servidor puede estar comprometido o equivocarse). (1) Lista cerrada de plugins, con nombre exacto (`JS: Waveshaping Distortion`, `ReaLimit (Cockos)`, `ReaEQ (Cockos)`, `ReaComp (Cockos)` y, desde v2.13, los sintes `Vital (Vital Audio)` y `ReaSynth (Cockos)`; con ese nombre, sin prefijo, Reaper 7.86 carga la VST2 de Vital); cualquier otro, o un nombre con ruta o `.dll`/`.vst3`, da `fx_not_allowed` (el adaptador lo traduce a `daw_error`). La fuente de verdad es `ALLOWED_FX_PLUGINS` en `libs/core`, que `loadPresets` aplica a los presets; `bridge.lua` la repite (`FX_ALLOWED`) y deben mantenerse iguales: una prueba de paridad lee `bridge.lua` y compara `FX_ALLOWED` con `ALLOWED_FX_PLUGINS`. También es lista cerrada la de ajustes de configuración de FX (`ALLOWED_FX_CONFIG` en `libs/core`, repetida en `bridge.lua` como `FX_CONFIG_ALLOWED`): una clave o un valor no permitidos, o un plugin sin lista, dan `fx_not_allowed`, y un `config` mal formado `invalid_params`; se valida todo antes de tocar la pista. (2) El puente deriva el workspace de su ubicación (`reaper/bridge/../../workspace`) y rechaza en `import_audio` y `render` toda ruta fuera de él o con segmentos `..` (`path_outside_workspace`, que el adaptador traduce al error de dominio del mismo nombre); compara sin distinguir mayúsculas y normalizando separadores. **Con Reaper, `COPILOT_WORKSPACE` debe ser el de por defecto**: si no, el puente rechazaría todas las rutas, y el servidor lo avisa por stderr al arrancar.
- **El puente no se fía de los valores de retorno de Reaper.** Antes de importar comprueba que el archivo existe, y después que el item tiene duración mayor que cero: una ruta sin traducir crea un item vacío sin dar error.
- **El render es síncrono dentro del puente:** mientras renderiza no atiende nada. El trabajo asíncrono (`jobId`, `get_job_status`) vive en memoria del adaptador, que espera la respuesta y contesta el estado sin preguntar a Reaper; con `pnpm mcp:call`, que arranca un servidor por llamada, no se puede consultar un render de otra llamada. Mientras hay un render en curso, cualquier otro comando falla con `daw_busy` (no se encolan). La señal de vida del puente indica cuándo está renderizando, porque un latido se congela. Se trabaja en la pestaña de proyecto activa.
- **Carga del puente.** En desarrollo, `pnpm reaper:bridge` carga `reaper/bridge/bridge.lua` en el Reaper abierto con `reaper.exe -nonewinst` y su ruta UNC (`COPILOT_REAPER_EXE` cambia el ejecutable). Lanzar `-nonewinst` con el puente corriendo lo detiene (conmutador): por eso el script envía `quit` si hay un puente vivo y vuelve a cargarlo. En Linux eso arranca otra instancia: en el servidor el puente se pasa como argumento al arrancar Reaper.
- **Estado de Vital por `vst_chunk` (v2.14).** El puente nunca escribe estado que no haya construido él a partir de listas cerradas: recibe nombres, no JSON ni base64 (los 238 KB no viajan por el IPC). Validación previa, antes de tocar la pista: `#chain ≤ 8`, `#params ≤ 64`, `#config ≤ 16`, `#option ≤ 64` bytes, `state` solo en Vital, `#modulations ≤ 16` y nombres dentro de `VITAL_SOURCES`, `VITAL_DESTINATIONS` y `VITAL_WAVETABLES`; un fallo da `invalid_params` y un nombre fuera de lista `fx_not_allowed`. Orden por entrada: `TrackFX_AddByName` → estado → parámetros → `config`; el estado va antes porque escribir `vst_chunk` reinicia los parámetros a los valores del estado. Escritura: (1) leer `vst_chunk` (`TrackFX_GetNamedConfigParm`; base64 de unos 238 000 caracteres) y rechazar con `internal` si pasa de 1 MiB; (2) decodificar el base64, quitar el `\0` final y decodificar el JSON (el preset `.vital`, unos 179 000 bytes); (3) exigir `settings.modulations` (64 huecos) y `settings.wavetables` (3, osciladores 1 a 3); (4) escribir las conexiones en los huecos 1..n y vaciar el resto; (5) sustituir las wavetables pedidas por las generadas (2048 `float32` little-endian por fotograma, en base64, nombre `Copilot <forma>`; las formas simples llevan un fotograma en la posición 0 y `basic_shapes` cuatro, seno, triangular, sierra y cuadrada, en 0, 85, 170 y 255); (6) codificar con `encode` a `%.17g` (el viaje de ida y vuelta no pierde precisión), añadir `\0`, pasar a base64 y escribir con `TrackFX_SetNamedConfigParm`; (7) releer y comparar conexiones y nombres de wavetable (si no coinciden, `param_not_found`). Las listas se repiten en `bridge.lua` (`VITAL_SOURCES`, `VITAL_DESTINATIONS`, `VITAL_WAVETABLES`, los topes y `PROTOCOL`) y una prueba de paridad TS/Lua (ampliación de la de `FX_ALLOWED`) falla si un nombre falta de un solo lado.
- **Medidas del estado de Vital** (Reaper 7.86, Vital 1.6.4; `specs/F6-vital-sonido/plan.md`, pruebas `reaper-daw.reaper.test.ts`): los 13 nombres de fuente y los 13 de destino se releen idénticos, así que no se quitó ninguno. Con `env_2 → filter_1_cutoff` (filtro 1 encendido), `bands.highMid` sube 53 dB entre la cantidad 0 y 1; la wavetable `sine` baja `bands.high` 51 dB frente a la sierra de `Init`. `apply_fx_chain` tarda 98-144 ms sin estado y unos 255 ms con él (+120-150 ms). Los parámetros conservan su valor tras escribir el estado. Textos mostrados: `Modulation N Amount` es un número sin unidad de −1 a 1; `Oscillator N Wave Frame`, un número de 0 a 256 (257 da `out_of_range`); `LFO N Tempo` es una opción (`1/64`, `1/16`, `1/8`, `1/4`, `1/2`, `1/1`, `4/1`, `32/1`; no admite las ternarias como `1/4t` ni un valor numérico); `Volume` se muestra como `-24dB` (acepta unos −60..6 dB). Un destino sobre el oscilador 2 o el filtro 2 solo suena si se enciende (`Oscillator 2 Switch`, `Filter 2 Switch`; `filter_2_cutoff` movió 0,2 dB con el filtro 2 apagado), y el oscilador 2 va por defecto al filtro 2. El estado inicial de Vital recorta a fondo de escala en un render, por eso los presets fijan `Volume`.
- **Detalles de ReaScript:** el listado de `reaper.EnumerateFiles` se refresca con índice `-1` en cada ciclo, y el JSON se codifica dentro de `bridge.lua` (Lua no lo trae).
- **Operaciones** (spike `reaper-ops`):
  - **Corte:** desplazamiento de la toma (`D_STARTOFFS`, `D_LENGTH`), no división, que añade un fundido. Parámetros explícitos `sourceBpm`, `offsetSec` (por defecto 0: el primer tiempo está al principio), `startBar`, `bars` y `beatsPerBar`. Sin detección del primer tiempo.
  - **Estirado:** tasa de reproducción con el tono conservado. Al importar, el puente pone el item en timebase de tiempo (`C_BEATATTACHMODE` = 0): con el valor del proyecto, un cambio de tempo vuelve a estirar el item.
  - **MIDI** (spike `midi-vital`): `CreateNewMIDIItemInProj(track, 0, beats, true)` crea el item con la longitud en negras (QN), en la posición 0 de una pista nueva y dentro del bloque `Copilot: create_midi_clip`. Las notas se insertan con `MIDI_GetPPQPosFromProjQN` y `MIDI_InsertNote`, y después `MIDI_Sort`. El puente revalida tipos, rangos y el tope de 512 notas, y comprueba que `MIDI_CountEvts` devuelve el número enviado; si no, borra la pista y responde `internal`. El item queda en el timebase del proyecto (`C_BEATATTACHMODE` = −1, tiempos): sigue al tempo, y una nota en el tiempo 3 sigue en el tiempo 3 tras `set_tempo`. `item_info` informa `kind` con `TakeIsMIDI`; `slice` y `stretch` sobre un item MIDI dan `item_not_audio`. La release del sinte más allá del final del item se corta, porque `RENDER_TAILFLAG` es 0. Un render MIDI de 4 compases a 120 BPM dura 8,0 s y se analiza como cualquier audio.
  - **Parámetros de FX:** los VST de Cockos reciben valores normalizados y los JS unidades reales. Los presets se expresan por nombre de parámetro y valor mostrado (dB, Hz, %); el puente busca el valor normalizado por bisección sobre `TrackFX_FormatParamValueNormalized`. Un parámetro `option` (interruptor o lista, sin orden numérico) no se biseca: el puente recorre el normalizado de 0 a 1 en 1024 pasos, fija el primer valor cuyo texto coincide exactamente y relee el texto; si ninguno coincide, `out_of_range`. Medido con Vital en frío: 144 ms para una cadena con `option`. Con Vital, `Filter 1 Switch` pasa a `On` y `Filter 1 Cutoff` 12 se relee como `12 semitones`.
  - **Ajustes de configuración de FX:** se aplican con `TrackFX_SetNamedConfigParm`, que en Reaper 7.86 devuelve `false` aunque aplica el valor. Por eso el puente ignora el retorno y relee con `TrackFX_GetNamedConfigParm`; si el valor no coincide, da `param_not_found`.
  - **Render:** WAV de la mezcla del master en la selección de tiempo igual a los límites del item, con nombre único por trabajo (`workspace/renders/<UTC>-<hex>.wav`); el puente se niega si el archivo existe (`output_exists`), porque Reaper abriría un diálogo modal y bloquearía el puente. Guarda y restaura (también si falla) la selección de items y los ajustes `RENDER_FILE`, `RENDER_PATTERN`, `RENDER_FORMAT`, `RENDER_SETTINGS`, `RENDER_BOUNDSFLAG` y `RENDER_TAILFLAG`, además de la selección de tiempo. Va en su propio bloque «Copilot: render»: el primer `undo_last` tras renderizar deshace ese bloque, sin cambio visible. `durationSec` sale de la cabecera del WAV. El render no restaura la selección de items ni los ajustes `RENDER_*` del proyecto.
  - **Deshacer:** cada método mutante va en un bloque `Copilot: <acción>`; `undo` solo actúa si el último bloque lleva esa etiqueta.
  - **Medio fuera de línea:** con la preferencia «Set media offline when application is not active», el render sale en silencio. Antes de renderizar, el puente pone el medio en línea y comprueba que la fuente tiene longitud.
- Origen de estas decisiones: `specs/spikes/reaper-bridge-wsl.md`, `specs/spikes/reaper-bridge-windows.md`, `specs/spikes/reaper-ops.md` y, para MIDI y Vital, `specs/spikes/midi-vital.md`.

---

## 9. Tareas, verificación y trazas

### 9.1 Flujo

```mermaid
sequenceDiagram
    participant U as Usuario
    participant L as LLM (Claude Code o agente Live)
    participant T as Herramientas
    participant R as Reaper
    participant P as Python
    U->>L: "Loop de 4 compases a 170 BPM, más distorsión"
    L->>T: analyze_audio
    T->>P: analizar
    P-->>L: BPM, tonalidad, LUFS, bandas
    L->>T: start_task (objetivo + criterios)
    L->>T: import_audio, slice_loop, time_stretch, apply_fx_chain
    T->>R: comandos (bloques de deshacer)
    L->>T: render_selection → jobId
    L->>T: get_job_status
    L->>T: verify_task
    T->>P: analizar el render
    T-->>L: cumple / no cumple por criterio
    L-->>U: resultado y explicación
```

Si un criterio no se cumple y quedan iteraciones, el LLM ajusta parámetros y repite.

### 9.2 Criterios

Un criterio es un dato, no texto libre. El esquema vive en zod en `libs/core` y es un punto de partida; el planificador puede ajustarlo.

**Entrada de `start_task`:**

```json
{
  "request": "Loop de 4 compases a 170 BPM, más distorsionado",
  "source": "samples/break.wav",
  "target": { "bpm": 170, "bars": 4, "beatsPerBar": 4 },
  "criteria": [
    { "id": "louder", "metric": "loudness.integratedLufs", "basis": "absolute", "min": -9, "max": -6 },
    { "id": "more-distortion", "metric": "dynamics.crestFactorDb", "basis": "delta", "max": -3 }
  ]
}
```

**Entrada:** `{ request, source?, target?, criteria? }`. `request` tiene de 1 a 2000 caracteres; `source`, opcional (v2.13), es una ruta del workspace (se valida antes de guardar nada). Sin `source` la tarea se guarda con `source: null`, no hay origen que analizar y un criterio `delta` se rechaza como error de entrada (no hay con qué comparar); los criterios `absolute` y los derivados `duration` y `tempo` funcionan igual. `replay:export` rechaza las tareas sin `source` (el Replay muestra origen y render); `target` vale `{}` por omisión y `criteria`, `[]` (hasta 16 criterios propios).

**Criterio:** `{ id, metric, basis, min?, max? }`.

- `id`: patrón `^[a-z0-9][a-z0-9-]{0,39}$`, único en la tarea. `duration` y `tempo` están reservados para los derivados.
- `metric`: lista cerrada, con las rutas numéricas del análisis (sección 8.1): `file.durationSec`, `tempo.bpm`, `loudness.integratedLufs`, `loudness.peakDb`, `bands.*`, `dynamics.crestFactorDb` y, desde v2.31, `timbre.centroidHz`, `timbre.rolloffHz`, `timbre.flatness`, `envelope.attackMs` y `envelope.decayMs`. Un criterio sobre `envelope.*` da `unmeasured` cuando `envelope.hits` es 0 en el render (o en el origen, si es `delta`), como con la confianza del tempo: sin golpes no hay ataque ni caída que comparar. Una métrica nueva exige ampliar primero el análisis.
- `basis`: `absolute` compara el valor del render; `delta` compara render menos origen, en las unidades de la métrica. "Más" o "menos" de algo es siempre `delta`.
- `min` y `max`: límites inclusivos; al menos uno, y `min ≤ max`. Un objetivo con tolerancia se expresa con los dos.
- `target`: `{ bpm?, bars?, beatsPerBar? }` con `bpm` de 60 a 320, `bars` de 1 a 64 y `beatsPerBar` de 1 a 12 (por omisión 4). `bars` exige `bpm`.

**Reglas que aplica el servidor, no el LLM** (en el esquema zod; el SDK devuelve sus mensajes al cliente):

1. **Al menos un criterio contando los derivados**, con `id` únicos. Así el caso básico «loop a 170» no obliga a inventar un criterio propio.
2. **Los criterios se fijan en `start_task`.** `verify_task` no acepta criterios: cambiarlos exige una tarea nueva, que queda en la traza. El LLM no puede mover la meta después de ver el resultado.
3. **Un criterio `delta` debe excluir el cero** (`min > 0` o `max < 0`): no puede cumplirse sin cambiar nada.
4. **Criterios obligatorios derivados de `target`**, que el LLM no puede quitar. `start_task` los guarda con `derived: true` y los devuelve antes que los propios:
   - Con `bpm` y `bars`, `duration`: duración del render igual a `bars × beatsPerBar × 60 / bpm` con ±20 ms (4 compases a 170 BPM son 5,647 s). Es la comprobación principal del tempo, porque es determinista.
   - Con `bpm`, `tempo`: `tempo.bpm` dentro de ±1, analizado con el objetivo para elegir la octava (sección 8.1); usa `tempo.target.matches` (±1 BPM). Es `unmeasured`, no `fail`, si la confianza del tempo del render es menor que 0,10.

**Verificación (`verify_task`).** Entrada estricta `{ taskId: uuid, path }`; `path` es cualquier audio del workspace. El render se analiza con `targetBpm = target.bpm`. El origen se analiza solo si hay algún criterio `delta`, y sin `targetBpm`. Los criterios propios sobre `tempo.bpm` son `unmeasured` con confianza baja (la del render y, en un `delta`, también la del origen). En un `delta`, `measured` es render menos origen con 2 decimales y se compara ya redondeado.

**Salida de `verify_task`:**

```json
{
  "taskId": "…",
  "attempt": 1,
  "render": { "path": "renders/20261117-101500-ab12cd34.wav", "sha256": "…" },
  "pass": false,
  "results": [
    { "id": "duration", "derived": true, "metric": "file.durationSec", "basis": "absolute", "status": "pass",
      "measured": 5.646, "min": 5.627, "max": 5.667, "sourceValue": null, "renderValue": null },
    { "id": "more-distortion", "derived": false, "metric": "dynamics.crestFactorDb", "basis": "delta", "status": "fail",
      "measured": -1.8, "min": null, "max": -3, "sourceValue": 9.7, "renderValue": 7.9 }
  ]
}
```

- Todos los campos van siempre; los que no aplican son `null` (`sourceValue` y `renderValue` en `absolute`, `min` o `max` ausentes); `measured` es siempre un número, también en `unmeasured`. La forma es fija porque una unión por `basis` no pasa por el SDK y el Replay la lee mejor.
- `status`: `pass`, `fail` o `unmeasured`. `pass` global exige que ninguno sea `fail` y que `duration`, si existe, sea `pass`.
- `attempt` lo asigna el almacenamiento, no la herramienta: el máximo `attempt` de la tarea más uno, en una sola sentencia (también sobre filas corruptas), con `UNIQUE(task_id, attempt)` como red. `render.path` es relativa al workspace, con `/`, aunque el cliente la mande absoluta. Máximo 50 verificaciones por tarea.
- El resultado incluye siempre el valor medido, para que el LLM ajuste parámetros con números y el Replay los muestre.

### 9.3 Trazas y exportación para el Replay

- Cada llamada a herramienta se guarda en SQLite (`node:sqlite`, `<repositorio>/.copilot/copilot.db`, o `COPILOT_DATA_DIR`; modo WAL y `busy_timeout` de 5 s, porque el servidor de Claude Code y `pnpm mcp:call` pueden abrirlo a la vez): sesión, paso, tarea, herramienta, argumentos, resultado, código de error, duración, marca de tiempo y aciertos de caché. Una fila por llamada, también las que fallan.
- **Tarea activa por sesión.** Las tareas y sus verificaciones se guardan en SQLite (tablas `tasks` y `task_verifications`). `start_task`, si sale bien, fija la tarea activa de la sesión; desde entonces cada traza lleva su `taskId`, incluida la de `start_task`. `verify_task` lleva el `taskId` de su entrada. Antes del primer `start_task`, `taskId` es `null`, igual que en las filas anteriores a F2b. `sessionId` es un UUID por arranque del servidor y `step` cuenta desde 1 en cada sesión (con `pnpm mcp:call`, que arranca un servidor por llamada, siempre es 1). `pnpm mcp:traces` imprime `task=<8 primeros caracteres>` o `-`.
- Las trazas no llevan rutas absolutas ni la causa de los errores. Un fallo al escribir la traza o la caché se registra por stderr y no rompe la herramienta.
- **Caché de análisis.** Clave: sha256 de los bytes del archivo, `targetBpm` (o `null`), `startSec` y `endSec` (o `null`) y `revision = "<schemaVersion>.<ANALYSIS_REVISION>"`. `ANALYSIS_REVISION` (3 desde v2.31, revisión de caché `3.3`) es una constante de `libs/core` que se sube a mano al cambiar el método de análisis de Python. Lo leído de la caché se valida con `AudioFeaturesSchema`; si no pasa, se analiza de nuevo.
- **Exportador.** `pnpm replay:export <taskId> [--title "<texto>"]` escribe en `apps/web/public/runs/<taskId>/` los archivos `run.json`, `source.mp3` y `render-<attempt>.mp3`, y regenera `apps/web/public/runs/index.json` (la más reciente primero). Sin `--title`, el título es la petición recortada a 120 caracteres. Lee la base SQLite sin crearla; `REPLAY_OUT_DIR` cambia la carpeta de salida y es solo para desarrollo. Las rutas se validan con `resolveAssetPath` y el resultado no lleva rutas absolutas. Avisa si una ejecución pasa de 15 MB. Si la tarea no existe o no tiene verificaciones, falla con `task_not_found`.
- **`run.json`** (`ReplayRunSchema`, `schemaVersion` 1): `taskId` (uuid), `title`, `request`, `createdAt`, `target`, `criteria`, `source` y `verifications[]` (al menos una; cada una con `attempt`, `verifiedAt`, `pass`, `results` y `render`) y `steps[]`. `source` y cada `render` son `{ file, features, assets }`: el nombre del MP3 (sin carpetas), su `AudioFeatures` y su `ReplayAssets`. Cada paso es una traza sin `taskId` ni `cacheHits`.
- **Índice** (`ReplayIndexSchema`): `{ schemaVersion: 1, runs: [{ taskId, title, createdAt, pass, attempts }] }`, con `pass` del último intento.
- El sitio Replay solo lee esos archivos y no calcula nada. Así muestra ejecuciones reales, no maquetas.

---

## 10. Alojamiento y entornos

```mermaid
flowchart LR
    subgraph DEV["PC de desarrollo (Windows + WSL)"]
        CC["Claude Code en WSL<br/>(suscripción Pro)"] --> MCPS["Servidor MCP en WSL"]
        MCPS -- "IPC por archivos" --> RD["Reaper nativo en Windows"]
        MCPS --> PD["Python en WSL"]
    end
    subgraph HOST["Hosting estático"]
        REP["Sitio Replay<br/>Angular + JSON + audio"]
    end
    subgraph SRV["Portátil servidor (Ubuntu)"]
        TUN["Túnel saliente"] --> APIS["API NestJS + agente"]
        APIS --> RS["Reaper sin pantalla"]
        APIS --> PS["Python"]
        APIS --> DB["SQLite"]
    end
    DEV -- "replay:export + build" --> HOST
    VIS["Reclutador"] --> REP
    REP -- "estado y modo Live" --> TUN
    APIS --> ANT["API de Claude"]
```

| Entorno | Equipo | Qué corre | Para qué |
|---|---|---|---|
| **Desarrollo** | PC del autor: Ryzen AI 7, 32 GB RAM, Windows con WSL | Claude Code, VS Code, servidor MCP y Python en WSL; Reaper nativo en Windows | Desarrollar, usar el bloque MCP, grabar ejecuciones para el Replay |
| **Hosting estático** | GitHub Pages (`https://cristianantval85.github.io/Reaper-Copilot/`) | Sitio Replay | Portfolio siempre disponible |
| **Servidor Live** | Portátil viejo: Intel i3, 8 GB RAM, 256 GB, Ubuntu | API NestJS, agente, Reaper sin pantalla, Python, SQLite, túnel | Demo en vivo |
| **Externos** | Anthropic, GitHub | API de Claude (solo Live), repositorio | — |

Notas:

- El sitio se despliega con `.github/workflows/pages.yml`: en cada push a `main` que toque `apps/web`, `libs/core`, el lockfile o el propio workflow (o a mano con `workflow_dispatch`), compila con `pnpm --filter @reaper-copilot/web build:pages` (base `/Reaper-Copilot/`, routing con `#`) y publica `apps/web/dist/browser`. En el repositorio hay que activar Settings → Pages → Source: GitHub Actions.
- El frontend del modo Live es la misma aplicación Angular del hosting estático; llama a la API del portátil a través del túnel (CORS limitado al dominio del sitio).
- El portátil basta para **una ejecución a la vez**: el LLM corre en la nube y el equipo solo ejecuta Reaper, el análisis y la API.

---

## 11. Preparación del portátil servidor

Lista de trabajo. Los comandos concretos se validan en la fase 4.

### 11.1 Sistema

- Ubuntu LTS actualizado; instalación mínima sin escritorio si es posible.
- Actualizaciones automáticas de seguridad (`unattended-upgrades`).
- Acceso por SSH solo con clave, sin contraseña ni login de root.
- Firewall (`ufw`): denegar todo lo entrante salvo SSH desde la red local.

### 11.2 Siempre encendido

- Desactivar suspensión e hibernación (`systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target`).
- Que cerrar la tapa no lo duerma: `HandleLidSwitch=ignore` en `/etc/systemd/logind.conf`.
- **Batería:** revisar su estado; enchufada permanentemente, una batería vieja puede degradarse o hincharse. Limitar la carga si el equipo lo permite, o retirarla.
- Ventilación despejada; comprobar temperaturas bajo carga.

### 11.3 Aplicación

- Usuario de sistema sin privilegios (por ejemplo `copilot`) dueño del workspace.
- Dependencias: Node 24, Python 3.11+ con entorno virtual, Reaper para Linux. F1a lee MP3 con `soundfile` (libsndfile ≥ 1.1) y no necesita ffmpeg; el Replay (F3) tampoco lo necesita: comprime a MP3 con `soundfile`. ffmpeg solo se añadiría si una fase posterior lo requiere.
- **Reaper sin pantalla:** arrancarlo sobre una pantalla virtual (Xvfb) con `bridge.lua` cargado al inicio *(a comprobar; es un spike)*. El render no necesita dispositivo de audio.
- **Licencia de Reaper:** revisar las condiciones para una demo pública antes de desplegar.
- Servicios `systemd` con `Restart=always` para: pantalla virtual + Reaper, API NestJS y túnel. Arranque automático al encender.
- Variables en un `.env` con permisos restringidos: clave de API, códigos de invitación, límites.

### 11.4 Exposición a internet

- **No abrir puertos en el router.** Usar un túnel saliente (Cloudflare Tunnel o Tailscale Funnel) *(a comprobar)*, que además aporta HTTPS.
- Si el router lo permite, conectar el portátil a una red de invitados, aislada del resto de equipos de casa.
- Endpoint `/health` para el indicador del Replay y para monitorización.

### 11.5 Operación

- Rotación de logs y limpieza periódica de renders antiguos.
- Copia de seguridad de la base SQLite.
- Aviso al autor si el servicio cae o si el gasto se acerca al tope *(opcional)*.

---

## 12. Seguridad y costes

### 12.1 Seguridad

- Las restricciones viven **en el servidor de herramientas**, no en el cliente: Claude Code es un agente con herramientas propias de archivos y shell.
- Validación de rutas, lista cerrada de comandos, originales de solo lectura, bloques de deshacer.
- Entradas externas (nombres de archivo, metadatos, texto del visitante) tratadas como datos, no como instrucciones.
- En Live: sin subida de archivos, código de invitación, límites por visitante, límite de iteraciones y de tiempo por ejecución, cola de una ejecución.
- La clave de API nunca llega al navegador ni al repositorio.

### 12.2 Costes

| Concepto | Coste |
|---|---|
| Bloque MCP | Incluido en la suscripción Claude Pro del autor (comparte límite de uso con el resto de su actividad en Claude) |
| Replay | Cero (hosting estático gratuito) |
| Live | API de Claude por token; tope mensual en la consola de Anthropic; modelo económico; caché de prompt |
| Portátil | Electricidad de un equipo en reposo |
| Reaper | Licencia, según condiciones *(a comprobar)* |

---

## 13. Hoja de ruta

| Fase | Contenido | Criterio de salida |
|---|---|---|
| **0. Spikes** | (1) Reaper en WSL ejecuta `bridge.lua` y responde por IPC. (2) librosa sobre samples de 170-200 BPM, comprobando doble y mitad. (3) Servidor MCP mínimo con una herramienta, probado en Claude Code en terminal y en la extensión de VS Code, incluido el flujo de aprobación | Los tres funcionan o hay alternativa documentada |
| **0b. Andamiaje** | Repositorio git y `.gitignore`; monorepo Nx con pnpm; `libs/core` vacía con una prueba; `pnpm check` y `pnpm check:full`; paquete Python con `pytest`; CI ajustado | `pnpm check` y `pnpm check:full` en verde en local y el CI en verde en una pull request |
| **1a. MCP con análisis** | `core`, `tools`, adaptador de Python, `analyze_audio`, servidor MCP por stdio, `FakeAnalyzer` | Pedir un análisis desde Claude Code y recibir JSON validado |
| **1b. Comparación y trazas** | `compare_audio`, caché por sha256, SQLite con trazas | Comparar dos archivos desde Claude Code; el segundo análisis del mismo archivo sale de la caché |
| **2a. Reaper desde MCP** | `bridge.lua`, adaptador de Reaper con traducción de rutas, `DawPort`, `FakeDaw`, herramientas de Reaper (estado, importar, tempo, cortar, estirar, presets y FX, render asíncrono, estado del trabajo, deshacer), modo `mentor` en `.mcp.json` | Desde Claude Code: importar, cortar 4 compases, estirar a 170, aplicar un preset y renderizar; el render dura lo esperado (±20 ms) medido con `analyze_audio` |
| **2b. Tareas y verificación** | `start_task`, `verify_task`, criterios (sección 9.2), `taskId` en las trazas | El caso "loop a 170" de punta a punta desde Claude Code, verificado con criterios |
| **3. Replay** | `pnpm replay:export`, aplicación Angular con reproductor, forma de onda, espectro y pasos; despliegue estático | URL pública con al menos tres ejecuciones reales |
| **4. Live** | Spike de Reaper sin pantalla en el portátil; `LlmPort`, bucle del agente, API NestJS, cola, invitaciones, límites; preparación del servidor y túnel | Ejecución en vivo desde la web con código de invitación y tope de gasto activo |
| **5. Ampliaciones** | Búsqueda en la documentación de Reaper (sección 5.4), recetas por género, comparación con referencia, MIDI, stems, LLM local, otros clientes | Para la búsqueda en documentación: preguntar desde Claude Code y recibir respuesta con cita; evaluación de recuperación medida. Para MIDI (F5-midi-vital, primer paso): desde Claude Code en modo `agent`, crear 4 compases MIDI a 120 BPM, aplicar un preset de Vital, renderizar y verificar con `start_task` sin audio de origen y `verify_task`: `duration` (±20 ms) y `tempo` (±1 BPM) en `pass`, y `analyze_audio` da la tonalidad de las notas. Para el estado de Vital (F6-vital-sonido, v2.14), desde Claude Code en modo `agent`: (1) crear 4 compases MIDI a 120 BPM y aplicar `vital_pluck` con la modulación del filtro baja; (2) renderizar: ese render es el `source` de una tarea con un criterio `delta` de `bands.highMid` ≥ +3 dB; (3) deshacer, aplicar `vital_pluck` con la modulación alta, renderizar y obtener `pass` en `verify_task` (`duration`, `tempo` y el `delta`); (4) `vital_sub` con la wavetable seno da `bands.high` al menos 30 dB por debajo de `bands.bass`. Para las estructuras de canción (F7-estructuras, v2.15), desde Claude Code en modo `agent`: (1) `list_structures` devuelve `hardcore-1`; (2) con un proyecto vacío a 190 BPM, `create_song_structure` con `hardcore-1` crea 10 regiones, cada una empieza en su compás con un margen de ±1 ms (total 100 compases, 126,316 s), una segunda llamada da `regions_exist` y `undo_last` quita todas; (3) `analyze_structure` sobre la canción de referencia (solo en local) propone dos secciones `drop` con inicio a ±4 compases de los compases 37 y 81 del análisis a mano. Para llenar estructuras (F8-llenado, v2.16), desde Claude Code en modo `agent`, con un proyecto vacío a 190 BPM: (1) `list_patterns` devuelve `kick-4x4`, `kick-8ths` y el arreglo `hardcore-kick`; (2) tras `create_song_structure` con `hardcore-1`, `fill_structure` con `hardcore-1`, `hardcore-kick` y raíz `F` crea una pista `Kick` con `vital_kick` y 5 items MIDI (Kick section, Build-up, Drop 1, Drop 2 y Outro), cada uno con su región con un margen de ±1 ms; (3) el render del item de Drop 1 y `verify_task` sin audio de origen dan `duration` 20,211 s (±20 ms) y `tempo` 190 (±1 BPM) en `pass`, y en `analyze_audio` `bands.sub` o `bands.bass` es la banda más fuerte; (4) `fill_structure` en un proyecto sin las regiones da `structure_mismatch` y no cambia nada; (5) `undo_last` `undoSteps` veces deja solo las regiones. Para el bajo (F9-bajo, v2.17), desde Claude Code en modo `agent`, con un proyecto vacío a 190 BPM: (1) `list_patterns` devuelve `bass-offbeat`, `bass-rolling` y `bass-long` y el arreglo `hardcore-bass`, además de los de bombo; (2) tras `create_song_structure` con `hardcore-1` y `fill_structure` con `hardcore-kick` y raíz `F`, `fill_structure` con `hardcore-bass` y raíz `F` crea una pista `Bass` con `vital_hardcore_bass` y 5 items MIDI (Kick section, Build-up, Drop 1, Drop 2 y Outro), cada uno con su región con un margen de ±1 ms, y la primera nota del Drop 1 es 41 (F2); (3) una segunda llamada con `hardcore-bass` da `track_exists` y no cambia nada; (4) el render del item del Drop 1 del bajo y `verify_task` sin audio de origen dan `duration` 20,211 s (±20 ms) y `tempo` 190 (±1 BPM) en `pass`, y en `analyze_audio` `bands.bass` es la banda más fuerte y `bands.sub` queda al menos 6 dB por debajo; (5) `undo_last` `undoSteps` veces del bajo quita solo la pista `Bass`. Para la percusión (F10-percusion, v2.18), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_patterns` devuelve `hat-offbeat`, `snare-roll`, `hardcore-hat` y `hardcore-snare`, además de los de bombo y bajo; (2) tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-kick-click`, `hardcore-kick-punch` y `hardcore-kick-tail` en `G#`, `fill_structure` con `hardcore-hat` en `G#` crea la pista `Hat` con `vital_hat_open` y 3 items MIDI (Drop 1, Drop 2 y Drop 3), cada uno alineado con su región (±1 ms), y con `hardcore-snare` la pista `Snare` con `vital_snare` y 1 item (Build-up); (3) el render del item del Drop 1 del hi-hat da en `analyze_audio` `bands.high` o `bands.highMid` como banda más fuerte con `bands.sub` y `bands.bass` al menos 30 dB por debajo, y `verify_task` sin origen da `duration` 20,211 s (±20 ms) en `pass`; (4) el render del item del Build-up de la caja da `bands.mid` o `bands.highMid` como banda más fuerte y `bands.sub` al menos 25 dB por debajo; (5) `undo_last` `undoSteps` veces de la caja quita solo la pista `Snare`. Para el riser (F11-riser, v2.19), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_patterns` devuelve `riser-16` y el arreglo `hardcore-riser`; (2) tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-riser` en `G#`, la pista `Riser` lleva `vital_riser` y 1 item MIDI (Build-up) alineado con su región (±1 ms) y con una sola nota de 64 negras; (3) el render de ese item (antes de llenar otras partes: es la mezcla maestra) y `verify_task` sin origen dan `duration` 20,211 s (±20 ms) en `pass`; (4) en el render, los 2 últimos compases tienen al menos 12 dB más de nivel RMS y un centroide espectral al menos el doble que los 2 primeros (se mide con un script local: no hay herramienta que analice tramos); (5) `peakDb` ≤ −1 en `analyze_audio`. Para el lead (F12-lead, v2.20), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_patterns` devuelve `lead-chromatic-drop`, `lead-chromatic-breakdown` y el arreglo `hardcore-lead`; (2) tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-lead` en `G#`, la pista `Lead` lleva `vital_hard_lead` y 6 items MIDI (Break, Breakdown 1, Breakdown 2, Drop 1, Drop 2 y Drop 3), cada uno alineado con su región (±1 ms), y la primera nota del Drop 1 es 68 (G#4); (3) el render del item del Drop 1 (antes de llenar otras partes: es la mezcla maestra) y `verify_task` sin origen dan `duration` 20,211 s (±20 ms) en `pass`, y en `analyze_audio` la banda más fuerte es `mid` o `highMid`, `bands.sub` queda al menos 30 dB por debajo de ella y `peakDb` ≤ −1; (4) el render del item del Breakdown 1 da `duration` 25,263 s (20 compases, ±20 ms) en `pass` y `peakDb` ≤ −1; (5) `undo_last` `undoSteps` veces quita solo la pista `Lead`; (6) se llenan además las capas del bombo, el bajo, el hi-hat, la caja y el riser en `G#`, y el usuario escucha un drop y un breakdown. Para el pad (F13-pad, v2.21), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_patterns` devuelve `pad-chords` y el arreglo `hardcore-pad`; (2) tras `set_tempo` 190, `create_song_structure` con `hardcore-2` y `fill_structure` con `hardcore-pad` en `G#`, la pista `Pad` lleva `vital_pad` y 5 items MIDI (Intro, Break, Breakdown 1, Breakdown 2 y Outro), cada uno alineado con su región (±1 ms); (3) el render del item de la Intro (antes de llenar otras partes: es la mezcla maestra) y `verify_task` sin origen dan `duration` 10,105 s (8 compases, ±20 ms) en `pass` y `peakDb` ≤ −1, sin criterio `tempo` (un pad no tiene pulso), y en `analyze_audio` `bands.sub` queda al menos 30 dB por debajo de la banda más fuerte y la tonalidad es G# menor; (4) el render del item del Outro da `duration` 8,842 s (7 compases, ±20 ms) en `pass`; (5) `undo_last` `undoSteps` veces quita solo la pista `Pad`; (6) se llenan además las demás partes en `G#`, y el usuario escucha la intro y un breakdown. Para la mezcla (F14-mezcla, v2.22), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `set_track_volume` sobre una pista pone su fader al valor pedido (`get_project_state` da su `volumeDb` con ±0,1 dB) y `undo_last` lo devuelve al anterior; (2) `list_mixes` devuelve la receta `hardcore-2-clean`; (3) con `hardcore-2` a 190 BPM llena en `G#` con las 9 partes (bombo en 3 capas, bajo, hi-hat, caja, riser, lead y pad), `apply_mix` `hardcore-2-clean` pone los 9 faders en un solo paso de deshacer y `missing` sale vacío; (4) el render de los items del Drop 1, del Build-up y del Breakdown 1 (la mezcla maestra en cada tramo) da `peakDb` ≤ −1 en los tres, y el Drop 1 entre −12 y −10 LUFS (antes −9 a −7: cambio de alcance aprobado por el usuario el 2026-12-14, porque las capas del bombo suman sus picos y sin limitador no pasa de unos −11 LUFS); (5) el usuario escucha la canción y da por bueno el equilibrio; (6) un `undo_last` devuelve los 9 faders a 0 dB. Para el limitador de master (F15-limitador, v2.23), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `get_project_state` devuelve `master` con `id`, `volumeDb` y `fx`; `apply_fx_chain` con `limiter_loud` sobre el id del master añade ReaLimit al master y `undo_last` lo quita; `create_midi_clip` con el id del master da `track_not_found`; (2) `list_mixes` devuelve `hardcore-2-clean` y `hardcore-2-loud` (esta con `master`); (3) con `hardcore-2` a 190 BPM llena en `G#` con las 9 partes, `apply_mix` `hardcore-2-loud` pone los 9 faders y el limitador del master con `undoSteps` 1 y `missing` vacío; una segunda llamada da `out_of_range` («el master ya tiene efectos») y no cambia nada; (4) el render de los items del Drop 1, del Build-up y del Breakdown 1 da `peakDb` ≤ −1 en los tres y el Drop 1 entre −8 y −6 LUFS (`integratedLufs` de `analyze_audio`); medido: Drop 1 −7,7 LUFS y picos de −1,6 a −1,9 dB (Build-up −5,7 LUFS, Breakdown 1 −11,7 LUFS); (5) el usuario escucha el Drop 1 y da por bueno que el bombo no queda aplastado (hecho el 2026-12-14); (6) un `undo_last` quita el limitador y devuelve los 9 faders a 0 dB. Para las variantes en paralelo (F16-variantes, v2.24), desde Claude Code en modo `agent`, con un proyecto vacío: (1) con `hardcore-2` a 190 BPM llena en `G#` con las 9 partes y `apply_mix` `hardcore-2-loud`, `fill_structure` `hardcore-bass` en `G#` con `trackName` «Bass B», `knobs` `{ vital_hardcore_bass: { cutoff: 0, decay: 0.3 } }` y `variantOf` «Bass» crea la pista `Bass B` con 6 items, cada uno alineado con su región (±1 ms), su fader a −13 dB (±0,1, el de `Bass`) y los parámetros de Vital de esos knobs distintos de los de `Bass` (medido: desviación 0 ms, −13,00 dB, `undoSteps` 3; Cutoff «0 semitones» frente a «15» y Decay «0.3 secs» frente a «0.12 secs»); (2) la misma llamada da `track_exists`; un preset que no está en el arreglo, un knob desconocido o fuera de rango o un `variantOf` sin pista dan `out_of_range`, sin cambios; (3) `undo_last` `undoSteps` veces quita solo `Bass B`, sin tocar `Bass` ni los demás faders; (4) el usuario mutea `Bass` y luego `Bass B` en el Drop 1 y oye la diferencia (hecho el 2026-12-14). Para los estilos (F17-newstyle, v2.25), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_structures` con `style` `newstyle` devuelve `newstyle-1` y no `hardcore-2`; `list_patterns` con `part` `kick` y `style` `newstyle` devuelve el arreglo `newstyle-kick` y no `hardcore-kick`; `list_presets` con `style` `newstyle` incluye `vital_kick_newstyle` y los presets sin estilo y no `vital_kick_tail`; sin filtros, las tres devuelven todo (más `styles`); (2) tras `set_tempo` 170 y `create_song_structure` `newstyle-1`, `fill_structure` `newstyle-kick` en `G` crea la pista `Kick` con `vital_kick_newstyle` y un item MIDI por drop (4, sin bombo en los cortes cantados), cada uno alineado con su región (±1 ms); (3) el render del item del Drop 1 da en `analyze_audio` `bands.sub` como la banda más fuerte, `peakDb` ≤ −1 y `duration` del item en `pass` (±20 ms con `verify_task`), y su caída a −12 dB, medida con un script local, entra en [100, 300] ms y es más corta que la de `vital_kick_tail` en el mismo clip; medido: sub la banda más fuerte, pico −2,5 dB, `duration` en `pass`, caída a −12 dB de 146 ms frente a 305 ms de la cola hardcore; (4) el usuario escucha el Drop 1 junto a una referencia y reconoce el bombo corto «de pelota de baloncesto» (hecho el 2026-12-14: lo aceptó como aproximación de partida, «más o menos… se trata de partir de una aproximación, y esta nos vale»). Para los bombos de hardstyle, rawstyle y uptempo (F18-estilos, v2.26), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_structures` con `style` `hardstyle`, `rawstyle` o `uptempo` devuelve solo `<estilo>-1`; `list_patterns` con `part` `kick` y ese `style` devuelve solo `<estilo>-kick`; `list_presets` con ese `style` incluye `vital_kick_<estilo>` y los genéricos y no los bombos de otros estilos; (2) tras `set_tempo` (155, 165 o 175) y `create_song_structure` `<estilo>-1`, `fill_structure` `<estilo>-kick` en su raíz (`D#`, `F` y `F`) crea la pista `Kick` con `vital_kick_<estilo>` y un item MIDI por sección con bombo (2 en hardstyle, 4 en rawstyle y 3 en uptempo), cada uno alineado con su región (±1 ms); (3) el render del item del Drop 1 de cada estilo da en `analyze_audio` `bands.sub` como la banda más fuerte y `peakDb` ≤ −1, `duration` en `pass` con `verify_task` (±20 ms), una caída a −12 dB (medida con un script local) de al menos 200 ms en uptempo y 250 ms en hardstyle y rawstyle, y más larga que la de `vital_kick_newstyle` (146 ms), y el rawstyle más sucio (`bands.mid` + `bands.highMid` frente a `bands.sub`) que el hardstyle; medido: caída a −12 dB de 342 ms (hardstyle), 324 ms (rawstyle) y 254 ms (uptempo), suciedad de −21,8 dB en rawstyle frente a −29,9 dB en hardstyle y picos de −4,0, −5,4 y −5,9 dB; (4) el usuario escucha el Drop 1 de cada estilo y lo acepta como aproximación de partida (hecho el 2026-12-14: el usuario escuchó los tres y los aceptó como aproximación de partida; los acercará a mano y después se medirán los valores nuevos). Para las mezclas por estilo (F19-mezclas-estilo, v2.27), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_mixes` con `style` `uptempo` devuelve `uptempo-1-loud` y las recetas genéricas y no `hardcore-2-loud`; sin filtro devuelve las 6 recetas con `styles`; `list_presets` incluye `master_loud` sin estilo; (2) para cada estilo, tras fijar el tempo, `create_song_structure` `<estilo>-1`, `fill_structure` `<estilo>-kick` en su raíz y `apply_mix` `<estilo>-1-loud`, se pone el fader de `Kick` y la cadena del master con `undoSteps` 1 y `missing` vacío, y un `undo_last` deja el master sin efectos y el fader a 0 dB; (3) el render del item del Drop 1 da `integratedLufs` a ±1 del objetivo (newstyle −7,1, hardstyle −4,7, rawstyle −4,7, uptempo −4,5), `peakDb` ≤ −1 y `bands.sub` como banda más fuerte; medido: newstyle −6,9 LUFS y pico −2,3 dB, hardstyle −5,3 y −1,6, rawstyle −4,7 y −1,5, uptempo −4,2 y −1,4, con `sub` la más fuerte y el master limpio y el fader a 0 dB tras deshacer; (4) el usuario escucha el Drop 1 de un estilo con su receta y lo acepta como aproximación (hecho el 2026-12-14: el usuario escuchó el Drop 1 del rawstyle con `rawstyle-1-loud` y lo aceptó como aproximación); (5) para la fase F20-bajo-newstyle (v2.28), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_patterns` con `part` `bass` y `style` `newstyle` devuelve `bass-offbeat-root` y el arreglo `newstyle-bass` y no `hardcore-bass`; `list_presets` con `style` `newstyle` incluye `vital_bass_newstyle`; (2) tras `set_tempo` 170, `create_song_structure` `newstyle-1` y `fill_structure` `newstyle-kick` y `newstyle-bass` en `G`, la pista `Bass` tiene 4 items, uno por drop, alineados con su región (±1 ms), y la primera nota del Drop 1 es 31 en el tiempo 0,5; (3) el render del bajo solo del Drop 1 da `bands.sub` como banda más fuerte, `peakDb` ≤ −1, el tercer armónico (~147 Hz) entre −12 y −4 dB de la fundamental y `duration` en `pass`; medido: pico −2,9 dB y tercer armónico a −6,7 dB; (4) con bombo y bajo, el sub en la segunda mitad del golpe (pasos 4–7 de 8) queda a ≤ 6 dB del máximo del golpe; medido: 0 / −1,8 / −5,2 / −4,2 dB (la segunda parte del criterio, que la banda de 100–300 Hz tenga su máximo en la segunda mitad del golpe, la retiró el usuario el 2026-12-14: el bombo newstyle tiene más energía en esa banda que el de la referencia); (5) `newstyle-1-loud` incluye `Bass`, `apply_mix` da `missing` vacío y el Drop 1 queda a −7,1 ± 1 LUFS, con `peakDb` ≤ −1 y `sub` como banda más fuerte; medido: −7,5 LUFS y pico −2,2 dB; (6) el usuario escucha el Drop 1 con bombo, bajo y receta y lo acepta como aproximación (hecho el 2026-12-14: lo aceptó). Para los leads por estilo (F21-leads-estilo, v2.29), desde Claude Code en modo `agent`, con un proyecto vacío: (1) `list_patterns` con `part` `lead` y `style` de cada estilo devuelve `<estilo>-lead` y no `hardcore-lead`, y `list_presets` con `style` incluye su preset de lead; (2) tras tempo, estructura `<estilo>-1` y `fill_structure` `<estilo>-lead` en su raíz, la pista `Lead` tiene un item por cada drop y breakdown (4 en hardstyle, 5 en rawstyle y 3 en uptempo), alineados con su región (±1 ms); (3) el lead solo da `peakDb` ≤ −1, `duration` en `pass`, `bands.sub` al menos 30 dB por debajo de la banda más fuerte, la nota mediana a una octava o menos de la de la referencia y las 3 notas más presentes en la escala del estilo (excepción aceptada por el usuario el 2026-12-15: en el Drop 1 de rawstyle la tercera es E, fuera de la escala); en los drops, además, la banda más fuerte es `mid` o `highMid` (en los breakdowns lo retiró el usuario el 2026-12-14: la melodía va en el registro de la referencia y su fundamental cae en `bass` o `lowMid`); medido: separación con el sub de 32,5 a 39,3 dB y picos de −6,3 a −1,6 dB; (4) con bombo y receta, el Drop 1 queda a ±1 LUFS del objetivo del estilo, con `peakDb` ≤ −1, `sub` como banda más fuerte y la banda de 400–5000 Hz a ±3 dB de la referencia respecto al total; medido: −4,6, −4,8 y −4,2 LUFS y la banda a −8,0, −11,0 y −8,2 dB (referencia −6,4, −9,3 y −8,3); (5) el usuario escucha un drop y un breakdown de cada estilo y los acepta como aproximación (hecho el 2026-12-14 y el 2026-12-15: los aceptó). Para el bombo de uptempo por capas (F22-uptempo-capas, v2.30), desde Claude Code en modo `agent`, con un proyecto vacío: (1) con `style` `uptempo`, `list_structures` devuelve `uptempo-1` y `uptempo-2`, `list_patterns` con `part` `kick` los cuatro arreglos de capas y no `uptempo-kick`, y `list_presets` los tres presets nuevos y `vital_kick_click`; (2) en `uptempo-2` a 160 BPM en `F` cada arreglo crea su pista con 3 items (Drop 1, Drop 2 y Outro) y en `uptempo-1` a 175 con 4 (Drop 1, Anti-climax, Drop 2 y Outro), alineados con su región (±1 ms); (3) el render del Drop 1 de `uptempo-2` con las cuatro capas, sin lead ni master, medido por fases del golpe con `kick_phases.py`, da mid − sub ≥ 0 en el ataque, ≤ −18 dB en la fase de sub y entre −12 y +3 dB en la cola, y el sub de la cola entre −12 y −3 dB del de la fase de sub, con `peakDb` ≤ −1 y `duration` y `tempo` en `pass`; medido: +7,7, −56,1, −4,7 y −6,1 dB con pico −1,5 dB (referencia +3,4, −28,4, −1,0 y −6,8); (4) con `uptempo-lead` y su receta, el Drop 1 da `peakDb` ≤ −1, `sub` como banda más fuerte, `missing` vacío y sonoridad a ±1 LUFS del objetivo (−4,1 en `uptempo-2-loud` y −4,5 en `uptempo-1-loud`); medido: −4,7 y −4,8 LUFS con picos de −1,8 y −1,4 dB; (5) el usuario escucha el Drop 1 de las dos estructuras y lo acepta como punto de partida para retocar a mano (hecho el 2026-12-18). Para medir el parecido (F23-timbre-tramos, v2.31), desde Claude Code en modo `agent`: (1) en señales sintéticas, el centroide de un seno de 1 kHz cae a ±2 %, `flatness` es > 0,5 en ruido blanco y < 0,01 en un seno, un golpe exponencial da `decayMs` a ±5 % y `attackMs` a ±2 ms, y en silencio o en un pad `hits` vale 0; (2) en renders de una sola parte, el `decayMs` del bombo de newstyle es menor que el de hardstyle y el centroide queda ordenado hi-hat > caja > bombo; medido: 162,5 frente a 316,4 ms y 9124 > 4245 > 537 Hz; (3) `analyze_audio` con `startSec` y `endSec` del Drop 1 que propone `analyze_structure` devuelve `segment`, la repetición sale de la caché y un tramo fuera del audio da `out_of_range`; (4) `compare_audio` entre ese tramo y el render del Drop 1 devuelve las 16 métricas con `delta`; (5) un criterio sobre `timbre.centroidHz` se verifica con `verify_task` y uno sobre `envelope.decayMs` en un pad da `unmeasured`; (6) `pnpm evals:similarity` imprime la tabla de los pares con la nota del usuario y Spearman por métrica; medido: 8 pares, todos con un 2, Spearman `n/a`; los renders salen más oscuros que su referencia (centroide de −470 a −4270 Hz) y 1 o 2 dB más bajos. Hoja de ruta de la similitud, con el orden decidido el 2026-12-19 tras puntuar los 8 pares con un 2 (las melodías eran otras por completo, así que la melodía va antes que el timbre): F24 = separación en stems (Demucs) y transcripción del riff (basic-pitch) → `sections`; el perfil de un golpe de bombo → knobs de Vital pasa a F25, con el ajuste de timbre; F25 = criterio `basis: "reference"`, preset `eq_match`, espectro en tercios de octava y primer `tune_preset` (EQ y drive); F26 = `tune_preset` sobre todos los knobs de un arreglo, con presupuesto de renders. Resto por definir. **F24-stems-riff (v2.32), cerrada el 2026-12-19:** desde Claude Code en modo `agent`, con `pnpm stems:setup` hecho y las referencias en `workspace/refs/` (solo en local): (1) prueba de puerta: Demucs y basic-pitch se instalan en `python/separation/.venv` con Python 3.12 sin tocar el venv del analizador y separar 20 s en CPU tarda menos de 120 s (medido: unos 9 s; `specs/spikes/stems-riff.md`); (2) `pnpm stems:test`: una melodía sintética de 8 notas a 150 BPM da las 8 alturas exactas y cada inicio a un paso de rejilla o menos; (3) `separate_stems` sobre el Drop 1 de una referencia devuelve los 4 stems, `drums` da `envelope.hits` > 0, `other` tiene `bands.sub` al menos 10 dB por debajo de la mezcla, la segunda llamada da `cached: true` y más de 60 s da `out_of_range`; medido en uptempo, hardcore, hardstyle y rawstyle: sub de −1,5 / −9,9 / −6,5 / −2,5 dB en la mezcla a −31,6 / −42,2 / −35,5 / −45,1 en `other`, de 11 a 67 golpes en `drums`, 11,4 s la primera llamada y 0,34 s la segunda; (4) `transcribe_riff` sobre `other` da notas que `fill_structure` acepta y el render del Drop 1 tiene la tonalidad de la referencia; cumple en 3 de 4 (hardstyle: F# mayor en la referencia y A# menor en el render, con casi las mismas notas); se transcribieron 16 compases y no 4, porque en hardcore el riff entra tarde; (5) escucha del Drop 1 de 4 estilos con el riff: **no se cumple.** El usuario puntúa los 4 pares con un 2, igual que la línea base de F23. Su diagnóstico: solo quedan las crestas; un sonido que sube y baja despacio se corta de golpe cuando queda por debajo de otro y un glide se vuelve un golpe en el pico. Causas: la regla de la línea más aguda corta la nota anterior y una nota MIDI fija no representa una curva de tono (haría falta pitch bend, que ni `fill_structure` ni el puente escriben). La fase se cierra con el criterio 5 sin cumplir, por decisión del usuario. Siguiente paso: comparar capa por capa, con los stems de la referencia importados con `import_audio` como pistas silenciadas en paralelo junto a las del arreglo, sin código nuevo. La curva de tono (pitch bend) queda como candidata para una fase posterior; F25 y F26 siguen como estaban planeadas después de eso |

El spike de Reaper sin pantalla puede adelantarse a la fase 0 si el portátil está disponible: es el mayor riesgo del bloque Live.

---

## 14. Stack, pruebas y evals

### 14.1 Stack

- **TypeScript 6** (lo limita `typescript-eslint`; se subirá a 7 cuando lo admita), **Node 24**.
- Monorepo **Nx** con **pnpm** a través de Corepack, **ESLint** y **Vitest**.
- **MCP:** `@modelcontextprotocol/sdk` 1.32 o posterior. **Validación:** zod 4.
- **TypeScript sin compilar:** Node 24 ejecuta los `.ts` directamente. Los imports relativos llevan extensión `.ts` y solo se usa sintaxis borrable (`erasableSyntaxOnly`: sin `enum`, `namespace` ni propiedades de parámetro en constructores).
- **`check:full`:** typecheck, lint y test de todo el repositorio, más `pnpm py:test`, `pnpm stems:test` y `nx run-many -t test:contract`.
- **Backend Live:** NestJS. **Frontend:** Angular 22.2 (`apps/web`, zoneless, routing con `#`), con `rxjs`, `tslib` y `jsdom` para las pruebas; sin librerías de gráficas ni de audio.
- **LLM (solo Live):** `@anthropic-ai/sdk`. Su `toolRunner` está en beta; alternativa: un bucle propio detrás de `LlmPort`.
- **Python 3.11+** con `venv` + `pip`: librosa, pyloudnorm, numpy, scipy, soundfile.
- **Separación y transcripción (v2.32)**, en un venv aparte (`python/separation/.venv`, Python 3.12, `pnpm stems:setup`, unos 1,7 GB): **Demucs** `htdemucs` 4.1.0 (licencia MIT) con **PyTorch** en CPU, y **basic-pitch** 0.4.0 (Apache 2.0) sobre **ONNX Runtime**, instalado con `--no-deps` porque sus dependencias fijan un TensorFlow y un numpy antiguos. Los pesos salen de la caché de Hugging Face y se cargan sin red. Ninguna dependencia es AGPL.
- **Reaper** con puente en Lua y plugins de serie (más Vital, instalado por el usuario, desde v2.13): nativo de Windows en desarrollo, para Linux en el servidor. **ffmpeg** (no hace falta para el Replay; ver §11.3). **SQLite** con `node:sqlite` de Node 24, sin dependencia añadida (experimental; queda detrás de `StoragePort`).

### 14.2 Pruebas

- Unitarias con fakes (`FakeDaw`, `FakeAnalyzer`, `FakeLlm`): no requieren Reaper ni API.
- De contrato: salida real de Python contra los esquemas zod; mensajes del puente de Reaper.
- De integración con Reaper real: opcionales y etiquetadas.

### 14.3 Evals

- 10 a 15 peticiones doradas con criterios medibles (por ejemplo: "sube a 170 BPM", "más distorsión sin pasar de −6 LUFS").
- Miden tasa de éxito, número de pasos y, en Live, coste.
- Las descripciones de las herramientas se validan en la terminal y en la extensión de VS Code.

---

## 15. Riesgos y preguntas abiertas

### 15.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Reaper es de una sola instancia: no escala a muchos usuarios | Cola de una ejecución; el Replay no depende de Reaper. Escalar exigiría una instancia por sesión y revisar la licencia |
| Reaper sin pantalla en el portátil no funciona como se espera | Spike temprano; plan B: sesión gráfica mínima |
| BPM poco fiable en fragmentos cortos o sin bombo | Búsqueda fina con el tempo objetivo eligiendo la octava; confianza y estado `unmeasured`; la duración como comprobación principal |
| Fragmentos cortos sin el margen del ±4 % | Con la ventana de una octava se pierde un caso que la ventana estrecha acertaba (en el spike, 4 compases: 16 de 18 frente a 17 de 18). La duración sigue siendo la comprobación principal |
| El portátil o la conexión de casa se caen | El Replay vive en hosting estático; indicador de disponibilidad |
| Abuso o gasto en Live | Invitación, límites, tope mensual, sin subida de archivos |
| Funciones MCP avanzadas no disponibles en todas las superficies | Usar solo herramientas estándar |
| `toolRunner` en beta | Bucle propio detrás de `LlmPort` |
| Dos sistemas operativos para Reaper (Windows en desarrollo, Linux en el servidor) | Un solo `bridge.lua`; traducción de rutas aislada en el adaptador; el puente verifica lo que hace |

### 15.2 Preguntas abiertas

1. Túnel definitivo para Live. El hosting estático está decidido: GitHub Pages.
2. Condiciones de licencia de Reaper para la demo pública.
3. Empaquetado de Python junto al servidor MCP para terceros.
4. Cerrada (2026-11-17): README e interfaz del Replay en inglés; los documentos internos, en español.
5. Muestras preinstaladas para Live (propias o con licencia libre). Cerrada para el Replay (2026-11-17): audio propio del autor.
6. Modelo de Claude para el modo Live y límites concretos por visitante.
7. Nombres y parámetros finales de los presets de FX para hardstyle y hardcore. En F2a hay tres presets provisionales (`distortion_hard`, `limiter_loud`, `eq_lowcut`) para probar el mecanismo; sus rangos y valores no son definitivos.
8. Licencia de la documentación de Reaper: si permite ofrecer la búsqueda en el modo Live público.
9. Modelo de embeddings local y extensión vectorial de SQLite para la búsqueda en documentación.
10. Umbral de confianza para `unmeasured` (0,10, provisional): sale de 36 fragmentos de temas masterizados, con poco margen. Revisarlo con loops sueltos, breaks sin bombo y audio estirado por Reaper, y también con la ventana de una octava. La tolerancia de ±1 BPM queda confirmada; la de ±20 ms de duración, sin probar.
11. Cómo detectar el primer tiempo del compás para `slice_loop`. Hasta la fase 5, `slice_loop` recibe `offsetSec` explícito (sección 8.2); la detección automática queda sin validar.

---

## 16. Glosario

- **DAW:** estación de trabajo de audio digital (Reaper).
- **MCP:** Model Context Protocol; estándar para exponer herramientas a un LLM.
- **LUFS:** medida de sonoridad percibida.
- **Factor de cresta:** diferencia entre pico y nivel medio; baja con distorsión y compresión.
- **Time-stretch:** cambiar el tempo de un audio sin cambiar su tono.
- **Puerto / adaptador:** interfaz del núcleo y su implementación concreta.
- **Traza:** registro de los pasos de una ejecución.
- **RAG:** generación aumentada por recuperación; buscar fragmentos relevantes en una base de documentos y dárselos al LLM para que responda con ellos.
- **Embedding:** vector numérico que representa el significado de un texto y permite buscar por similitud.
