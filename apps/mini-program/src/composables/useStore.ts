import { onScopeDispose, shallowRef, type ShallowRef } from "vue";
import type { ReadableAtom } from "nanostores";

/**
 * Vue binding for nanostores that also works in mini-programs.
 *
 * `@nanostores/vue`'s useStore only subscribes when `window` exists, so in
 * WeChat (no window) it degrades to a one-time read. This adapter always
 * subscribes and disposes with the component scope.
 */
export function useStore<T>(store: ReadableAtom<T>): ShallowRef<T> {
  const state = shallowRef<T>(store.get());
  const unsubscribe = store.subscribe((value) => {
    state.value = value;
  });
  onScopeDispose(unsubscribe);
  return state;
}
