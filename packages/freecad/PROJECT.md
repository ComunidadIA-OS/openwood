# FreeCAD Furniture Piece Generator — Project Brief

## Contexto del proyecto

Estamos construyendo una **app de escritorio para PYMEs de carpintería** que:

1. Recibe una foto de un mueble
2. La analiza con **Gemini Vision** (otro developer) → produce un JSON con las piezas
3. **[NUESTRO TRABAJO]** Lee ese JSON y genera en FreeCAD:
   - Los modelos 3D de cada pieza
   - Los planos técnicos de cada pieza
   - (Fase futura) El ensamblaje completo

La app final se instalará en el ordenador del cliente junto con FreeCAD.
Por ahora trabajamos con FreeCAD en modo **interfaz visible** (no headless)
para poder ver lo que genera el script durante el desarrollo.
En producción se pasará a modo headless.

---

## Nuestro scope (lo que construimos nosotros)

```
JSON de piezas (producido por otro developer)
        ↓
[NUESTRO SCRIPT PYTHON]
        ↓
FreeCAD (instalado localmente en Windows)
        ↓
├── Modelo 3D de cada pieza (.FCStd)
├── Planos técnicos en PDF (vistas ortográficas + isométrica + cotas)
└── (Fase futura) Ensamblaje completo (.FCStd)
```

**No construimos:**
- La parte de Gemini que analiza la foto (otro developer)
- El instalador de la app (otro developer)
- Las piezas normalizadas (tornillos, herrajes) — fase futura
- Las piezas complejas con bucle Gemini↔FreeCAD — fase futura
- El ensamblaje — fase futura

---

## Tipos de piezas (fases)

### Fase actual — Piezas simples
Geometría describible completamente con parámetros numéricos.
Un script determinista las genera sin IA adicional.

**Shapes implementadas en esta fase:**
- `box` — tableros, paneles, patas rectangulares
- `cylinder` — patas cilíndricas, clavijas, tacos

**Features implementadas en esta fase:**
- `fillet` — redondeo de aristas
- `chamfer` — chaflán de aristas
- `hole` — agujeros (pasantes y ciegos)

### Fase futura — Piezas normalizadas
Tornillos, espigas, bisagras, herrajes.
Se insertan desde el Fasteners Workbench de FreeCAD o desde
una librería local de modelos .FCStd.
No generan geometría — se referencian.

### Fase futura — Piezas complejas
Geometría no describible solo con parámetros:
curvas, perfiles irregulares, torneados complejos.
Requieren un bucle iterativo Gemini ↔ FreeCAD:
  1. Gemini genera código Python para FreeCAD
  2. FreeCAD ejecuta y renderiza el resultado
  3. Gemini compara el render con la imagen original
  4. Si no es correcto, Gemini corrige el código y repite

---

## Schema JSON — Piezas simples

Este es el contrato de interfaz con el developer de Gemini.

```json
{
  "furniture_id": "norraker_bench",
  "furniture_name": "Banco NORRÅKER",
  "unit": "mm",
  "pieces": [
    {
      "piece_id": "tablero_superior",
      "name": "Tablero Superior",
      "type": "simple",
      "shape": "box",
      "dimensions": {
        "length": 1030,
        "width": 290,
        "height": 40
      },
      "features": [
        {
          "type": "fillet",
          "edges": "long_edges",
          "radius": 12
        },
        {
          "type": "hole",
          "subtype": "blind",
          "face": "bottom",
          "diameter": 8,
          "depth": 30,
          "positions": [
            { "x": 100, "z": 80 },
            { "x": 930, "z": 80 },
            { "x": 100, "z": 210 },
            { "x": 930, "z": 210 }
          ]
        }
      ],
      "material": "solid_oak",
      "quantity": 1,
      "drawing": {
        "views": ["front", "top", "side", "isometric"],
        "show_dimensions": true,
        "show_holes": true,
        "scale": "auto",
        "paper": "A3"
      }
    },
    {
      "piece_id": "pata",
      "name": "Pata",
      "type": "simple",
      "shape": "box",
      "dimensions": {
        "length": 40,
        "width": 40,
        "height": 410
      },
      "features": [],
      "material": "solid_oak",
      "quantity": 4,
      "drawing": {
        "views": ["front", "top", "side", "isometric"],
        "show_dimensions": true,
        "show_holes": false,
        "scale": "auto",
        "paper": "A4"
      }
    },
    {
      "piece_id": "larguero",
      "name": "Larguero",
      "type": "simple",
      "shape": "box",
      "dimensions": {
        "length": 920,
        "width": 40,
        "height": 40
      },
      "features": [],
      "material": "solid_oak",
      "quantity": 2,
      "drawing": {
        "views": ["front", "top", "side"],
        "show_dimensions": true,
        "show_holes": false,
        "scale": "auto",
        "paper": "A4"
      }
    },
    {
      "piece_id": "travesano",
      "name": "Travesano Central",
      "type": "simple",
      "shape": "cylinder",
      "dimensions": {
        "radius": 15,
        "height": 240
      },
      "features": [],
      "material": "solid_oak",
      "quantity": 1,
      "drawing": {
        "views": ["front", "side"],
        "show_dimensions": true,
        "show_holes": false,
        "scale": "auto",
        "paper": "A4"
      }
    }
  ]
}
```

