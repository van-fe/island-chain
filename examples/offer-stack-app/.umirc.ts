import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { defineConfig } from "umi";

const standalone = process.env.OFFER_STACK_STANDALONE === "1";
const offerAdminRoot = process.env.OFFER_ADMIN_ROOT;
const privateComponents = offerAdminRoot && resolve(offerAdminRoot, "node_modules/@hg-info/components");
if (privateComponents) {
  const installed = JSON.parse(readFileSync(resolve(privateComponents, "package.json"), "utf8")) as { version: string };
  if (installed.version !== "1.3.2-offer.alpha.20") throw new Error("The optional private probe requires @hg-info/components 1.3.2-offer.alpha.20.");
}

export default defineConfig({
  title: "Offer stack compatibility",
  plugins: ["@island-chain/umi-plugin", "@umijs/plugins/dist/dva"],
  islandChain: { globalName: "offerStack", standalone },
  dva: { immer: {} },
  reactRouter5Compat: true,
  mfsu: false,
  mock: false,
  hash: true,
  publicPath: `http://127.0.0.1:${standalone ? 6399 : 6396}/`,
  outputPath: standalone ? "dist-standalone" : "dist",
  routes: [
    { path: "/", component: "@/pages/index" },
    { path: "/details", component: "@/pages/details" },
  ],
  alias: {
    react: resolve(__dirname, "node_modules/react"),
    "react-dom": resolve(__dirname, "node_modules/react-dom"),
    antd: resolve(__dirname, "node_modules/antd"),
    "@offer-private-components": resolve(__dirname, `src/private-components/${privateComponents ? "real" : "index"}.tsx`),
    ...(privateComponents ? { "@hg-info/components": privateComponents } : {}),
  },
  theme: { "primary-color": "#1664ff" },
  targets: { chrome: 87, safari: 17, ios: 17 },
});
