interface OfferState { count: number }
interface OfferAction { payload: number }
interface EffectHelpers {
  call<T>(fn: () => T): unknown;
  put(action: { type: string; payload: number }): unknown;
  select(selector: (state: { offers: OfferState }) => number): unknown;
}

export default {
  namespace: "offers",
  state: { count: 0 },
  reducers: {
    save(state: OfferState, action: OfferAction): OfferState { return { ...state, count: action.payload }; },
  },
  effects: {
    *increment(_action: unknown, { call, put, select }: EffectHelpers): Generator<unknown, void, number> {
      const current = yield select((state) => state.offers.count);
      yield call(() => Promise.resolve());
      yield put({ type: "save", payload: current + 1 });
    },
  },
};
