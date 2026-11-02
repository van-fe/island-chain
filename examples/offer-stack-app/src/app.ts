import type { UmiAppProps } from "@island-chain/umi-plugin/runtime";

Reflect.set(window, "__offerStackRealm", { react: "17.0.2", umi: "4.7.25" });

export const islandChain = {
  mount(props: UmiAppProps) {
    Reflect.set(window, "__offerStackMountTitle", props.title);
  },
  update(props: UmiAppProps) {
    Reflect.set(window, "__offerStackUpdateTitle", props.title);
  },
  unmount() {
    Reflect.deleteProperty(window, "__offerStackMountTitle");
    Reflect.deleteProperty(window, "__offerStackUpdateTitle");
  },
};
