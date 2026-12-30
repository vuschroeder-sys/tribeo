import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".ttf": "font/ttf", ".ico": "image/x-icon",
};

/**
 * Serves the build on a free port, to this computer only. `edits` change the script on its way out, as
 * [what, with what], so that a check can lower a limit without touching the source.
 */
export async function serve(folder, edits = []) {
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    try {
      let body = await readFile(join(folder, path === "/" ? "index.html" : path));
      if (extname(path) === ".js" && edits.length) {
        let script = body.toString();
        for (const [what, withWhat] of edits) {
          if (script.split(what).length !== 2) throw new Error(`"${what}" must be in the build exactly once`);
          script = script.replace(what, () => withWhat);
        }
        body = script;
      }
      response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html" });
      response.end(body);
    } catch (error) {
      if (error.code !== "ENOENT") console.error(error.message);
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end();
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: async () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
