/** What the user keeps: the satellites, just by catalogue number and name, the chosen one, their alerts and a few settings.
 * Orbits always come fresh from the server. The same record serves every view. It lives in the browser and, with an account,
 * in the database too. */
import { catalogNumber } from "./orbit-history";

export type FleetItem = { id: number; name: string };

export type Comparator = "gt" | "lt" | "gte" | "lte";
export type EnvVariable = "speed" | "bz" | "density" | "bt" | "kp" | "dynamicPressure";
/** An alert: a limit on the live solar wind or on Kp (see watchAlertService). */
export type Threshold = { id: string; variable: EnvVariable; comparator: Comparator; value: number };
/** Alerts are grouped by the instrument that they protect. */
export type Instrument = { id: string; name: string; thresholds: Threshold[] };
/** The alerts of each satellite, by catalogue number. */
export type WatchConfig = Record<string, Instrument[]>;

/** Time zone of the clock, last drag forecast and mission in design, just as each part of the page writes them. */
export type Settings = { zone?: string; forecast?: string; design?: string };

/** What an account holds. */
export type Saved = { items: FleetItem[]; selected: number | null; alerts: WatchConfig; settings: Settings };
/** The same in this browser. */
export type Fleet = Saved & {
  /** Account that it was last synchronised with. Null for what was made without signing in. */
  owner: string | null;
  /** What that account had the last time that we heard from it, and which version it was. Whatever is different here has yet to be saved. */
  agreed: Saved | null; version: string | null;
};

export const FLEET_KEY = "heliosat.fleet.v1";
/** Earlier versions kept each thing on its own. */
export const OLD_KEYS = { selection: "heliosat.satellite-selection.v1", alerts: "helios.watchConfig.v1", zone: "helios.clockTz", forecast: "heliosat.drag-forecast.v1", design: "heliosat.drag-forecast.design.v1" } as const;
export const MAX_FLEET = 60;
/** Well-known satellites of different kinds, to start from. */
export const EXAMPLES: FleetItem[] = [{ id: 25544, name: "International Space Station" }, { id: 20580, name: "Hubble Space Telescope" }, { id: 41335, name: "Sentinel-3A" }, { id: 43215, name: "Paz" }];
export const nothing: Saved = { items: [], selected: null, alerts: {}, settings: {} };
export const emptyFleet: Fleet = { ...nothing, owner: null, agreed: null, version: null };

/* ---------- Reading ---------- */

// Everything is rebuilt field by field. What is damaged is left out, and two records with the same content are always written the same way.
type Raw = Record<string, unknown>;
const record = (value: unknown): Raw => value && typeof value === "object" ? value as Raw : {}, list = (value: unknown): Raw[] => Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown): value is string => typeof value === "string" && value !== "";
const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= 999_999_999;
const VARIABLES = new Set<unknown>(["speed", "bz", "density", "bt", "kp", "dynamicPressure"] satisfies EnvVariable[]), COMPARATORS = new Set<unknown>(["gt", "lt", "gte", "lte"] satisfies Comparator[]);

function readItems(value: unknown): FleetItem[] {
  const items = new Map<number, FleetItem>();
  for (const { id, name } of list(value)) if (isId(id) && typeof name === "string" && name.trim() && !items.has(id)) items.set(id, { id, name: name.trim().slice(0, 150) });
  return [...items.values()].slice(0, MAX_FLEET);
}
/** Alerts go by catalogue number. The database and earlier versions put the group of the catalogue in front of it. */
export function readAlerts(value: unknown): WatchConfig {
  return Object.fromEntries(Object.entries(record(value)).flatMap(([key, groups]) => {
    const id = /(?:^|:)0*([1-9]\d*)$/.exec(key)?.[1], read = list(groups).flatMap((group): Instrument[] => {
      const thresholds = list(group.thresholds).filter(({ id, variable, comparator, value }) => text(id) && VARIABLES.has(variable) && COMPARATORS.has(comparator) && Number.isFinite(value))
        .map(({ id, variable, comparator, value }) => ({ id, variable, comparator, value }) as Threshold);
      return text(group.id) && thresholds.length ? [{ id: group.id, name: text(group.name) ? group.name : "Alerts", thresholds }] : [];
    });
    return id && read.length ? [[id, read]] : [];
  }));
}
const readSettings = ({ zone, forecast, design }: Raw): Settings => Object.fromEntries(Object.entries({ zone, forecast, design }).filter(([, value]) => text(value) && value.length <= 500));
function readSaved(value: Raw, chosen: unknown = value.selected): Saved {
  const items = readItems(value.items);
  return { items, selected: items.some(item => item.id === chosen) ? chosen as number : items[0]?.id ?? null, alerts: readAlerts(value.alerts), settings: readSettings(record(value.settings)) };
}

