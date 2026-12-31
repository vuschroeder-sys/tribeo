import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { PASSWORD_PAGES, passwordPage, type PasswordPath, showPage } from "./password-page.ts";
import { INTERFACE_LANGUAGES, textsIn } from "./texts/index.ts";
import type { Core } from "./core/core.ts";
import { CoreError, describeError, type ErrorCode } from "./core/errors.ts";
import type { Image } from "./core/services.ts";
import type { operations } from "./operations.ts";

const STATUS: Record<ErrorCode, number> = {
  invalid_input: 400, not_signed_in: 401, not_allowed: 403, not_found: 404, conflict: 409, too_many: 429, unavailable: 503,
};
const MAX_BODY_BYTES = 100_000;
/** Requests above the usual size that may be in memory at once. */
const MAX_UPLOADS = 5;
/** After its first seconds a request must have arrived this fast on average, so that nobody can hold a place without using it. */
const SLOW_START_MS = 10_000;
const MIN_BYTES_PER_SECOND = 50_000;

type TribeoCore = Core<typeof operations>;
type Images = { read(path: string): Promise<Image | null> };

/**
 * POST /commands/<name> and POST /queries/<name>, input and output as JSON, the access token
 * in "Authorization: Bearer <token>". Queries use POST as well, so that what someone searched
 * for never ends up in an address, where servers log it. `images` is given only on this computer;
 * the real storage hands out its pictures itself.
 */
export function createHttpServer(core: TribeoCore, images?: Images, slowStartMs = SLOW_START_MS) {
  const uploads = new Set<string>(); // the Logins with an upload on its way
  return createServer((request, response) => {
    // Everything happens inside answer(), so that no request, however broken, can stop the server.
    answer({ core, images, uploads, slowStartMs }, request, response).catch((error: unknown) => {
      if (error instanceof CoreError) {
        const { code, reason, message } = error;
        return send(response, STATUS[code], { error: { code, reason, message } });
      }
      console.error("A request failed:", describeError(error));
      send(response, 500, { error: { code: "internal", reason: "internal", message: "Something went wrong." } });
    });
  });
}

interface Server {
  core: TribeoCore;
  images: Images | undefined;
  uploads: Set<string>;
  slowStartMs: number;
}

async function answer(server: Server, request: IncomingMessage, response: ServerResponse) {
  const { core, images } = server;
  // Web pages may call from this computer only, for the app's web preview and the Provider Dashboard.
  const origin = request.headers.origin;
  if (origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    response.setHeader("Vary", "Origin");
  }
  if (request.method === "OPTIONS") return void response.writeHead(204).end();

  // Taken apart by hand, because the URL class throws on addresses such as "//".
  const [path = "", parameters] = (request.url ?? "").split("?", 2);

  const [, kind, name] = path.match(/^\/(command|querie)s\/(\w+)$/) ?? [];
  const operation = name && Object.hasOwn(core.operations, name)
    ? core.operations[name as keyof typeof operations] : undefined;
  const accessToken = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  // Most requests to these commands are small too, such as a first name without a photo. They take no place.
  const isSmall = Number(request.headers["content-length"] ?? Infinity) <= MAX_BODY_BYTES;
  const isKnown = operation && !operation.internal && operation.kind === (kind === "command" ? "command" : "query");
  if (request.method === "POST" && isKnown && operation.maxBodyBytes && !isSmall) {
    const upload = () => readBody(request, operation.maxBodyBytes!, server.slowStartMs);
    return send(response, 200, await runUpload(server, name as keyof typeof operations, request, upload, accessToken));
  }
  const body = await readBody(request, MAX_BODY_BYTES, server.slowStartMs);

  if (images && request.method === "GET" && path.startsWith("/images/")) {
    const image = await images.read(path.slice("/images/".length));
    if (!image) throw new CoreError("not_found", "image_not_found", "There is no such image.");
    return void response.writeHead(200, { "content-type": image.type, "x-content-type-options": "nosniff" }).end(image.bytes);
  }
  const [, of, id] = path.match(/^\/photos\/(\w+)\/([\w-]+)$/) ?? [];
  if (request.method === "GET" && of && id) {
    const { viewer, version, expires, signature } = Object.fromEntries(new URLSearchParams(parameters));
    const photo = await core.run("openPhoto", { of, id, viewer, version, expires, signature } as never);
    return void response.writeHead(200, {
      "content-type": photo.type, "x-content-type-options": "nosniff", "cache-control": "private, max-age=900",
    }).end(photo.bytes);
  }
  if (Object.hasOwn(PASSWORD_PAGES, path)) {
    const page = path as PasswordPath;
    if (request.method === "GET") {
      const link = new URLSearchParams(parameters);
      return showPage(response, 200, languageOf(link), passwordPage(page, link.get("token") ?? "", languageOf(link)));
    }
    if (request.method === "POST") return choosePassword(core, request, response, page, new URLSearchParams(body.toString()));
  }
  if (request.method !== "POST" || !isKnown) {
    throw new CoreError("not_found", "unknown_operation", "There is no such command or query.");
  }
  // The address of the connection. Behind a proxy it is the proxy's: see "Before real Users" in the README.
  send(response, 200, await core.run(name as keyof typeof operations, parseJson(body) as never, accessToken, { address: request.socket.remoteAddress }));
}

