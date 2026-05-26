# OpenWood — FreeCAD Furniture Piece Generator

Lee PROJECT.md para el contexto completo del proyecto antes de hacer nada.

## Estado actual

### Completado
- `test_env.py` — verifica entorno FreeCAD (paso 1 OK)
- `freecad_generator/utils/json_validator.py` — valida JSON + `load_json` (paso 2 OK)
- `freecad_generator/generators/box_generator.py` — geometría box (paso 3 OK)
- `freecad_generator/generators/feature_generator.py` — fillet, chamfer, hole, angle_cut (paso 4 OK)
- `freecad_generator/generators/cylinder_generator.py` — geometría cylinder (paso 5 OK)
- `freecad_generator/generators/piece_generator.py` — orquestador de piezas (paso 6 OK)
- `freecad_generator/generators/assembly_generator.py` — ensamblaje FreeCAD 1.1 OK
- `prompts/furniture_analysis_prompt.md` — prompt para Gemini Vision (v8, dado por bueno)
- `freecad_generator/drawings/views.py` — vistas ortográficas + isométrica (paso 7 OK)
- `freecad_generator/drawings/dimensions.py` — cotas generales (paso 8 OK)
- `freecad_generator/drawings/title_block.py` — rellena el cajetín ISO5457 (paso 9 OK)
- `freecad_generator/drawings/drawing_generator.py` — orquestador de planos (paso 10 OK)
- `freecad_generator/utils/exporter.py` — exporta a PDF (página suelta o multipágina) (paso 11 OK)
- `generate_drawings.py` + `generar_planos.bat` — pipeline automatizado (≈ paso 12)
  Produce UN solo PDF combinado por mueble (`<furniture_id>.pdf`, una hoja por pieza).
- `gemini_analyze.py` + `analizar_imagen.bat` — análisis de fotos de muebles con
  Gemini API (sustituye el copia-pega manual del chat). Ver sección dedicada.
- `freecad_generator/utils/normalize_orientation.py` — normalización de
  orientación de piezas box a `length ≥ height ≥ width` (paso 14 OK).
- `freecad_generator/drawings/feature_annotations.py` — anotaciones de
  features en los planos. **Fase A para `hole` VALIDADA EN PRODUCCIÓN
  (2026-05-25)**: cada agujero del JSON sale con cruz centerline cosmetic
  discontinua + cota nativa de diámetro vía `DrawViewDimension`. Texto
  con prefijo `n×` (si hay varios idénticos) y sufijo `PASANTE`/`↧depth`.
  Probado con `Retrete_2_..._v11.json` (agujero centrado Ø220 y descentrado
  Ø25, ambos correctos). **`angle_cut` MVP VALIDADO EN PRODUCCIÓN
  (2026-05-25)**: cota nativa de ángulo con arco vía
  `DrawViewDimension Type="Angle3Pt"` + cosmetic vertex de referencia.
  El ángulo medido es el del JSON (5°), no el suplementario. MVP soporta
  solo `face=right/left + axis=height` (Front view) — cubre patas y
  travesaños splayed típicos. Probado con `Stool_A_..._v11.json`
  (pata paralelogramo + faldon-largo trapecio). Ver secciones
  "Anotaciones de holes — RESUELTO" y "Cota de ángulo nativa con
  Angle3Pt" más abajo. Fillet/chamfer todavía pendientes, igual que
  el resto de combinaciones face/axis de angle_cut.
- `freecad_generator/utils/glb_exporter.py` — exporta cada pieza a un
  `.glb` (glTF binario monolítico) para el visor 3D Babylon.js del
  frontend. Una salida `.glb` por pieza, junto al `.FCStd`/`.pdf`. Solo
  geometría (el material se decide en el frontend desde el JSON).

### Anotaciones de holes — RESUELTO Y VALIDADO (2026-05-25)
Fase A terminada y validada en producción con `Retrete_2_..._v11.json`
(agujero centrado Ø220 en `asiento` + descentrado Ø25 en
`panel-frontal-base`, ambos correctos). La pipeline produce:
- **Cruz centerline** cosmetic discontinua en el centro del círculo.
- **Cota nativa de diámetro** vía `DrawViewDimension(Type="Diameter")`,
  con FormatSpec parametrizable (`n× ⌀25 PASANTE`, `⌀220 ↧30`, …).

Tres macros de diagnóstico (`test_cosmetic_edge_api.py`, `_api_2.py`,
`_api_3.py`, `test_edge_naming.py`, `_2.py`, `_3.py`) descubrieron las
APIs reales y desmontaron varias conclusiones falsas del 2026-05-22.

**Hallazgos confirmados (2026-05-25):**

1. **`view.makeCosmeticLine(p1, p2)` respeta posición absoluta view-local.**
   Una línea sent a `(50, 0)→(60, 0)` aparece a la derecha del centro
   del view, no pegada al origin. Read-back de `Start`/`End` tras
   `recompute()` devuelve los valores tal cual se enviaron.

2. **View-local 2D para cosmetic geometry es Y-UP** (positivo Y =
   visualmente arriba en el papel). Una línea a `(+40, +40)` cae en
   la esquina superior-derecha del view; una a `(−40, −40)` en la
   inferior-izquierda. **La nota del 2026-05-22 que decía Y-DOWN era
   incorrecta.** La conclusión vino de interpretar mal valores de
   `edge.CenterOfMass`; ver punto 6.

3. **API de `CosmeticEdge`:**
   - Atributos públicos: `Start`, `End` (`FreeCAD.Vector`), `Tag` (str),
     `Format` (dict), `Center`/`Radius` (solo si la edge es un círculo;
     en líneas tira `TypeError: Not a circle`).
   - `TechDraw.CosmeticEdge` **no es instanciable directamente**
     (`getattr(TechDraw, "CosmeticEdge", None) → None`). Solo se crea
     vía `view.makeCosmeticLine(...)`, `view.makeCosmeticCircle(...)`,
     etc.
   - `setattr(ce, "Start", vec)` funciona sin excepción. Mutación
     post-creación es viable.
   - Read-back por tag: `view.getCosmeticEdge(tag)` devuelve el ce.

4. **Formato:** `ce.Format = {"style": int, "weight": float,
   "color": (r, g, b, a), "visible": bool}`. Valores observados:
   `style=1` (continuo), `style=2` (discontinuo); presumiblemente
   `3=puntos`. Hay que reasignar el dict entero (`ce.Format = new_dict`),
   no parece haber setters por clave.

5. **Métodos del view relevantes** (descubiertos en el `dir(view)`):
   - `makeCosmeticLine(p1, p2)` — línea 2D view-local.
   - `makeCosmeticLine3D(p1, p2)` — línea con coords world 3D.
   - `makeCosmeticCircle(...)`, `makeCosmeticCircleArc(...)`,
     `makeCosmeticCircle3d(...)`, `makeCosmeticCircleArc3d(...)`.
   - `makeCosmeticVertex(...)`, `makeCosmeticVertex3d(...)`.
   - `makeCenterLine(...)` — API canónica de centerlines (no probada
     todavía; futuro upgrade desde cosmetic lines crudas a centerline
     con estilo dashed-long-short-long automático).
   - `getCosmeticEdge(tag)`, `removeCosmeticEdge(...)`,
     `clearCosmeticEdges()`.

