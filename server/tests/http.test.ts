import { type AddressInfo, connect } from "node:net";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createHttpServer } from "../src/http.ts";
import { loadTownList } from "../src/town-list.ts";
import { JANUARY, PASSWORD, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
let server: ReturnType<typeof createHttpServer>;
let url: string;
beforeAll(async () => {
  tribeo = await startTribeo();
  server = createHttpServer(tribeo.core);
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await tribeo.stop();
});

const post = (path: string, body: unknown, token?: string) => fetch(url + path, {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
  headers: token ? { authorization: `Bearer ${token}` } : {},
});

test("registering, confirming by link, signing in and searching work over HTTP", async () => {
  const email = tribeo.newAddress();
  expect((await post("/commands/registerLogin", { email })).status).toBe(200);
  const link = tribeo.emails.at(-1)!.text.match(/http:\/\/test(\S+)/)![1]!;
  const token = new URL(url + link).searchParams.get("token")!;
  const submit = (password: string, repeated = password) =>
    fetch(`${url}/confirm-email`, { method: "POST", body: new URLSearchParams({ token, password, repeated }) });

  // Opening the link, as mail scanners do, shows the form and confirms nothing.
  for (let i = 0; i < 2; i++) expect(await (await fetch(url + link)).text()).toContain(`value="${token}"`);
  expect((await post("/commands/signIn", { email, password: PASSWORD })).status).toBe(401);
  expect((await submit(PASSWORD, "different")).status).toBe(400);
  expect((await submit("short")).status).toBe(400);
  expect((await submit(PASSWORD)).status).toBe(200);
  expect((await submit("a later password")).status).toBe(404);
  const { accessToken } = await (await post("/commands/signIn", { email, password: PASSWORD })).json() as { accessToken: string };
  expect((await post("/commands/registerUser", {
    declaresAdult: true, gender: "male", yearOfBirth: 1990, languages: ["de"],
    townId: await tribeo.townId("Hamburg"), radiusKm: 10,
  }, accessToken)).status).toBe(200);

  await tribeo.event();
  const response = await post("/queries/search", JANUARY, accessToken);
  expect(await response.json()).toMatchObject({ feeds: [{ events: [{ title: "Quiz" }] }] });
});

test("refusals have a status and say why", async () => {
  const response = await post("/queries/getCalendar", {});
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({
    error: { code: "not_signed_in", reason: "not_signed_in", message: "Please sign in." },
  });
  expect((await post("/commands/publishEvent", {}, await tribeo.user())).status).toBe(403);
  expect((await post("/queries/search", {}, await tribeo.user())).status).toBe(400);
  expect((await post("/commands/signIn", "{")).status).toBe(400);
  expect((await post("/commands/signIn", "x".repeat(200_000))).status).toBe(400);
});

test.each(["/commands/getCalendar", "/queries/signIn", "/commands/toString", "/commands/nothing", "/"])(
  "%s does not exist", async (path) => expect((await post(path, {})).status).toBe(404));

test("a failure inside the server tells neither the client nor the log what was typed", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = createHttpServer({ ...tribeo.core, run: async () => { throw new Error("secret detail\nsecret line"); } });
  await new Promise<void>((resolve) => broken.listen(0, "localhost", resolve));
  const response = await fetch(`http://localhost:${(broken.address() as AddressInfo).port}/commands/signIn`, { method: "POST" });
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("secret");
  expect(log).toHaveBeenCalledOnce();
  expect(log.mock.calls[0]!.join()).toMatch(/Error[^]*\n\s+at /);
  expect(log.mock.calls[0]!.join()).not.toContain("secret");
  broken.closeAllConnections();
  broken.close();
  log.mockRestore();
});

/** Sends a request exactly as written, which fetch would tidy up. */
const raw = (request: string) => new Promise<string>((resolve, reject) => {
  let reply = "";
  const socket = connect((server.address() as AddressInfo).port, "localhost", () => socket.end(request));
  socket.on("data", (data) => (reply += data)).on("close", () => resolve(reply)).on("error", reject);
});

test.each(["//", "/\\\\", "http://", "http://[", "*", "/%", "/confirm-email?token=%"])(
  "the address %s does not stop the server", async (address) => {
    expect(await raw(`GET ${address} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`)).toMatch(/^HTTP\/1.1 (200|40\d)/);
    expect((await post("/queries/getCalendar", {})).status).toBe(401);
  });

test("the confirmation page shows a token as text, never as part of the page", async () => {
  const page = await (await fetch(`${url}/confirm-email?token=${encodeURIComponent('"><script>alert(1)</script>')}`)).text();
  expect(page).not.toContain("<script");
});

test("the confirmation page keeps its address, which holds the token, to itself", async () => {
  const { headers } = await fetch(`${url}/confirm-email?token=x`);
  expect(headers.get("cache-control")).toBe("no-store");
  expect(headers.get("referrer-policy")).toBe("no-referrer");
  expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
});

test("only web pages on this computer may call the server", async () => {
  const allowed = async (origin: string) =>
    (await fetch(`${url}/queries/getCalendar`, { method: "OPTIONS", headers: { origin } })).headers.get("access-control-allow-origin");
  expect(await allowed("http://localhost:8081")).toBe("http://localhost:8081");
  for (const origin of ["https://evil.example", "http://localhost.evil.example", "http://evil.example:80", "null"]) {
    expect(await allowed(origin), origin).toBeNull();
  }
});

test("the town list loads, and loading it again keeps the ids", async () => {
  const hamburg = async () =>
    (await tribeo.pool.query("SELECT id, population FROM tribeo.towns WHERE geonames_id = 2911298")).rows;
  const loaded = await loadTownList(tribeo.pool);
  expect(loaded).toBeGreaterThan(10_000);
  const before = await hamburg();
  expect(before).toHaveLength(1);
  await loadTownList(tribeo.pool);
  expect(await hamburg()).toEqual(before);
});
