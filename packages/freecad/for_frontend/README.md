# OpenWood — Handoff al frontend

Esta carpeta agrupa todo lo que necesitas para construir el visor 3D
del frontend de OpenWood. Está pensada para ir junto al resto del
proyecto y para que tu **Claude Code** pueda leer este README como
contexto.

## Qué hay aquí

```
for_frontend/
├── README.md                       ← este archivo
├── samples/
│   └── armrest.glb                 ← un GLB real de los que genera el backend
└── shaders/
    └── Shader_Pine_01.json         ← shader procedural de madera (pino)
```

## Contexto del proyecto

OpenWood genera planos técnicos de mobiliario a partir de una foto. El
flujo de usuario:

1. **Foto del mueble** → llamada a Gemini con un prompt específico que
   devuelve un JSON con las piezas (dimensiones, material, features, …).
2. **JSON** → backend genera un `.glb` por pieza (geometría 3D).
3. **Frontend (tú)**: muestra el JSON en formato tabla + un visor 3D que
   carga cada `.glb` con el shader de madera aplicado. El usuario puede
   iterar dimensiones; cuando esté conforme, dispara la generación de
   planos.
4. **JSON final** → backend genera planos PDF.

**Tu parte:** llamada a Gemini (paso 1) + viewer/tabla/iteración (paso 3).
**Nuestra parte (backend Python/FreeCAD):** generación de GLBs (paso 2) y
planos (paso 4). Listos. Se invocan con dos `.bat` que reciben un JSON:
`generar_glbs.bat <json>` y `generar_planos.bat <json>`.

## El GLB de ejemplo: `samples/armrest.glb`

Es el brazo de silla del mueble de prueba "Antique Pine Commode Chair".
Pruébalo en https://sandbox.babylonjs.com/ arrastrándolo dentro.

Convenciones que se cumplen en TODOS los GLB que genera el backend:

- **Una sola malla por pieza**: un Node, un Mesh, una Primitive. El
  nombre del Node y del Mesh es el `Label` del Part en FreeCAD (que sale
  del `piece["name"]` del JSON).
- **Attributes**: `POSITION`, `NORMAL`, `INDICES`. No hay `TEXCOORD_0`
  ni `TANGENT` (el shader es procedural sobre `worldPosition`, no
  necesita UVs ni tangentes).
- **Coords**: glTF estándar, **Y-up, right-handed**. El BRep de FreeCAD
  (Z-up) se rota -90° alrededor de X durante el export.
- **Unidades**: **metros**. FreeCAD escala mm → m al exportar. Una
  pieza de 450 mm = 0.45 unidades en el GLB.
- **Sin material/texture metadata**. El GLB es solo geometría; el
  frontend decide qué shader aplicar leyendo el campo `material` del
  JSON de la pieza.
- **Una sola Primitive**: el exporter nativo de FreeCAD genera una
  primitive por cara del BRep (Armrest con fillets → 26 primitives). El
  backend las fusiona en una sola post-export. Por eso ves "Armrest" sin
  hijos `_primitive0..N` en el árbol del sandbox.

## El shader: `shaders/Shader_Pine_01.json`

Material procedural de madera de pino, hecho en el **Node Material
Editor** de Babylon. Para cargarlo y aplicarlo:

```javascript
const mat = await BABYLON.NodeMaterial.ParseFromFileAsync(
    "pineWood",
    "shaders/Shader_Pine_01.json",
    scene,
);
mesh.material = mat;
```

### Cómo funciona

Es PBR (`PBRMetallicRoughnessBlock`) con un `baseColor` procedural:

1. Toma la `worldPosition` del fragmento.
2. La distorsiona con un Simplex/Perlin 3D (`WarpNoise`, freq=6, amp=3).
3. Suma dos octavas de FBM noise (`FbmNoise1` freq=4 amp=0.6 +
   `FbmNoise2` freq=16 amp=0.25) a la coord distorsionada.
