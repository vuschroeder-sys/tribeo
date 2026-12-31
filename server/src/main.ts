// Starts the server on this computer. There is no production start yet: the real services for
// sign-in, email and geocoding do not exist, and the local stand-ins refuse to run anywhere else.
import pg from "pg";
import { createCore } from "./core/core.ts";
import { describeError } from "./core/errors.ts";
import { createHttpServer } from "./http.ts";
import { DEVELOPMENT_DATABASE_URL } from "./local/development-database.ts";
import { localLimits } from "./local/limits.ts";
import { createLocalServices, printEmail } from "./local/services.ts";
import { operations } from "./operations.ts";

const port = Number(process.env.PORT ?? 3000);
const publicUrl = `http://localhost:${port}`;
const databaseUrl = process.env.DATABASE_URL ?? DEVELOPMENT_DATABASE_URL;
const local = await createLocalServices(databaseUrl, publicUrl, printEmail);
const pool = new pg.Pool({ connectionString: databaseUrl });
// A connection lost while idle must not take the server down; the next request opens a new one.
pool.on("error", (error) => console.error("Database connection lost:", error.message));

const core = createCore({ operations, pool, services: local.services, publicUrl, limits: localLimits(process.env.TRIBEO_LIMITS, databaseUrl) });
// "localhost" only: other devices in the network cannot reach it.
const server = createHttpServer(core, local.images).listen(port, "localhost", () => {
  console.log(`Tribeo server ready: ${publicUrl}\nEmails are printed here. Feed Requests are judged by ${
    local.services.judgedBy === "ai" ? "the real Jev, which costs money" : "a stand-in that compares words"}. Stop it with Ctrl+C.`);
});
// What the clock does. On Cloud Run something outside must do it, because the server sleeps there.
let atWork: Promise<void> | undefined;
async function doScheduled() {
  for (const name of ["deleteOldChats", "deleteOldRecords", "removeLeftovers", "endOverduePairs", "runPairingCycles"] as const) {
    await core.runScheduled(name).catch((error: unknown) => console.error(`${name} failed:`, describeError(error)));
  }
}
// A round that takes longer than a minute is not joined by a second one.
const everyMinute = setInterval(() => (atWork ??= doScheduled().finally(() => (atWork = undefined))), 60_000);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    clearInterval(everyMinute);
    server.close(async () => {
      await Promise.all([core.emailsSent(), atWork]);
      await Promise.all([pool.end(), local.stop()]);
    });
    server.closeAllConnections();
  });
}
