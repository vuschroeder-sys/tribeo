import pg from "pg";
import type { Email, Services } from "../core/services.ts";
import { LocalGeocoder } from "./geocoder.ts";
import { assertLocal } from "./guard.ts";
import { LocalSignIn } from "./sign-in.ts";

/** Prints emails in the terminal instead of sending them. */
export const printEmail = ({ to, subject, text }: Email) => console.log(`\n--- Email to ${to}: ${subject}\n${text}\n---\n`);

/** The stand-ins together. Each checks for itself too that it runs on this computer. */
export async function createLocalServices(databaseUrl: string, onEmail: (email: Email) => void) {
  assertLocal(databaseUrl);
  // Connections of their own: a command waiting for sign-in must not use up the ones sign-in needs.
  const pool = new pg.Pool({ connectionString: databaseUrl });
  pool.on("error", (error) => console.error("Database connection lost:", error.message));
  const services: Services = {
    signIn: await LocalSignIn.create(pool),
    email: { send: async (email) => onEmail(email) },
    geocoder: new LocalGeocoder(pool),
  };
  return { services, stop: () => pool.end() };
}
