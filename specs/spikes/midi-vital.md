# Spike: midi-vital

Fecha: 2026-12-10. Código desechable en `spikes/midi-vital/`: `bridge.lua` (el de `reaper-ops` más métodos de MIDI, presets y estado de FX), `client.mjs`, `run-a.mjs` (MIDI + sinte + render + análisis), `saw.mjs` (cambio de timbre en ReaSynth), `preset.mjs` (preset de Vital generado) y `vst3.mjs` (formatos de Vital). Renders en `workspace/spike-midi-vital/`.

## Pregunta

¿Puede el puente crear un item MIDI con notas, poner un sintetizador, elegir su sonido y renderizarlo, de forma que `analyze_audio` confirme duración, tempo y tonalidad? Con Vital: ¿se ven sus parámetros por nombre y se puede cargar o generar un preset?

## Entorno

Reaper 7.86 x64 en Windows, puente del spike cargado con `reaper.exe -nonewinst '\\wsl.localhost\Ubuntu-24.04\...\spikes\midi-vital\bridge.lua'` (IPC propio en `spikes/midi-vital/out/ipc`). Vital 1.6.4 (gratis) instalado en Windows: VST2 en `C:\Program Files\Steinberg\VstPlugins\Vital.dll`, VST3 y CLAP en `Common Files`. Prueba: 4 compases a 120 BPM, arpegio de Do menor (Do4, Mib4, Sol4, Do5) en cada tiempo con duración 0,9 y Do3 (MIDI 48) de bajo en cada compás. Esperado: 8 s, 120 BPM, Do menor.

## Qué se probó y qué pasó

| Prueba | Resultado |
|---|---|
| Item MIDI: `InsertTrackAtIndex`, `CreateNewMIDIItemInProj(track, 0, 16, qn=true)`, notas con `MIDI_GetPPQPosFromProjQN` + `MIDI_InsertNote(..., noSort)` y `MIDI_Sort` | 20 notas; item de 8 s, `TakeIsMIDI` verdadero. Releídas con `MIDI_GetNote`: tiempo (QN), duración, nota y velocidad idénticas. Timebase del item -1 (el del proyecto, tiempos) |
| ReaSynth (`VSTi: ReaSynth (Cockos)`, siempre instalado) por `TrackFX_AddByName` | 18 parámetros (`Attack`, `Release`, `Saw mix`, `Volume`, …); 0 presets de host |
| Render de la selección + `analyze_audio` | `durationSec` 8,0; `tempo.bpm` 120 (confianza 0,705); `key` Do menor (0,798); `integratedLufs` -6,8 |
| FFT de los primeros 0,4 s | Picos en 130,0 y 262,5 Hz (Do3 130,8 y Do4 261,6; resolución 2,5 Hz) |
| ReaSynth `Saw mix` a 1 por valor mostrado y nuevo render | `highMid` -84,7 → -20,3 dB, `high` -99,7 → -24,1 dB; tonalidad y tempo iguales. La bisección deja `0.99` (nunca llega al extremo) |
| Vital tras instalar y pulsar *Re-scan* | **`EnumInstalledFX` sigue dando 193 y no lo lista**, aunque ya está en `reaper-vstplugins64.ini`. `TrackFX_AddByName("Vital")` sí lo añade |
| `AddByName("Vital")` | Elige la **VST2** (`VSTi: Vital (Vital Audio)`, `Vital.dll`): **906 parámetros con nombre** (`Oscillator 1 Transpose`, `Filter 1 Cutoff`, `Delay Mix`, …); 0 presets de host |
| Render con Vital (preset inicial, sierra) | 8 s, 120 BPM (0,596), Do menor (0,802) |
| `TrackFX_GetNamedConfigParm(tr, fx, "vst_chunk")` en la VST2 | Base64 de 238 204 caracteres que **es directamente el preset `.vital` en JSON** (`{"author":…,"settings":{…}}`) más un byte nulo final. 909 ajustes, 64 modulaciones, 8 LFO, 3 wavetables (33 KB del JSON de 177 KB) |
| Preset generado: JSON leído, `preset_name` = `spike-octave-up`, `osc_1_transpose` = 12, escrito con `TrackFX_SetNamedConfigParm(..., "vst_chunk", base64(json + "\0"))` | `ok` en 14 ms; el parámetro 391 pasa a `Oscillator 1 Transpose=12`; al releer, nombre y valor nuevos. Picos del render 130 / 262,5 → **262,5 / 522,5 Hz** (una octava exacta) |
| `Undo_DoUndo2` tras la escritura | Vuelve a `Transpose=0`: la escritura del estado entra en el bloque de deshacer |
| Sin quitar el `\0` final | `JSON.parse` falla: hay que quitarlo al leer y añadirlo al escribir |
| Vital por valor mostrado: `Oscillator 1 Transpose` a 7 | Normalizado 0,5677 → `7`, rango -48..48. El mecanismo de los presets de F2a sirve sin cambios |
| VST3 (`VST3: Vital`) | 2986 parámetros; `vst_chunk` con cabecera binaria (`VstW`, `CcnK`, `FBCh`) y el JSON desde el byte 184 |
| CLAP (`CLAP: Vital`) | No lo encuentra (`fx_not_found`) |