/** Reads what this browser keeps, or what earlier versions of the page left in it. */
export function readFleet(stored: (key: string) => string | null): Fleet {
  const parse = (key: string): Raw => { try { return record(JSON.parse(stored(key) ?? "")); } catch { return {}; } };
  const now = parse(FLEET_KEY), old = Array.isArray(now.items) ? {} : parse(OLD_KEYS.selection), value = Array.isArray(now.items) ? now : old;
  return {
    ...readSaved({ items: value.items, alerts: now.alerts ?? parse(OLD_KEYS.alerts), settings: now.settings ?? { zone: stored(OLD_KEYS.zone), forecast: stored(OLD_KEYS.forecast), design: stored(OLD_KEYS.design) } }, now.selected ?? old.focusedId),
    owner: text(now.owner) ? now.owner : null, agreed: now.agreed ? readSaved(record(now.agreed)) : null, version: text(now.version) ? now.version : null,
  };
}

/* ---------- Changes ---------- */

/** Adds a satellite, last or in the place it had before it was removed. One that is already there is only chosen. */
export const addItem = (fleet: Fleet, item: FleetItem, at = fleet.items.length): Fleet => fleet.items.some(other => other.id === item.id) ? selectItem(fleet, item.id)
  : fleet.items.length >= MAX_FLEET ? fleet : { ...fleet, items: [...fleet.items.slice(0, at), { id: item.id, name: item.name }, ...fleet.items.slice(at)], selected: item.id };
/** Its alerts stay in this browser, in case the user wants it back. */
export function removeItem(fleet: Fleet, id: number): Fleet {
  const at = fleet.items.findIndex(item => item.id === id), items = fleet.items.filter(item => item.id !== id);
  return at < 0 ? fleet : { ...fleet, items, selected: fleet.selected === id ? items[Math.min(at, items.length - 1)]?.id ?? null : fleet.selected };
}
export const selectItem = (fleet: Fleet, id: number): Fleet => fleet.selected !== id && fleet.items.some(item => item.id === id) ? { ...fleet, selected: id } : fleet;

const newId = () => Math.random().toString(36).slice(2, 10);
/** Adds an alert to the first group of the satellite, or to a new one when it has none. */
export function addAlert(fleet: Fleet, satellite: number, { variable, comparator, value }: Omit<Threshold, "id">): Fleet {
  const [first = { id: newId(), name: "Alerts", thresholds: [] }, ...rest] = fleet.alerts[satellite] ?? [];
  return { ...fleet, alerts: { ...fleet.alerts, [satellite]: [{ ...first, thresholds: [...first.thresholds, { id: newId(), variable, comparator, value }] }, ...rest] } };
}
/** Removes an alert, and its group when nothing else is left in it. */
export function removeAlert(fleet: Fleet, satellite: number, group: string, threshold: string): Fleet {
  const { [satellite]: groups = [], ...others } = fleet.alerts;
  const left = groups.map(item => item.id === group ? { ...item, thresholds: item.thresholds.filter(({ id }) => id !== threshold) } : item).filter(item => item.thresholds.length);
  return { ...fleet, alerts: left.length ? { ...others, [satellite]: left } : others };
}
export function changeSettings(fleet: Fleet, change: Settings): Fleet {
  const settings = readSettings({ ...fleet.settings, ...change });
  return JSON.stringify(settings) === JSON.stringify(fleet.settings) ? fleet : { ...fleet, settings };
}

/* ---------- The account ---------- */

/** What goes to the account: everything but the alerts of satellites that are no longer on the list. */
export const savedOf = ({ items, selected, alerts, settings }: Saved): Saved => ({ items, selected, settings, alerts: Object.fromEntries(items.flatMap(({ id }) => alerts[id]?.length ? [[id, alerts[id]]] : [])) });
export const same = (a: Saved, b: Saved) => JSON.stringify(savedOf(a)) === JSON.stringify(savedOf(b));

