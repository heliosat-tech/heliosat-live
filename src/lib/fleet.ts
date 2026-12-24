/** The satellites of the user: just their catalogue numbers and names. Orbits always come fresh from the server.
 * The same list serves every view, is kept in the browser and, with an account, in the database. */
import type { WatchConfig } from "@/contexts/SatelliteWatchContext";
import { catalogNumber } from "./orbit-history";

export type FleetItem = { id: number; name: string };
export type Fleet = {
  items: FleetItem[]; selected: number | null;
  /** Account that the list was last synchronised with. Null for a list made without signing in. */
  owner: string | null;
};
export const FLEET_KEY = "heliosat.fleet.v1";
/** The drag forecast used to keep a list of its own. */
export const OLD_SELECTION_KEY = "heliosat.satellite-selection.v1";
export const MAX_FLEET = 60;
/** Well-known satellites of different kinds, to start from. */
export const EXAMPLES: FleetItem[] = [{ id: 25544, name: "International Space Station" }, { id: 20580, name: "Hubble Space Telescope" }, { id: 41335, name: "Sentinel-3A" }, { id: 43215, name: "Paz" }];
export const emptyFleet: Fleet = { items: [], selected: null, owner: null };

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= 999_999_999;
function readItems(value: unknown): FleetItem[] {
  if (!Array.isArray(value)) return [];
  const items = new Map<number, FleetItem>();
  for (const item of value) if (item && isId(item.id) && typeof item.name === "string" && item.name.trim() && !items.has(item.id)) items.set(item.id, { id: item.id, name: item.name.trim().slice(0, 150) });
  return [...items.values()].slice(0, MAX_FLEET);
}
/** Reads the saved list, or the one that the drag forecast kept before there was only one. */
export function readFleet(saved: string | null, old: string | null = null): Fleet {
  for (const [raw, key] of [[saved, "selected"], [old, "focusedId"]] as const) {
    if (raw === null) continue;
    try {
      const value = JSON.parse(raw) as Record<string, unknown> | null, items = readItems(value?.items);
      if (!Array.isArray(value?.items)) continue;
      const selected = value[key];
      return { items, selected: items.some(item => item.id === selected) ? selected as number : items[0]?.id ?? null, owner: typeof value.owner === "string" ? value.owner : null };
    } catch { /* Try the next one. */ }
  }
  return emptyFleet;
}

/** Adds a satellite, last or in the place it had before it was removed. One that is already there is only chosen. */
export const addItem = (fleet: Fleet, item: FleetItem, at = fleet.items.length): Fleet => fleet.items.some(other => other.id === item.id) ? { ...fleet, selected: item.id }
  : fleet.items.length >= MAX_FLEET ? fleet : { ...fleet, items: [...fleet.items.slice(0, at), { id: item.id, name: item.name }, ...fleet.items.slice(at)], selected: item.id };
export function removeItem(fleet: Fleet, id: number): Fleet {
  const at = fleet.items.findIndex(item => item.id === id), items = fleet.items.filter(item => item.id !== id);
  return at < 0 ? fleet : { ...fleet, items, selected: fleet.selected === id ? items[Math.min(at, items.length - 1)]?.id ?? null : fleet.selected };
}

/* ---------- The account ---------- */

/** A satellite as the database keeps it. Only the number and the name are read back. The two lines of the orbit are there
 * for earlier versions of the page, which cannot do without them. */
export type SavedSatellite = { id?: number; name: string; line1: string; line2: string; source: string };
const SOURCE = "celestrak-active";
/** Alerts are kept by catalogue number. Earlier versions put the group of the catalogue in front of it. */
export const watchById = (config: unknown): WatchConfig => !config || typeof config !== "object" ? {}
  : Object.fromEntries(Object.entries(config as WatchConfig).flatMap(([key, value]) => { const id = /(?:^|:)0*([1-9]\d*)$/.exec(key)?.[1]; return id && Array.isArray(value) ? [[id, value]] : []; }));

export function fromAccount(tracked: unknown): FleetItem[] {
  return readItems(Array.isArray(tracked) ? tracked.map((item: Partial<SavedSatellite> | null) => item && { id: item.id ?? catalogNumber(String(item.line1 ?? "").slice(2, 7)), name: item.name }) : []);
}
export const toAccount = (items: readonly FleetItem[], config: WatchConfig, orbitOf: (id: number) => { line1: string; line2: string } | null | undefined = () => null) => ({
  tracked: items.map(({ id, name }): SavedSatellite => ({ id, name, line1: orbitOf(id)?.line1 ?? "", line2: orbitOf(id)?.line2 ?? "", source: SOURCE })),
  instruments: Object.fromEntries(items.flatMap(({ id }) => config[id]?.length ? [[`${SOURCE}:${id}`, config[id]]] : [])),
});

/** What to show after signing in: the list of the account, plus what was added in this browser before signing in.
 * A list left behind by another account does not count. */
export function joinAccount(local: Fleet, account: string, saved: FleetItem[] | null): Fleet {
  const own = local.owner === null || local.owner === account, items = saved === null ? own ? local.items : [] : [...saved];
  if (saved !== null && local.owner === null) for (const item of local.items) if (!items.some(other => other.id === item.id) && items.length < MAX_FLEET) items.push(item);
  return { items, selected: items.some(item => item.id === local.selected) ? local.selected : items[0]?.id ?? null, owner: account };
}