/** A large input is kept only for someone who may send it, one per Login and few altogether. */
async function runUpload(
  { core, uploads, slowStartMs }: Server, name: keyof typeof operations,
  request: IncomingMessage, read: () => Promise<Buffer>, accessToken: string | undefined,
) {
  let loginId: string;
  try {
    loginId = (await core.checkAccess(name, accessToken)).loginId ?? "";
    if (uploads.size >= MAX_UPLOADS || uploads.has(loginId)) {
      throw new CoreError("unavailable", "too_many_uploads", "Too many uploads at the moment. Please try again shortly.");
    }
    uploads.add(loginId);
  } catch (refusal) {
    await readBody(request, 0, slowStartMs).catch(() => {}); // let it pass by without keeping it
    throw refusal;
  }
  try {
    return await core.run(name, parseJson(await read()) as never, accessToken);
  } finally {
    uploads.delete(loginId);
  }
}

/** From the link in the email. English for whatever else somebody puts there. */
const languageOf = (form: URLSearchParams) => INTERFACE_LANGUAGES.find((language) => language === form.get("language")) ?? "en";

/** The form behind the link. Opening the link alone changes nothing: mail scanners open links too. */
async function choosePassword(core: TribeoCore, request: IncomingMessage, response: ServerResponse, path: PasswordPath, form: URLSearchParams) {
  const token = form.get("token") ?? "";
  const password = form.get("password") ?? "";
  const language = languageOf(form);
  const { command, texts: page } = PASSWORD_PAGES[path];
  const texts = { ...textsIn(language).passwordPage, ...textsIn(language)[page] };
  // Cut off by an email program: no password would help.
  if (!token || token.length > 500) return showPage(response, 404, language, passwordPage(path, token.slice(0, 500), language, texts.linkNotValid));
  if (password !== form.get("repeated")) {
    return showPage(response, 400, language, passwordPage(path, token, language, texts.notTheSame));
  }
  try {
    await core.run(command, { token, password }, undefined, { address: request.socket.remoteAddress });
  } catch (error) {
    if (!(error instanceof CoreError)) throw error;
    const problem = error.code === "invalid_input" ? texts.length : error.reason === "link_not_valid" ? texts.linkNotValid : error.message;
    return showPage(response, STATUS[error.code], language, passwordPage(path, token, language, problem));
  }
  showPage(response, 200, language, `<p>${texts.done}</p>`);
}

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

/** Reads to the end, even beyond the limit: an unread rest would block the connection. */
async function readBody(request: IncomingMessage, limit: number, slowStartMs: number): Promise<Buffer> {
  let chunks: Buffer[] = [];
  let size = 0;
  const start = performance.now();
  const speedCheck = setInterval(() => {
    const elapsed = performance.now() - start;
    if (elapsed >= slowStartMs && size < MIN_BYTES_PER_SECOND * elapsed / 1000) request.destroy();
  }, Math.min(1000, slowStartMs));
  try {
    for await (const chunk of request) {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else chunks = [];
    }
  } finally {
    clearInterval(speedCheck);
  }
  if (size > limit) throw new CoreError("invalid_input", "too_large", "The request is too large.");
  return Buffer.concat(chunks);
}

function parseJson(body: Buffer): unknown {
  try {
    return body.length === 0 ? {} : JSON.parse(body.toString());
  } catch {
    throw new CoreError("invalid_input", "invalid_json", "The request is not valid JSON.");
  }
}