4. Calcula un "radio" en esa coord deformada y aplica `mod` para crear
   anillos repetidos (`ringFreq`=3).
5. `Lerp` entre dos colores (claro y oscuro) según la posición en el
   anillo.

Resultado: vetas concéntricas con variación natural, sin texturas.

### Cómo crear variantes para otras maderas

El shader actual es pino claro. Para `solid_oak`, `walnut`, etc. hay
dos caminos:

**A.** Duplicar el JSON y editar los valores (un shader por madera).
Más simple, archivos versionados independientes.

**B.** Cargar el pino y modificar en runtime los `InputBlock` por
nombre. Más DRY, un solo asset.

Los parámetros relevantes (id del block en el JSON):

| id   | nombre del block | qué controla | valor pino actual |
|------|------------------|--------------|-------------------|
| 1303 | Color3 (left)    | tono claro de la veta  | `[0.93, 0.80, 0.51]` |
| 1304 | Color3 (right)   | tono oscuro de la veta | `[0.86, 0.67, 0.36]` |
| 1330 | ringFreq         | frecuencia de los anillos | `3` |
| 1321 | warpFreq         | frecuencia de la distorsión | `6` |
| 1322 | warpAmp          | amplitud de la distorsión | `3` |
| 1323 | fbmFreqLo        | freq de la octava de detalle bajo | `4` |
| 1324 | fbmAmpLo         | amp de la octava de detalle bajo  | `0.6` |
| 1328 | fbmFreqHi        | freq de la octava de detalle alto | `16` |
| 1329 | fbmAmpHi         | amp de la octava de detalle alto  | `0.25` |

Mapeo `material` → colores aproximados (valores de partida, ajustar a
ojo comparando con fotos de cada madera). Los `material` que produce
Gemini son del enum cerrado del prompt v12 (snake_case ASCII):

| `material`            | madera / tablero            | claro                | oscuro               | sugerencia anillos |
|-----------------------|-----------------------------|----------------------|----------------------|--------------------|
| `pino`                | pino                        | `[0.93, 0.80, 0.51]` | `[0.86, 0.67, 0.36]` | freq 3,  amp warp 3 |
| `roble`               | roble                       | `[0.78, 0.62, 0.42]` | `[0.55, 0.40, 0.24]` | freq 4,  amp warp 2 |
| `haya`                | haya                        | `[0.92, 0.80, 0.66]` | `[0.78, 0.62, 0.48]` | freq 6,  amp warp 1 |
| `nogal`               | nogal                       | `[0.45, 0.30, 0.18]` | `[0.22, 0.13, 0.08]` | freq 3,  amp warp 4 |
| `cerezo`              | cerezo                      | `[0.78, 0.50, 0.36]` | `[0.55, 0.30, 0.20]` | freq 5,  amp warp 2 |
| `castano`             | castaño                     | `[0.70, 0.50, 0.30]` | `[0.45, 0.30, 0.18]` | freq 4,  amp warp 2 |
| `contrachapado`       | contrachapado (laminado)    | `[0.85, 0.70, 0.50]` | `[0.70, 0.55, 0.35]` | freq 8,  amp warp 1 |
| `mdf`                 | MDF (sin veta)              | `[0.72, 0.55, 0.36]` | `[0.65, 0.48, 0.30]` | freq 1,  amp warp 0 |
| `aglomerado`          | aglomerado (chips)          | `[0.80, 0.65, 0.45]` | `[0.55, 0.40, 0.25]` | freq 6,  amp warp 5 |
| `tablero_alistonado`  | tablero alistonado (tiras)  | `[0.85, 0.70, 0.50]` | `[0.65, 0.50, 0.35]` | freq 10, amp warp 1 |