6. **CenterOfMass NO sirve como centro view-local del agujero.**
   En el macro fase 3 dibujamos dos cruces: una NEGRA CONTINUA en
   `edge.CenterOfMass` del círculo proyectado del agujero, y una ROJA
   DISCONTINUA en `(30, -30)` (la posición teórica calculada desde el
   JSON). La roja cayó sobre el círculo del agujero, **la negra cayó
   en otra parte**. Conclusión: `CenterOfMass` está en un frame
   distinto al view-local que aceptan las cosmetic lines (probablemente
   world coords sin proyección, o con sign flip en algún eje). **Regla
   para producción: calcular la posición view-local del centro del
   agujero a partir del JSON (`face` + `positions[].x, z`), NO leerla
   de la geometría proyectada.**

**Implicación para `feature_annotations.py`:**
- Reactivar `ENABLE_HOLE_ANNOTATIONS = True`.
- Centerline cross: `view.makeCosmeticLine` con coords view-local Y-UP
  obtenidas del bbox del círculo proyectado **convertidas a world**
  (ver punto 7 abajo). `Format["style"] = 2` para línea discontinua.
- Cota de diámetro: cota nativa de TechDraw (ver siguiente sección),
  NO seguir con `DrawRichAnno` manual.

7. **Frames de coords incoherentes entre `edge.BoundBox` y
   `makeCosmeticLine` dentro de un `DrawProjGroupItem`** (descubierto
   2026-05-25 con `panel-frontal-base` a escala 1:5):
   - `circle_edge.BoundBox` de un edge devuelto por `getVisibleEdges()`
     reporta coords en mm de **PAPEL** (post-scale del proj group). Para
     un círculo Ø25 con scale 0.2, el rango XYZ del bbox es 5 mm.
   - `view.makeCosmeticLine(p1, p2)` espera coords en mm **WORLD**
     (pre-scale). TechDraw aplica el scale internamente al renderizar.
   - `dim.X` / `dim.Y` van en mm de **PAPEL** (igual que el bbox).
   Esta inconsistencia interna de TechDraw es real (no es bug nuestro).
   Para una pieza centrada en (0,0,0) (caso del macro de test fase 3)
   los dos frames coinciden por accidente y el bug no se nota — solo
   aparece cuando la pieza está colocada con esquina en el origen
   (como hace `Part.makeBox`).

   **Receta:** mantener dos pares de coords del centro del círculo —
   `cx_paper, cy_paper` (del bbox, para `dim.X/Y`) y
   `cx_world = cx_paper / ortho_scale` (para las cosmetic lines).
   Para el "brazo" de la cruz usar `r_world = diameter / 2` directo,
   más limpio que escalar `r_paper`.

---

### Cota de diámetro nativa con `DrawViewDimension` (2026-05-25)

Tras el bloqueo del 2026-05-22 (medía 0 con References2D, BSpline con
References3D), los macros `test_edge_naming.py`, `_2.py` y `_3.py`
encontraron las dos piezas que nos faltaban: el ordering canónico de
`Edge<N>` en `References2D` y el método real de lectura de la medida.

**Hallazgos definitivos:**

1. **`References2D` usa `Edge<N>` con N 0-BASED**, no 1-based como
   habíamos asumido. Verificado empíricamente:
   - `getEdgeByIndex(N)` es 0-based (N=0..count-1).
   - `getVisibleEdges()` devuelve la misma colección en el mismo orden.
   - Para el círculo en el índice 4 (0-based) del array:
     - `References2D=[(view, "Edge4")]` → `getRawValue()=20.0` ✓
     - `References2D=[(view, "Edge5")]` → "2D references are corrupt" y
       `getRawValue()=0.0` ✗
   El warning *"2D references are corrupt (N)"* es el síntoma de pasar
   un N fuera de rango (en este caso N=5 con solo 5 edges).

2. **`MeasuredValue` NO existe como propiedad en TechDraw 1.1.** Las
   dims tienen `getRawValue()` (devuelve float en mm) y `getText()`
   (devuelve el string formateado, ej. `'⌀20,00 mm'`). Por eso el
   intento del 2026-05-22 leía siempre "MeasuredValue inaccesible" —
   no era que midiera 0, era que la propiedad no existe; lanzaba
   `AttributeError` que interpretamos mal.

3. **`page.addView(dim)` es obligatorio** para que la cota renderice.
   Sin él el objeto existe en el árbol pero no aparece en el papel.

4. **`dim.X`/`dim.Y` posicionan el texto** en view-local Y-UP (misma
   convención que cosmetic lines). La flecha la calcula TechDraw
   automáticamente entre el texto y la edge referenciada.

5. **`FormatSpec` por defecto para `Type="Diameter"` es `'⌀%.2w'`** —
   ya incluye el símbolo Ø y el formato Quantity con unidad ("mm").
   Para añadir prefijo/sufijo: f-string con el spec base dentro:
   `dim.FormatSpec = f"{n}× ⌀%.0w PASANTE"`. Tiene que mantener un
   token numérico (`%w`/`%f`/etc.); si lo quitas TechDraw warnea
   "no numeric format in formatSpec" y no renderiza.

**Receta para anotar un hole con cota nativa:**

```python
# 1) Localizar el círculo proyectado (0-based)
expected_r = diameter / 2 * ortho_scale
for idx, edge in enumerate(view.getVisibleEdges()):  # start=0 ¡importante!
    if edge.Closed and abs(edge.Length / (2*math.pi) - expected_r) <= 0.5:
        circle_idx_0based, circle_edge = idx, edge
        break

# 2) Cota de diámetro
dim = doc.addObject("TechDraw::DrawViewDimension", "Dim_hole")
dim.Type = "Diameter"
dim.References2D = [(view, f"Edge{circle_idx_0based}")]
dim.X, dim.Y = label_x_view_local, label_y_view_local   # Y-UP
prefix = f"{n}× " if n > 1 else ""
suffix = " PASANTE" if subtype == "through" else f" ↧{int(depth)}"
dim.FormatSpec = f"{prefix}⌀%.0w{suffix}"
page.addView(dim)
doc.recompute()

# 3) Cruz centerline (cosmetic)
bb = circle_edge.BoundBox
cx, cy = (bb.XMin+bb.XMax)/2, (bb.YMin+bb.YMax)/2
arm = circle_edge.Length / (2*math.pi) * 1.4
for p1, p2 in [
    (FreeCAD.Vector(cx-arm, cy, 0), FreeCAD.Vector(cx+arm, cy, 0)),
    (FreeCAD.Vector(cx, cy-arm, 0), FreeCAD.Vector(cx, cy+arm, 0)),
]:
    tag = view.makeCosmeticLine(p1, p2)
    ce = view.getCosmeticEdge(tag)
    fmt = dict(ce.Format); fmt["style"] = 2; ce.Format = fmt
```

**Pendiente al retomar** (ya no bloqueante):
- Fase B: cotas de posición del centro del agujero respecto a un
  vértice de referencia de la cara (XY del JSON), con `makeDistanceDim`
  o `DrawViewDimension Type="DistanceX"/"DistanceY"`. Necesita
  localizar el vértice de referencia en `getVisibleVertexes()`.
