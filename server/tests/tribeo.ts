// Gives a test file its own empty database with a running core, and short ways to fill it.
// Everything goes through commands and queries, as the app will do it.
import pg from "pg";
import { inject } from "vitest";
import { migrate } from "../scripts/postgres.ts";
import { createCore } from "../src/core/core.ts";
import { LIMITS, type Limits } from "../src/core/limits.ts";
import { createLocalServices } from "../src/local/services.ts";
import { type Api, operations } from "../src/operations.ts";

export const PASSWORD = "correct horse battery";
/** The core's clock in tests. A Friday. */
export const NOW = new Date("2027-01-01T09:00:00Z");

/** Tests do many things at one moment. limits.test.ts uses the real numbers. */
export const UNLIMITED = Object.fromEntries(Object.entries(LIMITS).map(([name, limit]) => [name, { ...limit, most: 1_000_000_000 }])) as unknown as Limits;

export async function startTribeo() {
  const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
  const maker = new pg.Client({ connectionString: inject("databaseUrl") });
  await maker.connect();
  await maker.query(`CREATE DATABASE ${name}`);
  await maker.query(`ALTER DATABASE ${name} SET timezone = 'UTC'`); // as on most servers, not the time zone of this computer
  await maker.end();
  const databaseUrl = inject("databaseUrl").replace(/\/tribeo$/, `/${name}`);
  await migrate(databaseUrl);

  const emails: { to: string; subject: string; text: string }[] = [];
  const local = await createLocalServices(databaseUrl, "http://test", (email) => emails.push(email));
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const clock = { now: NOW };
  const core = createCore({ operations, pool, services: local.services, publicUrl: "http://test", now: () => clock.now, limits: UNLIMITED });

  await pool.query(`INSERT INTO tribeo.towns (name, region, latitude, longitude, population) VALUES
    ('Hamburg', 'Hamburg', 53.55, 10.0, 1900000), ('Norderstedt', 'Schleswig-Holstein', 53.70, 9.99, 80000),
    ('Lüneburg', 'Niedersachsen', 53.25, 10.41, 70000), ('München', 'Bayern', 48.14, 11.58, 1500000)`);
  const townId = async (town: string): Promise<number> =>
    (await pool.query("SELECT id::int FROM tribeo.towns WHERE name = $1", [town])).rows[0].id;

  let count = 0;
  const newAddress = () => `person${++count}@test.example`;
  const tokenFrom = (text: string) => text.match(/token=(\S+)/)![1]!;

  /** A confirmed Login without an account. Returns its access token. */
  async function login(email = newAddress()) {
    await core.run("registerLogin", { email });
    await core.run("confirmEmail", { token: tokenFrom(emails.at(-1)!.text), password: PASSWORD });
    return (await core.run("signIn", { email, password: PASSWORD })).accessToken;
  }

  /** A User: a woman born 1990 in Hamburg, 10 km, German, unless told otherwise. */
  async function user(changes: Partial<Api["registerUser"]["input"]> & { town?: string } = {}) {
    const { town = "Hamburg", ...input } = changes;
    const token = await login();
    await core.run("registerUser", {
      declaresAdult: true, gender: "female", yearOfBirth: 1990, languages: ["de"],
      townId: await townId(town), radiusKm: 10, ...input,
    }, token);
    return token;
  }

  async function provider(name = "Testbar") {
    const token = await login();
    const { providerId } = await core.run("registerProvider", {
      name, address: "Teststr. 1, 20095 Hamburg", category: "Bar", contactEmail: "bar@test.example",
    }, token);
    return { token, providerId };
  }

  /** An Admin Login, as scripts/create-admin.ts makes it. */
  async function admin(name = "Ada Admin") {
    const token = await login();
    await pool.query("INSERT INTO tribeo.admins (login_id, name) VALUES ($1, $2)", [await local.services.signIn.verify(token), name]);
    return token;
  }

  let publisher: Awaited<ReturnType<typeof provider>> | undefined;
  /** A free quiz in Hamburg on 10 January 2027 at 20:00 for everybody, unless told otherwise. */
  async function event(changes: Partial<Api["publishEvent"]["input"]> = {}, by?: { token: string }) {
    by ??= publisher ??= await provider();
    return core.run("publishEvent", { ...QUIZ, ...changes }, by.token);
  }

  /** The titles a Search finds in one category, in order. */
  async function found(token: string, changes: Partial<Api["search"]["input"]> = {}) {
    const { feeds } = await core.run("search", { ...JANUARY, ...changes }, token);
    return feeds.flatMap((feed) => feed.events.map((card) => card.title));
  }

  return {
    core, pool, databaseUrl, services: local.services, images: local.images, emails, clock, townId, newAddress, tokenFrom,
    login, user, provider, admin, event, found,
    stop: async () => {
      await pool.end();
      await local.stop();
    },
  };
}

export const QUIZ: Api["publishEvent"]["input"] = {
  title: "Quiz", description: "Kneipenquiz", whoIsItFor: "everybody", category: "going_out_social",
  openToGender: "all", language: "de", isFree: true, venueName: "Testbar",
  startsAt: "2027-01-10T20:00:00+01:00", endsAt: "2027-01-10T23:00:00+01:00",
  location: { latitude: 53.551, longitude: 10.001 },
};
export const JANUARY: Api["search"]["input"] = { from: "2027-01-01", to: "2027-01-31", categories: ["going_out_social"] };

/** An answer as text without ids and addresses, in which any digits could turn up by chance. */
export const readable = (answer: unknown) =>
  JSON.stringify(answer).replace(/"url":"[^"]*"/g, "").replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "");

export const PAIRING_PROFILE: Api["savePairingProfile"]["input"] = {
  whoAreYou: "Kim", lookingFor: "Company", notLookingFor: "", interests: "", job: "", industry: "",
  relationship: "single", hasChildren: false, education: null, wishedGenders: [], wishedAge: { min: null, max: null },
};
export const STATEMENT = { facts: "Sold tickets that do not exist.", ruleBroken: "Terms, section 4", howToContest: "Write to contact@tribeo.example." };
export const DATING_SECTION: Api["saveDatingSection"]["input"] = {
  intent: "open", heightCm: 170, wishedHeightCm: { min: null, max: null }, physique: "moderate", wishedPhysiques: [],
};