### Campos del schema

| Campo | Tipo | Descripción |
|---|---|---|
| `piece_id` | string | Identificador único de la pieza |
| `name` | string | Nombre legible para el plano |
| `type` | string | Siempre `"simple"` en esta fase |
| `shape` | string | `"box"` o `"cylinder"` |
| `dimensions` | object | Ver detalle por shape abajo |
| `features` | array | Lista de operaciones sobre la geometría base |
| `material` | string | Para el cajetín del plano |
| `quantity` | int | Nº de veces que aparece en el mueble |
| `drawing` | object | Configuración del plano técnico. **Lo inyecta el pipeline** tras la verificación de piezas — Gemini NO lo produce. |

### Dimensions por shape

**box:**
```json
{ "length": float, "width": float, "height": float }
```

**cylinder:**
```json
{ "radius": float, "height": float }
```

### Features disponibles

**fillet:**
```json
{
  "type": "fillet",
  "edges": "all" | "long_edges" | "short_edges" | "top_edges" | "bottom_edges",
  "radius": float
}
```

**chamfer:**
```json
{
  "type": "chamfer",
  "edges": "all" | "long_edges" | "short_edges" | "top_edges" | "bottom_edges",
  "size": float
}
```

**hole:**
```json
{
  "type": "hole",
  "subtype": "through" | "blind",
  "face": "top" | "bottom" | "front" | "back" | "left" | "right",
  "diameter": float,
  "depth": float,
  "positions": [
    { "x": float, "z": float }
  ]
}
```

**angle_cut:**
```json
{
  "type": "angle_cut",
  "face": "top" | "bottom" | "front" | "back" | "left" | "right",
  "tilts": [
    { "axis": "length" | "width" | "height", "angle": float, "high_side": "min" | "max" }
  ]
}
```
Corta un extremo de la pieza con un plano inclinado en lugar de a escuadra. Para
patas inclinadas y los travesaños de muebles con patas abiertas. El ángulo de
corte es geometría de la pieza (va en la lista de corte), no es del ensamblaje.

Cada `angle_cut` corta UNA cara extremo con UN solo plano. `tilts` describe la
inclinación de ese plano:
- 1 entrada → corte simple (splay en un eje).
- 2 entradas (ejes distintos) → corte compuesto: un único plano inclinado en dos
  direcciones a la vez (una sola cara plana, no dos cortes encadenados).

Campos de cada tilt:
- `axis` — eje a lo largo del cual se inclina el plano. Debe estar en el plano de
  la cara cortada (p. ej. `face: top` → `length` o `width`).
- `angle` — grados de desviación respecto al corte a escuadra.
- `high_side` — qué extremo de ese eje conserva el material completo.

Distinto de `chamfer`: un chamfer bisela una arista pequeña; un `angle_cut`
corta toda la cara del extremo. Cuando una pieza tiene `angle_cut`, las
dimensiones del `box` son las de la **tabla de stock** (rectangular, antes del
corte), no las del sólido final.

Patas vs. travesaños: una pata inclinada es un prisma en paralelogramo (cortes
paralelos); un travesaño que une dos patas inclinadas es un trapecio (cortes en
espejo — la misma `high_side` en los dos extremos).

Coherencia: el ángulo de splay debe ser el mismo número en todas las piezas que
se acoplan — una pata y los travesaños que topan contra ella usan el mismo
`angle`.

---

## Estructura del proyecto