- Replicar para `fillet`/`chamfer`.

---

### Cota de ángulo nativa con Angle3Pt + cosmetic vertex (2026-05-25)

Para `angle_cut`, el ángulo a mostrar es el del JSON (5°, no su
suplementario 95°/85°). Para que TechDraw mida 5° hace falta una
referencia auxiliar perpendicular a la cara cortada — que la geometría
real no incluye (los dos bordes adyacentes al cut son la arista
horizontal y la arista inclinada, y entre ellos da 95°). Solución:
crear un **cosmetic vertex** A en la posición "donde estaría el extremo
si el corte fuera cuadrado" y usar `Type="Angle3Pt"` con apex en B
(anchor del cut) entre A (ideal vertical) y C (extremo movido real).

**Hallazgos clave (validados con tests + producción):**

1. **`Type="Angle3Pt"` con References2D = [V_first, V_apex, V_last]**.
   Apex en el SEGUNDO vertex. Angle entre rays apex→first y apex→last.
   `getRawValue()` devuelve grados (float). `getText()` devuelve
   `"5,00°"`. Default `FormatSpec` para Angle/Angle3Pt aporta el `°`
   automáticamente — usamos `"%.0w"` para 0 decimales.

2. **References2D NO acepta cosmetic edges** (medía `nan` con cualquier
   naming). Por eso usamos un **cosmetic VERTEX** en lugar de un
   cosmetic line — el vertex SÍ se referencia como `Vertex<N>` con N
   continuando el numbering tras los visible.

3. **`view.getVisibleVertexes()` incluye los cosmetic vertices** tras
   crearlos. Así que el cosmetic A queda en
   `Vertex<visible_count_before_creation>` (0-based, igual que edges).

4. **Frames de coords en `makeCosmeticVertex` — INCONSISTENTE entre
   contextos**:
   - **`DrawViewPart` standalone**: input es view-local WORLD (centrado
     en proyected centroid, no escalado) con Y-DOWN.
     (input X, Y) → paper (X, -Y), sin scale.
   - **`DrawProjGroupItem`** (dentro de un `DrawProjGroup`): input es
     WORLD pre-scale con Y-DOWN.
     (input X, Y) → paper (X * scale, -Y * scale).
   Diferencia descubierta empíricamente: en standalone (test
   `test_cosmetic_vertex_frame.py`) los visible vertexes ya estaban en
   coords no escaladas y match; en proj group los visible son paper
   post-scale pero el cosmetic input se aplica con scale interno.

   **Receta para producción** (DrawProjGroupItem):
   ```python
   inv_scale = 1.0 / float(ortho_scale)
   A_input = FreeCAD.Vector(
       desired_paper_x * inv_scale,
       -desired_paper_y * inv_scale,
       0,
   )
   view.makeCosmeticVertex(A_input)
   ```

5. **`page.addView(dim)` obligatorio** para que las references resuelvan
   y `getRawValue()` no devuelva `nan` (mismo descubrimiento que con
   la cota de diámetro del hole).

6. **`makeCosmeticEdge` NO funcionaba para esto** (probado: References2D
   con cosmetic edges → `nan` y "corrupt"). Por eso el path es
   `makeCosmeticVertex` (no `makeCosmeticLine`).

7. **Mapeo `face` + `axis` → vista**: Front, Top o Right según qué
   plano del view muestra el corte. MVP implementado solo para
   `face ∈ {right, left}, axis=height` → Front view. Para otras
   combinaciones la mecánica es análoga (mapear cara → vista
   correspondiente; identificar la arista tilted en esa vista;
   construir el cosmetic auxiliar perpendicular).

**Receta completa** (ya en `feature_annotations.annotate_angle_cut`):

```python
# 1) Localizar tilted edge en la view correcta. Para face=right/left
#    es la silhouette edge con max/min mid_x en Front view.
# 2) Sus endpoints son candidatos B y C. Pick:
#    high_side="min" → B = endpoint con min Y (anchor inferior)
#    high_side="max" → B = endpoint con max Y (anchor superior)
# 3) Mapear B y C a Vertex<N> 0-based vía coord matching en
#    getVisibleVertexes().
# 4) Cosmetic vertex A en world coords (pre-scale) con Y-DOWN:
edge_len_paper = cut_edge.Length
A_paper_y = B_pt.y + a_y_dir * edge_len_paper   # a_y_dir según high_side
inv_scale = 1.0 / ortho_scale
A_input = FreeCAD.Vector(B_pt.x * inv_scale, -A_paper_y * inv_scale, 0)
visible_count_before = len(view.getVisibleVertexes())
view.makeCosmeticVertex(A_input)
A_idx = visible_count_before
# 5) DrawViewDimension Angle3Pt
dim = doc.addObject("TechDraw::DrawViewDimension", "DimAng_…")
dim.Type = "Angle3Pt"
dim.References2D = [
    (view, f"Vertex{A_idx}"),
    (view, f"Vertex{B_idx}"),
    (view, f"Vertex{C_idx}"),
]
outward_mag = max(edge_len_paper * 0.7, 5.0)
dim.X = B_pt.x + (+outward_mag if face == "right" else -outward_mag)
dim.Y = B_pt.y + max(edge_len_paper * 0.4, 3.0)   # paper Y absoluto
dim.FormatSpec = "%.0w"
page.addView(dim)
```

**Posicionamiento adaptativo** (validado 2026-05-25 con piezas de
distintos tamaños y ángulos):
- Offsets proporcionales a `edge_len_paper` (longitud del tilted edge
  proyectado en paper) — el texto "5°" cabe con poco offset pero "25°"
  o "45°" necesitan más. Cap mínimo 5mm horizontal, 3mm vertical para
  que casos chiquitos (pata 5°) sigan pegados al corner.
- `outward_x = ±0.7 × edge_len_paper, min 5mm`.
- `y_offset = +0.4 × edge_len_paper, min 3mm`, en paper Y absoluto
  (independiente de `a_y_dir`).
- Probado con: pata 5° (edge ≈ 8mm), faldón 25°, 45° y otros (edge
  10-22mm). Sin solapes con el leader ni la "40" height dim.

**Pendiente al retomar:**
- Implementar las combinaciones `face/axis` restantes (top/bottom,
  front/back con sus axes correspondientes). Trabajar caso por caso
  cuando aparezcan en JSONs reales.

### Mejoras futuras opcionales
- Selección adaptativa del octante isométrico según tipo de pieza
  (box alto/ancho/plano, cylinder) para maximizar legibilidad.
- Centerlines DASHED (estilo ISO largo-corto-largo) en vez de continuas.

### Pendiente — Dibujo de features en los planos
**Estado:** `hole` Fase A y `angle_cut` MVP terminados (ver secciones
"Anotaciones de holes — RESUELTO" y "Cota de ángulo nativa con Angle3Pt"
arriba). Cotas extensiones generales (largo/alto/ancho o ⌀+alto) ya
estaban. Faltan `fillet`/`chamfer`, la Fase B de holes, y las
combinaciones face/axis restantes de angle_cut.

