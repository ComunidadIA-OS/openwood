import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from freecad_generator.utils.json_validator import validate, load_json, ValidationError

default_json = os.path.join(os.path.dirname(__file__), "test_data", "norraker_bench.json")
json_path = sys.argv[1] if len(sys.argv) > 1 else default_json
print(f"Validando: {json_path}")

data = load_json(json_path)

try:
    validate(data)
    print("JSON valido — todas las piezas pasaron la validacion")
except ValidationError as e:
    print(f"ERROR de validacion: {e}")
