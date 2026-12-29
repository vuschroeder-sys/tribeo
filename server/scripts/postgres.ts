import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import { runner } from "node-pg-migrate";

const DATABASE = "tribeo";

/** Starts a real PostgreSQL on this computer and brings its tables up to date. */
export async function startPostgres(options: { dir: string; port: number; persistent: boolean; isNew: boolean }) {
  // Local only and made-up data only, so the password is not a secret.
  const postgres = new EmbeddedPostgres({
    databaseDir: options.dir,
    port: options.port,
    persistent: options.persistent,
    user: "postgres",
    password: "local",
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=localhost"],
    onLog: () => {},
  });
  if (options.isNew) await postgres.initialise();
  await postgres.start();
  try {
    if (options.isNew) await postgres.createDatabase(DATABASE);
    const url = `postgres://postgres:local@localhost:${options.port}/${DATABASE}`;
    await migrate(url);
    return { url, stop: () => postgres.stop() };
  } catch (error) {
    await postgres.stop();
    throw error;
  }
}

export async function migrate(databaseUrl: string, direction: "up" | "down" = "up") {
  await runner({
    databaseUrl,
    direction,
    dir: fileURLToPath(new URL("../migrations", import.meta.url)),
    migrationsTable: "migrations",
    migrationsSchema: "tribeo_migrations",
    createMigrationsSchema: true,
    log: () => {},
  });
}
