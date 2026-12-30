import { spawn } from "node:child_process";
import { type AddressInfo, connect } from "node:net";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createHttpServer } from "../src/http.ts";
import { loadTownList } from "../src/town-list.ts";
import { JudgeError } from "../src/matching/judge.ts";
import { JPEG } from "./images.ts";
import { JANUARY, PASSWORD, QUIZ, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
let server: ReturnType<typeof createHttpServer>;
let url: string;
beforeAll(async () => {
  tribeo = await startTribeo();
  server = createHttpServer(tribeo.core, tribeo.images);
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

test.each(["/commands/getCalendar", "/queries/signIn", "/commands/toString", "/commands/nothing", "/",
  "/queries/openPhoto", "/commands/deleteOldChats"])(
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

test("an image can be published and opened over HTTP, and only publishing may send that much", async () => {
  // Filled up to the largest file allowed; the filling behind the picture is dropped.
  const file = Buffer.concat([JPEG, Buffer.alloc(5_000_000 - JPEG.length)]).toString("base64");
  const { token } = await tribeo.provider();
  const published = await post("/commands/publishEvent", { ...QUIZ, title: "Tee", image: { data: file, alt: "Tee" } }, token);
  expect(published.status).toBe(200);
  expect((await post("/commands/registerProvider", { image: file }, token)).status).toBe(400);
  expect(await (await post("/commands/registerProvider", { image: file }, token)).json()).toMatchObject({ error: { reason: "too_large" } });

  // A long series with long texts is large too, for the query and the command.
  const series = await tribeo.core.run("publishEvent", { ...QUIZ, recurrence: { rhythm: "weekly", lastDay: "2028-12-30" } }, token);
  const { occurrences } = (await tribeo.core.run("getMyEvents", {}, token)).events.find((event) => event.eventId === series.eventId)!;
  const changes = occurrences.map(({ occurrenceId, startsAt, endsAt }) => ({
    occurrenceId, startsAt, endsAt, venueName: "ü".repeat(200), howToFindUs: "ü".repeat(1_000), location: QUIZ.location,
  }));
  expect(await (await post("/queries/checkOccurrenceChanges", { changes }, token)).json()).toEqual({ movedIds: [] });
  expect(await (await post("/commands/updateOccurrences", { changes, movedIds: [] }, token)).json()).toEqual({ movedCount: 0 });
  expect((await post("/queries/updateOccurrences", { changes, movedIds: [] }, token)).status).toBe(400);
  await tribeo.core.run("cancelEvent", { eventId: series.eventId }, token);

  const { feeds } = await tribeo.core.run("search", { ...JANUARY, pageSize: 100 }, await tribeo.user());
  const path = new URL(feeds[0]!.events.find((event) => event.title === "Tee")!.image!.url).pathname;
  const response = await fetch(url + path);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect((await response.arrayBuffer()).byteLength).toBeLessThanOrEqual(JPEG.length);
  expect((await fetch(`${url}/images/nothing.jpeg`)).status).toBe(404);
});

/** The same input, but above the usual size: JSON may end in spaces. */
const large = (input: unknown) => JSON.stringify(input).padEnd(150_000);

/** An upload that stops halfway, and what the server answers when the rest follows. */
async function halfAnUpload(token: string | undefined, body: string) {
  const socket = connect((server.address() as AddressInfo).port, "localhost");
  let reply = "";
  const closed = new Promise<void>((resolve) => socket.on("close", () => resolve()));
  socket.on("data", (data) => (reply += data)).on("error", () => {});
  socket.write(`POST /commands/publishEvent HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nContent-Length: ${body.length}\r\n`
    + `${token ? `Authorization: Bearer ${token}\r\n` : ""}\r\n`);
  // Wait until all of it has left, so that no unsent rest counts as memory of the server.
  await new Promise((resolve) => socket.write(body.slice(0, body.length / 2), resolve));
  await new Promise((resolve) => setTimeout(resolve, 100));
  return {
    closed,
    finish: async () => {
      socket.write(body.slice(body.length / 2));
      await closed;
      return reply;
    },
  };
}

const postLarge = (input: unknown, token?: string) => fetch(`${url}/commands/publishEvent`, {
  method: "POST", body: large(input), headers: token ? { authorization: `Bearer ${token}` } : {},
});

test("few large uploads at once, and one per Login", async () => {
  const body = large(QUIZ);
  const tokens = [];
  for (let i = 0; i < 6; i++) tokens.push((await tribeo.provider()).token);
  const uploads = await Promise.all(tokens.slice(0, 4).map((token) => halfAnUpload(token, body)));

  const second = await postLarge(QUIZ, tokens[0]);
  expect(second.status).toBe(503);
  expect(await second.json()).toMatchObject({ error: { reason: "too_many_uploads" } });
  uploads.push(await halfAnUpload(tokens[4], body));
  expect((await postLarge(QUIZ, tokens[5])).status).toBe(503);
  // Everything else goes on, small requests to the same commands too.
  expect((await post("/commands/publishEvent", QUIZ, tokens[5])).status).toBe(200);
  expect((await post("/commands/saveCard", { firstName: "Kim" }, await tribeo.user())).status).toBe(200);
  expect((await post("/queries/findTowns", { startsWith: "Ham" }, tokens[0])).status).toBe(200);

  for (const upload of uploads) expect(await upload.finish()).toMatch(/^HTTP\/1.1 200/);
  expect((await postLarge(QUIZ, tokens[0])).status).toBe(200);
  expect((await postLarge(QUIZ, tokens[5])).status).toBe(200);
});

test("without permission a large upload is not kept in memory", async () => {
  const user = await tribeo.user();
  expect((await postLarge(QUIZ)).status).toBe(401);
  expect((await postLarge(QUIZ, user)).status).toBe(403);

  setFlagsFromString("--expose-gc");
  const clearAway = runInNewContext("gc") as () => void;
  const megabytes = () => {
    clearAway();
    return process.memoryUsage().arrayBuffers / 1e6;
  };
  const before = megabytes();
  // The sender is a program of its own, so that its memory is not counted.
  const sender = spawn(process.execPath, ["-e", `
    const { connect } = require("node:net");
    const [port, token] = process.argv.slice(1);
    const half = Buffer.alloc(3_000_000, "x");
    Promise.all(Array.from({ length: 20 }, (_, i) => new Promise((resolve) => {
      const socket = connect(Number(port), "localhost");
      socket.write("POST /commands/publishEvent HTTP/1.1\\r\\nHost: localhost\\r\\nContent-Length: 6000000\\r\\n"
        + (i % 2 ? "Authorization: Bearer " + token + "\\r\\n" : "") + "\\r\\n");
      socket.write(half, resolve);
    }))).then(() => console.log("sent"));
  `, String((server.address() as AddressInfo).port), user]);
  await new Promise((resolve) => sender.stdout.once("data", resolve));
  // 60 MB have arrived. What the server lets pass by is freed soon, what it keeps would stay.
  await vi.waitFor(() => expect(megabytes() - before).toBeLessThan(20), { timeout: 4_000, interval: 200 });
  const log = vi.spyOn(console, "error").mockImplementation(() => {}); // the connections break off
  sender.kill();
  await new Promise((resolve) => sender.once("close", resolve));
  await new Promise((resolve) => setTimeout(resolve, 50));
  log.mockRestore();
});

test("an upload that never arrives is ended and makes room", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const impatient = createHttpServer(tribeo.core, tribeo.images, 200);
  await new Promise<void>((resolve) => impatient.listen(0, "localhost", resolve));
  const { port } = impatient.address() as AddressInfo;
  const { token } = await tribeo.provider();
  const socket = connect(port, "localhost").on("error", () => {});
  socket.write(`POST /commands/publishEvent HTTP/1.1\r\nHost: localhost\r\nContent-Length: 150000\r\nAuthorization: Bearer ${token}\r\n\r\n{`);
  await new Promise((resolve) => socket.on("close", resolve));
  const next = await fetch(`http://localhost:${port}/commands/publishEvent`, {
    method: "POST", body: large(QUIZ), headers: { authorization: `Bearer ${token}` },
  });
  expect(next.status).toBe(200);
  impatient.closeAllConnections();
  impatient.close();
  log.mockRestore();
});

test("a photo opens by its address and no other", async () => {
  const token = await tribeo.user();
  const saved = await post("/commands/saveCard", { firstName: "Kim", photo: { data: JPEG.toString("base64") } }, token);
  expect(saved.status).toBe(200);
  const { card } = await (await post("/queries/getMeetingProfile", {}, token)).json() as { card: { photo: { url: string } } };
  const address = card.photo.url.replace("http://test", url);
  const response = await fetch(address);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("cache-control")).toBe("private, max-age=900");
  expect((await fetch(address.split("?")[0]!)).status).toBe(400);
  expect((await fetch(address.replace("signature=", "signature=x"))).status).toBe(404);
});

test("a judge that does not answer is a passing refusal over HTTP", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(tribeo.services.judge, "judgeEvents").mockRejectedValueOnce(new JudgeError("busy"));
  await tribeo.event();
  const response = await post("/queries/judgeFeedRequest", { ...JANUARY, text: "Quiz" }, await tribeo.user());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "unavailable", reason: "judge_unavailable" } });
  log.mockRestore();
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
