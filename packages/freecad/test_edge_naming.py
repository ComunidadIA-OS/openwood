"""Macro de diagnóstico — descubrir el ordering canónico de Edge<N> que
acepta `DrawViewDimension.References2D` en TechDraw 1.1.

Contexto: la sesión 2026-05-22 fracasó porque iteramos
`view.getVisibleEdges()` (1-based) y usamos ese índice como
`References2D = [(view, "Edge<i>")]` — el dim medía 0 porque el N no
coincide con el ordering interno de TechDraw.

Este macro:
  1. Crea la pieza de prueba (caja 100×100×20 con agujero Ø20 a (+30,-30)).
  2. Lista todos los métodos / atributos del view que devuelvan edges u
     objetos geométricos relacionados (`getVisibleEdges`, `Geometries`,
     `GeometryObject`, etc.).
  3. Brute-force: crea N dimensiones temporales (`Type="Diameter"`,
     `References2D=[(view, "Edge<k>")]`) para cada k=1..MAX, hace
     recompute y lee `dim.MeasuredValue`. La que mida ≈20 mm es la
     correcta.
  4. Compara ese k "bueno" con:
     - El índice de `getVisibleEdges()` 1-based donde está el círculo.
     - Cualquier otro listado de edges que aparezca en el view.

Output: bloque grande en el Report view + en el plano deben aparecer
todas las dim temporales (las que midan correctamente al lado, las otras
en alguna esquina sin geometría asociada).
"""
import sys, os, math, time

sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
import Part
import TechDraw

try:
    from PySide2 import QtWidgets
except ImportError:
    from PySide6 import QtWidgets


def _process_events():
    app = QtWidgets.QApplication.instance()
    if app:
        app.processEvents()


