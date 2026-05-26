import time
import TechDraw

try:
    from PySide2 import QtWidgets
except ImportError:
    from PySide6 import QtWidgets

# Separación entre la geometría de la vista y la cota (mm en la hoja)
MARGIN = 15.0


def _process_events():
    app = QtWidgets.QApplication.instance()
    if app:
        app.processEvents()


def _wait_for_view(view, timeout=10.0):
    """TechDraw calcula la geometría proyectada de forma asíncrona (HLR).
    Espera a que las aristas visibles de la vista estén disponibles."""
    start = time.time()
    while time.time() - start < timeout:
        try:
            edges = view.getVisibleEdges()
            if edges:
                return edges
        except Exception:
            pass
        _process_events()
        time.sleep(0.05)
    try:
        return view.getVisibleEdges()
    except Exception:
        return []


def _view_bbox(edges):
    """Extensión 2D (xmin, xmax, ymin, ymax) de la geometría proyectada de la vista."""
    xs, ys = [], []
    for e in edges:
        for v in e.Vertexes:
            xs.append(v.Point.x)
            ys.append(v.Point.y)
    if not xs:
        return 0.0, 0.0, 0.0, 0.0
    return min(xs), max(xs), min(ys), max(ys)


def _proj_item(proj, proj_type):
    """Devuelve el DrawProjGroupItem de un tipo de proyección ('Top', 'Right'...)."""
    for v in getattr(proj, "Views", []):
        if getattr(v, "Type", None) == proj_type:
            return v
    return None


def _extent_dim(doc, page, view, direction, x, y, format_spec=None):
    """Crea una cota de la extensión TOTAL de la vista.
    direction: 0 = horizontal, 1 = vertical. No elige aristas — mide el bounding box.
    format_spec: si se pasa, sobrescribe el FormatSpec de la cota (p. ej. "⌀%.0f"
    para anteponer el símbolo de diámetro). Default = formato estándar de TechDraw.
    """
    dim = TechDraw.makeExtentDim(view, [], direction)
    if dim.Name not in [v.Name for v in page.Views]:
        page.addView(dim)
    dim.X = x
    dim.Y = y
    if format_spec is not None:
        dim.FormatSpec = format_spec
    dim.touch()
    return dim


def add_dimensions(doc, page, proj, source_obj, piece):
    """Añade las cotas generales (extensión máxima) al plano, fuera de las vistas.

    box      -> largo (encima del alzado), alto (derecha del alzado),
                ancho (derecha de la planta)
    cylinder -> diámetro (encima, con símbolo ⌀) y altura (derecha) del alzado
    """
    shape_type = piece["shape"]
    dims = []

    front = proj.Anchor          # el anchor del grupo es la vista Front
    top = _proj_item(proj, "Top")

    front_edges = _wait_for_view(front)
    fxmin, fxmax, fymin, fymax = _view_bbox(front_edges)
    fcx, fcy = (fxmin + fxmax) / 2, (fymin + fymax) / 2
    print(f"  alzado: {len(front_edges)} aristas proyectadas")

    # Extensión horizontal: largo (box) o diámetro (cylinder, con símbolo ⌀)
    horiz_fmt = "⌀%.0f" if shape_type == "cylinder" else None
    if shape_type in ("box", "cylinder"):
        dims.append(_extent_dim(doc, page, front, 0, fcx, fymax + MARGIN,
                                format_spec=horiz_fmt))
        # Extensión vertical (alto): cota a la derecha del alzado
        dims.append(_extent_dim(doc, page, front, 1, fxmax + MARGIN, fcy))

    if shape_type == "box":
        if top is not None:
            top_edges = _wait_for_view(top)
            txmin, txmax, tymin, tymax = _view_bbox(top_edges)
            print(f"  planta: {len(top_edges)} aristas proyectadas")
            # ancho: extensión vertical de la planta, cota a su derecha
            dims.append(_extent_dim(doc, page, top, 1, txmax + MARGIN, (tymin + tymax) / 2))
        else:
            print("  dimensions: no se encontró la vista Top, se omite el ancho")

    doc.recompute()
    _process_events()
    print(f"  cotas añadidas: {len(dims)}")
    return dims
