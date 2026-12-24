/** Recent and forecast solar activity for the drag forecast: payload types and parsers.
 * Every parser rejects a malformed feed instead of filling it with invented values. */

const DAY_MS = 86_400_000;

export type SolarOutlook = {
  version: 1; fetched_at: string;
  /** Daily observed values from GFZ Potsdam; null marks a missing day. */
  observed: { start: string; f107: (number | null)[]; ap: (number | null)[] } | null;
  /** NOAA SWPC 45-day forecast, one value per UTC day. */
  forecast: { issued: string; start: string; f107: number[]; ap: number[] } | null;
  /** NOAA SWPC solar-cycle prediction: smoothed monthly F10.7. */
  prediction: { start: string; f107: number[] } | null;
  /** Days of the last year that reached a strong storm, with their highest Kp in thirds, from GFZ Potsdam. */
  storms?: { days: [iso: string, thirds: number][] } | null;
  warnings: string[];
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const inside = (value: unknown, low: number, high: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;

/** GFZ JSON service, daily `Ap` and `Fobs`. F10.7 above 400 sfu is a flare caught by the noon reading. */
export function parseObserved(apPayload: unknown, fluxPayload: unknown): NonNullable<SolarOutlook["observed"]> {
  const read = (payload: unknown, key: "Ap" | "Fobs", low: number, high: number) => {
    const data = payload as Record<string, unknown> | null, values = data?.[key], times = data?.datetime;
    if (!Array.isArray(values) || !Array.isArray(times) || values.length !== times.length) throw new Error(`Unexpected GFZ ${key} response`);
    const out = new Map<number, number>();
    values.forEach((value, k) => {
      const time = Date.parse(String(times[k]));
      if (Number.isFinite(time) && inside(value, low, high)) out.set(Math.floor(time / DAY_MS), value);
    });
    return out;
  };
  const ap = read(apPayload, "Ap", 0, 400), flux = read(fluxPayload, "Fobs", 50, 400);
  const days = [...ap.keys(), ...flux.keys()];
  if (ap.size < 30 || flux.size < 30) throw new Error("Too few GFZ observations");
  const first = Math.min(...days), last = Math.max(...days);
  const row = (source: Map<number, number>) => Array.from({ length: last - first + 1 }, (_, k) => source.get(first + k) ?? null);
  return { start: isoDay(first * DAY_MS), f107: row(flux), ap: row(ap) };
}

/** GFZ JSON service, `Kp` every three hours. A strong storm (G3) begins at 7-, which it writes as 6.667. */
export function parseStorms(payload: unknown): NonNullable<SolarOutlook["storms"]> {
  const data = payload as Record<string, unknown> | null, values = data?.Kp, times = data?.datetime;
  if (!Array.isArray(values) || !Array.isArray(times) || values.length !== times.length) throw new Error("Unexpected GFZ Kp response");
  const most = new Map<number, number>();
  values.forEach((value, k) => {
    const day = Math.floor(Date.parse(String(times[k])) / DAY_MS);
    if (Number.isFinite(day) && inside(value, 0, 9)) most.set(day, Math.max(most.get(day) ?? 0, Math.round(value * 3)));
  });
  if (most.size < 30) throw new Error("Too few GFZ observations");
  return { days: [...most].filter(([, thirds]) => thirds >= 20).sort(([a], [b]) => a - b).map(([day, thirds]) => [isoDay(day * DAY_MS), thirds]) };
}

export function parseForecast(payload: unknown): NonNullable<SolarOutlook["forecast"]> {
  const feed = payload as { issued?: unknown; data?: unknown } | null;
  if (!Array.isArray(feed?.data)) throw new Error("Unexpected NOAA 45-day response");
  const ap = new Map<number, number>(), flux = new Map<number, number>();
  for (const row of feed.data as { time?: unknown; metric?: unknown; value?: unknown }[]) {
    const day = Math.floor(Date.parse(String(row?.time)) / DAY_MS);
    if (!Number.isFinite(day)) continue;
    if (row.metric === "ap" && inside(row.value, 0, 400)) ap.set(day, row.value);
    if (row.metric === "f107" && inside(row.value, 50, 400)) flux.set(day, row.value);
  }
  const days = [...ap.keys()].filter(day => flux.has(day)).sort((a, b) => a - b);
  if (days.length < 20 || days.at(-1)! - days[0] !== days.length - 1) throw new Error("Incomplete NOAA 45-day forecast");
  const issued = Date.parse(String(feed.issued));
  return { issued: Number.isFinite(issued) ? new Date(issued).toISOString() : `${isoDay(days[0] * DAY_MS)}T00:00:00.000Z`,
    start: isoDay(days[0] * DAY_MS), f107: days.map(day => flux.get(day)!), ap: days.map(day => ap.get(day)!) };
}

export function parsePrediction(payload: unknown): NonNullable<SolarOutlook["prediction"]> {
  if (!Array.isArray(payload)) throw new Error("Unexpected NOAA solar-cycle response");
  const months = new Map<number, number>();
  for (const row of payload as Record<string, unknown>[]) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(row?.["time-tag"])), value = row?.["predicted_f10.7"];
    if (match && inside(value, 50, 400)) months.set(Number(match[1]) * 12 + Number(match[2]) - 1, value);
  }
  const keys = [...months.keys()].sort((a, b) => a - b);
  if (keys.length < 6 || keys.at(-1)! - keys[0] !== keys.length - 1) throw new Error("Incomplete NOAA solar-cycle prediction");
  return { start: `${Math.floor(keys[0] / 12)}-${String(keys[0] % 12 + 1).padStart(2, "0")}`, f107: keys.map(key => months.get(key)!) };
}
