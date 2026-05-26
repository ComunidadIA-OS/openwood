import os
import FreeCAD

# Directorio de este módulo — la plantilla personalizada vive junto al código
_MODULE_DIR = os.path.dirname(os.path.abspath(__file__))

# ── A4 landscape constants (mm) ──────────────────────────────────────────────
_PAGE_W = 297.0
_PAGE_H = 210.0

# Plantilla ISO5457 minimal — incluye marco y cajetín
#   Marco de dibujo:   x = 20 … 287, y = 10 … 200   (coords TechDraw, Y arriba)
#   Cajetín:           x = 107 … 287, y = 10 …  46  (esquina inferior derecha)
#
# Zonas útiles encima del cajetín (todo el ancho):
#   Ortográficas (izquierda): x = 20 … 180,  y = 50 … 198
#   Isométrica   (derecha):   x = 185 … 287, y = 50 … 198

_ORTHO_X_MIN, _ORTHO_X_MAX = 20.0,  180.0
_ORTHO_Y_MIN, _ORTHO_Y_MAX = 50.0,  198.0
_ISO_X_MIN,   _ISO_X_MAX   = 185.0, 287.0
_ISO_Y_MIN,   _ISO_Y_MAX   = 50.0,  198.0

_GAP    = 20.0   # hueco inter-vistas dentro de DrawProjGroup (default TechDraw)
_SAFETY = 8.0    # margen extra dentro de cada zona (aire visual)


def _template_path():
    """Plantilla ISO5457 minimal personalizada (A4 landscape con marco y cajetín).
    Se usa la copia local del proyecto (templates/) en lugar de la de sistema,
    para poder modificar las etiquetas del cajetín (p. ej. Language → Quantity).
    """
    return os.path.join(_MODULE_DIR, "templates", "A4_Landscape_ISO5457_minimal.svg")


def _pick_ortho_scale(bbox):
    """Escala estándar para que el grupo ortogonal (primer ángulo) quepa en la
    zona izquierda, incluyendo el hueco inter-vistas de TechDraw."""
    L, W, H = bbox.XLength, bbox.YLength, bbox.ZLength
    if L <= 0 or W <= 0 or H <= 0:
        return 1.0

    # Primer ángulo:
    #   horizontal: L (alzado) + GAP + W (perfil, a la izquierda)
    #   vertical  : H (alzado) + GAP + W (planta, debajo)
    avail_w = (_ORTHO_X_MAX - _ORTHO_X_MIN) - _GAP - 2 * _SAFETY
    avail_h = (_ORTHO_Y_MAX - _ORTHO_Y_MIN) - _GAP - 2 * _SAFETY
    raw = min(avail_w / (L + W), avail_h / (H + W))

    for s in (2.0, 1.0, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01):
        if s <= raw:
            return s
    return 0.01


def _pick_iso_scale(bbox):
    """Escala independiente para la isométrica (suele caber peor que el grupo
    ortogonal porque la zona es más estrecha). Estimación conservadora:
        ancho proyectado  ≈ (L + W) · cos30°  ≈ 0.9 · (L + W)
        alto  proyectado  ≈ H + (L + W) · sin30° / 2  ≈ H + 0.6 · (L + W)
    """
    L, W, H = bbox.XLength, bbox.YLength, bbox.ZLength
    if L <= 0 or W <= 0 or H <= 0:
        return 1.0

    avail_w = (_ISO_X_MAX - _ISO_X_MIN) - 2 * _SAFETY
    avail_h = (_ISO_Y_MAX - _ISO_Y_MIN) - 2 * _SAFETY
    iso_w = 0.9 * (L + W)
    iso_h = H + 0.6 * (L + W)
    raw = min(avail_w / iso_w, avail_h / iso_h)

    for s in (2.0, 1.0, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01):
        if s <= raw:
            return s
    return 0.01