```
freecad_generator/
│
├── main.py                  # Punto de entrada — lee el JSON y orquesta
├── config.py                # Rutas de FreeCAD, directorios de output, etc.
│
├── generators/
│   ├── __init__.py
│   ├── piece_generator.py   # Orquestador: decide qué generador usar
│   ├── box_generator.py     # Genera geometría de tipo box
│   ├── cylinder_generator.py # Genera geometría de tipo cylinder
│   └── feature_generator.py # Aplica features (fillet, chamfer, hole)
│
├── drawings/
│   ├── __init__.py
│   ├── drawing_generator.py # Orquestador de planos
│   ├── views.py             # Crear vistas ortográficas e isométrica
│   ├── dimensions.py        # Añadir cotas automáticas
│   └── title_block.py       # Cajetín (nombre, material, escala, fecha)
│
├── utils/
│   ├── __init__.py
│   ├── freecad_utils.py     # Helpers de FreeCAD (nuevo doc, recompute, etc.)
│   ├── json_validator.py    # Valida el JSON de entrada
│   └── exporter.py          # Exporta a PDF, FCStd, etc.
│
├── test_data/
│   └── norraker_bench.json  # JSON de prueba (banco NORRÅKER)
│
└── output/                  # Directorio donde se generan los archivos
```

---

## Entorno técnico

- **OS:** Windows
- **FreeCAD:** versión 1.0 (más reciente estable)
- **Python:** el incluido con FreeCAD (no el Python del sistema)
- **Modo desarrollo:** FreeCAD con interfaz visible (no headless)
- **Modo producción:** FreeCAD headless (implementación futura)

### Cómo ejecutar durante el desarrollo

Durante el desarrollo, los scripts se ejecutan como **Macro desde FreeCAD**:
1. Abrir FreeCAD
2. Macro → Macros → seleccionar script → Ejecutar
O bien desde la consola Python integrada de FreeCAD.

### Notas sobre la API de FreeCAD

FreeCAD usa su propio intérprete Python. Los módulos clave son:
- `FreeCAD` — núcleo (documentos, objetos, placement)
- `Part` — geometría (Part.makeBox, Part.makeCylinder, booleanos)
- `TechDraw` — planos técnicos (vistas, cotas, export PDF)
- `Draft` — utilidades 2D

Los imports estándar al inicio de cualquier script:
```python
import FreeCAD
import FreeCADGui
import Part
import TechDraw
from FreeCAD import Vector, Rotation, Placement
```

---

## Caso de prueba — Banco NORRÅKER

El JSON de prueba en `test_data/norraker_bench.json` contiene las piezas
del banco NORRÅKER de IKEA, extraídas del manual de montaje AA-1415480-4.

**Piezas del banco:**
- 1× Tablero superior (box 1030×290×40mm, con fillets y agujeros de espiga)
- 4× Pata (box 40×40×410mm)
- 2× Larguero inferior (box 920×40×40mm)
- 1× Travesano central (cylinder r=15mm, h=240mm)

**Output esperado por pieza:**
- `output/tablero_superior.FCStd` — modelo 3D
- `output/tablero_superior_drawing.PDF` — plano técnico A3
- (ídem para cada pieza)

---

## Prompt de inicio para Claude Code

Copia este prompt al iniciar el proyecto en Claude Code:

---

Estoy desarrollando un generador de piezas de mobiliario en FreeCAD a partir de un JSON.
El contexto completo del proyecto está en PROJECT.md — léelo antes de hacer nada.

El entorno es:
- Windows, FreeCAD 1.0 instalado
- Durante desarrollo: scripts ejecutados como Macro desde FreeCAD (interfaz visible)
- Python es el incluido con FreeCAD

Quiero empezar por el paso 1: verificar que el entorno funciona.
Crea un script mínimo `test_env.py` que:
1. Importe FreeCAD, Part y TechDraw
2. Cree un documento nuevo
3. Genere una caja simple de 100×50×30mm
4. La muestre en la vista 3D
5. Imprima en consola las versiones de FreeCAD y Python

Si funciona, pasamos al paso 2: el generador de box desde JSON.

---

## Orden de implementación recomendado

1. `test_env.py` — verificar entorno
2. `utils/json_validator.py` — validar JSON de entrada
3. `generators/box_generator.py` — caja básica sin features
4. `generators/feature_generator.py` — fillet, chamfer, hole sobre box
5. `generators/cylinder_generator.py` — cilindro básico
6. `generators/piece_generator.py` — orquestador
7. `drawings/views.py` — vistas ortográficas
8. `drawings/dimensions.py` — cotas automáticas
9. `drawings/title_block.py` — cajetín
10. `drawings/drawing_generator.py` — orquestador de planos
11. `utils/exporter.py` — export PDF
12. `main.py` — punto de entrada completo
13. Prueba end-to-end con `norraker_bench.json`
