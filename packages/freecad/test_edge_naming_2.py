"""Macro de diagnóstico FASE 2 — usar `getEdgeByIndex` para descubrir el
ordering canónico y `dir(dim)` para encontrar la propiedad real de
medición.

Hallazgos previos (test_edge_naming.py):
  - `view.getEdgeByIndex(N)` existe y debería devolver la edge en el
    ordering canónico de References2D.
  - `dim.MeasuredValue` no es accesible (lanza excepción). Hay que
    descubrir el nombre real.

Este macro:
  1. Lista `view.getEdgeByIndex(N)` para N=0..40 y compara con
     `getVisibleEdges()` (1-based). Encuentra qué N devuelve el círculo
     Ø10 — ese es el N "canónico" para References2D.
  2. Crea UN DrawViewDimension Type="Diameter" con Edge<N_canónico>.
  3. Lista dir(dim) filtrado por keywords (measur/value/result/quantity/
     format/text).
  4. Intenta acceder a cada propiedad candidata sin cast `float()`,
     usando try/except por propiedad.
  5. Mira si el dim aparece en el plano (visible o no, en qué posición).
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
print(" TEST EDGE NAMING — FASE 2 (getEdgeByIndex + dir(dim))")
print("=" * 70)

doc = FreeCAD.newDocument("TestEdgeName2")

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

EXPECTED_RADIUS_2D = 10.0

print(f"  HLR ok. getVisibleEdges() count: "
      f"{len(view.getVisibleEdges())}")

# ── 1) Iterar getEdgeByIndex(N) para descubrir el ordering canónico ──────────

print("\n" + "─" * 70)
print(" view.getEdgeByIndex(N) para N=0..40 (busca el círculo r=10)")
print("─" * 70)

canonical_circle_idx = None
canonical_circle_edge = None

for N in range(0, 41):
    try:
        edge = view.getEdgeByIndex(N)
        if edge is None:
            print(f"  N={N}: None")
            continue
        # Inspeccionar la edge
        try:
            closed = edge.Closed
        except Exception:
            closed = None
        try:
            L = edge.Length
        except Exception:
            L = None
        r_str = ""
        if closed and L is not None and L > 0:
            r = L / (2 * math.pi)
            r_str = f" r≈{r:.2f}"
            if abs(r - EXPECTED_RADIUS_2D) <= 0.5 and canonical_circle_idx is None:
                canonical_circle_idx = N
                canonical_circle_edge = edge
                r_str += "  ← CÍRCULO Ø20 (candidato canónico)"
        curve_type = ""
        try:
            curve_type = f" curve={type(edge.Curve).__name__}"
        except Exception:
            curve_type = " curve=?"
        print(f"  N={N:2d}: closed={closed} L={L}{r_str}{curve_type}")
    except Exception as e:
        # Si está fuera del rango, paramos para no saturar
        msg = str(e)
        if "out of range" in msg.lower() or "index" in msg.lower():
            print(f"  N={N}: out of range (paramos)")
            break
        print(f"  N={N}: error: {type(e).__name__}: {e}")

print(f"\n  → Índice canónico del círculo Ø20 en getEdgeByIndex: "
      f"{canonical_circle_idx}")

# ── 2) Crear UN dim con la N canónica ───────────────────────────────────────

if canonical_circle_idx is None:
    print("\n  No se encontró ningún círculo via getEdgeByIndex. ABORTO.")
else:
    print("\n" + "─" * 70)
    # TechDraw nombra las edges 1-based en References2D ("Edge1", "Edge2",
    # ...), aunque getEdgeByIndex use 0-based o 1-based. Probamos AMBAS
    # convenciones por si acaso.
    print(f" Crear DrawViewDimension Type=Diameter con Edge<N>")
    print("─" * 70)

    candidates_N = [canonical_circle_idx]
    if canonical_circle_idx > 0:
        candidates_N.append(canonical_circle_idx - 1)  # por si es 0/1-based offset
    candidates_N.append(canonical_circle_idx + 1)

    dims = []
    for N_ref in candidates_N:
        try:
            dim = doc.addObject("TechDraw::DrawViewDimension",
                                f"Dim_Edge{N_ref}")
            dim.Type = "Diameter"
            dim.References2D = [(view, f"Edge{N_ref}")]
            dims.append((N_ref, dim))
            print(f"  Dim creado: Type=Diameter, ref=Edge{N_ref}")
        except Exception as e:
            print(f"  Edge{N_ref}: error: {type(e).__name__}: {e}")

    doc.recompute()
    _process_events()

    # ── 3) Para cada dim, dumpear dir() filtrado y probar propiedades ───────
    print("\n" + "─" * 70)
    print(" Inspección del dim — dir() filtrado y propiedades candidatas")
    print("─" * 70)

    for N_ref, dim in dims:
        print(f"\n  --- dim Edge{N_ref}: dir() filtrado ---")
        keywords = ("measur", "value", "result", "quantity", "format",
                    "text", "actual", "displayed", "label")
        relevant = []
        for name in sorted(dir(dim)):
            if name.startswith("_"):
                continue
            if any(k in name.lower() for k in keywords):
                relevant.append(name)
        for name in relevant:
            try:
                val = getattr(dim, name)
                if callable(val):
                    print(f"      {name:25s} → callable")
                else:
                    print(f"      {name:25s} = {val!r}")
            except Exception as e:
                print(f"      {name:25s} → error: {type(e).__name__}: {e}")

        # Propiedades candidatas — intentamos sin cast float()
        print(f"\n  --- dim Edge{N_ref}: propiedades de medición ---")
        candidates = [
            "MeasuredValue", "Measurement", "ActualValue", "Value",
            "FormatSpec", "FormatSpecOverTolerance", "FormatSpecUnderTolerance",
            "DisplayedValue", "TheoreticalExact",
        ]
        for prop in candidates:
            if not hasattr(dim, prop):
                continue
            try:
                v = getattr(dim, prop)
                # Si es Quantity, probar .Value y .UserString
                extra = ""
                if hasattr(v, "Value"):
                    try:
                        extra = f"  .Value={v.Value!r}"
                    except Exception:
                        pass
                if hasattr(v, "UserString"):
                    try:
                        extra += f"  .UserString={v.UserString!r}"
                    except Exception:
                        pass
                print(f"      {prop:25s} = {v!r}{extra}")
            except Exception as e:
                print(f"      {prop:25s} → error: {type(e).__name__}: {e}")

print("\n" + "=" * 70)
print(" CIERRE — abre la Page y dime si alguna dim de diámetro se ve.")
print("=" * 70)
