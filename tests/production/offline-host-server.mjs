import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const workerPath = "/micro-frame-offline-worker.js";
const fixture = "http://127.0.0.1:4275";
const pagePolicy = [
  "default-src 'none'",
  `script-src 'self' ${fixture}`,
  `connect-src 'self' ${fixture}`,
  "style-src 'self' 'unsafe-inline'",
  "frame-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
// Service Worker requests can bypass Playwright routes. Constrain the worker
// on its own response, independently of the policy on the registering page.
const workerPolicy = `default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self' ${fixture}`;

/** Serve the unmodified production host with a controllable network failure. */
export function startOfflineHostServer(isOffline) {
  const directory = resolve("examples/host/dist");
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
  };
  return createServer(async (request, response) => {
    if (isOffline()) { request.socket.destroy(); return; }
    const url = new URL(request.url ?? "/", "http://127.0.0.1:4277");
    if (request.headers["service-worker"] === "script" && request.url !== workerPath) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader("content-security-policy", url.pathname === workerPath ? workerPolicy : pagePolicy);
    if (url.pathname === "/__offline_probe__.html") {
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
      response.end("<!doctype html><title>Offline network probe</title>");
      return;
    }
    const path = resolve(directory, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
    if (!path.startsWith(directory + sep)) { response.writeHead(403).end(); return; }
    try {
      const body = await readFile(path);
      response.writeHead(200, {
        "content-type": contentTypes[extname(path)] ?? "application/octet-stream",
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
      });
      response.end(body);
    } catch { response.writeHead(404).end("not found"); }
  }).listen(4277, "127.0.0.1");
}
