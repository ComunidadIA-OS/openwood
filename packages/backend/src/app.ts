import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";

import { analizarRoutes } from "./routes/analizar.js";
import { chatRoutes } from "./routes/chat.js";
import { clientesRoutes } from "./routes/clientes.js";
import { freecadRoutes } from "./routes/freecad.js";
import { healthRoutes } from "./routes/health.js";
import { imagenServeRoutes, imagenUploadRoutes } from "./routes/imagen.js";
import { presupuestosRoutes } from "./routes/presupuestos.js";
import { proyectosRoutes } from "./routes/proyectos.js";
import { tallerRoutes } from "./routes/taller.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".webp": "image/webp",
  ".txt": "text/plain",
};

const apiApp = new Hono()
  .use(logger())
  .use(requestId())
  .use(cors())
  .use(secureHeaders())
  .use(bodyLimit({ maxSize: 15 * 1024 * 1024 }))
  .route("/health", healthRoutes)
  .route("/clientes", clientesRoutes)
  .route("/taller", tallerRoutes)
  .route("/proyectos", proyectosRoutes)
  .route("/proyectos", imagenUploadRoutes)
  .route("/proyectos", analizarRoutes)
  .route("/proyectos", chatRoutes)
  .route("/proyectos", freecadRoutes)
  .route("/proyectos", presupuestosRoutes)
  .route("/imagen", imagenServeRoutes);

export type AppType = typeof apiApp;

const app = new Hono().route("/api", apiApp);

const frontendDist = process.env.FRONTEND_DIST;
if (frontendDist) {
  app.get("/*", async (c) => {
    const reqPath = c.req.path;
    const relative = reqPath === "/" ? "index.html" : reqPath.replace(/^\//, "");
    const filePath = join(frontendDist, relative);

    if (existsSync(filePath) && statSync(filePath).isFile()) {
      const ext = extname(filePath).toLowerCase();
      const buf = readFileSync(filePath);
      const body = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      return new Response(body, {
        headers: {
          "content-type": MIME[ext] ?? "application/octet-stream",
          "cache-control": ext === ".html" ? "no-cache" : "max-age=31536000,immutable",
        },
      });
    }

    const indexPath = join(frontendDist, "index.html");
    if (existsSync(indexPath)) {
      return c.html(readFileSync(indexPath, "utf-8"));
    }

    return c.notFound();
  });
}

export { app };
