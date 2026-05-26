import { serve } from "@hono/node-server";

import { app } from "./app.js";

const port = parseInt(process.env.PORT ?? "3000", 10);
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});
