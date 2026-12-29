import pg from "pg";

/**
 * The stand-ins must never run for real: they keep passwords in our own database and send no email.
 * Every one of them calls this first. All conditions must hold, so a single wrong setting is not enough.
 */
export function assertLocal(databaseUrl: string | undefined, env: NodeJS.ProcessEnv = process.env) {
  const refuse = (why: string): never => {
    throw new Error(`The local stand-ins for sign-in, email and geocoding are refused: ${why}.`);
  };
  if (env.TRIBEO_MODE !== "local") refuse('TRIBEO_MODE is not "local"');
  if (env.NODE_ENV === "production") refuse("NODE_ENV is production");
  if (env.K_SERVICE || env.CLOUD_RUN_JOB) refuse("this is Google Cloud Run");
  if (!databaseUrl) refuse("no database address is given");
  // Ask the database driver, because an address can name one host and connect to another.
  const { host } = new pg.Client({ connectionString: databaseUrl });
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) refuse("the database is not on this computer");
}