const SOURCE = "celestrak-active";
/** A row of the database. Only the number, the name and which one is chosen are read back from a satellite. The two lines of the
 * orbit are there for earlier versions of the page, which cannot do without them. The settings go next to the alerts. */
export const toAccount = (saved: Saved, orbitOf: (id: number) => { line1: string; line2: string } | null | undefined = () => null) => ({
  tracked: saved.items.map(({ id, name }) => ({ id, name, line1: orbitOf(id)?.line1 ?? "", line2: orbitOf(id)?.line2 ?? "", source: SOURCE, ...(id === saved.selected && { selected: true }) })),
  instruments: { ...Object.fromEntries(Object.entries(savedOf(saved).alerts).map(([id, groups]) => [`${SOURCE}:${id}`, groups])), settings: saved.settings },
});
export function fromAccount(row: { tracked: unknown; instruments: unknown } | null): Saved {
  // Until July of 2026 a satellite only had the two lines of its orbit.
  const items = list(row?.tracked).map(({ id, name, line1, selected }) => ({ id: id ?? catalogNumber(String(line1 ?? "").slice(2, 7)), name, selected }));
  return readSaved({ items, alerts: row?.instruments, settings: record(row?.instruments).settings }, items.find(item => item.selected === true)?.id);
}

/** Joins two copies that grew apart from the same one. What either side added stays, what either side removed goes, and what changed here wins. */
function join<K, V>(before: Map<K, V>, here: Map<K, V>, there: Map<K, V>): Map<K, V> {
  const joined = new Map<K, V>(), changed = (key: K) => JSON.stringify(here.get(key)) !== JSON.stringify(before.get(key));
  for (const [key, value] of there) if (here.has(key) || !before.has(key)) joined.set(key, here.has(key) && changed(key) ? here.get(key)! : value);
  for (const [key, value] of here) if (!before.has(key) && !joined.has(key)) joined.set(key, value);
  return joined;
}
const itemsOf = ({ items }: Saved) => new Map(items.map(({ id, name }) => [id, name]));
const alertsOf = ({ alerts }: Saved) => new Map(Object.entries(alerts).flatMap(([satellite, groups]) => groups.flatMap(({ id, name, thresholds }) => thresholds.map(threshold => [`${satellite}/${id}/${threshold.id}`, { satellite, id, name, threshold }] as const))));
const settingsOf = ({ settings }: Saved) => new Map(Object.entries(settings));

/** Joins what changed here since the last agreement with what the account has now. */
export function merge(before: Saved, here: Saved, account: Saved): Saved {
  if (same(before, account)) return here;
  const items = [...join(itemsOf(before), itemsOf(here), itemsOf(account))].map(([id, name]) => ({ id, name })).slice(0, MAX_FLEET), alerts: WatchConfig = {};
  for (const { satellite, id, name, threshold } of join(alertsOf(before), alertsOf(here), alertsOf(account)).values()) {
    const groups = alerts[satellite] ??= [], group = groups.find(item => item.id === id);
    if (group) group.thresholds.push(threshold); else groups.push({ id, name, thresholds: [threshold] });
  }
  return readSaved({ items, alerts, settings: Object.fromEntries(join(settingsOf(before), settingsOf(here), settingsOf(account))) }, here.selected !== before.selected ? here.selected : account.selected);
}

/** What to show once the account has answered. `version` is null when it has never kept anything. With the page already `open`,
 * the satellite on screen stays the chosen one, whatever another device is looking at. */
export function joinAccount(fleet: Fleet, owner: string, account: Saved, version: string | null, open = false): Fleet {
  // What another account left behind in this browser does not count.
  const here = fleet.owner === null || fleet.owner === owner ? savedOf(fleet) : nothing;
  // Whatever was made before signing in is new for the account, and so is everything when it has nothing yet. The versions of the
  // page that took no note of the last agreement only leave a copy of what the account had.
  const before = version === null || fleet.owner !== owner ? nothing : fleet.agreed ?? here, joined = merge(before, here, account);
  const removed = here === nothing ? [] : Object.entries(fleet.alerts).filter(([id]) => !here.items.some(item => item.id === Number(id)));
  return { ...joined, selected: open && joined.items.some(item => item.id === here.selected) ? here.selected : joined.selected, alerts: { ...Object.fromEntries(removed), ...joined.alerts }, owner, agreed: account, version };
}
