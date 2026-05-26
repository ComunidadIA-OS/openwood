"""Macro de diagnóstico FASE 2 — confirmar API de CosmeticEdge y descubrir
si existe un makeCosmeticCircle.

Hallazgos previos (test_cosmetic_edge_api.py):
  - TechDraw.CosmeticEdge NO es instanciable directamente.
  - CosmeticEdge tiene atributos públicos: Start, End, Center, Radius,
    Format, Tag. Start/End son `Vector`. Center/Radius sugieren que
    CosmeticEdge soporta también círculos.
  - setattr(ce, "Start", vec) NO lanza excepción.
  - VISUALMENTE: una línea (50,0)→(60,0) o (20,20)→(40,20) tras mutación
    apareció en el cuadrante UPPER-RIGHT del view — NO en el origin. Eso
    contradice nuestra conclusión previa de que makeCosmeticLine ignoraba
    la posición absoluta. Hay que pinpointear la convención.

Este macro:
  1. Lista métodos `make*` y atributos `Cosmetic*` de la API del view.
  2. Crea CINCO cosmetic lines en posiciones muy distintas y lee Start/End
     después de cada `recompute()` para confirmar qué se almacena.
  3. Muta una con setattr y verifica que el cambio persista visualmente.
  4. Si existe `makeCosmeticCircle`, lo prueba con center=(30, 30) r=10.

La pieza es la misma: caja 100×100×20 con agujero pasante Ø20 a (+30, -30)
respecto al centro de la cara Front. El círculo del agujero aparecerá en
el view como referencia visual de "dónde está la posición (30, ±30)".
"""
import sys, os, time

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


# ── 1) Pieza + página ────────────────────────────────────────────────────────

print("=" * 70)
print(" TEST COSMETIC EDGE API — FASE 2")
print("=" * 70)

doc = FreeCAD.newDocument("TestCosmEdge2")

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

print(f"  Pieza + view listos. Edges visibles: "
      f"{len(view.getVisibleEdges())}")
print(f"  view.X={view.X} view.Y={view.Y} view.Scale={view.Scale}")

# ── 2) Inspección de la API del view ─────────────────────────────────────────

print("\n" + "─" * 70)
print(" Métodos make*/Cosmetic* disponibles en el view")
print("─" * 70)
make_methods = [m for m in dir(view) if m.startswith("make")]
print(f"  make*  ({len(make_methods)}):")
for m in make_methods:
    print(f"      {m}")
cosm_attrs = [m for m in dir(view) if "osmetic" in m.lower()]
print(f"  *Cosmetic*  ({len(cosm_attrs)}):")
for m in cosm_attrs:
    print(f"      {m}")

# ── 3) Cinco cosmetic lines en posiciones distintas ─────────────────────────

print("\n" + "─" * 70)
print(" Crear 5 cosmetic lines y leer Start/End tras recompute")
print("─" * 70)

lines = [
    ("L1-origin   (10mm horiz at center)",
        FreeCAD.Vector(  0,   0, 0), FreeCAD.Vector( 10,   0, 0)),
    ("L2-right-up (around hole if Y-up=down)",
        FreeCAD.Vector( 25,  25, 0), FreeCAD.Vector( 35,  25, 0)),
    ("L3-right-dn (around hole if Y-down)",
        FreeCAD.Vector( 25, -25, 0), FreeCAD.Vector( 35, -25, 0)),
    ("L4-far-NE   (clear upper-right corner)",
        FreeCAD.Vector( 40,  40, 0), FreeCAD.Vector( 45,  40, 0)),
    ("L5-far-SW   (clear lower-left corner)",
        FreeCAD.Vector(-40, -40, 0), FreeCAD.Vector(-45, -40, 0)),
]

tags = []
for desc, p1, p2 in lines:
    tag = view.makeCosmeticLine(p1, p2)
    tags.append(tag)
    print(f"  {desc}\n    sent p1={tuple(p1)} p2={tuple(p2)} → tag={tag}")

doc.recompute()
_process_events()

