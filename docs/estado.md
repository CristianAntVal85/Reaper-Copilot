# Reaper Copilot: estado

Memoria entre sesiones. **Máximo 30 líneas, una idea por línea.** Lo que ya no sirva para decidir el siguiente paso se mueve a `docs/CHANGELOG.md`. Sin recuentos de pruebas: se obtienen ejecutando `pnpm check:full`.

Última actualización: 2026-12-12

## Dónde estamos
- Bajos de F3: en móvil la columna de estado de la tabla de criterios queda fuera de la vista hasta desplazar; poco contraste entre la parte reproducida y la pendiente de la forma de onda; si falla el borrado de `.old` tras regenerar el índice, se restaura la carpeta anterior pero el índice describe la nueva; sin favicon (404 en consola).
- Pendientes bajos de F2a: `ToolContext.daw`/`presets` opcionales; pruebas reales anteriores a T6 sin `finally`; `loadPresets` lanza `Error` normal; outbox sin límite de tamaño y esquemas sin acotar textos; respuestas huérfanas en outbox sin limpiar al arrancar; `activeRender` por proceso (un servidor por IPC); nombres de pista/plugin sin tope hacia el LLM; posible bloque de deshacer vacío si `import_audio` falla a medias; rutas del home en `spikes/reaper-ops/*.mjs`; la prueba real de M2 deja ajustes `RENDER_*` de prueba y la selección cambiada en el proyecto abierto; el puente acepta UNC con una sola barra inicial y solo rechaza `..` literal (no `.. ` ni `...`); lista de plugins duplicada en TS y Lua sin prueba que las compare. Otros: sin límite de tamaño ni memoria del audio; cola de un solo análisis para Live. De la demostración de F2a: el render sale a 44100 Hz con fuente de 48000; una pista importada en otra sesión quedó con `source: null` y `undo_last` no la alcanza (`nothing_to_undo`).
- Bajos del arreglo de `eq_lowcut`: la prueba de presets de `reaper-daw.reaper.test.ts` no limpia con try/finally si falla a medias y deja pistas en Reaper; el adaptador no aplica `ALLOWED_FX_CONFIG` (solo `loadPresets` y el puente); paridad TS/Lua de `ALLOWED_FX_CONFIG` sin prueba; la prueba del protocolo solo usa `config: []`; el `source.mp3` va copiado en cada ejecución (3,4 MB × 3).
- Bajos de F5: sin tope de tamaño de la cadena de FX ni de `#option` en el puente (solo alcanzable escribiendo en `inbox`; obligatorio en F6); descripciones de `reasynth_basic`, `vital_bass` y `vital_lead` con efectos por banda sin medir; sin prueba de rechazo del protocolo 1; `bridge.lua` solo rechaza controles ASCII en el nombre (no C1 ni bidi); `create_midi_clip` sin `pcall` (pista creada si Reaper lanza); sin prueba del puente con entradas crudas inválidas ni paridad de `ALLOWED_FX_CONFIG`; Vital es código nativo de terceros: documentarlo como dependencia local de confianza. Demostración: bajo a −19 LUFS, pico −13 dB y sub −48 dB.
- Antes de Live (fase 4): acotar `args` de las trazas; `.copilot/` en 0700 y `copilot.db` en 0600; la entrada inválida por MCP la rechaza el SDK y no deja traza.
- Caché y almacenamiento: no guardar si el sha256 de Python difiere de la clave; validar la clave en `SqliteStorage` (objetivo 0 chocaría con «sin objetivo»); `hashFile` da `file_not_found` también con EACCES o EISDIR; `mcp:traces` abre la base en escritura; suite de almacenamiento duplicada. De F2b: el tope de 50 verificaciones se comprueba fuera del `INSERT` (dos llamadas concurrentes lo pasan por una) y no cuenta filas corruptas; `reserveTask` gasta hueco aunque `createTask` falle; tipo `NewVerification` sin usar.

## Siguiente paso
- F5-midi-vital validada (2026-12-12): demostración, `check:full`, `test:reaper`, `reviewer` y `reviewer-security` APROBADO; pull request abierto. Siguiente: F6, diseño de sonido con Vital por `vst_chunk` (nivel 2 del spike), con `/sdd-plan`. Sigue abierto el timebase no informado en `get_project_state`. Publicación aplazada por el usuario: Pages sin activar y workflow `pages` desactivado (`gh workflow enable pages` lo reactiva). El usuario usará el copiloto y elegirá las ejecuciones; la entrada pública será su portfolio. Después: fase 4 (Live), empezando por el spike de Reaper sin pantalla (Xvfb) en el portátil servidor. Antes, el usuario necesita acceso SSH al portátil y un dominio para el portfolio (aún no tiene ninguno). Propuesta pendiente de decidir: portfolio y Replay en hosting estático; Live y otras apps en el portátil con Docker Compose tras Cloudflare Tunnel; Reaper nativo con `systemd` (cambia 11.3).

## Hecho
- Fases 0, F0b, F1a, F1b, F2a, F2b, F3 (pull request #7) y F5-midi-vital (validada el 2026-12-12) cerradas; después, rango de tempo de una octava con alternativas ternarias (pull request #9) y presets `eq_sub_boost`/`eq_high_boost` (pull request #10); diseño en `docs/reaper-copilot.md` v2.12. Detalle en `docs/CHANGELOG.md`.

## Pendiente de decidir (usuario)
- Muestras de audio para Live y túnel definitivo (el idioma, las muestras del Replay y el hosting están decididos).
- `pnpm check` falla con un error de git poco claro sin rama local `main`: ¿`origin/main` o mensaje claro?
- El permiso `Bash(pnpm nx *)` de `.claude/settings.json` es amplio (`nx exec` ejecuta cualquier comando): ¿se estrecha?

## Hechos que conviene recordar
- Claude Code, Node y Python en WSL; Reaper de Windows 7.86 para trabajar y de WSL 7.85 solo sin interfaz; sin Claude Desktop. Portátil servidor: Intel i3, 8 GB, Ubuntu. Vital 1.6.4 instalado en Windows (VST2, VST3 y CLAP), sin presets de fábrica descargados.
- En Reaper está desactivada «Set media offline when application is not active» (si se activa, los renders salen en silencio). El puente se carga o recarga con `pnpm reaper:bridge`.
- TypeScript está en 6.0 porque `typescript-eslint` 8 exige `typescript` menor que 6.1.
- pnpm 12 bloquea los scripts de build de las dependencias: se declaran en `allowBuilds` de `pnpm-workspace.yaml`.
