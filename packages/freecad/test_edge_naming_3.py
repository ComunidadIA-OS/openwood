"""Macro de diagnóstico FASE 3 — confirmar el N correcto en References2D
y leer la medición vía `getRawValue()`/`getText()`.

Hallazgos previos:
  - `getEdgeByIndex` es 0-based. El círculo Ø20 está en N=4 (igual que
    índice 5 en `getVisibleEdges()` 1-based).
  - `dim.MeasuredValue` NO existe como propiedad. Las dims tienen
    `getRawValue()` (devuelve la medida numérica) y `getText()` (devuelve
    el string formateado).
  - El default `FormatSpec='⌀%.2w'` ya es correcto para diámetro.

Este macro crea DOS dims, llama a getRawValue/getText en cada uno, y
posiciona visiblemente para ver cuál renderiza correctamente:
  - dim_5: References2D = [(view, "Edge5")]  ← 1-based (esperado correcto)
  - dim_4: References2D = [(view, "Edge4")]  ← 0-based (control)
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


def _safe(fn):
    try:
        return True, fn()
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"


# ── Pieza + view ─────────────────────────────────────────────────────────────

print("=" * 70)
print(" TEST EDGE NAMING — FASE 3 (getRawValue, getText, posicionado)")
print("=" * 70)

doc = FreeCAD.newDocument("TestEdgeName3")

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

# ── Crear dos dims candidatos ────────────────────────────────────────────────

print("\n" + "─" * 70)
print(" Crear dim_5 (Edge5, 1-based) y dim_4 (Edge4, 0-based) — Type=Diameter")
print("─" * 70)

def _make_dim(ref_name, label_suffix, pos_x, pos_y):
    """Crea un DrawViewDimension Diameter con la reference dada y lo
    posiciona visiblemente. Devuelve el dim o None si falla."""
    try:
        d = doc.addObject("TechDraw::DrawViewDimension",
                          f"DimDiam_{label_suffix}")
        d.Type = "Diameter"
        d.References2D = [(view, ref_name)]
        # Posicionar el texto en una zona libre del view (offset alto y
        # a la derecha del círculo del agujero que está en (30, -30))
        d.X = pos_x
        d.Y = pos_y
        print(f"  Creado {d.Name}: ref={ref_name}, "
              f"X={d.X}, Y={d.Y}")
        return d
    except Exception as e:
        print(f"  Error creando dim ref={ref_name}: "
              f"{type(e).__name__}: {e}")
        return None

# Posicionamos uno arriba-derecha y el otro arriba-izquierda para distinguirlos
dim5 = _make_dim("Edge5", "Edge5_1based", 40.0, 40.0)
dim4 = _make_dim("Edge4", "Edge4_0based", -40.0, 40.0)

# IMPORTANTE: page.addView para que el dim se asocie a la página
for d in (dim5, dim4):
    if d is not None:
        try:
            page.addView(d)
        except Exception as e:
            print(f"  page.addView({d.Name}) error: {e}")

doc.recompute()
_process_events()

# Pequeña espera para que TechDraw resuelva referencias asíncronas
time.sleep(0.2)
_process_events()

# ── Leer las mediciones ──────────────────────────────────────────────────────

print("\n" + "─" * 70)
print(" Llamar a getRawValue() y getText() en cada dim")
print("─" * 70)

for d in (dim5, dim4):
    if d is None:
        continue
    print(f"\n  --- {d.Name} (ref={d.References2D}) ---")
    ok_raw, raw = _safe(lambda d=d: d.getRawValue())
    print(f"    getRawValue() → {raw!r}  (ok={ok_raw})")
    ok_txt, txt = _safe(lambda d=d: d.getText())
    print(f"    getText()     → {txt!r}  (ok={ok_txt})")
    # ¿También hay FormatSpec final que TechDraw resuelva?
    print(f"    FormatSpec    = {d.FormatSpec!r}")
    print(f"    Position X,Y  = ({d.X}, {d.Y})")

# ── Diagnóstico extra: ¿qué edge específico apunta cada reference? ──────────

print("\n" + "─" * 70)
print(" Resolver las references contra getEdgeByIndex (sanity check)")
print("─" * 70)

# Edge5 (1-based) → getEdgeByIndex(?)
for ref_name in ("Edge5", "Edge4"):
    # Las references "EdgeN" usan N=1-based normalmente, pero verificamos
    # qué edge real corresponde a cada interpretación
    try:
        n = int(ref_name[4:])
        edge_1b_idx = n - 1   # si EdgeN es 1-based, el array es n-1
        edge = view.getEdgeByIndex(edge_1b_idx)
        try:
            r = edge.Length / (2 * math.pi) if edge.Closed else None
        except Exception:
            r = None
        print(f"  {ref_name}: si 1-based → getEdgeByIndex({edge_1b_idx}) "
              f"closed={edge.Closed} L={edge.Length:.2f} r={r}")
    except Exception as e:
        print(f"  {ref_name}: {type(e).__name__}: {e}")

print("\n" + "=" * 70)
print(" CIERRE — abre la Page y dime visualmente:")
print(" - ¿Aparece la cota ⌀20 en algún lado? Si sí, ¿qué dim (Edge5 vs Edge4)?")
print(" - ¿La flecha apunta al círculo del agujero (bottom-right)?")
print("=" * 70)
