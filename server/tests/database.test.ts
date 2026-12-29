import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, expect, inject, test } from "vitest";
import { migrate } from "../scripts/postgres.ts";

// Checks the rules the tables themselves enforce. Each test is rolled back.
const db = new pg.Client({ connectionString: inject("databaseUrl") });
beforeAll(() => db.connect());
afterAll(() => db.end());
beforeEach(() => db.query("BEGIN"));
afterEach(() => db.query("ROLLBACK"));

async function insert(table: string, values: Record<string, unknown>): Promise<string> {
  const columns = Object.keys(values);
  const result = await db.query(
    `INSERT INTO tribeo.${table} (${columns.join(", ")})
     VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`,
    Object.values(values),
  );
  return result.rows[0].id;
}

const count = async (table: string) =>
  Number((await db.query(`SELECT count(*) FROM tribeo.${table}`)).rows[0].count);

async function addLogin() {
  return insert("logins", { id: crypto.randomUUID() });
}

async function addUser(changes: Record<string, unknown> = {}) {
  const town_id = await insert("towns", { name: "Musterstadt", region: "Hamburg", latitude: 53.5, longitude: 10 });
  return insert("users", {
    login_id: await addLogin(), gender: "female", year_of_birth: 1990, languages: ["de"],
    town_id, radius_km: 10, declared_adult_at: new Date(), ...changes,
  });
}

async function addProvider(changes: Record<string, unknown> = {}) {
  return insert("providers", {
    login_id: await addLogin(), name: "Testbar", address: "Teststr. 1", category: "Bar",
    contact_email: "bar@example.com", ...changes,
  });
}

async function addEvent(changes: Record<string, unknown> = {}) {
  return insert("events", {
    provider_id: changes.provider_id ?? (await addProvider()), title: "Quiz", description: "Kneipenquiz",
    who_is_it_for: "alle", category: "going_out_social", open_to_gender: "all", language: "de", is_free: true,
    ...changes,
  });
}

async function addOccurrence(changes: Record<string, unknown> = {}) {
  return insert("occurrences", {
    event_id: changes.event_id ?? (await addEvent()), starts_at: "2027-01-10T19:00Z", ends_at: "2027-01-10T22:00Z",
    venue_name: "Testbar", town_name: "Musterstadt", latitude: 53.5, longitude: 10, ...changes,
  });
}

test("one Login owns at most one User and one Provider", async () => {
  const login_id = await addLogin();
  await addUser({ login_id });
  await addProvider({ login_id });
  await expect(addUser({ login_id })).rejects.toThrow("users_login_id_key");
});

test("a User accepts an Occurrence only once", async () => {
  const user_id = await addUser();
  const occurrence_id = await addOccurrence();
  await insert("accepted_events", { user_id, occurrence_id });
  await expect(insert("accepted_events", { user_id, occurrence_id })).rejects.toThrow("duplicate key");
});

test("deleting a Login removes the User's data and leaves the Event", async () => {
  const login_id = await addLogin();
  const user_id = await addUser({ login_id });
  const provider_id = await addProvider();
  const event_id = await addEvent({ provider_id });
  const occurrence_id = await addOccurrence({ event_id });
  const accepted_event_id = await insert("accepted_events", { user_id, occurrence_id });
  await insert("guests", { accepted_event_id, kind: "friend" });
  await insert("liked_events", { user_id, event_id });
  await insert("liked_providers", { user_id, provider_id });
  await insert("consents", { user_id, purpose: "dating", text_version: "1" });

  await db.query("DELETE FROM tribeo.logins WHERE id = $1", [login_id]);

  for (const table of ["users", "accepted_events", "guests", "liked_events", "liked_providers", "consents"]) {
    expect(await count(table), table).toBe(0);
  }
  expect(await count("occurrences")).toBe(1);
});

test("dating can be consented to again only after withdrawal", async () => {
  const consent = { user_id: await addUser(), purpose: "dating", text_version: "1" };
  await insert("consents", consent);
  await db.query("UPDATE tribeo.consents SET withdrawn_at = now()");
  await insert("consents", consent);
  await expect(insert("consents", consent)).rejects.toThrow("consents_one_active");
});

test.each([
  ["an unknown category", { category: "party" }],
  ["a maximum age below the minimum", { min_age: 30, max_age: 18 }],
  ["a price without a price note", { is_free: false }],
  ["an image without alt text", { image_path: "quiz.jpg" }],
])("an Event with %s is refused", async (_, changes) => {
  await expect(addEvent(changes)).rejects.toThrow("violates check constraint");
});

test("an Occurrence cannot end before it starts", async () => {
  await expect(addOccurrence({ ends_at: "2027-01-10T18:00Z" })).rejects.toThrow("violates check constraint");
});

test.each([
  ["a child without an age band", { kind: "child" }],
  ["a friend with an age band", { kind: "friend", child_age_band: "6-9" }],
])("a Guest who is %s is refused", async (_, guest) => {
  const accepted_event_id = await insert("accepted_events", {
    user_id: await addUser(), occurrence_id: await addOccurrence(),
  });
  await expect(insert("guests", { accepted_event_id, ...guest })).rejects.toThrow("violates check constraint");
});

test("another database account cannot read the tables", async () => {
  await addUser();
  await db.query("CREATE ROLE outsider");
  await db.query("SET LOCAL ROLE outsider");
  await expect(db.query("SELECT * FROM tribeo.users")).rejects.toThrow("permission denied");
});

test("the migration can be undone and applied again", async () => {
  const admin = new pg.Client({ connectionString: inject("databaseUrl") });
  await admin.connect();
  await admin.query("CREATE DATABASE roundtrip");
  await admin.end();
  const url = inject("databaseUrl").replace(/\/tribeo$/, "/roundtrip");
  await migrate(url);
  await migrate(url, "down");
  await migrate(url);
});
