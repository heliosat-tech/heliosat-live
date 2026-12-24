"use client";

/** Present orbits and summaries of the satellites on screen. They are kept while the page is open, so that going from one
 * view to another does not ask for them again. */
import { useEffect, useSyncExternalStore } from "react";
import type { SatelliteTLE } from "@/services/celestrakService";
import { getOrbits, getSummary } from "./mission-data";
import type { SatelliteSummary } from "./satellite-summary";

export type Entry<T> = { value: T | null; at: number; busy: boolean; failed: boolean };
type Entries<T> = ReadonlyMap<number, Entry<T>>;
const nothing: Entries<never> = new Map();

export function createStore<T>(load: (ids: number[]) => Promise<Map<number, T | null>>, options: { freshMs: number; together: number; atOnce: number }) {
  let entries: Entries<T> = new Map(), active = 0;
  const listeners = new Set<() => void>(), waiting: number[] = [];
  const change = (ids: number[], update: (id: number) => Partial<Entry<T>>) => {
    const next = new Map(entries);
    for (const id of ids) next.set(id, { value: null, at: 0, busy: false, failed: false, ...next.get(id), ...update(id) });
    entries = next; for (const listener of listeners) listener();
  };
  const work = () => {
    while (active < options.atOnce && waiting.length) {
      const ids = waiting.splice(0, options.together);
      active++;
      load(ids).then(found => change(ids, id => found.has(id) ? { value: found.get(id)!, at: Date.now(), busy: false, failed: false } : { at: Date.now(), busy: false, failed: true }),
        () => change(ids, () => ({ at: Date.now(), busy: false, failed: true }))).finally(() => { active--; work(); });
    }
  };
  const ask = (ids: number[]) => { if (!ids.length) return; waiting.push(...ids); change(ids, () => ({ busy: true })); work(); };
  return {
    get: () => entries,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Asks for what is missing or too old. What failed waits for a minute, unless somebody asks for it again. */
    want: (ids: readonly number[]) => ask([...new Set(ids)].filter(id => { const entry = entries.get(id); return !entry || !entry.busy && Date.now() - entry.at > (entry.failed ? 60_000 : options.freshMs); })),
    retry: (id: number) => { if (!entries.get(id)?.busy) ask([id]); },
  };
}

const orbits = createStore<SatelliteTLE>(async ids => {
  const { tles, missing } = await getOrbits(ids);
  return new Map<number, SatelliteTLE | null>([...tles.map(tle => [tle.id, tle] as const), ...missing.map(id => [id, null] as const)]);
}, { freshMs: 60 * 60_000, together: 60, atOnce: 2 });
// Each one can keep the archive busy for a while, so only a few go at once.
const summaries = createStore<SatelliteSummary>(async ([id]) => new Map([[id, await getSummary(id)]]), { freshMs: 30 * 60_000, together: 1, atOnce: 3 });

function useStore<T>(store: ReturnType<typeof createStore<T>>, ids: readonly number[]) {
  const entries = useSyncExternalStore(store.subscribe, store.get, () => nothing as Entries<T>), list = ids.join(",");
  useEffect(() => {
    const wanted = list ? list.split(",").map(Number) : [], ask = () => { if (!document.hidden) store.want(wanted); };
    ask();
    // A page left open for hours asks again when somebody looks at it.
    const timer = setInterval(ask, 5 * 60_000);
    document.addEventListener("visibilitychange", ask);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", ask); };
  }, [store, list]);
  return entries;
}
/** Present orbit of each satellite. A null value means that the public catalogue has none, once it has answered. */
export const useOrbits = (ids: readonly number[]) => useStore(orbits, ids);
/** The one that is on this page, without asking for it. */
export const orbitOf = (id: number) => orbits.get().get(id)?.value ?? null;
/** The public catalogue has answered, and it has no orbit for that satellite. */
export const notInCatalogue = (orbit: Entry<unknown> | undefined) => !!orbit && orbit.at > 0 && orbit.value === null && !orbit.failed;
export const useSummaries = (ids: readonly number[]) => useStore(summaries, ids);
export const retrySummary = summaries.retry;
