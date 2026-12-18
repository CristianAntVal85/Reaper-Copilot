# Evaluación de similitud

Comprueba si las métricas de `compare_audio` siguen al oído. Cada par junta un tramo de una referencia con un render nuestro y la nota que el usuario les da al escucharlos.

## Qué mide

Para cada par se analizan los dos lados (con su tramo), se calcula la diferencia `render - referencia` de cada métrica y, con todos los pares, la correlación de Spearman entre `|delta|` y la nota. Si una métrica sigue al oído, la correlación es negativa: menos distancia, más nota. Es informativo: no hay umbral ni el comando falla por la correlación. Con menos de 3 pares, o si la métrica o las notas no varían, sale `n/a`.

## Las notas

Salen de la escucha del usuario, de 1 a 5:

- 1: nada parecido.
- 3: comparten la idea, pero se oye la diferencia.
- 5: casi igual.

## Dónde va el audio

En `workspace/` (ignorado por git), con nombres neutros (`refs/ref-a.wav`, `renders/take-1.wav`), sin títulos de canciones ni de artistas (constitución 16). Las rutas del archivo son relativas a `workspace/`.

## Añadir un par

1. Coloca la referencia y el render en `workspace/`.
2. Saca el tramo de la referencia: ejecuta `analyze_structure` sobre ella y apunta `startSec` y `endSec` de la sección que quieres (por ejemplo, el drop).
3. Añade a `pairs.json`, en `pairs`:

```json
{
  "id": "kick-drop-1",
  "style": "hardstyle",
  "reference": { "path": "refs/ref-a.wav", "startSec": 32, "endSec": 40 },
  "render": { "path": "renders/take-1.wav" },
  "rating": 3,
  "notes": "el cuerpo se parece, falta ataque"
}
```

- `id`: minúsculas, números y guiones (hasta 40 caracteres), único.
- `style`: `hardcore`, `hardstyle`, `rawstyle`, `uptempo` o `newstyle`.
- `render.startSec` y `render.endSec` son opcionales, pero van juntos.
- `rating`: entero de 1 a 5. `notes`: opcional, hasta 300 caracteres.

## Ejecutar

```
pnpm evals:similarity [archivo]
```

Sin argumento usa `evals/similarity/pairs.json`. Con la lista vacía muestra un mensaje y termina bien. Un par inválido o una ruta fuera del workspace termina con error.
