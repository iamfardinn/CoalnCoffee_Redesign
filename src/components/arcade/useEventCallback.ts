import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A callback whose identity never changes but always calls the latest `fn`.
 * Games put their callbacks in the animation loop's effect; with plain props the
 * loop would be torn down and restarted every time the parent re-renders (the
 * order countdown ticks every second), which shows up as a stutter.
 */
export function useEventCallback<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  }, [fn]);
  return useCallback((...args: A) => ref.current(...args), []);
}
