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

const app = new Hono()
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

export type AppType = typeof app;
export { app };
