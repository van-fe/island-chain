import { createReactLifecycle } from "@island-chain/adapter-react";
import { App, type React18Props } from "./App";

Object.assign(window, { __react18Realm: true });
const lifecycle = createReactLifecycle<React18Props>({ render: (props) => <App {...props} /> });
Object.defineProperty(window, "IslandReact18", { configurable: true, value: lifecycle });
export const { hydrate, mount, update, unmount } = lifecycle;
