#!/bin/bash

# OpenWood - Generar planos con FreeCAD (macOS)

if [ -z "$1" ]; then
    echo "Uso: ./generar_planos.sh <ruta_json>"
    exit 1
fi

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FREECAD="${FREECAD_EXE:-/Applications/FreeCAD.app/Contents/Resources/bin/freecad}"

if [ ! -x "$FREECAD" ]; then
    echo "Error: no se encuentra FreeCAD en $FREECAD"
    exit 1
fi

export OPENWOOD_JSON="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
"$FREECAD" "$DIR/generate_drawings.py"

echo "Resultado en: $DIR/output"