def _wait_for_view(view, timeout=10.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            if view.getVisibleEdges():
                return True
        except Exception:
            pass
        _process_events()
        time.sleep(0.05)
    return False


# ── Pieza + view ─────────────────────────────────────────────────────────────

print("=" * 70)
print(" TEST EDGE NAMING — DrawViewDimension.References2D")
print("=" * 70)

doc = FreeCAD.newDocument("TestEdgeName")

box = doc.addObject("Part::Box", "Stock")
box.Length, box.Width, box.Height = 100, 20, 100
box.Placement = FreeCAD.Placement(
    FreeCAD.Vector(-50, -10, -50), FreeCAD.Rotation())

hole = doc.addObject("Part::Cylinder", "Hole")
hole.Radius, hole.Height = 10, 40
hole.Placement = FreeCAD.Placement(
    FreeCAD.Vector(30, -20, -30),
    FreeCAD.Rotation(FreeCAD.Vector(1, 0, 0), -90))

cut = doc.addObject("Part::Cut", "Piece")
cut.Base, cut.Tool = box, hole
doc.recompute()

page = doc.addObject("TechDraw::DrawPage", "Page")
template = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
template.Template = os.path.join(
    r"C:\Users\Oscar\Desktop\OpenWood",
    "freecad_generator", "drawings", "templates",
    "A4_Landscape_ISO5457_minimal.svg",
)
page.Template = template

view = doc.addObject("TechDraw::DrawViewPart", "FrontView")
view.Source = [cut]
view.Direction  = FreeCAD.Vector(0, -1, 0)
view.XDirection = FreeCAD.Vector(1, 0, 0)
view.Scale = 1.0
view.X, view.Y = 148.5, 105.0
page.addView(view)
doc.recompute()
_wait_for_view(view)

EXPECTED_DIAMETER = 20.0
EXPECTED_RADIUS_2D = EXPECTED_DIAMETER / 2  # scale 1:1

print(f"  HLR ok. getVisibleEdges() count: "
      f"{len(view.getVisibleEdges())}")

# ── 1) dir(view) filtrado por keywords edge/geometry/visible ─────────────────

print("\n" + "─" * 70)
print(" dir(view) filtrado (edge/geometry/visible/hidden/source)")
print("─" * 70)
keywords = ("edge", "geometry", "visible", "hidden", "source", "section",
            "vertex", "vertice", "face")
for name in sorted(dir(view)):
    if name.startswith("_"):
        continue
    if any(k in name.lower() for k in keywords):
        try:
            val = getattr(view, name)
            if callable(val):
                print(f"  {name:30s} → callable")
            else:
                tname = type(val).__name__
                sz = ""
                try:
                    sz = f" len={len(val)}"
                except Exception:
                    pass
                print(f"  {name:30s} = {tname}{sz}")
        except Exception as e:
            print(f"  {name:30s} → error: {type(e).__name__}: {e}")

# ── 2) ¿Hay un GeometryObject con su propio listado? ─────────────────────────

print("\n" + "─" * 70)
print(" view.GeometryObject (si existe)")
print("─" * 70)
geo = None
for attr_name in ("GeometryObject", "Geometry", "Geometries",
                  "GeometryEdges"):
    if hasattr(view, attr_name):
        try:
            val = getattr(view, attr_name)
            print(f"  view.{attr_name} = {type(val).__name__}")
            if val is not None and val is not False:
                try:
                    print(f"    len = {len(val)}")
                except Exception:
                    pass
                try:
                    print(f"    public attrs: "
                          f"{[a for a in dir(val) if not a.startswith('_')]}")
                except Exception:
                    pass
                geo = val
        except Exception as e:
            print(f"  view.{attr_name} → {type(e).__name__}: {e}")

# ── 3) Lista de visible edges con su radio y bbox ────────────────────────────

print("\n" + "─" * 70)
print(" getVisibleEdges() — radios y bbox para localizar el círculo")
print("─" * 70)
visible_circle_idx_1based = None
for i, edge in enumerate(view.getVisibleEdges(), start=1):
    try:
        if not edge.Closed:
            print(f"  [{i}] open, L={edge.Length:.2f}")
            continue
        r = edge.Length / (2 * math.pi)
        bb = edge.BoundBox
        marker = ""
        if abs(r - EXPECTED_RADIUS_2D) <= 0.5:
            marker = " ← círculo Ø20 buscado"
            visible_circle_idx_1based = i
        print(f"  [{i}] closed L={edge.Length:.2f} r={r:.2f} "
              f"bb=(X:{bb.XMin:.1f}..{bb.XMax:.1f}, "
              f"Y:{bb.YMin:.1f}..{bb.YMax:.1f}){marker}")
    except Exception as e:
        print(f"  [{i}] error: {e}")

print(f"\n  Índice 1-based del círculo en getVisibleEdges(): "
      f"{visible_circle_idx_1based}")

# ── 4) Brute-force: crear dim temporal para cada Edge<k>, k=1..MAX_TRY ──────

MAX_TRY = 60       # suficiente para piezas con muchas aristas
GOOD_TOL = 0.5     # mm de tolerancia respecto a 20

print("\n" + "─" * 70)
print(f" Brute-force: probar DrawViewDimension Type=Diameter con "
      f"Edge1..Edge{MAX_TRY}")
print("─" * 70)
print("  (las dim que midan ≈20 corresponden al círculo del agujero)")

good_matches = []   # lista de (k, measured_value)
dim_objs = []
for k in range(1, MAX_TRY + 1):
    try:
        dim = doc.addObject("TechDraw::DrawViewDimension",
                            f"DimTest_{k}")
        dim.Type = "Diameter"
        dim.References2D = [(view, f"Edge{k}")]
        dim_objs.append(dim)
    except Exception as e:
        print(f"  Edge{k}: error creando dim: {type(e).__name__}: {e}")

doc.recompute()
_process_events()

# Lectura de resultados
for k, dim in enumerate(dim_objs, start=1):
    try:
        mv = float(dim.MeasuredValue)
    except Exception as e:
        mv = None
    if mv is None:
        print(f"  Edge{k}: MeasuredValue inaccesible")
        continue
    if abs(mv - EXPECTED_DIAMETER) <= GOOD_TOL:
        print(f"  Edge{k}: MeasuredValue={mv:.3f}  ✓ MATCH "
              f"(Ø esperado={EXPECTED_DIAMETER})")
        good_matches.append((k, mv))
    elif mv > 0.01:
        # mide algo que no es el agujero — útil para entender el ordering
        print(f"  Edge{k}: MeasuredValue={mv:.3f}")
    # else: mide 0, no imprimimos para no saturar

print("\n  Coincidencias buenas:")
for k, mv in good_matches:
    print(f"    Edge{k} = {mv:.3f} mm")

# ── 5) Cleanup: dejamos solo la PRIMERA dim buena (para visualizar) ─────────

print("\n" + "─" * 70)
print(" Cleanup: eliminando dimensiones temporales (mantenemos la primera buena)")
print("─" * 70)

keep = None
if good_matches:
    keep_k = good_matches[0][0]
    keep = dim_objs[keep_k - 1]
    keep.Label = f"GoodDim_Edge{keep_k}"
    print(f"  Mantenida: {keep.Label} con MeasuredValue="
          f"{float(keep.MeasuredValue):.3f}")

removed = 0
for dim in dim_objs:
    if dim is keep:
        continue
    try:
        doc.removeObject(dim.Name)
        removed += 1
    except Exception:
        pass
print(f"  Eliminadas: {removed} dim temporales")

doc.recompute()
_process_events()

# ── 6) Resumen ──────────────────────────────────────────────────────────────

print("\n" + "=" * 70)
print(" RESUMEN")
print("=" * 70)
print(f"  Índice 1-based de getVisibleEdges() del círculo Ø20: "
      f"{visible_circle_idx_1based}")
print(f"  Edge<N> de References2D que SÍ mide el diámetro: "
      f"{[k for k, _ in good_matches]}")
if good_matches and visible_circle_idx_1based is not None:
    delta = good_matches[0][0] - visible_circle_idx_1based
    print(f"  → Diferencia: Edge<{good_matches[0][0]}> en References2D "
          f"vs Edge<{visible_circle_idx_1based}> en getVisibleEdges() "
          f"(offset = {delta})")
print("\n  Abre la Page y dime si visualmente la dim de diámetro se ve bien.")
print("=" * 70)
