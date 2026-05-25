# OpenWood — Mockups

Mockups HTML/CSS/JS estáticos del flujo de OpenWood, listos para portar a la app real (React + Vite + Tailwind + shadcn).

Estos archivos NO son la app final: son la referencia visual y de comportamiento (UI, copy, animaciones, validaciones). Toda la lógica de IA, backend y persistencia real es trabajo del equipo de desarrollo.

---

## Cómo abrirlo en local

```bash
cd mockups
npx http-server -p 5500 -c-1 --silent
```

Abrir `http://localhost:5500` → redirige a `bienvenida.html` (primera vez) o `inicio.html`.

Si tras la primera vez quieres volver a ver el onboarding, borrar la key `openwood_profile` de localStorage (DevTools → Application → Local Storage).

---

## Stack visual

- **Tailwind CSS v4** vía CDN del browser (`@tailwindcss/browser@4`)
- **Phosphor Icons** vía CDN (regular / bold / fill / duotone)
- **Figtree** (Google Fonts)
- Tokens estilo **shadcn/ui** en `@theme` (definidos en el `<style>` de cada HTML — al portar a React, llevarlos a `globals.css` único)
- **`@view-transition { navigation: auto; }`** para transiciones entre páginas (Chrome / Edge / Safari)

---

## Estructura del flujo

```
bienvenida.html        →  Onboarding (1ª vez)
       ↓
   inicio.html          ←——————┐
       ↓                       │
proyectos.html  ←→  clientes.html  ←→  perfil.html  (navegación lateral)
       ↓
   [Modal "Nuevo proyecto"] → guarda y va a:
       ↓
subir-foto.html        Paso 1 · Sube foto del mueble
       ↓
procesando.html        Animación de análisis IA (mock, 10 s)
       ↓
lista-piezas.html      Paso 2 · Lista editable de piezas + herrajes
       ↓
presupuesto.html       Paso 3 · Costes + IVA + total → "Finalizar"
       ↓
   [Modal "¡Proyecto guardado!"] → vuelve a proyectos.html
```

---

## Tokens de color (shadcn-style)

Definidos en cada HTML. Valores clave:

| Token                      | Valor                      | Uso                              |
| -------------------------- | -------------------------- | -------------------------------- |
| `--color-primary`          | `#f34700`                  | Naranja de marca                 |
| `--color-foreground`       | `oklch(21% 0.006 285.885)` | Texto base                       |
| `--color-muted-foreground` | `oklch(50% 0.01 285)`      | Texto secundario                 |
| `--color-border`           | `oklch(92% 0 0)`           | Bordes                           |
| `--color-success`          | `#00776f`                  | Verde teal · estados completados |
| `--color-destructive`      | `oklch(50% 0.213 27.518)`  | Acciones destructivas            |
| `--color-warning`          | `oklch(82% 0.189 84.429)`  | Avisos                           |

---

## Sistema de toasts compartido

`toast.js` expone dos funciones globales:

```js
showToast("Mensaje", "success" | "info" | "error" | "warning");
queueToast("Mensaje", "success"); // se muestra en la siguiente página
```

Posición: arriba centrado. Estilo pill compacto con icono en círculo de color. Auto-cierre a 3 s.

---

## Persistencia local (mockup)

| Storage          | Key                | Contenido                                                                |
| ---------------- | ------------------ | ------------------------------------------------------------------------ |
| `localStorage`   | `openwood_profile` | `{ userName, workshopName, phone, email, address, logo }`                |
| `sessionStorage` | `pendingPhoto`     | DataURL de la foto subida (transporte entre `subir-foto` → `procesando`) |
| `sessionStorage` | `pendingToast`     | `{ message, type }` (mensaje pendiente para la siguiente página)         |

En la app real, todo esto vive en estado de React (Zustand) o en el backend.

---

## Datos mock importantes

