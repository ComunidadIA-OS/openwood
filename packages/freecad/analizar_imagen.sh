#!/bin/bash

# OpenWood - Analizar imagen con Gemini (macOS/Linux)

if [ -z "$1" ]; then
    echo ""
    echo " Uso: ./analizar_imagen.sh <ruta_imagen>"
    echo " Formatos soportados: jpg, jpeg, png, webp, heic, heif, gif"
    echo ""
    echo " El modelo de Gemini se lee de .gemini_model (editable a mano)."
    echo " La API key se lee de .gemini_key (crea el archivo si no existe)."
    echo ""
    exit 1
fi

IMAGE="$1"
BASENAME=$(basename "$IMAGE")
BASENAME="${BASENAME%.*}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"

MODEL_FILE="$DIR/.gemini_model"
if [ -f "$MODEL_FILE" ]; then
    ACTIVE_MODEL=$(grep -E '^\s*\*\s*(\S+)' "$MODEL_FILE" | head -n 1 | awk '{print $2}')
fi
if [ -z "$ACTIVE_MODEL" ]; then
    ACTIVE_MODEL="gemini-2.5-pro"
fi

CHANGELOG="$DIR/prompts/CHANGELOG.md"
if [ -f "$CHANGELOG" ]; then
    ACTIVE_PROMPT=$(grep -E '^##\s+(v[0-9]+)' "$CHANGELOG" | head -n 1 | awk '{print $2}')
fi
if [ -z "$ACTIVE_PROMPT" ]; then
    ACTIVE_PROMPT="vUNK"
fi

echo ""
echo " Imagen : $IMAGE"
echo " Modelo : $ACTIVE_MODEL"
echo " Prompt : $ACTIVE_PROMPT"
echo " Salida : $DIR/test_data/${BASENAME}_${ACTIVE_MODEL}_${ACTIVE_PROMPT}.json"
echo ""

python3 "$DIR/gemini_analyze.py" "$IMAGE"

echo ""
echo " ================================================================"
echo "  Para cambiar de modelo, edita: $MODEL_FILE"
echo "  Para generar planos del JSON, usa ./generar_planos.sh <json>"
echo " ================================================================"
echo ""
