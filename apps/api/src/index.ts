import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app";
import { runMigrations } from "./db/migrate";

const port = Number(process.env.PORT) || 3001;

// Every push auto-deploys, so the schema must move with the code. If this
// throws, the new instance never starts and Render keeps the previous one.
if (process.env.NODE_ENV === "production" && process.env.DATABASE_URL) {
  await runMigrations(process.env.DATABASE_URL);
  console.log("[db] migrations up to date");
}

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API server running on http://localhost:${info.port}`);
});

export { app };
export type { AppRouter } from "./app";
