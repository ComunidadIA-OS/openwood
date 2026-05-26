"""Macro de diagnóstico — API de TechDraw.CosmeticEdge en FreeCAD 1.1.

Objetivo: descubrir cómo construir/leer/modificar CosmeticEdges con coords
ABSOLUTAS en el view, para poder dibujar la cruz centerline de un agujero
descentrado en su posición correcta.

Última sesión (CLAUDE.md, 2026-05-22) descubrimos que
`view.makeCosmeticLine(p1, p2)` ignora la posición absoluta de los puntos y
centra cada edge en el origin del view. Este macro prueba si:
  A) los atributos del CosmeticEdge ya creado se pueden LEER (descubrir
     nombres reales — `PstStart`, `Start`, `Geometry`, …)
  B) los atributos se pueden ESCRIBIR para reubicar la edge
  C) `TechDraw.CosmeticEdge(...)` es instanciable directamente y se puede
     inyectar vía `view.CosmeticEdges = [...]`

Setup: pieza de prueba 100×100×20 con agujero pasante Ø20 a (30, -30)
respecto al centro de la cara frontal. La asimetría es a propósito: si la
cruz cae en (0,0) sabemos que la API la centró en el origin del view; si
cae en (30, -30) la API respeta la posición absoluta.

Para ejecutar: copia este archivo a
  C:\\Users\\Oscar\\AppData\\Roaming\\FreeCAD\\v1-1\\Macro\\
y lánzalo desde Macro → Macros → Ejecutar.

Output: bloque grande en el Report view de FreeCAD (View → Panels →
Report view). Cópialo y compártelo en el chat.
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


def _safe(label, fn):
    """Llama `fn()` capturando excepciones; devuelve (ok, value_or_error)."""
    try:
        return True, fn()
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"


def _dump_attrs(obj, label):
    print(f"\n  --- {label}: dir() filtrado (público) ---")
    try:
        names = [n for n in dir(obj) if not n.startswith("_")]
        for n in names:
            print(f"      {n}")
    except Exception as e:
        print(f"      <error en dir(): {e}>")

    print(f"\n  --- {label}: valores de atributos candidatos ---")
    # Lista de atributos que podrían contener los endpoints, según la
    # documentación dispersa de TechDraw y los nombres habituales en FreeCAD.
    candidates = [
        "Start", "End",
        "PstStart", "PstEnd",
        "Pos1", "Pos2",
        "Point1", "Point2",
        "P1", "P2",
        "Geometry",
        "Format",
        "Tag", "TagAsString", "getTag",
        "GeometryType",
        "permaStart", "permaEnd",
        "m_start", "m_end",
    ]
    for c in candidates:
        if hasattr(obj, c):
            ok, val = _safe(c, lambda c=c: getattr(obj, c))
            if ok and callable(val):
                ok2, val2 = _safe(f"{c}()", val)
                print(f"      {c}() -> {val2!r}" if ok2
                      else f"      {c}() ERROR: {val2}")
            else:
                print(f"      {c} = {val!r}" if ok
                      else f"      {c} ERROR: {val}")


# ── 1) Construir la pieza de prueba ──────────────────────────────────────────

print("=" * 70)
print(" TEST COSMETIC EDGE API — TechDraw 1.1")
print("=" * 70)

doc = FreeCAD.newDocument("TestCosmEdge")

# Box 100×100×20 centrado en origen (x: -50..50, y: -10..10, z: -50..50).
# Nota: convención de OpenWood: length=X, width=Y, height=Z. La cara FRONT
# es la cara -Y (mirando hacia +Y al observador). Front view en TechDraw
# (Direction=(0,-1,0)) proyecta esa cara al plano del papel con X horiz, Z
# vert.
box = doc.addObject("Part::Box", "Stock")
box.Length = 100
box.Width  = 20
box.Height = 100
box.Placement = FreeCAD.Placement(
    FreeCAD.Vector(-50, -10, -50),
    FreeCAD.Rotation(),
)

# Agujero pasante Ø20 a (30, -30) en el frame del view Front.
# Para que aparezca en el upper-right del Front view: X=+30 (derecha),
# Z=-30 (abajo, porque Y-down de view-local ≡ Z-up del mundo invertido).
# Concretamente: el centro del agujero en world coords está en (30, 0, -30)
# y el cilindro va en Y (eje del agujero).
hole = doc.addObject("Part::Cylinder", "Hole")
hole.Radius = 10
hole.Height = 40                 # generoso para atravesar la chapa
hole.Placement = FreeCAD.Placement(
    FreeCAD.Vector(30, -20, -30),
    FreeCAD.Rotation(FreeCAD.Vector(1, 0, 0), -90),  # eje X → Y
)

cut = doc.addObject("Part::Cut", "Piece")
cut.Base = box
cut.Tool = hole
doc.recompute()
print(f"  Pieza creada: {cut.Label}, Shape OK = "
      f"{not cut.Shape.isNull()}")

# ── 2) Página + DrawViewPart Front ───────────────────────────────────────────

page = doc.addObject("TechDraw::DrawPage", "Page")
template = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
# Usamos la plantilla local del proyecto (la misma que el pipeline real),
# porque la default de FreeCAD 1.1 no siempre está donde uno espera.
template.Template = os.path.join(
    r"C:\Users\Oscar\Desktop\OpenWood",
    "freecad_generator", "drawings", "templates",
    "A4_Landscape_ISO5457_minimal.svg",
)
page.Template = template

view = doc.addObject("TechDraw::DrawViewPart", "FrontView")
view.Source = [cut]
view.Direction = FreeCAD.Vector(0, -1, 0)   # Front
view.XDirection = FreeCAD.Vector(1, 0, 0)
view.Scale = 1.0
view.X = 148.5
view.Y = 105.0      # centro de página A4 landscape
page.addView(view)
doc.recompute()

print("\n  Esperando HLR de la vista Front…")
ok = _wait_for_view(view)
print(f"  HLR completado: {ok}, edges visibles: "
      f"{len(view.getVisibleEdges())}")

# ── 3) Línea-ancla diagnóstica: (50,0) → (60,0) ──────────────────────────────
# Si la API respeta la posición absoluta, esta línea aparecerá a la
# DERECHA del centro del view. Si no, aparecerá pegada al origin del view.

print("\n" + "─" * 70)
print(" TEST A: view.makeCosmeticLine(p1, p2) con p1=(50,0), p2=(60,0)")
print("─" * 70)

p1 = FreeCAD.Vector(50, 0, 0)
p2 = FreeCAD.Vector(60, 0, 0)
ok, tag_a = _safe("makeCosmeticLine", lambda: view.makeCosmeticLine(p1, p2))
print(f"  Tag devuelto: {tag_a!r}")
doc.recompute()
print(f"  view.CosmeticEdges count tras make: {len(view.CosmeticEdges)}")

if len(view.CosmeticEdges) > 0:
    ce = view.CosmeticEdges[-1]
    print(f"  type(ce) = {type(ce).__name__}")
    print(f"  module  = {type(ce).__module__}")
    _dump_attrs(ce, "CosmeticEdge from makeCosmeticLine")

# ── 4) Probar constructores directos de TechDraw.CosmeticEdge ────────────────

print("\n" + "─" * 70)
print(" TEST B: ¿es TechDraw.CosmeticEdge instanciable directamente?")
print("─" * 70)

ce_class = getattr(TechDraw, "CosmeticEdge", None)
print(f"  TechDraw.CosmeticEdge = {ce_class!r}")

if ce_class is not None:
    # Variantes posibles del constructor (no hay docs claros, probamos a ciegas)
    attempts = [
        ("CosmeticEdge()", lambda: ce_class()),
        ("CosmeticEdge(p1, p2)",
            lambda: ce_class(FreeCAD.Vector(20, 0, 0),
                             FreeCAD.Vector(30, 0, 0))),
        ("CosmeticEdge(Part.LineSegment(p1, p2))",
            lambda: ce_class(Part.LineSegment(
                FreeCAD.Vector(20, 0, 0),
                FreeCAD.Vector(30, 0, 0)))),
    ]
    for desc, fn in attempts:
        ok, val = _safe(desc, fn)
        print(f"  {desc}: ok={ok}, val={val!r}")

# ── 5) ¿Se puede mutar un endpoint y que se respete? ─────────────────────────
# Si descubrimos los nombres reales de atributos en el dump anterior, ahora
# probamos a sobreescribirlos para reposicionar la línea-ancla.

print("\n" + "─" * 70)
print(" TEST C: mutar atributos del CosmeticEdge existente")
print("─" * 70)

if len(view.CosmeticEdges) > 0:
    ce = view.CosmeticEdges[-1]
    # Probamos cada nombre posible. Solo el que tenga éxito (sin excepción y
    # con un re-render que mueva visualmente la línea) será el bueno.
    test_p1 = FreeCAD.Vector(20, 20, 0)
    test_p2 = FreeCAD.Vector(40, 20, 0)
    for start_name, end_name in [
        ("Start", "End"),
        ("PstStart", "PstEnd"),
        ("Pos1", "Pos2"),
        ("Point1", "Point2"),
        ("P1", "P2"),
    ]:
        ok_s, _ = _safe(f"setattr {start_name}",
                        lambda: setattr(ce, start_name, test_p1))
        ok_e, _ = _safe(f"setattr {end_name}",
                        lambda: setattr(ce, end_name, test_p2))
        if ok_s and ok_e:
            print(f"  setattr {start_name}/{end_name}: OK (sin excepción)")
        else:
            print(f"  setattr {start_name}/{end_name}: falla")

# ── 6) ¿Se puede asignar `view.CosmeticEdges = [new_edge]`? ──────────────────

print("\n" + "─" * 70)
print(" TEST D: asignar `view.CosmeticEdges = [<edge>]`")
print("─" * 70)

if ce_class is not None:
    ok, val = _safe(
        "CosmeticEdge(LineSegment)",
        lambda: ce_class(Part.LineSegment(
            FreeCAD.Vector(-40, -40, 0), FreeCAD.Vector(-20, -40, 0))),
    )
    if ok:
        ok2, val2 = _safe(
            "view.CosmeticEdges = [new]",
            lambda: setattr(view, "CosmeticEdges", [val]),
        )
        print(f"  Asignación: ok={ok2}, val={val2!r}")
        doc.recompute()
        print(f"  count post-asignación: {len(view.CosmeticEdges)}")
    else:
        print(f"  No se pudo construir CosmeticEdge para asignar: {val}")

# ── Cierre ───────────────────────────────────────────────────────────────────

doc.recompute()
_process_events()

print("\n" + "=" * 70)
print(" Diagnóstico terminado.")
print(" → Haz doble click en la Page del árbol para ver el plano y dime")
print("   visualmente DÓNDE aparece la línea-ancla y cualquier línea de")
print("   los TESTs C/D (centro del view = se ignoró la posición; a la")
print("   derecha = se respetó).")
print(" → Copia este bloque completo del Report view al chat.")
print("=" * 70)
