"""Analiza una imagen de mueble con Gemini y guarda el JSON resultante.

Uso (desde CMD o arrastrando la imagen sobre `analizar_imagen.bat`):
    python gemini_analyze.py ruta\\a\\la\\foto.jpg

Configuración:
- API key: archivo `.gemini_key` en la raíz del proyecto (una línea con la
  clave). Está en .gitignore.
- Modelo : archivo `.gemini_model` en la raíz del proyecto (una línea con el
  nombre del modelo, p. ej. `gemini-2.5-pro`). Editable a mano para cambiar
  de modelo sobre la marcha. Si no existe, se usa `gemini-2.5-pro`.
- Prompt : `prompts/furniture_analysis_prompt.md` (versión v8 activa).

Salida: `test_data/<nombre_imagen>.json` (mismo basename que la imagen).
También valida el JSON con el validador del pipeline y avisa si falla.
"""
import os
import sys
import json
import traceback

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))

# Dependencias en lib/ (instaladas con `pip install --target lib/`)
LIB_DIR = os.path.join(PROJECT_ROOT, "lib")
if LIB_DIR not in sys.path:
    sys.path.insert(0, LIB_DIR)

# Para poder importar el validador del pipeline
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)


KEY_FILE       = os.path.join(PROJECT_ROOT, ".gemini_key")
MODEL_FILE     = os.path.join(PROJECT_ROOT, ".gemini_model")
PROMPT_FILE    = os.path.join(PROJECT_ROOT, "prompts", "furniture_analysis_prompt.md")
CHANGELOG_FILE = os.path.join(PROJECT_ROOT, "prompts", "CHANGELOG.md")
OUTPUT_DIR     = os.path.join(PROJECT_ROOT, "test_data")
DEFAULT_MODEL  = "gemini-2.5-pro"

MIME_BY_EXT = {
    ".jpg":  "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png":  "image/png",
    ".webp": "image/webp",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".gif":  "image/gif",
}


def _read_file(path, required=True, default=""):
    if not os.path.isfile(path):
        if required:
            raise RuntimeError(f"Falta el archivo requerido: {path}")
        return default
    with open(path, encoding="utf-8") as f:
        return f.read().strip()


def _load_api_key():
    key = _read_file(KEY_FILE, required=False)
    if not key:
        raise RuntimeError(
            f"No se encontró la API key.\n"
            f"Crea el archivo '{KEY_FILE}' con tu clave de Gemini en una sola línea.\n"
            f"(Obtén una en https://aistudio.google.com/apikey)"
        )
    return key


def _load_model():
    """Lee el modelo activo de .gemini_model.

    Formato esperado: lista de modelos, uno por línea. El activo lleva el
    prefijo '*' (con o sin espacio detrás). El resto de líneas se ignora.
    También se ignoran líneas vacías, líneas que empiezan por '#', y todo
    lo que venga tras '#' en una línea de modelo (comentario inline).

    Si no hay ninguna línea con '*', se cae al DEFAULT_MODEL.
    """
    import re
    if not os.path.isfile(MODEL_FILE):
        return DEFAULT_MODEL
    pattern = re.compile(r"^\s*\*\s*(\S+)")
    with open(MODEL_FILE, encoding="utf-8") as f:
        for line in f:
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            m = pattern.match(line)
            if not m:
                continue
            name = m.group(1)
            # Quitar comentario inline si quedó pegado (ej: '*model#comment')
            if "#" in name:
                name = name.split("#", 1)[0]
            if name:
                return name
    return DEFAULT_MODEL


def _load_prompt():
    return _read_file(PROMPT_FILE, required=True)


def _load_prompt_version():
    """Extrae la versión activa del prompt parseando la primera línea '## vN'
    del CHANGELOG (el archivo más reciente arriba). Devuelve 'vN' o 'vUNK'."""
    import re
    if not os.path.isfile(CHANGELOG_FILE):
        return "vUNK"
    with open(CHANGELOG_FILE, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"^##\s+(v\d+)\b", line.strip())
            if m:
                return m.group(1)
    return "vUNK"


