import { readDragTable, type DragTableFile } from "./drag-model";
import type { SatelliteFit, SolarFile } from "./drag-forecast";
import type { HistoryPayload } from "./orbit-history";
import type { SolarOutlook } from "./solar-outlook";

export async function getJson<T>(url: string, timeout = 30_000): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  const value = await response.json().catch(() => null) as T & { error?: string } | null;
  if (!response.ok || value === null) throw new Error(value?.error ?? "No answer");
  return value;
}

// Share pending work across views. A history can contain decades of daily elements.
// Only the HTTP cache retains completed responses.
const pending = new Map<number, Promise<HistoryPayload>>();
export function getHistory(id: number) {
  const existing = pending.get(id);
  if (existing) return existing;
  const job = getJson<HistoryPayload>(`/api/orbit-history?id=${id}`, 75_000)
    .then(history => {
      if (history.id !== id || !history.sets.t.length) throw new Error("No public orbit found.");
      return history;
    })
    .finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}

export async function loadModel() {
  const [table, solar] = await Promise.all([
    getJson<DragTableFile>("/research/drag/model.json"),
    getJson<SolarFile>("/research/drag/solar.json"),
  ]);
  return { accuracy: table.accuracy, table: readDragTable(table), solar, now: Date.now() };
}

export const getSolar = () => getJson<SolarOutlook>("/api/solar-outlook", 25_000).catch(() => null);

export const outOfRange = ({ orbit, day }: SatelliteFit, today: number) =>
  today - day > 30 ? "old" : orbit.altitudeKm < 200 ? "low"
    : orbit.altitudeKm > 1500 || orbit.eccentricity > 0.1 ? "far" : null;
