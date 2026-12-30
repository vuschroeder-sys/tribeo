// Makes an Admin Login. The only way to get one: there is no registration for Admins and no screen for it.
//   npm run create-admin -- ada@example.com "Ada Admin"
// Prints the password, once. The address is confirmed here and at once, so that no link that works is ever
// sent to it: with a mistyped address, a stranger who registers could otherwise become an Admin.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { DEVELOPMENT_DATABASE_URL } from "../src/local/development-database.ts";
import { createLocalServices } from "../src/local/services.ts";

const [email, name] = process.argv.slice(2).map((word) => word.trim());
if (!email?.includes("@") || !name) {
  console.error('Please give an email address and a name: npm run create-admin -- ada@example.com "Ada Admin"');
  process.exit(1);
}
const databaseUrl = process.env.DATABASE_URL ?? DEVELOPMENT_DATABASE_URL;
const local = await createLocalServices(databaseUrl, "http://localhost:3000", () => {});
const pool = new pg.Pool({ connectionString: databaseUrl });
try {
  const started = await local.services.signIn.signUp(email.trim().toLowerCase());
  // An Admin Login is never one that somebody already uses.
  if (started === "taken") throw new Error("This address already has a Login. Please take another one.");
  const password = randomBytes(18).toString("base64url");
  if (!(await local.services.signIn.confirm(started.confirmationToken, password))) throw new Error("The address could not be confirmed.");
  try {
    await pool.query(
      `WITH login AS (INSERT INTO tribeo.logins (id) VALUES ($1) ON CONFLICT (id) DO UPDATE SET id = excluded.id RETURNING id)
       INSERT INTO tribeo.admins (login_id, name) SELECT id, $2 FROM login`,
      [started.loginId, name]);
  } catch (error) {
    await local.services.signIn.remove(started.loginId); // so that it can be tried again
    throw error;
  }
  console.log(`${name} can sign in as ${email.trim().toLowerCase()} with this password. It is not shown again:\n${password}`);
} finally {
  await Promise.all([pool.end(), local.stop()]);
}
