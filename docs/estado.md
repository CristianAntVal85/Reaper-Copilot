# Reaper Copilot: estado

Memoria entre sesiones. **Máximo 30 líneas, una idea por línea.** Lo que ya no sirva para decidir el siguiente paso se mueve a `docs/CHANGELOG.md`. Sin recuentos de pruebas: se obtienen ejecutando `pnpm check:full`.

Última actualización: 2026-12-14

## Dónde estamos
- F16-variantes validada el 2026-12-14 (rama `fase/F16-variantes`, apilada sobre F15; el usuario muteó `Bass` y `Bass B` en el Drop 1 y oyó la diferencia); pendiente de pull request.
- Bajos de F16: `fill_structure` no devuelve los textos de los parámetros aplicados (el mapeo de knobs se comprobó con `apply_fx_chain`); una variante suena sumada a la original hasta que se mutea (no hay herramienta de mute); `apply_mix` no conoce las variantes (se queda con el fader copiado); `variantOf` toma la primera pista si varias coinciden.
- F15-limitador validada el 2026-12-14 (pull request #24; el usuario escuchó el Drop 1 y la transición Build-up a Drop con `hardcore-2-loud` y dio por bueno).
- Bajos de F15: el pico medido queda 0,4 a 0,7 dB sobre el techo de ReaLimit (techo −2,4 para pico ≤ −1); con el limitador a fondo el Drop 1 sigue al techo y al nivel del bombo, no al umbral; `hardcore-2-loud` sube los bombos 6 dB frente a `clean`; el Build-up (−5,7 LUFS) suena más fuerte que el Drop 1 (−7,7), aceptado por el usuario de oído; `presets:measure` y los renders de prueba miden la mezcla maestra, así que un limitador en el master cambia sus cifras; sin medida de true peak; la negativa de `apply_mix` con el master ya con efectos solo está en TypeScript (el puente no la repite); el fader del master admite hasta +6 dB; un `add_chain` fallido en `apply_mix` deja un bloque de deshacer vacío (como `apply_fx_chain`); el documento maestro escribe `master?` en `list_mixes`, pero la salida es objeto o `null`.
- Antes de Live (fase 4): acotar `args` de las trazas; `.copilot/` en 0700 y `copilot.db` en 0600; la entrada inválida por MCP la rechaza el SDK y no deja traza.
- Caché y almacenamiento: no guardar si el sha256 de Python difiere de la clave; validar la clave en `SqliteStorage` (objetivo 0 chocaría con «sin objetivo»); `hashFile` da `file_not_found` también con EACCES o EISDIR; `mcp:traces` abre la base en escritura; suite de almacenamiento duplicada. De F2b: el tope de 50 verificaciones se comprueba fuera del `INSERT` (dos llamadas concurrentes lo pasan por una) y no cuenta filas corruptas; `reserveTask` gasta hueco aunque `createTask` falle; tipo `NewVerification` sin usar.

## Siguiente paso
- Fusionar la pull request #24 (F15) y la de F16; después, fase 4 (Live), empezando por el spike de Reaper sin pantalla (Xvfb) en el portátil servidor; antes, el usuario necesita acceso SSH al portátil y un dominio. Sigue abierto el timebase no informado en `get_project_state`. Publicación aplazada por el usuario: Pages sin activar y workflow `pages` desactivado (`gh workflow enable pages` lo reactiva). Propuesta pendiente de decidir: portfolio y Replay en hosting estático; Live y otras apps en el portátil con Docker Compose tras Cloudflare Tunnel; Reaper nativo con `systemd` (cambia 11.3).

## Hecho
- Fases 0, F0b, F1a, F1b, F2a, F2b, F3 (pull request #7) y F5-midi-vital, F6-vital-sonido y F7-estructuras y F8-llenado (pull request #15, fusionada) y F9-bajo y F10-percusion (validadas el 2026-12-13) y F11-riser (pull request #19, fusionada) y F12-lead (pull request #20, fusionada) y F13-pad (pull request #21, fusionada) cerradas; después, rango de tempo de una octava con alternativas ternarias (pull request #9) y presets `eq_sub_boost`/`eq_high_boost` (pull request #10); F14-mezcla (pull request #23, fusionada); F15-limitador y F16-variantes (validadas, pendientes de fusionar); diseño en `docs/reaper-copilot.md` v2.24. Detalle en `docs/CHANGELOG.md`.

## Pendiente de decidir (usuario)
- Muestras de audio para Live y túnel definitivo (el idioma, las muestras del Replay y el hosting están decididos).
- `pnpm check` falla con un error de git poco claro sin rama local `main`: ¿`origin/main` o mensaje claro?
- El permiso `Bash(pnpm nx *)` de `.claude/settings.json` es amplio (`nx exec` ejecuta cualquier comando): ¿se estrecha?

## Hechos que conviene recordar
- Claude Code, Node y Python en WSL; Reaper de Windows 7.86 para trabajar y de WSL 7.85 solo sin interfaz; sin Claude Desktop. Portátil servidor: Intel i3, 8 GB, Ubuntu. Vital 1.6.4 instalado en Windows (VST2, VST3 y CLAP), sin presets de fábrica descargados.
- En Reaper está desactivada «Set media offline when application is not active» (si se activa, los renders salen en silencio). El puente se carga o recarga con `pnpm reaper:bridge`.
- TypeScript está en 6.0 porque `typescript-eslint` 8 exige `typescript` menor que 6.1.
- pnpm 12 bloquea los scripts de build de las dependencias: se declaran en `allowBuilds` de `pnpm-workspace.yaml`.
