import { createHistory } from '../core/history';
import { bridge } from './bridge';

export function render(oldRender: () => unknown) {
  bridge.attachRenderer(oldRender);
  __STANDALONE_RENDER__
}

let childHistory: ReturnType<typeof createHistory> | undefined;
let historyKey: string | undefined;
export function modifyClientRenderOpts(memo: Record<string, any>) {
  const props = bridge.getProps();
  if (!props) return memo;
  const requestedHistory = typeof props.history === 'string' ? { type: props.history } : props.history;
  const historyOptions = { ...__DEFAULT_HISTORY__, ...requestedHistory, basename: props.base ?? memo.basename };
  const nextHistoryKey = JSON.stringify(historyOptions);
  if (!childHistory || historyKey !== nextHistoryKey) {
    childHistory = createHistory(historyOptions);
    historyKey = nextHistoryKey;
  }
  return {
    ...memo,
    rootElement: props.container,
    history: childHistory,
    basename: historyOptions.basename,
    callback() {
      try { memo.callback?.(); bridge.commit(); }
      catch (error) { bridge.fail(error); throw error; }
    },
  };
}
