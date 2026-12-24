"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether the window meets a media query. False on the server. */
export function useMedia(query: string) {
  const subscribe = useCallback((listener: () => void) => { const list = matchMedia(query); list.addEventListener("change", listener); return () => list.removeEventListener("change", listener); }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
}
