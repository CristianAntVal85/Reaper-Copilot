# Reaper Copilot: estado

Memoria entre sesiones. **Máximo 30 líneas, una idea por línea.** Lo que ya no sirva para decidir el siguiente paso se mueve a `docs/CHANGELOG.md`. Sin recuentos de pruebas: se obtienen ejecutando `pnpm check:full`.

Última actualización: 2026-12-19

## Dónde estamos
- F17 y F18 fusionadas (pull requests #26 y #27); F18 aceptada por escucha como aproximación; el usuario acercará a mano los bombos y luego se miden y apuntan los valores nuevos. Datos de hardstyle (155 BPM), rawstyle (165) y uptempo (175): estructura `<estilo>-1`, bombo `vital_kick_<estilo>` y arreglo `<estilo>-kick`.
- F19-mezclas-estilo fusionada (pull request #28): `styles` en recetas, `list_mixes` con `style`, preset `master_loud` y recetas `<estilo>-1-loud` medidas. Con solo el bombo queda aplastado; al añadir partes hay que reajustar.
- F20 y F21 fusionadas (pull requests #29 y #30): bajo solo en newstyle; lead en hardstyle, rawstyle y uptempo. F22-uptempo-capas implementada (rama `fase/F22-uptempo-capas`), aceptada por escucha: bombo de uptempo en cuatro pistas (click, punch, sub y tail, entrada con `Envelope 1 Delay`), `uptempo-2` a 160 BPM y bombo de una capa retirado. Si `fill_structure` da `daw_unavailable` al cargar Vital por primera vez: esperar, `undo_last` y repetir, siempre una llamada cada vez. El puente ve la pestaña activa de Reaper; si no ve una pestaña nueva, guardar el proyecto y usar File → New project.
- F23-timbre-tramos implementada (rama `fase/F23-timbre-tramos`): `AudioFeatures` v3 (timbre y envolvente), tramos con `startSec`/`endSec` y `pnpm evals:similarity`. Línea base: el usuario puntuó los 8 pares con un 2 (las melodías son otras por completo). La envolvente solo vale en partes sueltas. Bajas de la revisión: etiquetas de métricas del Replay en inglés (las 16) y `flatness` con 2 decimales en el Replay. Detalle en `docs/CHANGELOG.md`.
- Antes de Live (fase 4): acotar `args` de las trazas; `.copilot/` en 0700 y `copilot.db` en 0600; la entrada inválida por MCP la rechaza el SDK y no deja traza.
- Caché y almacenamiento: no guardar si el sha256 de Python difiere de la clave; validar la clave en `SqliteStorage` (objetivo 0 chocaría con «sin objetivo»); `hashFile` da `file_not_found` también con EACCES o EISDIR; `mcp:traces` abre la base en escritura; suite de almacenamiento duplicada. De F2b: el tope de 50 verificaciones se comprueba fuera del `INSERT` (dos llamadas concurrentes lo pasan por una) y no cuenta filas corruptas; `reserveTask` gasta hueco aunque `createTask` falle; tipo `NewVerification` sin usar.

## Siguiente paso
- Cerrar F23 (`pnpm check:full`, `pnpm test:reaper`, `reviewer`, pull request). Después, planificar F24: stems (Demucs), perfil del golpe de bombo y transcripción del riff (basic-pitch), la melodía primero; las dos dependencias necesitan la aprobación del usuario. F25 (criterio `reference`, `eq_match`, tercios de octava, primer `tune_preset`) y F26 (`tune_preset` completo) siguen. Aplazadas la fase 4 (Live: antes, SSH al portátil y un dominio) y la publicación del Replay (Pages sin activar; `gh workflow enable pages` lo reactiva). Sigue abierto el timebase no informado en `get_project_state`.

## Hecho
- Fases 0, F0b, F1a, F1b, F2a, F2b, F3 (pull request #7) y F5-midi-vital, F6-vital-sonido y F7-estructuras y F8-llenado (pull request #15, fusionada) y F9-bajo y F10-percusion (validadas el 2026-12-13) y F11-riser (pull request #19, fusionada) y F12-lead (pull request #20, fusionada) y F13-pad (pull request #21, fusionada) cerradas; después, rango de tempo de una octava con alternativas ternarias (pull request #9) y presets `eq_sub_boost`/`eq_high_boost` (pull request #10); F14-mezcla (pull request #23, fusionada); F15-limitador (#24) y F16-variantes (#25) fusionadas; F17-newstyle, F18-estilos, F19-mezclas-estilo y F20-bajo-newstyle fusionadas; diseño en `docs/reaper-copilot.md` v2.31. Detalle en `docs/CHANGELOG.md`.

## Pendiente de decidir (usuario)
- Muestras de audio para Live y túnel definitivo (el idioma, las muestras del Replay y el hosting están decididos).
- `pnpm check` falla con un error de git poco claro sin rama local `main`: ¿`origin/main` o mensaje claro?
- El permiso `Bash(pnpm nx *)` de `.claude/settings.json` es amplio (`nx exec` ejecuta cualquier comando): ¿se estrecha?

## Hechos que conviene recordar
- Claude Code, Node y Python en WSL; Reaper de Windows 7.86 para trabajar y de WSL 7.85 solo sin interfaz; sin Claude Desktop. Portátil servidor: Intel i3, 8 GB, Ubuntu. Vital 1.6.4 instalado en Windows (VST2, VST3 y CLAP), sin presets de fábrica descargados.
- En Reaper está desactivada «Set media offline when application is not active» (si se activa, los renders salen en silencio). El puente se carga o recarga con `pnpm reaper:bridge`.
- TypeScript está en 6.0 porque `typescript-eslint` 8 exige `typescript` menor que 6.1.
- pnpm 12 bloquea los scripts de build de las dependencias: se declaran en `allowBuilds` de `pnpm-workspace.yaml`.
