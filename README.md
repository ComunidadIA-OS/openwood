# Template Frontend + Backend

Template _opinionated_ para proyectos web SPA con backend, **optimizado para desarrollo con Claude Code**. Las decisiones de diseño, el tooling y la filosofía detrás de este template están documentados en [RATIONALE.md](RATIONALE.md).

Monorepo con cuatro paquetes, gestionado con npm workspaces y orquestado con Turborepo:

```
packages/
  backend/        Hono server (BFF o backend completo según el proyecto)
  frontend/       React SPA con Vite
  shared/         Zod schemas compartidos (paquete JIT, sin build step)
  e2e/            Tests end-to-end con Playwright
linter-plugins/   Reglas de lint custom compartidas (compatibles con ESLint y oxlint)
```

## Inicio rápido

Requiere Node 24, como se especifica en `.node-version`. Para manejar versiones de Node es necesario usar [fnm](https://github.com/Schniz/fnm).

```bash
# Instalar la versión de Node del proyecto (solo la primera vez)
fnm install

# Activar la versión en la shell actual
fnm use

# (Opcional pero recomendado) Configurar fnm para que cambie
# de versión automáticamente al entrar en el directorio
# macOS/Linux — añadir a .bashrc o .zshrc:
eval "$(fnm env --use-on-cd)"
# Windows — añadir al $PROFILE de PowerShell:
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
```

Una vez con la versión de Node correcta, instalar dependencias y arrancar el entorno de desarrollo:

```bash
npm install
npm run dev       # arranca backend y frontend en paralelo
```

Otros comandos disponibles:

```bash
npm run build      # build de producción
npm run lint       # lint de todos los paquetes
npm run test       # tests unitarios con cobertura
npm run test:e2e   # tests end-to-end con Playwright
npm run typecheck  # verificación de tipos
npm run format     # formatea todo el monorepo
npm run knip       # detecta código y dependencias sin usar
npm run jscpd      # detecta código duplicado
```