- **Lista de piezas** en `lista-piezas.html`: 5 piezas estructurales + 3 herrajes (precios hardcoded, total 217,20 €)
- **Materiales y factores** (`materialFactors`) — pino macizo = 1.0, roble = 1.7, nogal = 2.1, contrachapado = 0.78, etc.
- **Tarifa base** para piezas nuevas: 0.004 €/cm³ × factor material
- **Proyectos ficticios** en `proyectos.html`: 7 proyectos (2 en curso, 5 con presupuesto generado)
- **Clientes ficticios** en `clientes.html`: 6 clientes con email + tel
- **Respuestas del chatbot** (`chatAnswers` en `lista-piezas.html`): 5 patrones reconocidos por regex (M6/M8, contrachapado vs DM, barniz, maderas alternativas, tarugos)

---

## Patrones de UI reutilizados

- **Modal** = elemento nativo `<dialog>` con `.showModal()` / `.close()`, backdrop con blur
- **Iconos de acción** (editar/eliminar) ocultos por defecto (`opacity: 0`), visibles en `tr:hover .actions-cell`
- **Step indicator** con 3 estados (active naranja, done teal con check, pending gris con número)
- **Cards** con `rounded-lg border border-border bg-card p-5`
- **Animación check de éxito** en modales: spinner-arc desde arriba en horario + check drawing (`spinner-arc` + `success-check-mark` + `popIn`)

---

## Pendiente para el equipo

### Funcional

- [ ] **Pantalla `dossier.html`** — última pantalla del flujo (PDF generado o vista previa)
- [ ] **Detalle de cliente** — al click en una fila, vista con histórico de proyectos
- [x] ~~Routing por estado del proyecto~~ — implementado: filas "Presupuesto generado" van a `presupuesto.html`; "En curso · Paso 1" a `subir-foto.html`; "En curso · Paso 2" a `lista-piezas.html`
- [ ] **Generación real de planos PDF** (integración FreeCAD)
- [ ] **Generación real del modelo 3D** (`.glb`)
- [ ] **API Gemini** para detección desde foto

### Ajustes UX menores

- [ ] **Materiales por tipo en editar pieza** — actualmente el `<select>` solo tiene maderas. Si se edita un herraje, no se preserva su material original (Acero / Acero galvanizado). Añadir grupo "Metales" condicional según `data-shape` de la fila.
- [ ] **Iconos de acción en táctil** — `opacity: 0` se descubre por hover, no funciona en móvil. Solución: en `@media (hover: none)`, dejarlos a opacidad media (0.5).
- [ ] **`view-transitions` en Firefox** — sin soporte aún (queda el fade-in de body como fallback, no se rompe nada).

### Imágenes externas a reemplazar antes de producción

- **Unsplash** en `proyectos.html` (miniaturas de proyectos) y `procesando.html`/`loading-pruebas.html`: bajar las imágenes a `/assets/` propio.
- **picsum.photos** ya no se usa (todo migrado a Unsplash).

---

## Trasladando a React

Mapeo sugerido al portar a la app real:

| Mockup                                                 | Equivalente React                                    |
| ------------------------------------------------------ | ---------------------------------------------------- |
| Cada `.html`                                           | Página / ruta en React Router                        |
| `dialog` con `showModal()`                             | Componente `<Dialog>` de shadcn                      |
| `<script src="toast.js">`                              | Hook `useToast()` o `sonner`                         |
| `localStorage["openwood_profile"]`                     | Store de Zustand persistido                          |
| `sessionStorage["pendingPhoto"]`                       | Estado React + props o context durante el flujo      |
| `data-shape`, `data-w`, `data-h` en `<tr>`             | Estado de cada pieza en array tipado                 |
| Funciones `materialFactors`, `panelSVG`, `cylinderSVG` | Utilidades en `/lib/pricing.ts` y `/lib/geometry.ts` |
| Validaciones de inputs (min/max)                       | Zod schema en `@shared`                              |

---

## Decisiones de scope (recordatorio)

- App **local**, sin login ni cuentas
- BBDD **solo de clientes** (no materiales, no documentos del taller — eso vive en perfil/`Mi taller`)
- Foto **sin comentarios** (single image upload)
- Foco en **muebles sencillos**
- **NO ensamblaje**, **NO LLM conversacional con acciones**, **NO sustitución automática de materiales**
- IA generativa: Gemini para visión por computador (la foto sí sale del equipo)
- El chatbot del paso 2 **solo aconseja**, no edita piezas
- FreeCAD desacoplado del camino crítico al presupuesto