Otros detalles:

- Reaper no tiene en la caché los presets de fábrica de Vital: los descarga la aplicación independiente al iniciar sesión, y aquí no se hizo. No se probó cargar un `.vital` de fábrica, pero es el mismo camino que el preset generado.
- Los renders duran 0,5-0,8 s. La cola de render está a 0: la release del sinte después del final del item se corta.

## Qué se decide

Propuesta, pendiente de aprobación del autor con el plan de la fase:

1. **No hace falta un MCP específico de Vital.** Basta con una herramienta para crear un item MIDI (notas en tiempos: `beat`, `len`, `pitch`, `vel`) y con dos formas de elegir el sonido. Los items MIDI se quedan en timebase de tiempos: deben seguir al tempo, al revés que el audio.
2. **Sinte por defecto: Vital VST2**, con nombre exacto (`VSTi: Vital (Vital Audio)`), en la lista blanca de plugins. El JSON sale limpio y hay menos parámetros que en la VST3. **ReaSynth** queda para `test:reaper` y como alternativa si Vital no está.
3. **Sonido, nivel 1:** presets de `reaper/presets` con parámetros de Vital por nombre y valor mostrado, como los de FX que ya existen.
4. **Sonido, nivel 2:** «preset parcheado». Se parte de un preset base (el inicial de Vital o un `.vital` del workspace) y se cambian solo claves de `settings` de una lista blanca, con rangos. Después se escribe por `vst_chunk`. El LLM nunca escribe el JSON entero (177 KB, wavetables incluidas).
5. **Verificación igual que con el audio:** duración, tempo, tonalidad (`analyze_audio` acierta las tres) y bandas para el timbre.
6. Esto toca el puente, el contrato y la lista blanca de plugins: va por `/sdd-plan`.

## Qué queda abierto

- `EnumInstalledFX` no ve un plugin escaneado con el script ya cargado. Falta probar si se arregla recargando el puente o reiniciando Reaper. Mientras tanto, el puente debe comprobar con `TrackFX_AddByName` y no con la lista.
- El mensaje de 238 KB pasa por el IPC del spike. Falta revisar los límites del puente real y si conviene que el estado viaje por archivo en el workspace.
- Escribir `vst_chunk` es escribir estado arbitrario del plugin: necesita la revisión de seguridad (solo Vital, solo claves de la lista blanca, tamaño acotado).
- Significado y unidades de las claves de `settings` (por ejemplo `filter_1_cutoff` en semitonos, `osc_1_destination`): hay que mapear las que entren en la lista blanca.
- Cola de render para la release y los efectos de Vital (`RENDER_TAILFLAG`).
- Presets de fábrica (requiere iniciar sesión en Vital) y su licencia si un render con ellos va al Replay público.
- Live sin pantalla en Linux: Vital tiene versión para Linux, pero no se probó en el portátil.
