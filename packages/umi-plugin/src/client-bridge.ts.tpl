import * as ReactDOM from 'react-dom';
import { useLayoutEffect, useState } from 'react';
import { ApplyPluginsType, __getRoot } from 'umi';
import { getPluginManager } from '../core/plugin';
import { createUmiLifecycleBridge, type UmiAppProps } from '@island-chain/umi-plugin/runtime';

export const bridge = createUmiLifecycleBridge({
  unmount(container) {
    const root = __getRoot();
    if (root && typeof root.unmount === 'function') root.unmount();
    else ReactDOM.unmountComponentAtNode(container);
  },
  getHooks() {
    return getPluginManager().applyPlugins({ key: 'islandChain', type: ApplyPluginsType.modify, initialValue: {}, async: true });
  },
});

export function getMicroAppProps(): UmiAppProps | undefined { return bridge.getProps(); }
export function useMicroAppProps(): UmiAppProps | undefined {
  const [props, setProps] = useState(bridge.getProps);
  useLayoutEffect(() => bridge.subscribe(() => setProps(bridge.getProps())), []);
  return props;
}
