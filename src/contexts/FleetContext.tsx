"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { addItem, emptyFleet, FLEET_KEY, OLD_SELECTION_KEY, readFleet, removeItem, type Fleet, type FleetItem } from "@/lib/fleet";

type FleetControls = Fleet & {
  /** False until the saved list has been read, which only the browser can do. */
  ready: boolean;
  add: (item: FleetItem, at?: number) => void; remove: (id: number) => void; select: (id: number) => void;
  /** Replaces the whole list, when the one of the account arrives. */
  replace: (next: (current: Fleet) => Fleet) => void;
};
const FleetContext = createContext<FleetControls | null>(null);
export function useFleet(): FleetControls {
  const fleet = useContext(FleetContext);
  if (!fleet) throw new Error("useFleet needs a FleetProvider");
  return fleet;
}

// Private browsing can refuse storage. Then the list lasts as long as the page.
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

export function FleetProvider({ children }: { children: ReactNode }) {
  const [fleet, setFleet] = useState<Fleet>(emptyFleet), [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => { setFleet(readFleet(stored(FLEET_KEY), stored(OLD_SELECTION_KEY))); setReady(true); }, 0);
    // The same list open in another tab.
    const follow = (event: StorageEvent) => { if (event.key === FLEET_KEY && event.newValue) setFleet(readFleet(event.newValue)); };
    window.addEventListener("storage", follow);
    return () => { clearTimeout(timer); window.removeEventListener("storage", follow); };
  }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(FLEET_KEY, JSON.stringify(fleet)); } catch { /* Not remembered. */ } }, [fleet, ready]);

  const add = useCallback((item: FleetItem, at?: number) => setFleet(current => addItem(current, item, at)), []);
  const remove = useCallback((id: number) => setFleet(current => removeItem(current, id)), []);
  const select = useCallback((id: number) => setFleet(current => current.items.some(item => item.id === id) ? { ...current, selected: id } : current), []);
  const value = useMemo(() => ({ ...fleet, ready, add, remove, select, replace: setFleet }), [fleet, ready, add, remove, select]);
  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
}
