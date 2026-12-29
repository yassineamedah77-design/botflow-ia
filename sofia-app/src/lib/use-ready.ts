import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False until the page's code has loaded. A radio clicked before that looks
 * chosen while nothing has heard it, and clicking it again changes nothing:
 * such choices stay disabled until then.
 */
export function useReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
