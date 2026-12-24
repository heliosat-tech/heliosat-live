/** What the browser asks our own server for. Each answer is shared between the views that need it at the same time. */
import { readDragTable, type DragTableFile } from "./drag-model";
import type { SolarFile } from "./drag-forecast";
import { seriesRows, type Catalogue, type CatalogueRow } from "./drag-plan";
import { readUsual, type UsualFile } from "./drag-source";
import type { HistoryPayload } from "./orbit-history";
import type { StormFile } from "./orbit-record";
import type { SatelliteSummary } from "./satellite-summary";
import type { SolarOutlook } from "./solar-outlook";
import type { SatelliteOrbits } from "@/services/celestrakService";

export async function getJson<T>(url: string, timeout = 30_000): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  const value = await response.json().catch(() => null) as T & { error?: string } | null;
  if (!response.ok || value === null) throw new Error(value?.error ?? "No answer");
  return value;
}
/** One request at a time for each key. What has already arrived stays in the cache of the browser, not here. */
function shared<K, T>(ask: (key: K) => Promise<T>) {
  const pending = new Map<K, Promise<T>>();
  return (key: K) => {
    const existing = pending.get(key);
    if (existing) return existing;
    const job = ask(key).finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  };
}

/** Every public orbit of a satellite since its launch. A record can hold decades of daily elements. */
export const getHistory = shared((id: number) => getJson<HistoryPayload>(`/api/orbit-history?id=${id}`, 75_000).then(history => {
  if (history.id !== id || !history.sets.t.length) throw new Error("No public orbit found.");
  return history;
}));
/** What it is doing, in a few kilobytes. */
export const getSummary = shared((id: number) => getJson<SatelliteSummary>(`/api/satellite-summary?id=${id}`, 75_000).then(summary => {
  if (summary.id !== id) throw new Error("No public orbit found.");
  return summary;
}));
/** The present orbits of a list of satellites. Sorted, so that the same fleet always asks for the same address. */
export const getOrbits = (ids: readonly number[]) => orbitsOf([...new Set(ids)].sort((a, b) => a - b).join(","));
const orbitsOf = shared((ids: string) => getJson<SatelliteOrbits>(`/api/tle?ids=${ids}`, 25_000));

async function readModel() {
  const [table, solar, usual] = await Promise.all([
    getJson<DragTableFile>("/research/drag/model.json"),
    getJson<SolarFile>("/research/drag/solar.json"),
    getJson<UsualFile>("/research/drag/usual.json"),
  ]);
  return { accuracy: table.accuracy, table: readDragTable(table), solar, usual: readUsual(usual), now: Date.now() };
}
export type DragFiles = Awaited<ReturnType<typeof readModel>>;
let model: Promise<DragFiles> | null = null;
/** The density table, the solar record and the usual drag of other satellites. They stay read while the page is open. */
export const loadModel = () => (model ??= readModel().catch(error => { model = null; throw error; })).then(files => ({ ...files, now: Date.now() }));

/** Satellites in low orbit by name: the public catalogue and the Starlinks, which it leaves out. */
let names: Promise<CatalogueRow[]> | null = null;
export const loadNames = () => names ??= Promise.all([getJson<Catalogue>("/research/drag/satellites.json"), loadModel()])
  .then(([catalogue, { usual }]) => [...catalogue.rows, ...seriesRows(usual.kinds.values())]).catch(error => { names = null; throw error; });

/** Every day with a strong storm since the first satellites. */
let storms: Promise<StormFile> | null = null;
export const loadStorms = () => storms ??= getJson<StormFile>("/research/drag/storms.json").catch(error => { storms = null; throw error; });

export const getSolar = () => getJson<SolarOutlook>("/api/solar-outlook", 25_000).catch(() => null);