def _mime_type(image_path):
    ext = os.path.splitext(image_path)[1].lower()
    mime = MIME_BY_EXT.get(ext)
    if mime is None:
        raise RuntimeError(
            f"Extensión de imagen no soportada: '{ext}'.\n"
            f"Soportadas: {', '.join(sorted(MIME_BY_EXT.keys()))}"
        )
    return mime


def _extract_json(text):
    """Extrae el primer objeto JSON desde el primer '{' al último '}'.
    Tolera code fences (```json) y texto añadido por el modelo."""
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        raise ValueError("La respuesta del modelo no contiene un objeto JSON")
    return json.loads(text[start:end + 1])


def _validate(data):
    """Valida el JSON con el validador del pipeline. Devuelve (ok, mensaje)."""
    try:
        from freecad_generator.utils.json_validator import validate
        validate(data)
        return True, "OK"
    except Exception as e:
        return False, str(e)


def analyze(image_path):
    if not os.path.isfile(image_path):
        raise RuntimeError(f"No existe la imagen: {image_path}")

    api_key = _load_api_key()
    model   = _load_model()
    prompt  = _load_prompt()
    pversion = _load_prompt_version()
    mime    = _mime_type(image_path)

    print(f"  Imagen : {image_path}")
    print(f"  Modelo : {model}")
    print(f"  Prompt : {pversion} ({len(prompt)} caracteres)")
    print(f"  MIME   : {mime}")
    print("  Llamando a Gemini...")

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)

    with open(image_path, "rb") as f:
        image_bytes = f.read()

    response = client.models.generate_content(
        model=model,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime),
            prompt,
        ],
    )

    text = response.text or ""
    if not text.strip():
        raise RuntimeError("Gemini devolvió una respuesta vacía")

    # Parseo + normalización de orientación + validación
    data = _extract_json(text)

    # Normaliza la orientación de las piezas box a length ≥ height ≥ width.
    # Si la pieza ya está canónica, no se toca. Si no, se reordenan las dims
    # y se remapean las features; el JSON resultante lleva `original_dimensions`
    # en las piezas que hayan cambiado.
    try:
        from freecad_generator.utils.normalize_orientation import normalize_furniture
        data = normalize_furniture(data)
        rotated = [p["piece_id"] for p in data["pieces"]
                   if "original_dimensions" in p]
        if rotated:
            print(f"  Normalización: piezas rotadas → {rotated}")
        else:
            print("  Normalización: todas las piezas ya estaban canónicas")
    except Exception as e:
        print(f"  AVISO: falló la normalización ({e}), se guarda el JSON sin normalizar.")

    ok, msg = _validate(data)

    # Sufijo con modelo + versión del prompt, para poder comparar runs
    # Ej: foto_gemini-2.5-pro_v8.json
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    base = os.path.splitext(os.path.basename(image_path))[0]
    suffix = f"{model}_{pversion}"
    out_path = os.path.join(OUTPUT_DIR, f"{base}_{suffix}.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    # También guardar la respuesta cruda por si falla la validación
    raw_path = os.path.join(OUTPUT_DIR, f"{base}_{suffix}.raw.txt")
    with open(raw_path, "w", encoding="utf-8") as f:
        f.write(text)

    print("-" * 55)
    print(f"  JSON guardado: {out_path}")
    print(f"  Respuesta cruda: {raw_path}")
    if ok:
        print(f"  Validación: OK ({len(data.get('pieces', []))} piezas)")
    else:
        print(f"  Validación: FALLO -> {msg}")
        print("  (El JSON se ha guardado igualmente para inspección.)")
    print("-" * 55)
    print(out_path)
    return out_path


def main():
    if len(sys.argv) < 2:
        print("Uso: python gemini_analyze.py <ruta_imagen>")
        print("(O arrastra una imagen sobre analizar_imagen.bat)")
        sys.exit(1)

    try:
        analyze(sys.argv[1])
    except Exception:
        print("ERROR durante el análisis:")
        traceback.print_exc()
        sys.exit(2)


if __name__ == "__main__":
    main()
