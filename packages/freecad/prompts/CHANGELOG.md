# Prompt Changelog — furniture_analysis_prompt

El prompt activo siempre es `furniture_analysis_prompt.md`.
Cada versión archivada se guarda en `versions/` con el prefijo `vN_`.

---

## v13 — hardware sin enum `type`, incluye tornillería
**Archivo activo:** `furniture_analysis_prompt.md` (la v12 está archivada en
`versions/v12_furniture_analysis_prompt.md`).

**Motivo:** la clasificación por `type` (`bisagra|pomo|tirador|cerradura|otro`)
era demasiado restrictiva. Hay muchísimos elementos no-madera visibles en
un mueble (clavijas metálicas decorativas, escuadras, refuerzos, patas
metálicas atornilladas, etc.) que no caen limpiamente en ese enum y
tenían que ir como `otro`. Además v10 EXCLUÍA explícitamente la
tornillería ("commodity items"), pero para un presupuesto realista el
carpintero quiere ver los tornillos visibles (especialmente los de
ensamble o decorativos, que ya elige y paga aparte).

**Cambios respecto a v12:**
- **Hardware `type` ELIMINADO del schema.** Una entrada de hardware ahora
  tiene solo `piece_id` + `name` + `quantity` + `description` (opcional).
  El campo `name` en castellano describe qué es la pieza ("Bisagra de
  latón", "Tornillo cabeza Phillips", "Escuadra metálica", …) — sin
  enum cerrado limita la flexibilidad para hardware atípico.
- **Tornillería INCLUIDA**: revertida la regla "Exclude fasteners" de v10.
  Cualquier tornillo, clavo, grapa o brad visible se incluye en
  `hardware`. Si hay varios iguales (típico) se agrupan con `quantity`.
- **Hardware section reescrita**: definición ampliada ("anything visible
  that is NOT manufactured by the carpenter from wood"), las reglas
  quedan más cortas (5 bullets en vez de 7), sin enum.
- **Output schema**: `hardware[].type` quitado. Cualquier referencia a
  `hardware.type` en Language conventions también eliminada.

**Cambios de código asociados:**
- `freecad_generator/utils/json_validator.py`:
  - Constante `VALID_HARDWARE_TYPES = {...}` eliminada.
  - `_validate_hardware_item` ya no comprueba `type`. Sigue validando
    `piece_id`, `name`, `quantity` y la unicidad cross-array de
    `piece_id`.

**Retrocompatibilidad:**
- JSONs v10-v12 con `hardware[].type` seguían validando porque el
  validator antes EXIGÍA `type`. Ahora ese campo es **ignorado** (no
  rechazado, simplemente no lo validamos). Los JSONs v10-v12 que tengan
  `type` siguen funcionando — el frontend tendrá que decidir si los
  muestra o los ignora.
- JSONs v8/v9 sin `hardware` siguen siendo válidos (retrocompat completa).

**Riesgos y mitigaciones:**
- *Gemini explota con docenas de tornillos individuales en piezas
  complejas*: la regla "group identical items with `quantity`" ya lo
  cubre. Si empíricamente aparecen entradas redundantes (3 entradas
  separadas para 3 tornillos iguales), reforzamos el agrupamiento.
- *Frontend pierde categorización para iconos/filtros*: el frontend
  puede heurísticamente detectar tornillería por el `name` (contiene
  "tornillo", "clavo", "grapa", …) si necesita iconizar. Decisión del
  frontend, no del backend.

**Pendiente de probar:** regenerar un JSON sobre una foto con tornillería
visible (mueble rústico con tornillos decorativos, escuadras metálicas,
etc.) y verificar que Gemini incluye los elementos con `name`
descriptivo sin necesidad de `type`.

---

## v12 — material enum ampliado a lista de maderas españolas
**Archivo activo:** `furniture_analysis_prompt.md` (la v11 está archivada en
`versions/v11_furniture_analysis_prompt.md`).

**Motivo:** la lista de materiales de v9-v11 era demasiado pobre para un
carpintero hispanohablante: 5 maderas/tableros + `acero` + `desconocido`.
El frontend muestra el `material` directamente y los usuarios
del taller esperan una taxonomía más rica (variedades comunes de madera
maciza y tableros derivados).

**Cambios respecto a v11:**
- **Nueva sección `## Material rules`** entre Hardware rules y Output
  schema con el enum pelado + 3 reglas cortas (elige uno, fallback si
  pintado opaco, solo para `pieces`). Decidido NO incluir descripciones
  visuales de cada material — Gemini ya las conoce de su pre-training,
  añadirlas sesga el match a la descripción literal y compite por
  atención con el resto del prompt. Si en pruebas Gemini no distingue
  entre dos materiales similares (cerezo vs castaño, etc.) se puede
  añadir una nota corta entonces.
- **Enum `material` ampliado a 10 valores** (slug snake_case ASCII):
  - **Maderas macizas** (nuevas): `roble` (era `roble_macizo`), `haya`,
    `nogal`, `cerezo`, `castano` (ñ→n).
  - **Tableros derivados**: `contrachapado`, `mdf`, `aglomerado` (igual
    que v11), + `tablero_alistonado` (nuevo: tablero de listones de
    madera maciza encolados).
  - **Eliminados**: `roble_macizo` (renombrado a `roble`, "macizo" es
    redundante porque las maderas del enum son todas macizas a menos
    que sean explícitamente tableros); `acero` (no es una opción
    realista para `pieces` de carpintería de madera; piezas metálicas
    van a `unsupported_pieces` o `hardware` según corresponda);
    `desconocido` (v12 enfatiza "elige siempre la más adecuada", no
    se permite no decidir).
- **Schema actualizado**: nuevo enum en `pieces[].material`. El campo
  `material` sigue siendo solo de `pieces`, NO de `hardware` (ahí se
  usa el enum `bisagra|pomo|tirador|cerradura|otro` para `type`, sin
  campo material).
- **Convención de slugs reforzada**: el material es un IDENTIFICADOR
  TÉCNICO en snake_case ASCII, no la etiqueta humana. El frontend
  mapea `castano` → "Castaño", `tablero_alistonado` → "Tablero
  alistonado".

**Cambios de código asociados:**
- `freecad_generator/utils/json_validator.py`: ningún cambio necesario
  (el validator no verifica el contenido de `material`, solo es opcional).
  Si en el futuro queremos enforce el enum cerrado, añadiríamos
  `VALID_MATERIALS = {...}` y validación en `_validate_piece`.
- `for_frontend/README.md`: actualizar la tabla de shaders procedurales
  para añadir los nuevos materiales (haya, nogal, cerezo, castaño,
  tablero alistonado). Solo `pino` tiene shader implementado todavía
  (`shaders/Shader_Pine_01.json`). El frontend deberá crear variantes
  para el resto siguiendo el template.

**Riesgos y mitigaciones:**
- *Gemini sigue usando siempre `pino`*: por eso añadimos las
  descripciones visuales por material en `## Material rules`. Si
  empíricamente sigue pasando, podemos reforzar con un ejemplo
  "look at the colour and grain pattern carefully — a uniform red-brown
  with fine grain is `cerezo`, not `pino`".
- *JSONs v9-v11 con `roble_macizo`/`acero`/`desconocido` ya no validan*:
  el validator no enforce el enum, así que técnicamente siguen
  funcionando. Pero el frontend ya no los reconocerá si actualiza al
  enum v12. Si hay que regenerar JSONs viejos, basta volver a pasar
  la foto por `analizar_imagen.bat`.

**Pendiente de probar:** regenerar 2-3 JSONs de muebles que probaron
v11 con maderas no-pino visibles (Stool_A si lo tomó como roble,
Retrete_2 si es pino claro, algún mueble de nogal/cerezo si tenemos
foto) y verificar:
- (a) Gemini elige correctamente la madera por características visuales,
  no se queda en `pino` por defecto.
- (b) El JSON resultante valida con el validator existente.

---

## v11 — `piece_id` + `name` también en `hardware`
**Archivo activo:** `furniture_analysis_prompt.md` (la v10 está archivada en
`versions/v10_furniture_analysis_prompt.md`).

**Motivo:** v10 introdujo `hardware` con solo `type` + `quantity` +
`description`. Para que el frontend pueda renderizar `pieces` y
`hardware` juntos en una sola tabla de presupuesto (mismo componente,
misma estructura de fila), las entradas de hardware necesitan los
mismos identificadores que las piezas — `piece_id` (clave) y `name`
(texto humano).

**Cambios respecto a v10:**
- **Hardware rules:** nueva regla que exige `piece_id` (kebab-case slug
  derivado de `name`, accents stripped, ASCII) + `name` (castellano)
  por cada entrada. **Unicidad cross-array**: `piece_id` debe ser único
  contra el conjunto unión de `pieces` y `hardware`.
- **Schema:** entrada de `hardware` pasa de 3 a 5 campos
  (`piece_id`, `name`, `type`, `quantity`, `description`). Mismo orden
  visual que un piece (id primero, nombre después, luego metadata).
- **Language conventions:** `hardware.name` añadido a la lista de
  campos en castellano; el slug del `piece_id` de hardware se deriva
  igual que el de pieces.
- **Output rules:** "Every `piece_id` must be unique" reforzado a
  "unique across both `pieces` and `hardware`".

**Cambios de código asociados:**
- `freecad_generator/utils/json_validator.py`:
  - `_validate_hardware_item` ahora exige `piece_id` y `name` (strings
    no vacíos).
  - El loop principal de `validate()` añade cada `hardware[*].piece_id`
    al set `ids_seen` y rechaza colisiones con piezas — error claro
    ("piece_id duplicado: '...' aparece en pieces y hardware").
- `for_frontend/README.md`: schema actualizado, nota sobre la tabla
  unificada.

**Retrocompatibilidad:** JSONs v8/v9 (sin `hardware`) siguen siendo
válidos. JSONs v10 (`hardware` sin `piece_id`/`name`) **rompen** —
no se han producido en producción todavía (v10 estaba pendiente de
test inicial), así que el coste es nulo.

**Pendiente de probar:** mismo plan que v10 — generar un JSON con
`analizar_imagen.bat` sobre una foto con herrajes visibles y verificar
que `hardware[*].piece_id` y `name` salen bien formados, sin
colisiones con piezas.

---

## v10 — herrajes visibles para el presupuesto
**Archivo activo:** `furniture_analysis_prompt.md` (la v9 está archivada en
`versions/v9_furniture_analysis_prompt.md`).

**Motivo:** la finalidad del proyecto es generar presupuestos rápidos a partir
de una foto. Hasta v9, Gemini solo identificaba piezas fabricadas en madera
(`pieces` + `unsupported_pieces`). Faltan los herrajes (bisagras, pomos,
tiradores, cerraduras…) que el carpintero compra ya hechos — son una parte
del coste del mueble que el presupuesto tiene que cubrir.

**Cambios respecto a v9:**
- **Paso 7 nuevo** en la metodología: identificar herrajes visibles tras la
  decomposición estructural. Aislado al final para que no interfiera con el
  reconocimiento de piezas (steps 1-6 quedan idénticos).
- **Nueva sección `## Hardware rules`** entre Feature rules y Output schema,
  con:
  - Definición operativa: herraje = se compra, no se fabrica.
  - Regla "solo visible" (mismo principio que la decomposición estructural).
  - Regla negativa explícita: si vas a meter una bisagra como `box`, **stop**
    — va en `hardware`.
  - Tornillería **excluida** explícitamente (tornillos, clavos, grapas,
    cola…): commodity, no afecta al presupuesto, alta probabilidad de
    alucinación si se pide.
  - Joinery de madera (espigas, cabillas) NO es hardware — va en
    `analysis_notes` si procede.
  - Agrupación por identidad/cantidad (4 pomos iguales → un item con
    `quantity: 4`).
- **Nuevo campo `hardware`** en el schema:
  ```
  "hardware": [
    { "type": "<bisagra|pomo|tirador|cerradura|otro>",
      "quantity": <int>,
      "description": "<en castellano: acabado, tamaño, otras pistas para el presupuesto>" }
  ]
  ```
- **Convención de idiomas actualizada**: `hardware.description` en castellano,
  `hardware.type` en castellano (es un enum cerrado en español por
  coherencia con `material` — `bisagra`, `pomo`, …).
- **Regla en Output rules**: `hardware` es `[]` cuando no hay nada visible.
  Refuerzo explícito de "no inventar herrajes" para evitar alucinaciones del
  estilo "este mueble debe tener X bisagras".

**Cambios de código asociados:**
- `freecad_generator/utils/json_validator.py`: validación opcional del campo
  `hardware` (`VALID_HARDWARE_TYPES`, función `_validate_hardware_item`).
  Retrocompatible: JSONs sin `hardware` siguen siendo válidos.
- `for_frontend/README.md`: actualizar para que el frontend conozca el
  nuevo campo y pueda mostrarlo en la lista de compra (pendiente en
  este commit).

**Riesgos identificados y mitigaciones:**
- *Gemini intenta modelar un pomo como `box`*: regla negativa explícita en
  Hardware rules.
- *Alucina tornillería/clavos*: excluidos explícitamente.
- *Baja la calidad del análisis estructural por "atención" desviada*:
  hardware identification colocada como **paso 7**, después de los pasos
  estructurales, como sección separada — la metodología 1-6 no cambia
  literalmente nada.

**Pendiente de probar:** generar un JSON con `analizar_imagen.bat` sobre una
foto con herrajes claros (idealmente la misma silla cómoda con sus bisagras
visibles) y verificar (a) que `hardware` aparece correctamente poblado y
(b) que la decomposición de `pieces` se mantiene igual de fiable que en v9.

---

## v9 — outputs visibles en castellano
**Archivo activo:** `furniture_analysis_prompt.md` (la v8 está archivada en
`versions/v8_furniture_analysis_prompt.md`).

**Motivo:** el frontend de OpenWood es para usuario hispanohablante.
`furniture_name`, piece `name` y `material` se muestran tal cual en la tabla
del visor, así que tienen que salir en castellano de Gemini. El prompt sigue
en inglés (más fiable para instrucciones técnicas largas); solo cambian las
convenciones del output.

**Cambios respecto a v8:**
- Nueva subsección "Language conventions for the output" en `## Output schema`.
- Schema reformulado para anotar en qué idioma va cada campo:
  - **Castellano:** `furniture_name`, piece `name`, `material`,
    `unsupported_pieces.name`, `unsupported_pieces.description`,
    `analysis_notes`.
  - **Inglés (enums técnicos):** `unit`, `type`, `shape`, edge groups, feature
    `type` strings, `face`, `axis`, `high_side`, `subtype`. No cambian — son
    identificadores consumidos por el backend.
- **`material` ahora es un enum cerrado en castellano:**
  - `solid_oak` → `roble_macizo`
  - `plywood` → `contrachapado`
  - `mdf` → `mdf` (acrónimo)
  - `particle_board` → `aglomerado`
  - `pine` → `pino`
  - `steel` → `acero`
  - `unknown` → `desconocido`
- `furniture_id` y `piece_id` se derivan del nombre en castellano (kebab-case
  con acentos sustituidos por sus equivalentes ASCII, ñ → n). Ejemplos en el
  prompt: "Silla de brazos de pino" → `silla-de-brazos-de-pino`,
  "Pata delantera" → `pata-delantera`, "Reposabrazos" → `reposabrazos`.
- Pequeño ejemplo de salida con las convenciones aplicadas, al final de
  `## Output schema`.

**Sin cambios en el resto del prompt** (metodología de análisis, shape rules,
feature rules y `angle_cut` quedan exactamente igual que en v8).

**Cambios de código asociados:** ninguno por ahora. La pipeline trata
`furniture_id`, `piece_id` y `material` como strings opacas y los usa para
nombres de carpetas/archivos sin transformarlos. El frontend tiene
que actualizar su mapeo `material → variante del shader` al nuevo enum en
castellano — ver `for_frontend/README.md`.

**Pendiente de probar:** generar un JSON nuevo con `analizar_imagen.bat` y
verificar que el pipeline existente (`generar_glbs.bat`, `generar_planos.bat`)
funciona sin cambios con los nuevos slugs en castellano.

---

## v8 — travesaño contra pata inclinada SIEMPRE en trapecio
**Archivo:** `versions/v8_furniture_analysis_prompt.md`

**Motivo:** Con la v7 las patas salían bien (romboides), pero Gemini dejó de
modelar los travesaños como trapecios — los hizo cajas a escuadra y lo razonó en
las notas: *"keeping the complex geometry isolated to the legs"*. Es la errata
de siempre ("el ángulo se hace en el ensamblaje") con otro disfraz: la unión
pata–travesaño es compartida, el travesaño carga su parte del ángulo.

**Cambios respecto a v7:**
- Regla explícita: un travesaño/larguero que topa contra una pata inclinada
  SIEMPRE tiene los extremos en ángulo (trapecio), nunca una caja a escuadra. No
  se puede "aislar la geometría compleja en las patas". Condicional: si las
  patas no están inclinadas, los travesaños sí son cajas a escuadra.

**Sin cambios de código.**

**Probado y dado por bueno:** mesa de caballete → 3 tablas superiores
detectadas correctamente, ángulos de patas (romboides) y travesaños (trapecios)
correctos. v8 es la versión aceptada del prompt.

**No abordado:** la sobre-interpretación / conteo de piezas centrales (3 postes
donde hay 1) — no es fiable de arreglar por prompt; se deja para el paso de
verificación del usuario o para una prueba con varias fotos.

**Estado (2026-05-22): ✅ BASELINE ESTABLE.** El pipeline completo (GLBs +
planos + handoff frontend) está validado contra JSONs producidos por esta
versión del prompt. Cualquier revisión futura debe partir de aquí y
demostrar paridad antes de sustituirla.

---

## v7 — regla explícita de `high_side` para la pata
**Archivo:** `versions/v7_furniture_analysis_prompt.md`

**Motivo:** Con la v6, Gemini volvió a confundir pata y travesaño — modeló las
patas como trapecios (los dos `angle_cut` con el mismo `high_side`) cuando una
pata splayed es un romboide. El prompt daba la regla explícita de `high_side`
solo para el travesaño; para la pata solo describía la forma ("cortes
paralelos"), y Gemini no traducía eso de forma fiable a valores de `high_side`.

**Cambios respecto a v6:**
- Regla explícita y concreta para la pata: los dos `angle_cut` usan el mismo
  `axis` y `high_side` OPUESTOS (uno `min`, uno `max`) → cortes paralelos →
  romboide. Simétrica a la regla del travesaño (mismo `high_side` → trapecio).
- Regla rápida en un sitio: pata → `high_side` opuesto; travesaño → `high_side`
  igual.
- Empujón de conteo: contar cada tabla en superficies de tablones paralelos
  (N huecos → N+1 tablas). Mejora parcial — el conteo fiable depende del paso
  de verificación del usuario.

**Sin cambios de código.**

---

## v6 — `angle_cut` con `tilts` (un plano por corte)
**Archivo:** `versions/v6_furniture_analysis_prompt.md`

**Motivo:** Con la v5, Gemini detectaba splay compuesto y lo modelaba con DOS
features `angle_cut` sobre la misma cara. El generador los aplicaba como dos
booleanos encadenados → la cara extremo salía con DOS planos (tejado a dos
aguas), que no apoya contra el tablero. Un extremo cortado debe ser un único
plano. Además Gemini sobre-detectaba el splay compuesto donde no lo había.

**Rediseño de `angle_cut`** (schema + generador + validador):
- `angle_cut` pasa de `{angle, axis, high_side}` a `{face, tilts:[...]}`.
- `tilts` es una lista de 1-2 entradas `{axis, angle, high_side}`. El generador
  combina todas las inclinaciones en UN solo plano y hace UN solo booleano.
  1 tilt = corte simple; 2 tilts = inglete compuesto (una sola cara plana).

**Cambios del prompt respecto a v5:**
- Formato `tilts` en el schema de salida y en las formas de feature.
- Splay tratado como de UN solo eje: `tilts` con exactamente UNA entrada. No se
  pide a Gemini detectar splay compuesto — el caso compuesto raro se corrige en
  la verificación del usuario. Esto quita presión de detección y evita falsos
  positivos.

**Cambios de código asociados:**
- `feature_generator.py`: `apply_angle_cut` construye un plano único desde
  `tilts` (soporta 1 o 2 tilts) y hace un solo `cut`.
- `json_validator.py`: valida el nuevo formato `tilts` (1-2 entradas, ejes
  distintos, eje en el plano de la cara).
- `PROJECT.md`: schema de `angle_cut` actualizado.
- JSON de prueba migrados al nuevo formato (`TestStool_Angle`, `Table_3`,
  `Table_4`; en `Table_4` las patas se dejan de un solo eje).

---

## v5 — `drawing` fuera del prompt
**Archivo:** `versions/v5_furniture_analysis_prompt.md`

**Motivo:** El bloque `drawing` (vistas, A3/A4, `show_dimensions`) no es una tarea
de visión — es una decisión de presentación que se genera con una regla
determinista. Lo debe inyectar el pipeline tras la verificación de piezas por el
usuario (que además puede añadir piezas, las cuales tampoco tendrían `drawing`).
Sacarlo del prompt simplifica el schema de salida y deja a Gemini centrado en
identificar piezas.

**Cambios respecto a v4:**
- Eliminado el objeto `drawing` del schema de salida.
- Nueva regla de salida: no incluir el campo `drawing`.

**Cambios de código asociados:**
- `json_validator.py`: `drawing` pasa a ser opcional (se valida solo si está
  presente). Retrocompatible con los JSON que sí lo traen.
- `PROJECT.md`: `drawing` marcado como campo que inyecta el pipeline, no Gemini.

**Pendiente:** el pipeline debe inyectar el `drawing` por defecto (paso futuro,
parte de la generación de planos).

---

## v4 — coherencia de ángulos, joinery, conservadurismo
**Archivo:** `versions/v4_furniture_analysis_prompt.md`

**Motivo:** Pruebas con una mesa/banco de caballete (trestle) revelaron tres
problemas: (1) las patas y los travesaños salían con ángulos distintos (pata
10°, cross-stretcher 5°) y no encajaban; (2) Gemini modelaba las clavijas de las
uniones de caja y espiga como `hole`, y las ponía en la pieza equivocada; (3)
Gemini inventaba estructura oculta (cleats, posts) y contaba piezas de más.

**Cambios respecto a v3:**
- **Coherencia de ángulos:** instrucción de decidir el ángulo de splay UNA vez y
  reusar el mismo valor en todas las piezas que se acoplan.
- **Joinery ≠ hole:** las clavijas/espigas visibles de uniones no se modelan como
  `hole` (no se sabe profundidad ni a qué pieza pertenecen) — van a
  `analysis_notes`. El `hole` se reserva para agujeros funcionales abiertos.
- **Conservadurismo:** directiva de modelar solo lo claramente visible, no
  inventar estructura oculta; ante piezas tapadas, interpretación mínima.

**Sin cambios de código.** Limitación conocida no resuelta: el splay compuesto
(patas que se inclinan en dos direcciones a la vez) no se captura del todo con
`angle_cut` de un solo eje.

---

## v3 — angle_cut: distinción pata vs. travesaño
**Archivo:** `versions/v3_furniture_analysis_prompt.md`

**Motivo:** Con la v2, Gemini modelaba correctamente las patas inclinadas
(prisma en paralelogramo) pero arrastraba esa misma lógica a los travesaños,
generándolos también como paralelogramos. Un travesaño que une dos patas
inclinadas conecta patas que se inclinan en sentidos opuestos → es un trapecio
(cortes en espejo), no un paralelogramo. Verificado en FreeCAD: corrigiendo el
`high_side` el travesaño sale como trapecio correcto.

**Cambios respecto a v2:**
- Nueva subsección "angle_cut: splayed legs vs. connecting stretchers" en las
  reglas de features.
- Explica la distinción: pata = prisma en paralelogramo (cortes paralelos);
  travesaño entre patas inclinadas = trapecio (cortes en espejo, los dos
  extremos con el mismo `high_side`, se ensancha hacia el extremo abierto del
  splay).

**Sin cambios de código:** el generador (`feature_generator.py`) y el validador
ya producían la geometría correcta — el fallo eran los valores del JSON de
Gemini, no el pipeline.

---

## v2 — feature `angle_cut`
**Archivo:** `versions/v2_furniture_analysis_prompt.md`

**Motivo:** Gemini clasificaba patas inclinadas y travesaños con extremos cortados
en ángulo como `box`, justificando que el ángulo "se haría en el ensamblaje". El
ángulo de corte es geometría de la pieza y debe ir en la lista de corte — el
carpintero lo necesita para cortar las piezas antes de ensamblar.

**Cambios respecto a v1:**
- Nueva feature `angle_cut` en las reglas de features y en el schema de salida.
- Directiva explícita: un extremo cortado en ángulo es geometría de la pieza, NO
  se difiere al ensamblaje.
- Aclaración: cuando una pieza tiene `angle_cut`, las dimensiones del `box` son
  las de la tabla de stock (rectangular, antes del corte).
- Paso 6 de la metodología ahora menciona inspeccionar extremos cortados en ángulo.

**Pendiente:** implementar `angle_cut` en `json_validator.py` y `feature_generator.py`.

---

## v1 — initial version
**Archivo:** `versions/v1_furniture_analysis_prompt.md`

Prompt inicial. Diseñado para foto real de mueble como entrada.

**Decisiones de diseño:**
- Entrada: foto real (no diagramas de montaje).
- Piezas no representables como `box`/`cylinder` → `unsupported_pieces[]`.
- Campo extra `analysis_notes` para asunciones, joinery, ambigüedades.
- Convención de dimensiones: `height` = extensión vertical, `length` = mayor horizontal, `width` = menor horizontal.
- Salida JSON pura (sin markdown, sin comentarios).
- Bloque `drawing` con regla determinista: A3 si alguna dimensión > 600mm, si no A4.

**Probado con:**
- Bookcase asimétrico con patas metálicas → JSON válido, geometría coherente, patas cilíndricas correctas.
- Taburete redondo de pino → detectó fillet en arista superior del asiento cilíndrico.

**Limitaciones detectadas:**
- Pendiente probar con muebles con biseles (chamfer) y piezas curvas.
