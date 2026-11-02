import { createLegacyReactLifecycle } from "@island-chain/adapter-react/legacy";
import { App, type React17Props } from "./App";

Object.assign(window, { __react17Realm: true });
const lifecycle = createLegacyReactLifecycle<React17Props>({ render: (props) => <App {...props} /> });
Object.defineProperty(window, "IslandReact17", { configurable: true, value: lifecycle });
export const { hydrate, mount, update, unmount } = lifecycle;