**Etiquetas humanas para la UI** (el JSON solo lleva el slug):
`pino` → "Pino", `roble` → "Roble", `haya` → "Haya", `nogal` → "Nogal",
`cerezo` → "Cerezo", `castano` → "Castaño", `contrachapado` →
"Contrachapado", `mdf` → "MDF", `aglomerado` → "Aglomerado",
`tablero_alistonado` → "Tablero alistonado".

**Estado de los shaders** (2026-05-25):
- `shaders/Shader_Pine_01.json` — único shader implementado hasta ahora.
- Los demás materiales necesitan variantes propias (duplicar el JSON y
  ajustar los `InputBlock` de Color3 y frecuencias según la tabla).
- Mientras no haya shader específico, fallback recomendado: usar el de
  pino con los colores claros/oscuros de la tabla. Mejor verlo "off"
  visualmente que romper el viewer.

## La llamada a Gemini

El prompt completo está en el backend en `prompts/furniture_analysis_prompt.md`.
**Versión actual: `v13`** (la activa — elimina el enum `type` de
`hardware` e incluye tornillería visible; el hardware se describe
libremente por `name`. Sobre v12 que amplió `material` a 10 maderas;
v11 añadió `piece_id`+`name` en `hardware`; v10 añadió el campo
`hardware`; v9 movió los outputs visibles al castellano). El prompt se pasa a Gemini junto
con la imagen para que devuelva el JSON.

- **Cliente actual** (en backend Python): `gemini_analyze.py` usa
  `google-genai` SDK con `gemini-2.5-pro` por defecto (configurable
  desde `.gemini_model`). Puedes inspirarte en él pero tu cliente será
  en JS/TS desde el frontend.
- **API key**: el backend la lee de `.gemini_key` (en `.gitignore`).
  Tú gestiona la tuya como prefieras (env var en el front, proxy
  intermedio, …).
- **Histórico de versiones del prompt**: `prompts/versions/v1_...` a
  `v7_...`. El CHANGELOG está en `prompts/CHANGELOG.md`.

Si **modificas** el prompt, sigue la convención: archiva la versión
anterior en `prompts/versions/`, añade entrada al CHANGELOG, y mantén
el `prompts/furniture_analysis_prompt.md` como "el activo".

## Schema del JSON que devuelve Gemini

```json
{
  "furniture_id": "silla-comoda-antigua-de-pino",
  "furniture_name": "Silla cómoda antigua de pino",
  "unit": "mm",
  "pieces": [
    {
      "piece_id": "reposabrazos",
      "name": "Reposabrazos",
      "shape": "box",          // "box" o "cylinder" — enum técnico en INGLÉS
      "type": "simple",
      "dimensions": {
        "length": 400,         // mm — para box L × W × H
        "width":  50,          // para cylinder: solo `radius` y `height`
        "height": 20
      },
      "features": [...],       // fillet, chamfer, hole, angle_cut — enums en INGLÉS
      "material": "pino",      // enum cerrado en castellano (ver tabla del shader)
      "quantity": 2
    }
  ],
  "unsupported_pieces": [],    // piezas de madera que no son box/cylinder (curvas, perfiles…)
  "hardware": [                // elementos no fabricados (bisagras, pomos, tornillería…) — para la lista de compra
    {
      "piece_id": "bisagra-de-laton",  // slug único; no colisiona con piece_id de pieces
      "name": "Bisagra de latón",      // castellano, descriptivo, va en la tabla
      "quantity": 2,
      "description": "Bisagra de latón visible, ~50mm de largo"
    }
  ],
  "analysis_notes": "..."      // texto libre en castellano
}
```

**Convención de idiomas en el JSON** (importante):

- **En castellano** (visible al usuario): `furniture_name`, `name`,
  `material`, `unsupported_pieces.name`, `unsupported_pieces.description`,
  `analysis_notes`.
- **En castellano (slug)**: `furniture_id`, `piece_id`. Se derivan del
  nombre castellano: kebab-case, acentos quitados (á→a, ñ→n…), ASCII.