**Módulo `drawings/feature_annotations.py`** con una función por feature.
Se invoca desde `drawing_generator.py` después de las cotas generales,
iterando `piece["features"]`. Cada función decide la vista correcta y
añade centerlines, cotas y/o anotaciones textuales. Hay flags por tipo
(`ENABLE_HOLE_ANNOTATIONS`, …) para activar/desactivar a granularidad.

**Pendientes por orden de implementación:**

1. **`hole` Fase B**: cotas de posición del centro del agujero respecto
   a un vértice de referencia de la cara. Localizar el vértice de mínima
   (x,y) en `view.getVisibleVertexes()` y emparejarlo con el centro del
   círculo. Cotas con `DrawViewDimension Type="DistanceX"/"DistanceY"`
   referenciando `[(view, "Edge<N>"), (view, "Vertex<M>")]`.

2. **`fillet` / `chamfer`** — anotación textual con balloon/annotation.
   - `R{radius}` para fillet; `{size} × 45°` para chamfer (nuestro chamfer es
     simétrico, ver `apply_chamfer`).
   - Si `edges != "all"`, añadir entre paréntesis `(aristas largas)`/etc.
   - Implementación: `TechDraw.makeBalloon` o `DrawViewAnnotation` con flecha
     a una arista representativa. Evitamos `makeRadiusDim` porque con varias
     aristas iguales se vuelve confuso.

3. **`angle_cut`** — el más complejo.
   - MVP: anotación textual `"Inglete {angle}°"` (eje `length`/`width`) en la
     vista que muestra el corte de canto.
   - Versión completa: `makeAngleDim` entre la cara cortada y una cara
     ortogonal de referencia, requiere localizar aristas concretas.
   - Recordar: cuando hay `angle_cut`, las dims del JSON son del **stock**
     antes del corte. La cota actual de extensión refleja eso, no la altura
     final tras el corte. Habría que añadir cota dimensional post-corte si se
     quiere claridad total.

**Riesgos técnicos:**
- `makeDiameterDim/RadiusDim/DistanceDim` requieren una arista/vértice
  PROYECTADO concreto. Hay que mapear de 3D del modelo a 2D de la vista
  buscando en `getVisibleEdges()` por centro/longitud. TechDraw no expone
  un mapping directo.
- HLR asíncrono: reutilizar `_wait_for_view` de `dimensions.py`.
- Saturación visual: piezas con muchos agujeros + fillets + chamfers pueden
  saturar el plano. Hace falta política de offsets de cota o aceptar plano
  denso en la primera versión.
- Selección de vista por feature: cada feature elige una vista del proj group
  (Front/Top/Right) o la iso según orientación de la cara afectada.

### Normalización de orientación (paso 14 — 2026-05-21)
Para que los planos se vean consistentes y un futuro glTF + shader procedural
de madera oriente todas las piezas igual, **todas las piezas `box` se
normalizan a `length ≥ height ≥ width` antes de generar la geometría**. Las
piezas `cylinder` no se tocan.

**Módulo:** `freecad_generator/utils/normalize_orientation.py`
- `normalize_furniture(data)` aplica la normalización a todas las piezas box.
- Si una pieza ya está canónica, se devuelve intacta.
- Si no, se reordenan `dimensions` y se remapean todos los `features`.
- Si hubo cambio, se añade el campo `original_dimensions` con las dimensiones
  que dio Gemini (R2 del análisis acordado).

**Dónde se aplica:**
- `gemini_analyze.py`: tras parsear la respuesta de Gemini, antes de validar y
  guardar → el JSON en `test_data/` ya queda normalizado.
- `generate_drawings.py`: tras cargar el JSON, antes de validar → JSONs viejos
  o editados a mano también pasan a canónico al generar planos. **Idempotente**:
  llamarlo dos veces da el mismo resultado.

**Cómo se calcula el mapeo (`compute_mapping`):**
- Items en orden CANÓNICO `(length, height, width)`, sort estable descendente
  por valor. El orden canónico de los items es lo que garantiza la
  idempotencia cuando hay empates (p. ej. pata 35×35×200): si ya está
  canónica, el sort estable no la mueve.
- Devuelve dict `canonical_dim → gemini_dim`.

**Remapeo de features:**
- `fillet`/`chamfer` con `edges ∈ {all, long_edges, short_edges}`: **no cambian**
  (intrínsecos a la geometría, `_classify_edges` los redescubre).
- `fillet`/`chamfer` con `edges ∈ {top_edges, bottom_edges}`: cambian SOLO si
  el eje height de Gemini sigue siendo height tras la rotación. Si no
  (p. ej. height pasa a ser length), no hay grupo canónico equivalente →
  fallback a `all` con `warnings.warn` (caso raro).
- `hole`: `face` se remapea (top→back, etc. según la rotación). `positions[].x/z`
  se recalculan: el algoritmo reconstruye las coordenadas físicas 3D en el
  frame de Gemini, aplica el cambio de etiquetas de ejes y proyecta a (x, z)
  según la nueva cara.
- `angle_cut`: `face` se remapea. `tilts[].axis` (`length`/`width`/`height`)
  se remapea por nombre. `tilts[].angle` y `high_side` no cambian (la
  permutación de ejes no invierte signos).

**Convención de ejes** (compartida con `feature_generator.py` y `views.py`):
```
eje X ↔ dimensión 'length'    cara 'top'   = +Z    'bottom' = -Z
eje Y ↔ dimensión 'width'     cara 'back'  = +Y    'front'  = -Y
eje Z ↔ dimensión 'height'    cara 'right' = +X    'left'   = -X
```

**Caso típico** (Stool_A, validado 2026-05-21):
- `top-panel` Gemini 360×220×20 → canónico L=360, H=220, W=20. Hole `top` → `back`.
- `splayed-leg` Gemini 35×35×200 → canónico L=200, H=35, W=35. angle_cuts
  `top`→`right`, `bottom`→`left`, axis `length`→`height`.
- `long-apron`, `short-apron` Gemini 260×20×45 / 140×20×45 → ya canónicas.

**Punto de retorno** antes de la implementación: `.backup_pre_normalize/`
contiene copias `.bak` de `gemini_analyze.py`, `generate_drawings.py`,
`json_validator.py` y `CLAUDE.md` previas a este cambio.

### Bugs resueltos
**Plano recortado en piezas altas** (2026-05-20): `proj.X/Y` es el centro del
alzado (ancla), NO del grupo. En primer ángulo la planta queda DEBAJO del
alzado (↓ H/2·s + GAP + W·s); con `Y=120` fijo eso salía fuera de la hoja.
Solución: `_pick_ortho_scale` descuenta el GAP inter-vistas (20 mm) y los
márgenes antes de calcular la escala; `proj.Y` se calcula dinámicamente.

**Plano recortado por la izquierda en piezas anchas** (2026-05-22): mismo
problema en el eje X — `proj.X` estaba fijado a `(ORTHO_X_MIN + ORTHO_X_MAX)/2`,
pero en primer ángulo el perfil derecho cuelga a la IZQUIERDA del alzado
(← L/2·s + GAP + W·s), así que el grupo no estaba centrado, se descolgaba a la
izquierda y en piezas anchas (seat Ø280, upper-stretcher 220×40, leg 430×40)
el perfil derecho llegaba a salirse de la zona o incluso del papel. Solución:
calcular `proj.X` dinámicamente con la misma fórmula que `proj.Y` (centra el
GRUPO en la zona, no el alzado). De paso `_SAFETY` sube de 5 a 8 mm para más
aire visual.

