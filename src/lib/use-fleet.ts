"use client";

import { useSyncExternalStore } from "react";
import { addAlert, addItem, changeSettings, emptyFleet, FLEET_KEY, readFleet, removeAlert, removeItem, selectItem, type Fleet, type FleetItem, type Settings, type Threshold } from "./fleet";

type Storage = { get: (key: string) => string | null; set: (key: string, value: string) => void };
type State = { fleet: Fleet; /** False until the saved list has been read, which only the browser can do. */ ready: boolean };
const unread: State = { fleet: emptyFleet, ready: false };

/** The list of this browser. Everything is written at once and under one name, so that no tab ever reads half of a change. */
export function createFleetStore(storage: Storage) {
  let state = unread, written: string | null = null;
  const listeners = new Set<() => void>(), show = (fleet: Fleet) => { state = { fleet, ready: true }; for (const listener of [...listeners]) listener(); };
  // Private browsing can refuse storage. Then the list lasts as long as the page.
  const stored = (key: string) => { try { return storage.get(key); } catch { return null; } };
  /** Takes what another tab has written since the last time. */
  const refresh = () => {
    const now = stored(FLEET_KEY);
    if (state.ready && (now === null || now === written)) return;
    written = now; show(readFleet(stored));
  };
  return {
    get: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    refresh,
    /** Every change starts from what is stored, which another tab may have changed. */
    change: (update: (fleet: Fleet) => Fleet) => {
      refresh();
      const next = update(state.fleet);
      if (next === state.fleet) return;
      try { storage.set(FLEET_KEY, JSON.stringify(next)); } catch { /* Not remembered. */ }
      written = stored(FLEET_KEY); show(next);
    },
  };
}
export type FleetStore = ReturnType<typeof createFleetStore>;

export const fleetStore = createFleetStore({ get: key => localStorage.getItem(key), set: (key, value) => localStorage.setItem(key, value) });

let watching = false;
function subscribe(listener: () => void) {
  if (!watching) {
    watching = true;
    window.addEventListener("storage", fleetStore.refresh);
    // A tab that was asleep may have missed what the others did.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) fleetStore.refresh(); });
  }
  fleetStore.refresh();
  return fleetStore.subscribe(listener);
}

const actions = {
  add: (item: FleetItem, at?: number) => fleetStore.change(fleet => addItem(fleet, item, at)),
  remove: (id: number) => fleetStore.change(fleet => removeItem(fleet, id)),
  select: (id: number) => fleetStore.change(fleet => selectItem(fleet, id)),
  addAlert: (id: number, alert: Omit<Threshold, "id">) => fleetStore.change(fleet => addAlert(fleet, id, alert)),
  removeAlert: (id: number, group: string, alert: string) => fleetStore.change(fleet => removeAlert(fleet, id, group, alert)),
};
const viewOf = ({ fleet: { items, selected, alerts }, ready }: State) => ({ items, selected, alerts, ready, ...actions });
const unseen = viewOf(unread);
let view = unseen;
/** The same object until something in it changes, so that a new setting does not draw the whole page again. */
function current() {
  const { fleet, ready } = fleetStore.get();
  if (view.ready !== ready || view.items !== fleet.items || view.selected !== fleet.selected || view.alerts !== fleet.alerts) view = viewOf({ fleet, ready });
  return view;
}
/** The satellites of the user, the chosen one and their alerts. */
export const useFleet = () => useSyncExternalStore(subscribe, current, () => unseen);
/** Small choices that last from one visit to the next. */
export const useSettings = (): Settings => useSyncExternalStore(subscribe, () => fleetStore.get().fleet.settings, () => emptyFleet.settings);
export const keepSettings = (change: Settings) => fleetStore.change(fleet => changeSettings(fleet, change));
