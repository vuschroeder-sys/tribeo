import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { confirmPage, showPage } from "./confirm-page.ts";
import type { Core } from "./core/core.ts";
import { CoreError, describeError, type ErrorCode } from "./core/errors.ts";
import type { operations } from "./operations.ts";

const STATUS: Record<ErrorCode, number> = {
  invalid_input: 400, not_signed_in: 401, not_allowed: 403, not_found: 404, conflict: 409,
};
const MAX_BODY_BYTES = 100_000;

type TribeoCore = Core<typeof operations>;

/**
 * POST /commands/<name> and POST /queries/<name>, input and output as JSON, the access token
 * in "Authorization: Bearer <token>". Queries use POST as well, so that what someone searched
 * for never ends up in an address, where servers log it.
 */
export function createHttpServer(core: TribeoCore) {
  return createServer((request, response) => {
    // Everything happens inside answer(), so that no request, however broken, can stop the server.
    answer(core, request, response).catch((error: unknown) => {
      if (error instanceof CoreError) {
        const { code, reason, message } = error;
        return send(response, STATUS[code], { error: { code, reason, message } });
      }
      console.error("A request failed:", describeError(error));
      send(response, 500, { error: { code: "internal", reason: "internal", message: "Something went wrong." } });
    });
  });
}

async function answer(core: TribeoCore, request: IncomingMessage, response: ServerResponse) {
  // Web pages may call from this computer only, for the app's web preview and the Provider Dashboard.
  const origin = request.headers.origin;
  if (origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    response.setHeader("Vary", "Origin");
  }
  if (request.method === "OPTIONS") return void response.writeHead(204).end();

  // Read first and to the end, even for a refusal: an unread rest would block the connection.
  const body = await readBody(request);
  // Taken apart by hand, because the URL class throws on addresses such as "//".
  const [path = "", parameters] = (request.url ?? "").split("?", 2);

  if (path === "/confirm-email") {
    if (request.method === "GET") return showPage(response, 200, confirmPage(new URLSearchParams(parameters).get("token") ?? ""));
    if (request.method === "POST") return confirm(core, response, new URLSearchParams(body.toString()));
  }
  const [, kind, name] = path.match(/^\/(command|querie)s\/(\w+)$/) ?? [];
  const operation = name && Object.hasOwn(core.operations, name)
    ? core.operations[name as keyof typeof operations] : undefined;
  if (request.method !== "POST" || !operation || operation.kind !== (kind === "command" ? "command" : "query")) {
    throw new CoreError("not_found", "unknown_operation", "There is no such command or query.");
  }
  const accessToken = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  send(response, 200, await core.run(name as keyof typeof operations, parseJson(body) as never, accessToken));
}

/** The form behind the link. Opening the link alone confirms nothing: mail scanners open links too. */
async function confirm(core: TribeoCore, response: ServerResponse, form: URLSearchParams) {
  const token = form.get("token") ?? "";
  const password = form.get("password") ?? "";
  if (password !== form.get("repeated")) {
    return showPage(response, 400, confirmPage(token, "The two passwords are not the same."));
  }
  try {
    await core.run("confirmEmail", { token, password });
  } catch (error) {
    if (!(error instanceof CoreError)) throw error;
    const problem = error.code === "invalid_input" ? "The password must have 8 to 200 characters." : error.message;
    return showPage(response, STATUS[error.code], confirmPage(token, problem));
  }
  showPage(response, 200, "<p>Your email address is confirmed. You can sign in now.</p>");
}

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw new CoreError("invalid_input", "too_large", "The request is too large.");
  return Buffer.concat(chunks);
}

function parseJson(body: Buffer): unknown {
  try {
    return body.length === 0 ? {} : JSON.parse(body.toString());
  } catch {
    throw new CoreError("invalid_input", "invalid_json", "The request is not valid JSON.");
  }
}
