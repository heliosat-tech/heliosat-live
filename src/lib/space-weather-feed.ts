/** Public feeds behind the space weather view, reduced to what it shows. Every reader rejects a malformed answer instead
 * of filling it with invented values. */
const HOUR_MS = 3_600_000;

/** Speed of the solar wind as it reaches the Earth (km/s), hour by hour from `start`. A null is an hour without readings. */
export type WindHours = { start: number; speed: (number | null)[] };
export type SpaceWeatherFeed = {
  version: 1; at: number;
  /** Measured by the satellites at L1 over the last days. */
  wind: WindHours | null;
  /** What NOAA's model of the solar wind (WSA-ENLIL) expects in the coming days. */
  expected: WindHours | null;
  /** Why NOAA expects the storms of the next three days, or none, in its own words. */
  reason: string | null;
  /** When the latest picture of the Sun was taken, and which mission took it. */
  picture: { at: number; by: "SDO" | "GOES" } | null;
};

/** Reads a long list. While NOAA writes the next version of a file it can send it without its last characters, and the rows
 * that did arrive whole are still good. */
export function readList(text: string): unknown {
  try { return JSON.parse(text); } catch { /* It may only lack its end. */ }
  return JSON.parse(`${text.slice(0, Math.max(text.lastIndexOf("],"), text.lastIndexOf("},")) + 1)}]`);
}

/** Averages readings into hours. The hours without any stay empty. */
export function hourly(readings: readonly { t: number; speed: number | null }[], from: number, to: number): WindHours | null {
  const hours = new Map<number, [sum: number, count: number]>();
  for (const { t, speed } of readings) {
    if (speed === null || !(speed >= 150 && speed <= 3000) || !(t >= from && t < to)) continue;
    const hour = Math.floor(t / HOUR_MS), [sum, count] = hours.get(hour) ?? [0, 0];
    hours.set(hour, [sum + speed, count + 1]);
  }
  if (!hours.size) return null;
  const known = [...hours.keys()], first = Math.min(...known), last = Math.max(...known);
  return { start: first * HOUR_MS, speed: Array.from({ length: last - first + 1 }, (_, k) => { const hour = hours.get(first + k); return hour ? Math.round(hour[0] / hour[1]) : null; }) };
}

const timeOf = (value: unknown) => typeof value === "string" ? Date.parse(/Z$/.test(value) ? value : `${value.replace(" ", "T")}Z`) : NaN;
/** The wind of the last week, measured at L1 and moved by NOAA to the time when it gets to the Earth: a header with the
 * names of the columns and a row per minute. */
export function parseMeasuredWind(raw: unknown, now: number): WindHours {
  const [names, ...rows] = Array.isArray(raw) && Array.isArray(raw[0]) ? raw as unknown[][] : [[]], arrival = names.indexOf("propagated_time_tag"), speed = names.indexOf("speed");
  if (arrival < 0 || speed < 0) throw new Error("Unexpected NOAA solar wind record");
  const hours = hourly(rows.map(row => ({ t: timeOf(row[arrival]), speed: row[speed] === null ? null : Number(row[speed]) })), -Infinity, now);
  if (!hours || hours.speed.length < 24) throw new Error("Incomplete NOAA solar wind record");
  return hours;
}

/** NOAA's WSA-ENLIL series at the Earth, with a row every few minutes from two days back to four or five ahead. */
export function parseExpectedWind(raw: unknown): WindHours {
  if (!Array.isArray(raw)) throw new Error("Unexpected NOAA solar wind forecast");
  const hours = hourly((raw as { time_tag?: unknown; v_r?: unknown }[]).map(row => ({ t: timeOf(row?.time_tag), speed: Number(row?.v_r) })), -Infinity, Infinity);
  if (!hours || hours.speed.filter(speed => speed !== null).length < 24) throw new Error("Incomplete NOAA solar wind forecast");
  return hours;
}

/** The reason that NOAA gives for its geomagnetic forecast, out of the text of its three-day forecast. */
export function parseReason(text: string): string {
  const part = /NOAA Geomagnetic Activity Observation and Forecast([\s\S]*?)(?:\n\s*B\. |$)/.exec(text)?.[1], reason = /Rationale:\s*([\s\S]*?)(?:\n\s*\n|$)/.exec(part ?? "")?.[1].replace(/\s+/g, " ").trim();
  if (!reason) throw new Error("Unexpected NOAA three-day forecast");
  return reason.slice(0, 700);
}