def add_drawing_page(doc, source_obj):
    """Añade al documento una página TechDraw (A4 landscape ISO5457 minimal) con
    vistas ortográficas (alzado, planta, perfil derecho — primer ángulo) e
    isométrica de source_obj.

    Devuelve un dict con 'page', 'proj', 'iso', 'ortho_scale', 'iso_scale'.
    """
    bbox = source_obj.Shape.BoundBox
    ortho_scale = _pick_ortho_scale(bbox)
    iso_scale   = _pick_iso_scale(bbox)
    print(f"  escala ortogonal: 1:{round(1 / ortho_scale)}   "
          f"isométrica: 1:{round(1 / iso_scale)}")

    L, W, H = bbox.XLength, bbox.YLength, bbox.ZLength

    # ── Posición del grupo ortográfico ───────────────────────────────────────
    # proj.X/Y es el CENTRO del alzado (ancla, no del grupo).
    # En primer ángulo el grupo se extiende:
    #   ↑ arriba:    H/2 · s
    #   ↓ abajo:     H/2 · s + GAP + W · s     (planta debajo)
    #   ← izquierda: L/2 · s + GAP + W · s     (perfil derecho a la izquierda)
    #   → derecha:   L/2 · s
    # Calculamos proj_x y proj_y dinámicamente para centrar el GRUPO (no el
    # alzado) dentro de la zona ortográfica. Si proj_x se fija al centro de
    # la zona, el grupo queda descolgado a la izquierda porque el perfil
    # derecho cuelga ese lado.
    x_min = _ORTHO_X_MIN + _SAFETY + L / 2 * ortho_scale + _GAP + W * ortho_scale
    x_max = _ORTHO_X_MAX - _SAFETY - L / 2 * ortho_scale
    proj_x = (x_min + x_max) / 2

    y_min = _ORTHO_Y_MIN + _SAFETY + H / 2 * ortho_scale + _GAP + W * ortho_scale
    y_max = _ORTHO_Y_MAX - _SAFETY - H / 2 * ortho_scale
    proj_y = (y_min + y_max) / 2

    # ── Posición de la isométrica ────────────────────────────────────────────
    iso_x = (_ISO_X_MIN + _ISO_X_MAX) / 2
    iso_y = (_ISO_Y_MIN + _ISO_Y_MAX) / 2

    # ── Crear objetos TechDraw ───────────────────────────────────────────────
    page     = doc.addObject("TechDraw::DrawPage",        "Page")
    template = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
    template.Template = _template_path()
    page.Template     = template

    # Grupo ortográfico (primer ángulo)
    proj = doc.addObject("TechDraw::DrawProjGroup", "ProjGroup")
    page.addView(proj)
    proj.Source    = [source_obj]
    proj.ScaleType = "Custom"
    proj.Scale     = ortho_scale
    proj.addProjection("Front")
    doc.recompute()
    proj.addProjection("Top")
    proj.addProjection("Right")
    proj.X = proj_x
    proj.Y = proj_y
    doc.recompute()

    # Isométrica (con su propia escala)
    iso = doc.addObject("TechDraw::DrawViewPart", "ViewIso")
    page.addView(iso)
    iso.Source    = [source_obj]
    # Confirmado (2026-05-22): TechDraw interpreta Direction como la dirección
    # DESDE el origen HACIA la cámara (no look-at como sugiere el wiki).
    # → Direction.z < 0 pone la cámara debajo → pieza boca abajo.
    # → Direction.z > 0 pone la cámara encima → vista correcta desde arriba.
    # Prueba definitiva: cilindro con fillet SOLO en la arista superior;
    # con z<0 el fillet salía abajo; con z>0 sale arriba ✓.
    #
    # Direction=(1,-1,1): cámara en (+X,-Y,+Z) — frente, derecha, arriba.
    # XDirection=(1,1,0): +X proyecta a lower-right (mismo sentido que alzado).
    iso.Direction  = FreeCAD.Vector( 1, -1,  1)
    iso.XDirection = FreeCAD.Vector( 1,  1,  0)
    iso.ScaleType = "Custom"
    iso.Scale     = iso_scale
    iso.X = iso_x
    iso.Y = iso_y
    doc.recompute()

    return {
        "page": page,
        "proj": proj,
        "iso":  iso,
        "ortho_scale": ortho_scale,
        "iso_scale":   iso_scale,
    }
