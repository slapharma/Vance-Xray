// Small static file server for local use. It listens on this computer only (127.0.0.1).
// Usage: node serve.mjs [port]
import { createServer } from "node:http";
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const PORT = Number(process.argv[2] || process.env.PORT) || 8124;

// Only these file types are served. All other paths give 404.
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".bin": "application/octet-stream",
  ".wasm": "application/wasm",
  ".task": "application/octet-stream",
};

// Returns the absolute file path for a request path, or null when the path is not permitted.
export function resolveRequest(root, requestUrl) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(requestUrl, "http://localhost").pathname); } catch { return null; }
  if (pathname.includes("\0")) return null;
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = resolve(root, "." + pathname);
  if (!file.startsWith(root + sep)) return null;                 // outside the project folder
  if (file.slice(root.length).split(sep).some((part) => part.startsWith("."))) return null;   // hidden files and folders
  return TYPES[extname(file).toLowerCase()] ? file : null;
}

const server = createServer(async (request, response) => {
  const file = request.method === "GET" || request.method === "HEAD" ? resolveRequest(ROOT, request.url) : null;
  try {
    if (!file) throw new Error("not served");
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": TYPES[extname(file).toLowerCase()], "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
});

// True when this file is the program that Node started (not an import from a test).
// Real paths are compared, without case on Windows: a different drive-letter case must not stop the server.
function startedDirectly() {
  try {
    const started = realpathSync(process.argv[1]), self = realpathSync(fileURLToPath(import.meta.url));
    return process.platform === "win32" ? started.toLowerCase() === self.toLowerCase() : started === self;
  } catch {
    return false;
  }
}

if (startedDirectly()) {
  server.on("error", (error) => { console.error(`Gastro X-Ray: the server did not start on port ${PORT}: ${error.message}`); process.exitCode = 1; });
  server.listen(PORT, "127.0.0.1", () => console.log(`Gastro X-Ray: http://localhost:${PORT}/  (demo: http://localhost:${PORT}/?demo)`));
}
