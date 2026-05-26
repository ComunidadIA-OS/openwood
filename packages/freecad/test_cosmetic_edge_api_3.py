"""Macro de diagnóstico FASE 3 — confirmación final del pipeline real.

Hallazgos previos:
  - makeCosmeticLine respeta la posición absoluta view-local ✓
  - view-local 2D es Y-UP (positivo Y = visualmente arriba) ✓
  - Existe `makeCenterLine` (API canónica para centerlines).

Este macro hace EL test que importa:
  1. Localiza el círculo proyectado del agujero vía getVisibleEdges.
  2. Lee su `CenterOfMass`.
  3. Dibuja una CRUZ cosmetic en ese centro (+ con brazos de 1.4 · radio).
  4. Dibuja una segunda cruz, esta vez ROJA con Format, en `(30, -30)`
     (la posición teórica del agujero) — sirve para distinguir
     visualmente "centro medido empíricamente" vs "centro teórico".

Si las dos cruces caen una sobre la otra Y sobre el círculo del agujero:
  → `CenterOfMass` devuelve view-local correcto Y-up.
  → Tenemos pipeline completo. Phase A reactivable inmediatamente.

Si la cruz EMPÍRICA está desplazada respecto al círculo:
  → `CenterOfMass` está en otro frame; investigar qué transformación
    aplicar.

Si la cruz TEÓRICA está bien pero la EMPÍRICA mal:
  → Igual, problema de frame de CenterOfMass.

Si ambas mal:
  → Algo más raro, hay que investigar mucho más.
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
print(" TEST COSMETIC EDGE API — FASE 3 (cruz sobre agujero real)")
print("=" * 70)

doc = FreeCAD.newDocument("TestCosmEdge3")

box = doc.addObject("Part::Box", "Stock")
box.Length, box.Width, box.Height = 100, 20, 100
box.Placement = FreeCAD.Placement(
    FreeCAD.Vector(-50, -10, -50), FreeCAD.Rotation())

# Agujero a (+30, -30) en view-local → world (X=+30, Z=-30), eje Y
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

print(f"  HLR ok, edges visibles: {len(view.getVisibleEdges())}")

# ── 1) Listar TODAS las edges visibles con su tipo y bbox ───────────────────

print("\n" + "─" * 70)
print(" Edges visibles del view (con curve type y CenterOfMass)")
print("─" * 70)

for i, edge in enumerate(view.getVisibleEdges(), start=1):
    try:
        curve = None
        try:
            curve = edge.Curve
        except Exception as e:
            curve_name = f"<{type(e).__name__}>"
        else:
            curve_name = type(curve).__name__
        closed = edge.Closed
        length = edge.Length
        com = None
        try:
            com = edge.CenterOfMass
        except Exception:
            pass
        com_str = f"({com.x:.2f},{com.y:.2f},{com.z:.2f})" if com else "N/A"
        bb = edge.BoundBox
        print(f"  [{i}] curve={curve_name} closed={closed} L={length:.2f}")
        print(f"       CenterOfMass={com_str} "
              f"bb=(X:{bb.XMin:.1f}..{bb.XMax:.1f}, "
              f"Y:{bb.YMin:.1f}..{bb.YMax:.1f}, "
              f"Z:{bb.ZMin:.1f}..{bb.ZMax:.1f})")
    except Exception as e:
        print(f"  [{i}] error general: {e}")

# ── 2) Encontrar el círculo del agujero y leer su CenterOfMass ──────────────

print("\n" + "─" * 70)
print(" Buscar el círculo cerrado del agujero (radio esperado ≈ 10.0 mm)")
print("─" * 70)

EXPECTED_R = 10.0
TOL = 0.5
circle_edge = None
for i, edge in enumerate(view.getVisibleEdges(), start=1):
    try:
        if not edge.Closed or edge.Length <= 0:
            continue
        r = edge.Length / (2 * math.pi)
        if abs(r - EXPECTED_R) <= TOL:
            circle_edge = edge
            print(f"  Match: edge [{i}] L={edge.Length:.2f} r={r:.2f}")
            print(f"         CenterOfMass={tuple(edge.CenterOfMass)}")
            break
    except Exception:
        pass

if circle_edge is None:
    print("  No se encontró ningún círculo cerrado con r≈10. Aborto.")
else:
    com = circle_edge.CenterOfMass
    print(f"  Centro empírico (view-local): "
          f"({com.x:.2f}, {com.y:.2f}, {com.z:.2f})")

    # ── 3) Cruz cosmetic EMPÍRICA (basada en CenterOfMass) ──────────────
    print("\n" + "─" * 70)
    print(" Cruz EMPÍRICA en CenterOfMass (style=continuous)")
    print("─" * 70)
    r_arm = EXPECTED_R * 1.4
    h1 = view.makeCosmeticLine(
        FreeCAD.Vector(com.x - r_arm, com.y, 0),
        FreeCAD.Vector(com.x + r_arm, com.y, 0))
    v1 = view.makeCosmeticLine(
        FreeCAD.Vector(com.x, com.y - r_arm, 0),
        FreeCAD.Vector(com.x, com.y + r_arm, 0))
    print(f"  Horizontal tag: {h1}")
    print(f"  Vertical   tag: {v1}")

    # Estilizamos a CONTINUO (style=1) por defecto sería discontinuo (style=2)
    for tag in (h1, v1):
        ce = view.getCosmeticEdge(tag)
        if ce is not None:
            fmt = dict(ce.Format)
            fmt["style"] = 1   # 1=continuous, 2=dashed, 3=dotted
            fmt["weight"] = 0.35
            ce.Format = fmt
            print(f"    Format aplicado a {tag[:8]}: {ce.Format}")

    # ── 4) Cruz TEÓRICA en (30, -30) — posición esperada del agujero ──
    print("\n" + "─" * 70)
    print(" Cruz TEÓRICA en (30, -30) (style=dashed para distinguirla)")
    print("─" * 70)
    THX, THY = 30.0, -30.0
    h2 = view.makeCosmeticLine(
        FreeCAD.Vector(THX - r_arm, THY, 0),
        FreeCAD.Vector(THX + r_arm, THY, 0))
    v2 = view.makeCosmeticLine(
        FreeCAD.Vector(THX, THY - r_arm, 0),
        FreeCAD.Vector(THX, THY + r_arm, 0))
    print(f"  Horizontal tag: {h2}")
    print(f"  Vertical   tag: {v2}")

    for tag in (h2, v2):
        ce = view.getCosmeticEdge(tag)
        if ce is not None:
            fmt = dict(ce.Format)
            fmt["style"] = 2   # dashed
            fmt["weight"] = 0.35
            # roja para destacar
            fmt["color"] = (1.0, 0.0, 0.0, 1.0)
            ce.Format = fmt
            print(f"    Format aplicado a {tag[:8]}: {ce.Format}")

doc.recompute()
_process_events()

print("\n" + "=" * 70)
print(" CIERRE — abre la Page y dime:")
print("=" * 70)
print("""
  Habrá DOS cruces sobre el view Front:
    - Cruz NEGRA CONTINUA  → en `CenterOfMass` (empírico)
    - Cruz ROJA DISCONTINUA → en (30, -30) (teórico)

  Tres escenarios posibles:

  (A) Ambas se SOLAPAN sobre el círculo del agujero
      → `CenterOfMass` devuelve view-local correcto Y-up.
      → Pipeline completo, Phase A reactivable hoy.

  (B) La ROJA cae sobre el círculo pero la NEGRA está desplazada
      → `CenterOfMass` está en otro frame. Investigar transformación
        (probablemente world coords sin proyección, o Y invertido).

  (C) La ROJA NO cae sobre el círculo
      → Mi entendimiento del proyección view-local todavía está mal.
        Volvemos a basics.

  Pega screenshot + dime visualmente cuál escenario.
""")
print("=" * 70)