print("\n  Read-back tras recompute:")
for i, ((desc, p1_in, p2_in), tag) in enumerate(zip(lines, tags)):
    ce = view.CosmeticEdges[i]
    print(f"  [{i}] {desc}")
    print(f"      Tag  : {ce.Tag}")
    print(f"      Start: {tuple(ce.Start)}  (sent {tuple(p1_in)})")
    print(f"      End  : {tuple(ce.End)}    (sent {tuple(p2_in)})")
    print(f"      Center={tuple(ce.Center) if hasattr(ce, 'Center') else 'N/A'}")
    print(f"      Radius={ce.Radius if hasattr(ce, 'Radius') else 'N/A'}")

# ── 4) Mutación: cambiar L1 a (50, 50) → (60, 50) ────────────────────────────

print("\n" + "─" * 70)
print(" Mutar L1 (era horizontal en (0,0)) a (50, 50)→(60, 50)")
print("─" * 70)

ce1 = view.CosmeticEdges[0]
print(f"  ANTES: Start={tuple(ce1.Start)} End={tuple(ce1.End)}")
ce1.Start = FreeCAD.Vector(50, 50, 0)
ce1.End   = FreeCAD.Vector(60, 50, 0)
print(f"  DESPUÉS de setattr (sin recompute): "
      f"Start={tuple(ce1.Start)} End={tuple(ce1.End)}")

doc.recompute()
_process_events()
ce1_b = view.CosmeticEdges[0]
print(f"  DESPUÉS de recompute: "
      f"Start={tuple(ce1_b.Start)} End={tuple(ce1_b.End)}")

# ── 5) ¿Existe makeCosmeticCircle? Lo intentamos. ────────────────────────────

print("\n" + "─" * 70)
print(" ¿makeCosmeticCircle existe?")
print("─" * 70)

if hasattr(view, "makeCosmeticCircle"):
    print("  view.makeCosmeticCircle EXISTE — probando con center=(30,30) r=10")
    try:
        ct = view.makeCosmeticCircle(FreeCAD.Vector(30, 30, 0), 10)
        print(f"    OK, tag = {ct!r}")
    except Exception as e:
        print(f"    FALLA: {type(e).__name__}: {e}")
        # Probar variantes de firma
        for args, desc in [
            ((FreeCAD.Vector(30, 30, 0), 10.0), "(Vector, float)"),
            ((30, 30, 10), "(x, y, r)"),
            ((FreeCAD.Vector(30, 30, 0),), "(Vector,)"),
        ]:
            try:
                ct = view.makeCosmeticCircle(*args)
                print(f"    {desc} → tag={ct!r} ✓")
                break
            except Exception as e2:
                print(f"    {desc} → {type(e2).__name__}: {e2}")
else:
    print("  view.makeCosmeticCircle NO existe en este view")
    # Buscamos cualquier variante con 'Circle' en el nombre
    circle_methods = [m for m in dir(view) if "circle" in m.lower()]
    print(f"  Métodos con 'circle' en el nombre: {circle_methods}")

doc.recompute()
_process_events()

# ── 6) Resumen y guía visual ─────────────────────────────────────────────────

print("\n" + "=" * 70)
print(" CIERRE — abre la Page con doble click y dime visualmente:")
print("=" * 70)
print("""
  En el view Front (cuadrado con un círculo en alguna esquina/cuadrante):

  L1 (origen) — TRAS mutación debería estar en upper-right hacia fuera.
       Si está donde el círculo del agujero o cerca, Y-up.
       Si está espejado vertical (lower-right), Y-down.

  L2 (+25, +25)  → upper-right o lower-right según Y-up/Y-down.
  L3 (+25, -25)  → opuesto a L2.
  L4 (+40, +40)  → esquina (lejos del centro) — confirma convención.
  L5 (-40, -40)  → esquina opuesta — confirma convención.

  CRÍTICO: ¿el CÍRCULO del agujero (el agujero proyectado) está en el
  mismo cuadrante que L2 (+,+) o que L3 (+,-)?
    - Si coincide con L2 → view-local Y-UP (hole en Z<0 mundo → Y>0 view).
      ¡Espera, eso es raro; revisamos.
    - Si coincide con L3 → view-local Y-DOWN (hole en Z<0 mundo → Y<0 view
      no, espera). Mejor pinta los logs y pega screenshot.

  Si makeCosmeticCircle existe: deberías ver un círculo discontinuo en
  (+30, +30) view-local — compara con el círculo del agujero a (+30, ±30).
""")
print("=" * 70)
