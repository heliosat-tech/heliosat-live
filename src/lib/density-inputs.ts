import type { DensityInputs } from "./density-types";

const DAY = 86_400_000;
const INTERVAL = 3 * 3_600_000;
type IndexRow = { time: number; value: number; status: string };

/** GFZ timestamps identify the start of the index interval, not publication time. */
export function parseGfzIndex(payload: unknown, index: "Fobs" | "ap", before: number): IndexRow[] {
  if (!payload || typeof payload !== "object") throw new Error(`Invalid GFZ ${index} response.`);
  const data = payload as Record<string, unknown>;
  const values = data[index], dates = data.datetime, statuses = data.status;
  if (!Array.isArray(values) || !Array.isArray(dates) || values.length !== dates.length) throw new Error(`Invalid GFZ ${index} arrays.`);
  const unique = new Map<number, IndexRow>();
  for (let i = 0; i < values.length; i++) {
    const value = values[i], time = typeof dates[i] === "string" ? Date.parse(dates[i]) : NaN;
    if (typeof value !== "number" || !Number.isFinite(value) || !Number.isFinite(time) || time > before) continue;
    if (index === "Fobs" ? value < 40 || value > 500 : value < 0 || value > 400) continue;
    unique.set(time, { time, value, status: Array.isArray(statuses) ? String(statuses[i]) : "unknown" });
  }
  return [...unique.values()].sort((a, b) => a.time - b.time);
}

export function prepareDensityInputs(solar: unknown, geomagnetic: unknown, validAt: number, fetchedAt: number): { inputs: DensityInputs; warnings: string[]; stale: boolean } {
  const today = Math.floor(validAt / DAY) * DAY;
  const previousDay = today - DAY;
  const flux = new Map(parseGfzIndex(solar, "Fobs", previousDay).map(row => [row.time, row]));
  const fluxHistory = Array.from({ length: 81 }, (_, i) => flux.get(previousDay - i * DAY));
  if (fluxHistory.some(row => !row)) throw new Error("The previous 81 complete daily F10.7 observations are not available. No density estimate is generated.");
  const aps = parseGfzIndex(geomagnetic, "ap", validAt);
  const latest = aps.at(-1);
  if (!latest || validAt - latest.time > 12 * 3_600_000) throw new Error("No geomagnetic ap index from the last 12 hours is available. No current density estimate is generated.");
  const apByTime = new Map(aps.map(row => [row.time, row]));
  const currentInterval = Math.floor(validAt / INTERVAL) * INTERVAL;
  let held = 0;
  const atInterval = (time: number): number => {
    const row = apByTime.get(time);
    if (row) return row.value;
    // Only persist beyond the latest published interval. Never bridge holes in history.
    if (time > latest.time && time <= currentInterval) { held++; return latest.value; }
    throw new Error("The 57-hour ap history has a missing interval. No density estimate is generated.");
  };
  const previousAp = Array.from({ length: 8 }, (_, i) => apByTime.get(previousDay + i * INTERVAL));
  if (previousAp.some(row => !row)) throw new Error("The previous complete day's Ap inputs are unavailable. No density estimate is generated.");
  const dailyAp = previousAp.reduce((sum, row) => sum + row!.value, 0) / 8;
  const history = Array.from({ length: 20 }, (_, i) => atInterval(currentInterval - i * INTERVAL));
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const apHistory = [dailyAp, history[0], history[1], history[2], history[3], mean(history.slice(4, 12)), mean(history.slice(12, 20))];
  const ageHours = Math.max(0, (validAt - latest.time) / 3_600_000);
  const warnings = [
    "This is an empirical neutral atmosphere estimate, not a global measurement. Local and storm-time errors are not quantified.",
    "F10.7A uses the previous 81 completed days as a causal approximation to the model's usual centred 81-day mean.",
    "Neutral mass density excludes anomalous oxygen; satellite drag also depends on velocity, shape, attitude and composition.",
  ];
  if (held) warnings.push(`The latest available ap value is held through ${held} unpublished three-hour interval${held === 1 ? "" : "s"}; it is not a geomagnetic forecast.`);
  if (latest.status === "pre") warnings.push("The most recent GFZ geomagnetic index is provisional and may be revised.");
  if (ageHours > 6) warnings.push("The geomagnetic input is more than six hours old. The density layer is marked stale.");
  if (validAt - fetchedAt > 3_600_000) warnings.push("The cached input feed has not been refreshed for more than one hour.");
  return {
    inputs: {
      f107_sfu: flux.get(previousDay)!.value,
      f107a_sfu: mean(fluxHistory.map(row => row!.value)),
      f107_date: new Date(previousDay).toISOString().slice(0, 10),
      f107a_start_date: new Date(previousDay - 80 * DAY).toISOString().slice(0, 10),
      f107a_end_date: new Date(previousDay).toISOString().slice(0, 10),
      f107a_basis: "trailing_81_completed_days",
      ap: latest.value, ap_time: new Date(latest.time).toISOString(), ap_age_hours: ageHours,
      ap_status: latest.status === "pre" ? "provisional" : latest.status === "def" ? "definitive" : "unknown",
      ap_history: apHistory, ap_history_basis: "3_hour_history_with_latest_available_interval_persistence",
      ap_daily_basis: "previous_completed_day", ap_held_intervals: held,
      fetched_at: new Date(fetchedAt).toISOString(),
    },
    warnings, stale: ageHours > 6 || validAt - fetchedAt > 3_600_000,
  };
}