**Vista isométrica orientación incorrecta** (2026-05-20, 2026-05-21, 2026-05-22):
Múltiples iteraciones hasta dar con el setting definitivo.

**Descubrimiento clave:** `Direction` en TechDraw es la dirección DESDE el origen
HACIA la cámara (posición de la cámara relativa al modelo), NO la dirección de
mirada (look-at) como sugería el wiki de FreeCAD. Por tanto:
- `Direction.z < 0` → cámara por debajo de la pieza → vista desde abajo (incorrecta).
- `Direction.z > 0` → cámara por encima → vista desde arriba (correcta).

**Prueba definitiva:** cilindro con fillet SOLO en la arista superior. Con todos
los settings anteriores el fillet aparecía en la parte inferior de la iso →
prueba concluyente de que la cámara estaba debajo. Confirmado finalmente con
`Direction=(1,-1,1)` (z=+1): el fillet aparece arriba ✓.

**Setting final confirmado (2026-05-22):**
```python
iso.Direction  = FreeCAD.Vector( 1, -1,  1)   # cámara en (+X,-Y,+Z): frente, derecha, arriba
iso.XDirection = FreeCAD.Vector( 1,  1,  0)
```
Cámara en (+1,-1,+1): +Z arriba, ve las caras +X, -Y (alzado) y +Z de la pieza.
Confirmado visualmente con cilindro con fillet, boxes simples y piezas con cortes.

- Sin `XDirection` explícito, TechDraw elige uno automático que rota la
  proyección aleatoriamente.

### Orden completo (ver PROJECT.md)
1-12 ~~hechos~~ · 13 prueba end-to-end (siguiente).

## Prompt de Gemini

`prompts/furniture_analysis_prompt.md` — prompt para el chat de Gemini.
Toma una foto real de un mueble y devuelve el JSON con el schema del proyecto.

- **Versionado:** versión activa en `prompts/furniture_analysis_prompt.md`; cada
  versión archivada en `prompts/versions/vN_...`; registro en `prompts/CHANGELOG.md`.
  Versión actual: **v13** (v8 = baseline estable; v9 = outputs en castellano +
  enum de `material` en castellano; v10 = campo `hardware` para herrajes
  visibles; v11 = `piece_id` + `name` también en `hardware` para tabla
  unificada en el frontend; v12 = enum de `material` ampliado a 10 maderas
  españolas — `pino`, `roble`, `haya`, `nogal`, `cerezo`, `castano`,
  `contrachapado`, `mdf`, `aglomerado`, `tablero_alistonado` — elimina
  `acero` y `desconocido`; v13 = hardware sin enum `type`, incluye
  tornillería visible).
- **Flujo para nuevas versiones:** archivar la activa como `vN`, editar la activa,
  añadir entrada al CHANGELOG.
- Decisiones acumuladas: entrada = foto real; piezas no box/cylinder →
  `unsupported_pieces`; campo libre `analysis_notes`; el bloque `drawing` ya NO
  lo produce Gemini (lo inyecta el pipeline); `angle_cut` para extremos cortados;
  splay tratado como de un solo eje.
- **Limitaciones conocidas del prompt** (no resueltas): conteo / sobre-interpretación
  de piezas centrales parcialmente ocultas; splay compuesto (el backend lo soporta
  con 2 `tilts`, pero el prompt lo mantiene de un eje). Se dejan al paso de
  verificación del usuario o a una futura prueba multi-foto.

## Limitación conocida del schema
El schema describe cada pieza aislada, sin posición/placement. La información
de ensamblaje se perderá hasta que se añada placement al schema — fase futura.

## Notas técnicas importantes

