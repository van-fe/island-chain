import type { Plugin } from "vite";

/** An actual failed CSS response; Vite's SPA fallback would otherwise return an empty 200 stylesheet. */
export function manifestStylesFixture(): Plugin {
  return {
    name: "manifest-styles-http-contract",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (new URL(request.url ?? "/", "http://fixture.invalid").pathname !== "/manifest-styles/missing.css") {
          next();
          return;
        }
        response.writeHead(404, { "content-type": "text/css; charset=utf-8", "cache-control": "no-store" });
        response.end("/* Missing manifest stylesheet. */");
      });
    },
  };
}
