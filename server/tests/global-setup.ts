import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { startPostgres } from "../scripts/postgres.ts";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "localhost", () => {
      const address = server.address();
      server.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("no port"))));
    });
  });
}

/** A fresh database for each test run, separate from the development one. */
export default async function setup(project: TestProject) {
  const dir = await mkdtemp(join(tmpdir(), "tribeo-test-"));
  const database = await startPostgres({ dir, port: await freePort(), persistent: false, isNew: true });
  project.provide("databaseUrl", database.url);
  return database.stop;
}
