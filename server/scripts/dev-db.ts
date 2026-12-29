// Runs the development database until Ctrl+C. Its data stays in server/.pgdata.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startPostgres } from "./postgres.ts";

const dir = fileURLToPath(new URL("../.pgdata", import.meta.url));
const database = await startPostgres({
  dir,
  port: 54329,
  persistent: true,
  isNew: !existsSync(`${dir}/PG_VERSION`),
});
console.log(`Database ready: ${database.url}\nStop it with Ctrl+C.`);

const keepAlive = setInterval(() => {}, 1 << 30);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    clearInterval(keepAlive);
    await database.stop();
    process.exit(0);
  });
}
