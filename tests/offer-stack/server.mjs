import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { createServer as createViteServer } from "vite";
import { renderSsrApplication } from "../../packages/ssr/dist/index.js";

const servers = [];
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
for (const [port, app, directory] of [[6396, "offer-stack-app", "dist"], [6397, "react18-app", "dist"], [6398, "react17-app", "dist"], [6399, "offer-stack-app", "dist-standalone"]]) {
  const root = resolve(`examples/${app}/${directory}`);
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, `http://127.0.0.1:${port}`).pathname);
    const file = resolve(root, `.${path === "/" ? "/index.html" : path}`);
    if (!file.startsWith(`${root}/`)) { response.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream", "access-control-allow-origin": "*" }).end(body);
    } catch { response.writeHead(404).end("Not found"); }
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  servers.push(server);
}

const host = await createViteServer({
  root: resolve("examples/host"),
  server: { host: "127.0.0.1", port: 6395, strictPort: true },
  plugins: [{ name: "react18-ssr-fixture", configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (request.url?.split("?")[0] === "/offer-stack/") {
        response.setHeader("Content-Type", "text/html; charset=utf-8");
        response.end("<!doctype html><html><head></head><body></body></html>");
        return;
      }
      const framework = request.url?.startsWith("/react17-ssr") ? "react17" : request.url?.startsWith("/react18-ssr") ? "react18" : undefined;
      if (!framework) { next(); return; }
      const requireFramework = createRequire(new URL(`../../examples/${framework}-app/package.json`, import.meta.url));
      const { createElement: h, version } = requireFramework("react");
      const { renderToString } = requireFramework("react-dom/server");
      const major = framework.slice(-2);
      const body = renderToString(h("article", { [`data-${framework}-root`]: "" },
        h("h1", null, `Server React ${major}`), h("p", { "data-react-version": "" }, version),
        h("button", null, "Count: ", 0), h("button", null, `Open React ${major} portal`)));
      const surface = await renderSsrApplication({ name: `${framework}-hydration`, hydrationKey: framework, body });
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(`<!doctype html><html><body><div id="ssr-slot">${surface}</div><script type="module" src="/src/benchmark.ts"></script></body></html>`);
    });
  } }],
});
await host.listen();
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => {
  for (const server of servers) server.close();
  void host.close();
});
