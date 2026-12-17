# Reaper Copilot: estado

Memoria entre sesiones. **Máximo 30 líneas, una idea por línea.** Lo que ya no sirva para decidir el siguiente paso se mueve a `docs/CHANGELOG.md`. Sin recuentos de pruebas: se obtienen ejecutando `pnpm check:full`.

Última actualización: 2026-12-15

## Dónde estamos
- F17 y F18 fusionadas (pull requests #26 y #27); F18 aceptada por escucha como aproximación; el usuario acercará a mano los bombos y luego se miden y apuntan los valores nuevos. Datos de hardstyle (155 BPM), rawstyle (165) y uptempo (175): estructura `<estilo>-1`, bombo `vital_kick_<estilo>` y arreglo `<estilo>-kick`.
- F19-mezclas-estilo fusionada (pull request #28): `styles` en recetas, `list_mixes` con `style`, preset `master_loud` y recetas `<estilo>-1-loud` medidas. Con solo el bombo queda aplastado; al añadir partes hay que reajustar.
- F20-bajo-newstyle fusionada (pull request #29): bajo solo en newstyle; en los otros estilos la cola del bombo hace de bajo. F21-leads-estilo implementada (rama `fase/F21-leads-estilo`), aceptada por escucha: lead en hardstyle, rawstyle y uptempo, con `Lead` en sus recetas; newstyle sin lead. Si `fill_structure` da `daw_unavailable` al cargar Vital por primera vez: esperar, `undo_last` y repetir.
- Bajos de F17 y F18: los bombos son aproximaciones de cuerpo y cola (centroides de 70 a 90 Hz frente a 4 a 6 kHz de las referencias); el brillo se añade a mano; una referencia por estilo; el bajo y las voces contaminan el sub de las referencias. Detalle de F17 en `docs/CHANGELOG.md`.
- Antes de Live (fase 4): acotar `args` de las trazas; `.copilot/` en 0700 y `copilot.db` en 0600; la entrada inválida por MCP la rechaza el SDK y no deja traza.
- Caché y almacenamiento: no guardar si el sha256 de Python difiere de la clave; validar la clave en `SqliteStorage` (objetivo 0 chocaría con «sin objetivo»); `hashFile` da `file_not_found` también con EACCES o EISDIR; `mcp:traces` abre la base en escritura; suite de almacenamiento duplicada. De F2b: el tope de 50 verificaciones se comprueba fuera del `INSERT` (dos llamadas concurrentes lo pasan por una) y no cuenta filas corruptas; `reserveTask` gasta hueco aunque `createTask` falle; tipo `NewVerification` sin usar.

## Siguiente paso
- Validar y fusionar F21; luego, más partes por estilo como datos (¿voces?) o bombos de varias capas si la escucha lo pide; la fase 4 (Live) sigue aplazada (empezaría, con el spike de Reaper sin pantalla (Xvfb) en el portátil servidor); antes, el usuario necesita acceso SSH al portátil y un dominio. Sigue abierto el timebase no informado en `get_project_state`. Publicación aplazada por el usuario: Pages sin activar y workflow `pages` desactivado (`gh workflow enable pages` lo reactiva). Propuesta pendiente de decidir: portfolio y Replay en hosting estático; Live y otras apps en el portátil con Docker Compose tras Cloudflare Tunnel; Reaper nativo con `systemd` (cambia 11.3).

## Hecho
- Fases 0, F0b, F1a, F1b, F2a, F2b, F3 (pull request #7) y F5-midi-vital, F6-vital-sonido y F7-estructuras y F8-llenado (pull request #15, fusionada) y F9-bajo y F10-percusion (validadas el 2026-12-13) y F11-riser (pull request #19, fusionada) y F12-lead (pull request #20, fusionada) y F13-pad (pull request #21, fusionada) cerradas; después, rango de tempo de una octava con alternativas ternarias (pull request #9) y presets `eq_sub_boost`/`eq_high_boost` (pull request #10); F14-mezcla (pull request #23, fusionada); F15-limitador (#24) y F16-variantes (#25) fusionadas; F17-newstyle, F18-estilos, F19-mezclas-estilo y F20-bajo-newstyle fusionadas; diseño en `docs/reaper-copilot.md` v2.29. Detalle en `docs/CHANGELOG.md`.

## Pendiente de decidir (usuario)
- Muestras de audio para Live y túnel definitivo (el idioma, las muestras del Replay y el hosting están decididos).
- `pnpm check` falla con un error de git poco claro sin rama local `main`: ¿`origin/main` o mensaje claro?
- El permiso `Bash(pnpm nx *)` de `.claude/settings.json` es amplio (`nx exec` ejecuta cualquier comando): ¿se estrecha?

## Hechos que conviene recordar
- Claude Code, Node y Python en WSL; Reaper de Windows 7.86 para trabajar y de WSL 7.85 solo sin interfaz; sin Claude Desktop. Portátil servidor: Intel i3, 8 GB, Ubuntu. Vital 1.6.4 instalado en Windows (VST2, VST3 y CLAP), sin presets de fábrica descargados.
- En Reaper está desactivada «Set media offline when application is not active» (si se activa, los renders salen en silencio). El puente se carga o recarga con `pnpm reaper:bridge`.
- TypeScript está en 6.0 porque `typescript-eslint` 8 exige `typescript` menor que 6.1.
- pnpm 12 bloquea los scripts de build de las dependencias: se declaran en `allowBuilds` de `pnpm-workspace.yaml`.