### json_validator — carga tolerante y `drawing` opcional
- `load_json(path)` extrae el objeto JSON desde el primer `{` al último `}` —
  tolera code fences (```json) y texto añadido. Úsala siempre para cargar JSON.
- El campo `drawing` es OPCIONAL: lo inyecta el pipeline, no Gemini.
- El campo `hardware` es OPCIONAL (v10+). Si está, cada entrada debe tener
  `piece_id` + `name` + `quantity` (int >0); `description` es opcional.
  Desde v11, el `piece_id` de hardware se valida como ÚNICO contra el
  conjunto unión de `pieces[*].piece_id` y `hardware[*].piece_id`
  (mismo `ids_seen`). **Desde v13 el campo `type` se eliminó** — antes
  era un enum `bisagra|pomo|tirador|cerradura|otro`; ahora cualquier
  elemento no fabricado por el carpintero se incluye sin categorizar,
  incluida tornillería. JSONs v8/v9 sin `hardware` siguen siendo
  válidos. JSONs v10-v12 con `hardware[].type` siguen pasando porque
  el campo simplemente se ignora.

### feature_generator — features
- `_classify_edges`: `top_edges`/`bottom_edges` incluyen TODAS las aristas
  (lineales y curvas) — necesario para fillet/chamfer en cilindros.
- `angle_cut`: corta UNA cara extremo con UN solo plano. Schema:
  `{ "type": "angle_cut", "face": ..., "tilts": [ {axis, angle, high_side}, ... ] }`.
  `tilts` lleva 1-2 entradas, combinadas en un único plano y un solo booleano.
  Pata romboide = `high_side` opuesto en top/bottom; travesaño trapecio = mismo.
- **Cap automático de radio para fillet/chamfer** (2026-05-25): si el
  `radius`/`size` del JSON excede el máximo geométricamente seguro para
  el `edge_group`, se capea al máximo y se loguea WARNING. Esto evita
  geometría degenerada cuando Gemini propone radios físicamente
  imposibles (caso típico: armrest 460×45×20 con fillet `short_edges`
  radio 15 — el cross-section 45×20 no admite 15mm por las 4 esquinas
  porque `2×15>20`). Helper `_max_safe_radius(shape, edge_group)`
  calcula el límite según las dims del bbox y el grupo:
  - `all` / `long_edges` / `short_edges` → `min(L,W,H)/2 × 0.9`.
  - `top_edges` / `bottom_edges` → `min(L,W)/2 × 0.9`.
  Si el máximo seguro es <0.5mm la feature se omite completamente.
  El carpintero ve el plano con redondeo SAFE; el log indica qué se
  capeó para revisión.
  - **`apply_fillet`/`apply_chamfer` MUTAN `feature["radius"]`/`["size"]`**
    al valor aplicado tras el cap. Así cualquier código futuro
    (anotaciones de fillet en planos, exportadores, etc.) lee el valor
    REAL aplicado, no el solicitado en el JSON original. El dict en
    memoria diverge del JSON en disco — no guardamos de vuelta el JSON,
    así que el original de Gemini se preserva en el archivo.

### assembly_generator
Ensamblaje compatible con el workbench Assembly de FreeCAD 1.1: `Assembly::AssemblyObject`
con `Type="Assembly"` + `Assembly::JointGroup`; guardar el doc ANTES de insertar
componentes; links con `assembly.newObject("App::Link", name)` + `link.LinkedObject`;
los docs de piezas deben quedar ABIERTOS.

### drawings — planos técnicos con TechDraw
- **`views.py`** — añade al `.FCStd` de la pieza una `DrawPage` con plantilla
  **`ISO/A4_Landscape_ISO5457_minimal.svg`** (la `Default_Template_A4_Landscape.svg`
  que ofrece FreeCAD 1.1 está VACÍA — solo el viewport, sin marco ni cajetín, por
  eso usamos la ISO5457 minimal, que sí tiene cajetín completo con campos editables).
  Coloca un `DrawProjGroup` (Front/Top/Right, primer ángulo) e isométrica aparte
  (`DrawViewPart`). Escala y posición calculadas dinámicamente.
  - Layout: ortográficas en la zona izquierda encima del cajetín
    (x=20..180, y=50..198), isométrica en la zona derecha encima del cajetín
    (x=185..287, y=50..198). El cajetín ISO5457 ocupa x=107..287, y=10..46.
  - `_pick_ortho_scale`: descuenta el GAP inter-vistas (20 mm) y los márgenes
    de seguridad antes de calcular la escala → evita que el grupo se salga.
  - `_pick_iso_scale`: la isométrica tiene su PROPIA escala (su zona es más
    estrecha; al compartir escala con la ortogonal se salía en piezas anchas).
  - `proj.X/Y` es el centro del ALZADO (ancla, no del grupo). En primer ángulo
    la planta queda DEBAJO del alzado (↓ H/2·s + GAP + W·s) y el perfil a la
    IZQUIERDA (← L/2·s + GAP + W·s). **Ambos `proj.X` y `proj.Y` se calculan
    dinámicamente** con `(min + max) / 2`, donde min/max son los extremos
    permitidos del ancla para que ningún borde del grupo se salga de la zona
    (con `_SAFETY=8 mm` de margen). Esto centra el GRUPO en la zona ortográfica,
    no el alzado.
  - Isométrica: `Direction=(1,-1,1)` + `XDirection=(1,1,0)`. Cámara en
    (+X,-Y,+Z): frente, derecha, arriba. +Z arriba, ve las caras +X, -Y
    (misma que el alzado) y +Z. Confirmado con cilindro+fillet y boxes
    con cortes inclinados. Ver "Bugs resueltos" para la historia completa y
    la nota clave sobre la semántica de `Direction`. Sin `XDirection`,
    TechDraw rota la proyección aleatoriamente.
  - Plantilla personalizada en `drawings/templates/A4_Landscape_ISO5457_minimal.svg`
    (copia local de la de sistema). `_template_path()` apunta a esta copia para
    poder editar etiquetas del cajetín sin tocar los archivos de FreeCAD.
    Cambio aplicado: etiqueta `Language:` → `Quantity:` en el SVG.
- **`title_block.py`** — rellena los `EditableTexts` del template ISO5457:
  `title`, `creator`, `drawing_number`, `document_type`, `date_of_issue`,
  `sheet_number` (`n / N`), `scale`, `part_material`, `legal_owner_1..4`, …
  El campo `language_code` se reutiliza para mostrar la cantidad de piezas
  (solo el número; la etiqueta "Quantity:" está en el SVG). Solo escribe claves
  que existen en la plantilla actual; si la plantilla cambia, los campos que
  falten se loguean como aviso.
- **`dimensions.py`** — cotas generales con `TechDraw.makeExtentDim(view, [], dir)`
  (dir 0=horizontal, 1=vertical): acota la extensión TOTAL de la vista, sin elegir
  aristas (robusto en piezas con cortes en ángulo). box → largo/alto del alzado +
  ancho de la planta; cylinder → diámetro (con símbolo ⌀ via `FormatSpec="⌀%.0f"`)
  + altura del alzado. El símbolo ⌀ solo se aplica a cylinder, no a box.
- **CLAVE — HLR asíncrono:** TechDraw calcula la geometría proyectada de las
  vistas de forma asíncrona. Hay que esperar con `_wait_for_view` (bucle con
  `QApplication.processEvents()`); un `time.sleep` solo NO sirve.
- Las cotas (`DrawViewDimension`) deben referenciar geometría 2D de las vistas
  para renderizar; con solo referencias 3D no se dibujan. `makeExtentDim` ya lo
  hace bien. Hay que poner `dim.X`/`dim.Y` (relativos a la vista) o se solapan.
- **`exporter.py`** — `export_page_pdf(page, path)` exporta UNA página TechDraw
  a PDF (siempre fiable). `merge_pdfs(pdf_paths, output_path)` fusiona PDFs
  individuales en uno multipágina usando `pypdf`.
  - `pypdf` instalado en `PROJECT_ROOT/lib/` con
    `pip install pypdf --target C:\Users\Oscar\Desktop\OpenWood\lib`.
    No va al Python de FreeCAD (no tenemos pip allí fácilmente); en su lugar
    `generate_drawings.py` añade `lib/` a `sys.path` al arrancar.
  - **NOTA:** `TechDrawGui.export([p1,p2,…])` con páginas de documentos distintos
    solo exporta la primera en FreeCAD 1.1 → por eso el PDF combinado se construye
    exportando uno a uno y fusionando después con pypdf.
- **`generate_drawings.py`** — flags al inicio del script:
  ```python
  EXPORT_INDIVIDUAL_PDFS = True   # un PDF por pieza (<piece_id>.pdf)
  EXPORT_COMBINED_PDF    = True   # un PDF con todas las piezas (<furniture_id>.pdf)
  ```
  `False/True` → solo el combinado (borra los individuales después de fusionar).
  `True/True`  → ambos (estado actual por defecto).
  Los documentos FreeCAD se dejan ABIERTOS al acabar para que se puedan revisar
  los planos (no se llama a `FreeCAD.closeDocument`).

### Análisis automatizado de imágenes (analizar_imagen.bat)
Flujo de ida y vuelta con Gemini API para sustituir el copia-pega manual al
chat de Gemini.

- **Arrastrar imagen** sobre `analizar_imagen.bat` (o `analizar_imagen.bat foto.jpg`).
- El bat lanza `gemini_analyze.py` con Python del sistema (NO el de FreeCAD).
- Resultado: `test_data/<basename>_<modelo>_<vN>.json` y `<basename>_<modelo>_<vN>.raw.txt`
  (respuesta cruda de Gemini por si falla la validación).
- El JSON sale ya **normalizado** (la normalización se hace antes de guardar).
- **Naming**: `<basename>` viene de `os.path.basename(image_path)` (`gemini_analyze.py`
  L212). Si arrastras una imagen con nombre largo de catálogo (ej.
  `DOR067R_2_door_cupboard_..._open-700x700.jpg`), el JSON hereda esa cadena.
  Por ahora la convención es **renombrar la imagen a algo corto antes de
  arrastrarla** (`armario_rustico.jpg`). Decidido 2026-05-24 no añadir
  truncado ni rename-por-furniture_id automático; el usuario controla.

**Configuración (archivos en la raíz del proyecto, todos en .gitignore):**
- `.gemini_key` — API key (una línea). Obtener en https://aistudio.google.com/apikey.
- `.gemini_model` — lista de modelos disponibles, uno por línea. El que lleva
  el prefijo `*` (con o sin espacio detrás) es el activo. Para cambiar de modelo
  basta mover el `*` a otra línea. Líneas que empiezan por `#` o están vacías
  se ignoran; texto tras `#` en una línea de modelo es comentario inline.
  - Modelos relevantes para nuestro caso (imagen → JSON):
    - `gemini-3.1-pro-preview` (más potente, preview, más lento/caro)
    - `gemini-3.5-flash` (buen compromiso calidad/coste)
    - `gemini-2.5-pro` (estable, default histórico)
    - `gemini-2.5-flash`, `gemini-2.5-flash-lite` (baratos, peor en detalles)
  - Para listar modelos en vivo: ver `gemini_analyze.py` o llamar a `client.models.list()`.

**Versión del prompt en el sufijo:**
- Se extrae automáticamente de `prompts/CHANGELOG.md` parseando la primera
  línea `## vN`. Cuando se crea v9 y se actualiza el CHANGELOG, el sufijo
  del JSON cambia solo, sin tocar código.
- Tanto el bat como el `.py` parsean del mismo sitio (el `.py` es la fuente
  de verdad del nombre final; el bat solo muestra el preview).

**Dependencia:**
- `google-genai` instalado en `PROJECT_ROOT/lib/` con
  `pip install google-genai --target lib`. No va al Python del sistema ni al
  de FreeCAD; el script añade `lib/` a `sys.path` al arrancar.

**Validación post-Gemini:**
- Tras parsear y normalizar la respuesta, se llama al `validate()` del
  pipeline. Si falla, se guarda el JSON igualmente (etiquetado como "FALLO" en
  el log) para inspección. La respuesta cruda siempre se conserva en `.raw.txt`.

### Pipeline automatizado (generar_planos.bat)
- `generar_planos.bat` (raíz del proyecto): se le arrastra un JSON encima (o
  `generar_planos.bat ruta.json`). Pasa la ruta en la variable de entorno
  `OPENWOOD_JSON` y lanza `C:\Program Files\FreeCAD 1.1\bin\freecad.exe` con
  `generate_drawings.py`.
- Antes de abrir FreeCAD, el bat extrae el `furniture_id` del JSON vía PowerShell
  y muestra en el CMD la carpeta de salida y el nombre del PDF combinado.
  La misma info se repite al final, después de que FreeCAD se cierre.
- **No es headless:** la exportación PDF de TechDraw necesita la GUI, así que se
  usa `freecad.exe`. El headless real es fase futura.
- `generate_drawings.py` corre dentro de FreeCAD: lee `OPENWOOD_JSON`, valida,
  y por cada pieza genera geometría + plano + PDF en `output/<furniture_id>/`.
  El trabajo se lanza con `QTimer.singleShot` DESPUÉS de que arranque el bucle de
  eventos (para que el HLR asíncrono de TechDraw funcione).
- **FreeCAD se deja abierto** al terminar (tanto en éxito como en error) para
  poder revisar los planos generados. En error el traceback queda visible en la
  consola de FreeCAD.

### Output por mueble
```
output/<furniture_id>/
├── <piece_id>.FCStd          (modelo 3D + plano TechDraw, doc abierto en FreeCAD)
├── <piece_id>.pdf            (plano individual; se elimina si EXPORT_INDIVIDUAL_PDFS=False)
├── <piece_id>.glb            (mesh para el visor 3D Babylon; solo geometría)
├── <furniture_id>.pdf        (PDF combinado, una hoja por pieza)
└── <furniture_id>-assembly.FCStd   (si se generó con test_piece_generator)
```

### Exportación a glTF binario (.glb) para el visor 3D
Pipeline **independiente** del de planos. Se ejecuta antes, durante la
fase de revisión: el usuario ve el JSON de Gemini + GLBs en el frontend,
itera dimensiones, regenera GLBs. Cuando está conforme, lanza el
pipeline de planos por separado.

- **`generar_glbs.bat`** (raíz del proyecto): drag-and-drop de un JSON.
  Lanza `freecad.exe` con `generate_glbs.py`.
- **`generate_glbs.py`** (raíz del proyecto): corre dentro de FreeCAD,
  itera piezas y exporta `<piece_id>.glb` en `output/<furniture_id>/`.
  Opciones al inicio del script:
  - `SAVE_FCSTD = False` — pon a `True` para guardar también los `.FCStd`
    intermedios (útil para debug).
  - `CLOSE_DOCS = True` — cierra cada documento tras exportar para que
    FreeCAD no acumule docs al iterar. Pon a `False` si quieres
    inspeccionar manualmente las piezas.
  No ejecuta TechDraw ni PDF — solo geometría + GLB. Es notablemente
  más rápido que el pipeline de planos.
- **`glb_exporter.py`** (`freecad_generator/utils/`):
  `export_piece_glb(obj, glb_path)` produce un `.glb` monolítico **de
  una sola malla** por pieza. **Validado el 2026-05-22** con el
  `antique-pine-commode` (9 piezas, hasta 26 primitives por pieza
  fusionadas a 1; shader procedural de madera de Babylon ilumina
  correctamente). Pipeline híbrido (4 pasos):
  1. **`Import.export([part_feature], path.gltf)`** — exporter nativo
     de FreeCAD, el mismo que la GUI "File → Export → glTF". Produce
     `.gltf` + `.bin` con POSITION + NORMAL + TANGENT + TEXCOORD_0 +
     INDICES (todo lo que el shader de Babylon necesita), pero con una
     primitive por cada CARA del BRep (Seat Board → 7 primitives).
  2. **Post-procesado con `pygltflib` + `numpy`** (`_merge_primitives`):
     leemos cada accessor del binary blob con `_read_accessor`,
     concatenamos los arrays de POSITION / NORMAL / TANGENT /
     TEXCOORD_0, y reindexamos cada bloque de indices sumándole el
     `vertex_offset` acumulado.
  3. **Reconstrucción** (`_build_single_mesh_gltf`) de un glTF nuevo con
     un solo buffer + un solo Mesh + una sola Primitive que apunta a
     accessors unificados. Padding a 4 B entre attributes para cumplir
     la spec.
  4. **`gltf.save_binary(path.glb)`** serializa todo como `.glb`
     monolítico. Cleanup de los intermedios (`_cleanup_intermediates`
     borra el `.gltf` y cualquier `.bin*` asociado).
- **Por qué este pipeline híbrido y no otros** (descubierto iterando el
  2026-05-22):
  - **`Import.export([part], .glb)`** directo: produce una primitive
    por cada cara del BRep (Armrest con fillets → 16+ nodos hijos).
    Igual que el `.gltf` pero sin opción de post-procesar fácil.
  - **Construcción manual del glTF con `pygltflib`** (desde la
    topología cruda del mesh tessellated con MeshPart): funciona como
    geometría pero solo lleva POSITION + INDICES, sin normales.
    Babylon cae a flat-shading por defecto y eso rompe el shader
    procedural de madera. Visualmente OK pero **el shader explota**.
  - **`Import.export([mesh_feature], .glb)`**: OCAF lee `obj.Shape` que
    no existe en `Mesh::Feature` → "null shape" → .glb vacío.
  - **`Mesh.export(.glb)` o `.gltf`**: lanza "Cannot determine the mesh
    format from the file name" en FreeCAD 1.1 — la GUI lo soporta por
    otra vía no expuesta al API Python.
  - **`Import.export([part], .gltf)` + `pygltflib`-solo-empaquetar**:
    el .glb resultante sigue teniendo una primitive por cara (Babylon
    muestra un parent vacío con N hijos `*_primitive0..N-1`). El
    shader sí ilumina bien pero el árbol queda incómodo.
  - **`Import.export([part], .gltf)` + fusión con `pygltflib`+`numpy`**
    ✓ (esta versión): aprovechamos el export completo de FreeCAD
    (normales, tangentes, todo) Y consolidamos a una sola primitive.
- **Validación**: el .glb final debe existir y superar
  `_MIN_GLB_SIZE = 200 B`; si no, lanza `RuntimeError`
  (`generate_glbs.py` captura por-pieza y sigue con las demás).
- **Sin material/texture metadata** — solo geometría. La razón:
  - El JSON ya tiene el campo `piece["material"]`. El frontend lee
    ese campo y aplica la variante del shader procedural de madera de
    Babylon (Node Material Editor).
  - Duplicar el material en el `.glb` da dos fuentes de verdad.
- **Dependencia `pygltflib`** (obligatoria):
  `pip install pygltflib --target C:\Users\Oscar\Desktop\OpenWood\lib`.
  Trae deps transitivas (`dataclasses-json`, `marshmallow`, `wrapt`,
  …). `wrapt` viene con un `.pyd` compilado que probablemente no
  coincide con la Python de FreeCAD, pero tiene fallback pure-Python
  con `try/except ImportError`, así que no hace falta hacer nada
  especial.
- **Convenciones glTF↔Babylon**: la exportación de FreeCAD ya hace la
  conversión Z-up (CAD) → Y-up (glTF), validado por el usuario en el
  Babylon sandbox. Las unidades son metros (estándar glTF); Babylon
  interpreta directamente.
- **Flujo de usuario completo:**
  1. `analizar_imagen.bat` → JSON desde una foto del mueble (Gemini API).
  2. `generar_glbs.bat` → un `.glb` por pieza, para que el frontend los
     muestre en el visor 3D. Iterar este paso N veces mientras el
     usuario ajusta dimensiones.
  3. `generar_planos.bat` → planos técnicos PDF cuando el usuario está
     conforme con la geometría.

## Handoff al frontend

El visor 3D del frontend se monta en Babylon.js. La carpeta
**`for_frontend/`** es el contrato entre backend y frontend:

- `for_frontend/README.md` — schema del JSON, convenciones del GLB
  (Y-up, metros, single-mesh, solo geometría), cómo cargar el shader
  procedural, mapeo `material` → variantes del shader, dónde está el
  prompt de Gemini, y guía para que el equipo del frontend use este
  repo como contexto.
- `for_frontend/samples/armrest.glb` — un GLB real generado con el
  pipeline actual, para que el frontend pueda probar el viewer sin
  esperar a tener su propio backend funcionando.
- `for_frontend/shaders/Shader_Pine_01.json` — shader procedural de
  madera de pino (Node Material Editor de Babylon).

**Importante para futuros cambios en el backend**: cualquier cosa que
toque las convenciones del GLB (orientación, materiales, escala,
estructura del árbol) o el schema del JSON **debe actualizarse también
en `for_frontend/README.md`**. Ese archivo es la fuente de verdad para
el frontend y para cualquier IA assistant que trabaje en ese lado.

El frontend se encarga de:
- Llamar a Gemini con el prompt en `prompts/furniture_analysis_prompt.md`
  (versión activa v8).
- Tabla del JSON + edición de dimensiones.
- Viewer Babylon con cada `.glb` + shader aplicado por material.
- Disparar la generación de planos cuando el usuario esté conforme.

## Cómo ejecutar durante desarrollo

- **Pipeline de GLBs (revisión 3D):** arrastrar un JSON sobre `generar_glbs.bat`.
- **Pipeline completo de planos:** arrastrar un JSON sobre `generar_planos.bat`.
- **Piezas + ensamblaje (macro):** `test_piece_generator.py` — se copia a
  `C:\Users\Oscar\AppData\Roaming\FreeCAD\v1-1\Macro\` y se ejecuta desde
  **Macro → Macros → Ejecutar**. Hay otros macros de test (`test_views.py`,
  `test_dimensions.py`, etc.) para probar pasos sueltos.
- Tras editar un script de test hay que volver a copiarlo a la carpeta de macros.
- Si se cambió un módulo de `freecad_generator/`, reiniciar FreeCAD (caché de módulos).
- `test_validator.py` se ejecuta con Python del sistema (no necesita FreeCAD):
  `python test_validator.py test_data/bookcase.json`.

## Estructura actual

```
OpenWood/
├── CLAUDE.md
├── PROJECT.md
├── generate_drawings.py        ← script de entrada del pipeline de planos
├── generar_planos.bat          ← lanzador de planos (arrastrar JSON encima)
├── generate_glbs.py            ← script de entrada del pipeline de GLBs
├── generar_glbs.bat            ← lanzador de GLBs (arrastrar JSON encima)
├── gemini_analyze.py           ← análisis de imagen con Gemini API
├── analizar_imagen.bat         ← lanzador de análisis (arrastrar imagen)
├── for_frontend/               ← handoff al frontend (visor 3D Babylon)
│   ├── README.md               ← schema JSON, convenciones GLB, shader…
│   ├── samples/armrest.glb     ← GLB de ejemplo
│   └── shaders/Shader_Pine_01.json ← shader procedural de pino
├── .gemini_key                 ← API key (NO commitear, en .gitignore)
├── .gemini_model               ← lista de modelos disponibles, marcar con '*'
├── test_env.py
├── test_validator.py
├── test_box_generator.py
├── test_feature_generator.py
├── test_cylinder_generator.py
├── test_piece_generator.py     ← macro: diálogo JSON + piezas + ensamblaje
├── test_views.py               ← macro de prueba de views.py
├── test_dimensions.py          ← macro de prueba de dimensions.py
├── prompts/
│   ├── furniture_analysis_prompt.md  ← prompt activo (v8)
│   ├── CHANGELOG.md
│   └── versions/                     ← v1 … v8 archivadas
├── test_data/                  ← norraker_bench, bookcase, TestStool(_Angle),
│                                  Table_3 … Table_7 .json
├── output/                     ← <furniture_id>/ por mueble
├── lib/                        ← pypdf 6.x (pip install pypdf --target lib/)
└── freecad_generator/
    ├── __init__.py
    ├── utils/
    │   ├── __init__.py
    │   ├── json_validator.py
    │   ├── exporter.py
    │   ├── glb_exporter.py
    │   └── normalize_orientation.py
    ├── generators/
    │   ├── __init__.py
    │   ├── box_generator.py
    │   ├── cylinder_generator.py
    │   ├── feature_generator.py
    │   ├── piece_generator.py
    │   └── assembly_generator.py
    └── drawings/
        ├── __init__.py
        ├── views.py
        ├── dimensions.py
        ├── title_block.py
        ├── drawing_generator.py
        └── templates/
            └── A4_Landscape_ISO5457_minimal.svg  ← plantilla personalizada
```