- **En inglés** (enums técnicos consumidos por el backend): `unit`,
  `type`, `shape`, edge groups, feature `type` strings, `face`, `axis`,
  `high_side`, `subtype`. NO los traduzcas — el backend los usa como
  identificadores.

Campos que **tú necesitas** en el frontend:

- `furniture_id`: nombre de la carpeta donde van los `.glb`. El backend
  los deja en `output/<furniture_id>/<piece_id>.glb`.
- `pieces[].piece_id`: nombre del archivo `.glb` (sin extensión).
- `pieces[].name`: texto para la tabla / título del viewer.
- `pieces[].dimensions`: para la tabla y para que el usuario edite.
- `pieces[].material`: para elegir la variante del shader.
- `pieces[].quantity`: el mueble tiene N copias de esta pieza.
- `unsupported_pieces[]`: piezas de madera que no se pueden modelar como
  caja/cilindro (perfiles curvos, etc.). Sí van al presupuesto de
  fabricación; muéstralas en la tabla con nota "perfil no estándar".
  Sin GLB asociado.
- `hardware[]`: **elementos no fabricados por el carpintero** —
  bisagras, pomos, tiradores, cerraduras, escuadras, **tornillería**
  (tornillos, clavos, grapas)…  todo lo que se compra ya hecho. NO
  tienen GLB. Cada entrada lleva `piece_id` + `name` + `quantity` +
  `description` (opcional) — misma estructura que las pieces, sin
  campo `material`. Desde v13 **no hay enum `type`** que categorice
  el hardware; el `name` en castellano es la única descripción. Si la
  UI necesita iconizar (bisagra vs tornillo) puede inferir por
  keywords del `name`. Los `piece_id` de hardware **no colisionan**
  con los de pieces (lo garantiza el validador del backend).

Campos que el backend usa y tú puedes **ignorar** para la UI: `features`,
`type`, `shape`, `unit`, `analysis_notes` (aunque `analysis_notes` puedes
mostrar al usuario como aviso colapsable de las suposiciones de Gemini).

## Convenciones a respetar

- **Una pieza = un GLB.** Nunca mezcles varias piezas en un solo GLB.
- **Material en el JSON, no en el GLB.** El GLB es solo geometría; el
  shader y el color de madera se aplican en el viewer leyendo el campo
  `material`.
- **Y-up, right-handed, metros.** Babylon lo carga así de serie.
- **Sin UVs.** El shader procedural funciona sobre `worldPosition`.
- **Edición del JSON entre iteraciones**: si el usuario cambia
  dimensiones, el frontend genera un JSON modificado y vuelve a llamar
  a `generar_glbs.bat` con él. Los GLBs se sobrescriben.

## Pendientes / a coordinar con el backend

- **Variantes del shader** para `solid_oak`, `walnut`, `mahogany`, …:
  cuando lo tengas resuelto, mándame los JSONs y los meto en
  `for_frontend/shaders/` como referencia.
- **Tangentes**: por si para algún efecto extra (parallax, normal
  mapping, …) las necesitas — actualmente el backend las recibe del
  exporter de FreeCAD pero las descarta al fusionar primitives.
  Avísame y las preservamos.
- **Llamada al backend desde el frontend**: hoy se hace con `.bat`
  drag-and-drop. Si quieres un endpoint HTTP, lo levantamos.

## Cómo trabajar con Claude Code en tu lado

El `CLAUDE.md` en la raíz del repo (un nivel arriba) es el contexto
**completo** del backend. Si tu Claude necesita saber detalles concretos
de cómo se generan los GLBs, cómo está estructurado el JSON o cómo
funciona el shader, **este README es la fuente de verdad para tu lado** y
el `CLAUDE.md` del backend apunta aquí.

Si encuentras inconsistencias entre lo que dice este README y lo que
hace el backend, son bugs nuestros — avísame y los corrijo.
