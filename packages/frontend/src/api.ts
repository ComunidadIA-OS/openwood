import type { AppType } from "backend/app";
import { hc } from "hono/client";

export const api = hc<AppType>("/api");
