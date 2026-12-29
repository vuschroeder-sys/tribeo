// Starts the server on this computer. There is no production start yet: the real services for
// sign-in, email and geocoding do not exist, and the local stand-ins refuse to run anywhere else.
import pg from "pg";
import { createCore } from "./core/core.ts";
import { createHttpServer } from "./http.ts";
import { DEVELOPMENT_DATABASE_URL } from "./local/development-database.ts";
import { createLocalServices, printEmail } from "./local/services.ts";
import { operations } from "./operations.ts";

const port = Number(process.env.PORT ?? 3000);
const publicUrl = `http://localhost:${port}`;
const databaseUrl = process.env.DATABASE_URL ?? DEVELOPMENT_DATABASE_URL;
const local = await createLocalServices(databaseUrl, printEmail);
const pool = new pg.Pool({ connectionString: databaseUrl });
// A connection lost while idle must not take the server down; the next request opens a new one.
pool.on("error", (error) => console.error("Database connection lost:", error.message));

const core = createCore({ operations, pool, services: local.services, publicUrl });
// "localhost" only: other devices in the network cannot reach it.
const server = createHttpServer(core).listen(port, "localhost", () => {
  console.log(`Tribeo server ready: ${publicUrl}\nEmails are printed here. Stop it with Ctrl+C.`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(async () => {
      await core.emailsSent();
      await Promise.all([pool.end(), local.stop()]);
    });
    server.closeAllConnections();
  });
}
