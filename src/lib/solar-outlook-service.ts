import { parseForecast, parseObserved, parsePrediction, parseStorms, type SolarOutlook } from "./solar-outlook";

/** Fixed public feeds: GFZ Potsdam observations and NOAA SWPC forecasts. Each one is
 * cached on its own, so a failing source never hides the others. */
const OBSERVED_DAYS = 400;
const FRESH_MS = 3 * 3600_000;
const KEEP_MS = 7 * 24 * 3600_000;
const RETRY_MS = 5 * 60_000;
const TIMEOUT_MS = 15_000;
const NOAA = "https://services.swpc.noaa.gov/json";

type Part = "observed" | "forecast" | "prediction" | "storms";
type Stored = { value: unknown; saved_at: number };
export type OutlookCache = { read(part: Part): Promise<unknown>; write(part: Part, record: Stored): Promise<void> };
type Options = { fetcher?: typeof fetch; now?: () => number; cache?: OutlookCache };

const labels: Record<Exclude<Part, "storms">, string> = {
  observed: "Recent solar activity (GFZ Potsdam)", forecast: "The 45-day solar forecast (NOAA)", prediction: "The solar-cycle prediction (NOAA)",
};

export function createOutlookService({ fetcher = fetch, now = Date.now, cache }: Options = {}) {
  const memory = new Map<Part, Stored>(), failed = new Map<Part, number>(), inFlight = new Map<Part, Promise<Stored | null>>();
  async function json(url: string): Promise<unknown> {
    const response = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  const observed = (index: string) => {
    const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    return json(`https://kp.gfz.de/app/json/?${new URLSearchParams({ start: `${day(now() - OBSERVED_DAYS * 86_400_000)}T00:00:00Z`, end: `${day(now())}T23:59:59Z`, index })}`);
  };
  const load: Record<Part, () => Promise<unknown>> = {
    observed: async () => parseObserved(...await Promise.all([observed("Ap"), observed("Fobs")])),
    storms: async () => parseStorms(await observed("Kp")),
    forecast: async () => parseForecast(await json(`${NOAA}/45-day-forecast.json`)),
    prediction: async () => parsePrediction(await json(`${NOAA}/solar-cycle/predicted-solar-cycle.json`)),
  };
  async function refresh(part: Part): Promise<Stored | null> {
    let record = memory.get(part) ?? null;
    if (!record && cache) {
      const stored = await cache.read(part).catch(() => null) as Stored | null;
      if (stored && typeof stored.saved_at === "number" && stored.value) memory.set(part, record = stored);
    }
    const usable = record && now() - record.saved_at < KEEP_MS ? record : null;
    if (usable && now() - usable.saved_at < FRESH_MS) return usable;
    if (now() - (failed.get(part) ?? -Infinity) < RETRY_MS) return usable;
    try {
      const fresh = { value: await load[part](), saved_at: now() };
      memory.set(part, fresh); failed.delete(part);
      await cache?.write(part, fresh).catch(() => undefined);
      return fresh;
    } catch { failed.set(part, now()); return usable; }
  }
  const get = (part: Part) => {
    let work = inFlight.get(part);
    if (!work) { work = refresh(part).finally(() => inFlight.delete(part)); inFlight.set(part, work); }
    return work;
  };
  return async (): Promise<SolarOutlook> => {
    const parts = ["observed", "forecast", "prediction"] as const;
    // The storms are only marks on a chart, so nobody has to know when they are late.
    const [[observed, forecast, prediction], storms] = await Promise.all([Promise.all(parts.map(get)), get("storms")]);
    const warnings = [observed, forecast, prediction].flatMap((record, k) => !record ? [`${labels[parts[k]]} could not be loaded.`]
      : now() - record.saved_at >= FRESH_MS ? [`${labels[parts[k]]} could not be refreshed; the copy in use is from ${new Date(record.saved_at).toISOString().slice(0, 10)}.`] : []);
    return { version: 1, fetched_at: new Date(now()).toISOString(), warnings,
      observed: (observed?.value ?? null) as SolarOutlook["observed"], forecast: (forecast?.value ?? null) as SolarOutlook["forecast"],
      prediction: (prediction?.value ?? null) as SolarOutlook["prediction"], storms: (storms?.value ?? null) as SolarOutlook["storms"] };
  };
}

export const getSolarOutlook = createOutlookService();
