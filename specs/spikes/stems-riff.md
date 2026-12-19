# Spike: stems y riff (F24, T1)

Fecha: 2026-12-19. Código desechable en `spikes/stems-riff/` (`spike.py` separa y transcribe; `synth.py` toca las notas transcritas con un diente de sierra para escucharlas).

## Qué se probó

- Instalar Demucs y basic-pitch en un venv aparte (`python/separation/.venv`), con Python 3.12.3 y en CPU (12 núcleos y 15 GB de RAM, en WSL).
- Separar el Drop 1 de dos referencias (uptempo y hardcore, de unos 20 s, con el tramo de `analyze_structure`) con `htdemucs` en 4 stems. Después, transcribir el stem `other` con basic-pitch.

## Qué pasó

- **Instalación:**
  - PyTorch para CPU desde `https://download.pytorch.org/whl/cpu`, y Demucs sin problemas.
  - basic-pitch 0.4.0 pide, en Linux con Python ≥ 3.11, `tensorflow<2.15.1`, que arrastra un numpy antiguo que no compila en 3.12. **Solución:** instalar `basic-pitch` con `--no-deps` y sus dependencias de ejecución a mano, con `onnxruntime`. El paquete trae `saved_models/icassp_2022/nmp.onnx` y `ICASSP_2022_MODEL_PATH` lo elige solo si TensorFlow no está. Avisa por stderr de que faltan CoreML, TFLite y TensorFlow: no afecta.
  - El analizador no se toca: numpy 2.5.5 en los dos venvs.
- **Pesos:** Demucs 4.1.0 descarga `htdemucs` desde Hugging Face Hub (`~/.cache/huggingface/hub/models--adefossez--HTDemucs`, 81 MB). Con `HF_HUB_OFFLINE=1` en tiempo de ejecución no usa la red, y si faltan los pesos falla.
- **Tiempos** (Drop 1 de 20,2 s):
  - cargar el modelo tarda de 1,4 a 3,3 s;
  - separar, de 7,6 a 9,5 s;
  - transcribir, 0,9 s.
- **Tamaños:** 14 MB por separación (4 WAV de 16 bits en estéreo a 44,1 kHz) y 1,7 GB el venv.
- **Notas:**
  - en uptempo salen 32, casi todas C6 (84), el lead rítmico de la referencia;
  - en hardcore salen 20, todas en G# menor (G#, D#), la tonalidad de la referencia.
- **Escucha del usuario:** «ahora sí lo ha cogido bastante bien; en la escala de antes sería un 5, son iguales». Fue al comparar la transcripción tocada con `synth.py` con la referencia.

## Qué se decide

- Se sigue con el plan de F24 tal cual. El criterio 1 se cumple: instala en 3.12, separa en mucho menos de 120 s y el usuario reconoce el riff.
- Versiones que se fijan en `python/separation/pyproject.toml` y en `stems:setup`:
  - `torch==2.16.0+cpu` y `torchaudio==2.11.1+cpu`, del índice de CPU;
  - `demucs==4.1.0`, `onnxruntime==1.32.0` y `basic-pitch==0.4.0` (este con `--no-deps`);
  - `librosa==1.0.1`, `numpy==2.5.5`, `scipy==1.18.1`, `soundfile==0.14.0`, `resampy==0.4.2`, `mir_eval==0.8.2`, `pretty_midi==0.2.11.post0`, `scikit-learn==1.10.0` y `typing_extensions==4.16.0`.
- `stems:setup` descarga los pesos con `demucs.pretrained.get_model("htdemucs")`. El CLI se ejecuta con `HF_HUB_OFFLINE=1`; si faltan los pesos, sale con el código 5 `stems_unavailable`.
- Separación: `apply_model(model, wav_normalizado, split=True, overlap=0.25)`, normalizando con la media y la desviación de la mono, como hace Demucs.

## Qué queda abierto

- Si el lead de algún estilo vive en `drums` (bombo melódico) o en `vocals`. Lo dirá la T7.
- La regla de la línea única (la nota más aguda). En uptempo, los C6 seguidos se repiten en lugar de fundirse. Se mide en la T7.
