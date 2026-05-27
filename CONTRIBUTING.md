# Contribuir a OpenWood

¡Gracias por querer aportar a **OpenWood**! Este documento describe cómo
preparar tu entorno, el flujo de trabajo del repo y qué esperamos en un Pull
Request. La filosofía es simple: **mantener OpenWood útil para carpinteros
reales**, fácil de instalar y fácil de mantener.

> Si solo quieres reportar un bug o pedir una feature, abre un
> [issue](https://github.com/ComunidadIA-OS/openwood/issues/new/choose) — no
> hace falta nada más.

---

## Requisitos

- **Node.js 24+** (el repo está fijado en `@tsconfig/node24`)
- **npm 10+** (usamos npm workspaces, no pnpm ni yarn)
- **Git**
- **FreeCAD 1.1** instalado en local si quieres tocar la generación de planos
  o GLBs. En Windows el ejecutable debe estar en
  `C:\Program Files\FreeCAD 1.1\bin\freecad.exe` o exportar
  `FREECAD_EXE` / `FREECAD_CMD_EXE`.
- **Inno Setup 6** (solo si vas a generar el instalador de Windows).
- Una **API key de Gemini** para probar la parte de análisis de imagen
  (la app pide la key en el onboarding, no la commitees nunca).

## Arrancar en local

```bash
git clone https://github.com/ComunidadIA-OS/openwood.git
cd openwood
npm install
npm run dev
```

Esto levanta backend (`http://localhost:3000`) y frontend
(`http://localhost:5173`) en paralelo vía Turborepo.

Estructura del monorepo:

```
packages/
├── backend/      Hono + better-sqlite3 + FreeCAD orchestration
├── frontend/     React + Vite + React Query + Babylon.js
├── shared/       Schemas Zod compartidos cliente/servidor
└── installer/    Empaquetado Windows (pkg + Inno Setup)
```

## Flujo de trabajo

1. **Abre un issue antes de empezar** si la feature es grande o cambia
   contratos públicos (rutas HTTP, schemas Zod, formato del PDF…). Para fixes
   pequeños no hace falta.
2. **Crea una rama** desde `main`:
   ```bash
   git checkout -b feat/nombre-corto
   ```
   Prefijos: `feat/`, `fix/`, `docs/`, `refactor/`, `chore/`.
3. **Haz commits pequeños y descriptivos.** Seguimos
   [Conventional Commits](https://www.conventionalcommits.org/) de forma
   relajada:
   ```
   feat: añadir miniatura de imagen en lista de proyectos
   fix: evitar bucle infinito al cargar perfil
   ```
4. **Antes de abrir el PR**, verifica:
   ```bash
   npm run lint
   npm run typecheck
   npm run build
   ```
5. **Abre el PR contra `main`** con:
   - Qué cambia y por qué (1-3 frases).
   - Cómo probarlo manualmente (golden path + edge cases).
   - Capturas si toca UI.

## Convenciones de código

- **TypeScript estricto.** No subas `any` sin un comentario que lo justifique.
- **Schemas en `packages/shared`.** Cualquier dato que cruza el límite
  cliente/servidor se define como schema Zod en `shared/` y se reutiliza en
  ambos lados.
- **Sin comentarios obvios.** Los nombres deben explicarse solos. Comentarios
  solo para el "por qué" no evidente (workarounds, decisiones contraintuitivas,
  restricciones de librerías).
- **Sin features especulativas.** No añadas abstracciones para casos
  hipotéticos. Tres líneas similares son mejor que una abstracción prematura.
- **Frontend en español.** Los textos visibles para el carpintero (labels,
  toasts, errores) van en español. Identificadores de código y commits, en
  inglés.

## Tests

OpenWood todavía no tiene una suite de tests completa (estamos en hackathon
ramp-up). Si tu cambio toca lógica crítica (cálculo de planos, parsing de
respuesta de Gemini, schemas), **incluye al menos un test mínimo** o describe
cómo lo verificaste manualmente.

## Reportar bugs

Abre un [issue](https://github.com/ComunidadIA-OS/openwood/issues/new) con:

- Sistema operativo y versión de Node / FreeCAD.
- Pasos exactos para reproducir.
- Qué esperabas que ocurriera y qué ocurrió.
- Logs del backend (`packages/backend`) si los hay.
- Capturas si es un bug visual.

## Cosas que **no** aceptamos en un PR

- Añadir dependencias pesadas (>1 MB) sin justificación.
- Cambios automatizados de formato sobre archivos que no estás tocando.
- Romper el contrato del schema Zod sin migrar la base de datos.
- Subir credenciales, API keys, dumps de BD o `.env` files.

## Licencia

Al contribuir aceptas que tu código se publique bajo la misma licencia que el
resto del repo (ver `LICENSE`). Si el proyecto aún no tiene `LICENSE`,
considera tu contribución bajo MIT por defecto.

## Código de conducta

Esperamos respeto y buen rollo en issues, PRs y cualquier canal asociado al
proyecto. Lee [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md).


---

¿Dudas? Abre un issue con el label `question`.
