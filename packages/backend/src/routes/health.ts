import { Hono } from "hono";

import { db, DATA_DIR, DB_PATH } from "../db/client.js";

export const healthRoutes = new Hono().get("/", (c) => {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all() as Array<{ name: string }>;
  const counts: Record<string, number> = {};
  for (const t of tables) {
    if (t.name.startsWith("sqlite_")) continue;
    const row = db.prepare(`SELECT COUNT(*) AS n FROM ${t.name}`).get() as {
      n: number;
    };
    counts[t.name] = row.n;
  }
  return c.json({
    ok: true,
    dataDir: DATA_DIR,
    dbPath: DB_PATH,
    tables: tables.map((t) => t.name),
    counts,
  });
});
