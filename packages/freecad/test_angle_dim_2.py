"""Macro de diagnóstico FASE 2 — Angle3Pt con cosmetic vertex.

Construye la pata REAL del Stool_A vía pipeline (geometría limpia) y
prueba `DrawViewDimension Type="Angle3Pt"` con tres vértices, uno de
ellos cosmético, para medir 5° (el ángulo del JSON).

Hallazgos previos (test_angle_dim.py):
  - References2D NO acepta cosmetic edges. Sea cual sea el naming.
  - Type="Angle" con 2 visible edges mediría 85°/95°, no los 5° del JSON.

Estrategia Angle3Pt:
  Vértices A, B, C, ángulo medido en B entre BA y BC.
  - B = vértice inferior-derecho del paralelogramo (donde el tilted edge
        toca la bottom horizontal).
  - A = cosmetic vertex situado verticalmente ARRIBA de B → BA vertical.
  - C = vértice superior-derecho (otro endpoint del tilted edge).
  - BC = el tilted edge.
  → Angle ABC = ángulo entre vertical y el tilted = 5° (lo del JSON).

Si References2D acepta cosmetic vertices (con algún naming), Plan B
funciona. Si no, hay que renunciar a la cota nativa con arco.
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

from freecad_generator.generators.box_generator import generate_box
from freecad_generator.generators.feature_generator import apply_features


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


# ── Construir la pata via pipeline real ─────────────────────────────────────

print("=" * 72)
print(" TEST ANGLE DIM API — FASE 2 (Angle3Pt con cosmetic vertex)")
print("=" * 72)

doc = FreeCAD.newDocument("TestAngleDim2")

# Replicamos la `pata` del Stool_A v11:
PIECE = {
    "piece_id": "pata",
    "name": "Pata",
    "shape": "box",
    "dimensions": {"length": 230, "height": 40, "width": 40},
    "features": [
        {"type": "angle_cut", "face": "right",
         "tilts": [{"axis": "height", "angle": 5, "high_side": "min"}]},
        {"type": "angle_cut", "face": "left",
         "tilts": [{"axis": "height", "angle": 5, "high_side": "max"}]},
    ],
    "material": "roble_macizo",
    "quantity": 4,
}

obj = generate_box(doc, PIECE)
obj.Shape = apply_features(obj.Shape, PIECE["features"])
doc.recompute()
print(f"  Pieza creada: {obj.Label}, Shape OK = {not obj.Shape.isNull()}")

# ── Page + Front view ───────────────────────────────────────────────────────

page = doc.addObject("TechDraw::DrawPage", "Page")
template = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
template.Template = os.path.join(
    r"C:\Users\Oscar\Desktop\OpenWood",
    "freecad_generator", "drawings", "templates",
    "A4_Landscape_ISO5457_minimal.svg",
)
page.Template = template

view = doc.addObject("TechDraw::DrawViewPart", "FrontView")
view.Source = [obj]
view.Direction  = FreeCAD.Vector(0, -1, 0)
view.XDirection = FreeCAD.Vector(1, 0, 0)
view.Scale = 0.5
view.X, view.Y = 148.5, 105.0
page.addView(view)
doc.recompute()
_wait_for_view(view)

print(f"  HLR ok. Visible edges: {len(view.getVisibleEdges())}, "
      f"visible vertexes: {len(view.getVisibleVertexes())}")

# ── Identificar la tilted edge derecha y sus dos endpoints ──────────────────

print("\n" + "─" * 72)
print(" Aristas visibles (paralelogramo limpio: 4 esperadas)")
print("─" * 72)

tilted_edges = []
for i, edge in enumerate(view.getVisibleEdges()):
    try:
        if edge.Closed:
            continue
        verts = edge.Vertexes
        if len(verts) < 2:
            continue
        p1, p2 = verts[0].Point, verts[-1].Point
        dx, dy = p2.x - p1.x, p2.y - p1.y
        if abs(dx) < 0.001:
            kind = "vertical"
        elif abs(dy) < 0.001:
            kind = "horizontal"
        else:
            kind = f"tilted ({math.degrees(math.atan2(dy, dx)):.2f}°)"
            mid_x = (p1.x + p2.x) / 2
            tilted_edges.append((i, edge, mid_x, p1, p2))
        print(f"  [{i}] L={edge.Length:6.2f}  "
              f"p1=({p1.x:7.2f},{p1.y:7.2f})  p2=({p2.x:7.2f},{p2.y:7.2f})  {kind}")
    except Exception as e:
        print(f"  [{i}] error: {e}")

if not tilted_edges:
    print("\n  No hay tilted edges. Aborto.")
else:
    tilted_edges.sort(key=lambda t: -t[2])  # derecha = mid_x mayor
    right_idx_0based, right_edge, _, p1_t, p2_t = tilted_edges[0]
    print(f"\n  Right tilted: Edge{right_idx_0based}, "
          f"p1=({p1_t.x:.2f},{p1_t.y:.2f}) p2=({p2_t.x:.2f},{p2_t.y:.2f})")

    # Endpoint inferior (B) y superior (C)
    if p1_t.y < p2_t.y:
        B_pt, C_pt = p1_t, p2_t
    else:
        B_pt, C_pt = p2_t, p1_t
    print(f"  B (inferior, apex): ({B_pt.x:.2f}, {B_pt.y:.2f})")
    print(f"  C (superior):       ({C_pt.x:.2f}, {C_pt.y:.2f})")

    # ── Identificar B y C en getVisibleVertexes (0-based) ──────────────────
    print("\n" + "─" * 72)
    print(" Vértices visibles + mapeo a B y C por coord")
    print("─" * 72)
    B_idx_0based = None
    C_idx_0based = None
    for i, p in enumerate(view.getVisibleVertexes()):
        # getVisibleVertexes devuelve Vector directamente, no Vertex con .Point
        marker = ""
        if abs(p.x - B_pt.x) < 0.01 and abs(p.y - B_pt.y) < 0.01:
            B_idx_0based = i
            marker = "  ← B (apex)"
        elif abs(p.x - C_pt.x) < 0.01 and abs(p.y - C_pt.y) < 0.01:
            C_idx_0based = i
            marker = "  ← C"
        print(f"  [{i}] ({p.x:7.2f}, {p.y:7.2f}){marker}")

    if B_idx_0based is None or C_idx_0based is None:
        print(f"\n  No se mapeó B (idx={B_idx_0based}) o "
              f"C (idx={C_idx_0based}). Aborto.")
    else:
        # ── Añadir cosmetic vertex A: vertical sobre B, distancia = L tilted ─
        # World coords (cosmetic toma world, igual que el hole).
        print("\n" + "─" * 72)
        print(" Añadir cosmetic vertex A (verticalmente sobre B)")
        print("─" * 72)
        inv_scale = 1.0 / float(view.Scale)
        A_world = FreeCAD.Vector(
            B_pt.x * inv_scale,
            (B_pt.y + right_edge.Length) * inv_scale,
            0,
        )
        tag_A = view.makeCosmeticVertex(A_world)
        doc.recompute()
        _process_events()
        cosm_v_count = len(view.CosmeticVertexes)
        vis_v_count = len(view.getVisibleVertexes())
        print(f"  Tag A: {tag_A!r}")
        print(f"  CosmeticVertexes count: {cosm_v_count}, "
              f"VisibleVertexes count: {vis_v_count}")

        # ── Probar nombres para A en References2D del Type=Angle3Pt ─────────
        print("\n" + "─" * 72)
        print(" Crear DrawViewDimension Type=Angle3Pt con varios naming de A")
        print(" Orden References: [A, B, C] (B es el apex del ángulo)")
        print("─" * 72)

        A_naming_candidates = [
            # Continuación del numbering tras visible vertexes (0-based)
            f"Vertex{vis_v_count}",
            f"Vertex{vis_v_count - 1}",
            f"Vertex{vis_v_count + 1}",
            # Prefijo distinto
            f"CosmeticVertex0",
            f"CosmeticVertex{cosm_v_count - 1}",
            # Tag UUID
            tag_A,
        ]

        for j, A_name in enumerate(A_naming_candidates):
            try:
                dim = doc.addObject("TechDraw::DrawViewDimension",
                                    f"DimAng3_{j}")
                dim.Type = "Angle3Pt"
                dim.References2D = [
                    (view, A_name),
                    (view, f"Vertex{B_idx_0based}"),
                    (view, f"Vertex{C_idx_0based}"),
                ]
                doc.recompute()
                _process_events()
                try:
                    rv = float(dim.getRawValue())
                    txt = dim.getText()
                    print(f"  A={A_name!r:35s} → raw={rv:7.3f}  text={txt!r}")
                except Exception as e:
                    print(f"  A={A_name!r:35s} → error reading: "
                          f"{type(e).__name__}: {e}")
            except Exception as e:
                print(f"  A={A_name!r:35s} → error creating: "
                      f"{type(e).__name__}: {e}")

        # ── Backup: Type=Angle con dos visible edges (top horizontal + tilted) ─
        print("\n" + "─" * 72)
        print(" Backup: Type=Angle con visible edges (no cosmetic)")
        print("─" * 72)
        # Encontrar una horizontal edge (top o bottom)
        for i, edge in enumerate(view.getVisibleEdges()):
            try:
                if edge.Closed: continue
                verts = edge.Vertexes
                if len(verts) < 2: continue
                p1, p2 = verts[0].Point, verts[-1].Point
                if abs(p2.y - p1.y) < 0.001:  # horizontal
                    horiz_idx = i
                    print(f"  Horizontal Edge{i}: "
                          f"p1=({p1.x:.2f},{p1.y:.2f}) p2=({p2.x:.2f},{p2.y:.2f})")
                    try:
                        dim_back = doc.addObject("TechDraw::DrawViewDimension",
                                                 f"DimAngBackup_{i}")
                        dim_back.Type = "Angle"
                        dim_back.References2D = [
                            (view, f"Edge{right_idx_0based}"),
                            (view, f"Edge{i}"),
                        ]
                        doc.recompute()
                        _process_events()
                        rv = float(dim_back.getRawValue())
                        txt = dim_back.getText()
                        print(f"    raw={rv:.3f}  text={txt!r}")
                    except Exception as e:
                        print(f"    error: {type(e).__name__}: {e}")
            except Exception:
                pass

doc.recompute()
_process_events()

print("\n" + "=" * 72)
print(" CIERRE — abre la Page y dime:")
print(" - ¿Hay alguna DimAng3_* que dé raw ≈ 5°?")
print(" - ¿Aparece visualmente algún arco?")
print(" - Los DimAngBackup_* deberían dar 85° o 95° (supplementary del cut)")
print("=" * 72)
