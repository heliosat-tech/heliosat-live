/** What the readings of NOAA and of the solar wind mean for a satellite, in plain words. Key figures go between double asterisks. */
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import { humanizeNoaaAlert, type AlertTiming, type HumanizedAlert } from "@/services/noaaAlertFormatService";
import type { NoaaAlert } from "@/services/noaaAlertsService";
import type { KpPoint, ObservedStormScales } from "@/services/noaaStormScalesService";
import type { SolarOutlook } from "./solar-outlook";
import { isForecastReady, waitLabel } from "./use-storm-notifications";

const HOUR_MS = 3_600_000;
const SIZES = ["", "minor", "moderate", "strong", "severe", "extreme"] as const;
const sizeOf = (level: number) => SIZES[Math.max(0, Math.min(5, Math.round(level)))];
/** "minor storm" for level 1. */
export const stormName = (level: number) => sizeOf(level) ? `${sizeOf(level)} storm` : "no storm";
export const sentence = (words: string) => words[0].toUpperCase() + words.slice(1);
/** NOAA's G level for a Kp index. Kp comes in thirds: 4.67 already counts as 5, but only a full 9 is extreme. */
export const levelOf = (kp: number) => kp >= 9 ? 5 : Math.max(0, Math.min(4, Math.round(kp) - 4));
export const clockOf = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** What each level does to satellites, after NOAA's own description of its scale. */
const EFFECTS = [
  "No storm is adding drag to satellites in low orbit.",
  "Satellites in low orbit may lose altitude a little faster than usual.",
  "Satellites in low orbit lose altitude faster, so their predicted positions start to drift.",
  "Drag rises clearly in low orbit. Predicted positions get worse, and some satellites may need to correct their attitude.",
  "Drag is far above normal in low orbit. Expect tracking problems, surface charging and attitude corrections.",
  "Drag in low orbit can multiply. Expect problems with tracking, attitude, communications and surface charging.",
] as const;

/** NOAA calls the whole of today "estimated", the hours to come included. What has not begun yet is a forecast, whatever it is called. */
export const isAhead = ({ kind, ms }: Pick<KpPoint, "kind" | "ms">, now: number) => kind === "predicted" || ms > now;
/** NOAA's latest Kp index: the newest bar that has already begun or, without them, the one that comes with its scales. */
export const latestKpOf = (observed: ObservedStormScales | null, kp: readonly KpPoint[], now: number) => kp.findLast(point => !isAhead(point, now))?.kp ?? observed?.latestKp ?? null;

export type Situation = { title: string; text: string; level: number | null };
/** The answer to "is there a storm?", with what it means. */
export function situation(observed: ObservedStormScales | null, kp: readonly KpPoint[], now: number): Situation {
  if (!observed) return { title: "NOAA’s readings are not available right now", text: "The forecast below comes from the solar wind and may still work.", level: null };
  const { level } = observed.g, seen = kp.filter(point => !isAhead(point, now)), latest = latestKpOf(observed, kp, now);
  const peak = seen.filter(point => point.ms > now - 27 * HOUR_MS).reduce<KpPoint | null>((best, point) => !best || point.kp > best.kp ? point : best, null);
  const index = latest === null ? "" : `The Kp index, which measures it from 0 to 9, is at **${latest.toFixed(1)}**${level ? "" : ". Storms begin at about 5"}.`;
  const passed = peak && levelOf(peak.kp) > Math.max(0, level) ? ` In the last 24 hours it reached **${peak.kp.toFixed(1)}**, a ${stormName(levelOf(peak.kp))}.` : "";
  const effect = passed && !level ? "The upper air takes about a day to settle after a storm, so drag may still be higher than usual." : EFFECTS[Math.min(5, level)];
  return { title: level ? `${sentence(sizeOf(level))} geomagnetic storm right now` : "No geomagnetic storm right now", text: `${index}${passed} ${effect}`.trim(), level };
}

/** What the solar wind that has already been measured will bring in the next hour. */
export function nextHour(data: L1ForecastPanelData): { title: string; text: string; tone: "calm" | "alarm" | "paused" } {
  const { geomagneticForecast: forecast, latest } = data, wait = latest.transitMinutes;
  if (!isForecastReady(data)) return { title: "Forecast paused", text: "The readings of the solar wind are old or incomplete. It comes back by itself when they do.", tone: "paused" };
  const event = forecast.severeEvent, peak = forecast.peak;
  if (event) return { title: `${sentence(stormName(event.peak.level))} on its way`, tone: "alarm",
    text: `It should start in about **${waitLabel(event.etaMinutes)}** and reach Kp ${event.peak.kp.toFixed(1)}. We see it because the solar wind passes the satellites at L1, 1.5 million km away, before it gets here.` };
  return { title: "No strong storm on its way", tone: "calm",
    text: `Satellites 1.5 million km away measure the solar wind before it gets here${wait === null ? "" : `, about **${waitLabel(wait)}** ahead right now`}. ${peak ? `What is coming could take Kp to about **${peak.kp.toFixed(1)}** at most.` : ""}`.trim() };
}

/** "Today", "Tomorrow" or the day of the week. */
export function dayName(dateUtc: string, now: number): string {
  const day = Math.floor(Date.parse(dateUtc) / (24 * HOUR_MS)), away = day - Math.floor(now / (24 * HOUR_MS));
  return !Number.isFinite(day) ? dateUtc : away === 0 ? "Today" : away === 1 ? "Tomorrow" : new Date(day * 24 * HOUR_MS).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long" });
}

export type WindRow = { t: number; bz: number | null; speed: number | null };
/** The solar wind at the time it reaches the Earth, corrected by the model where it can. */
export function windRows({ series }: Pick<L1ForecastPanelData, "series">): WindRow[] {
  const rows = new Map<number, WindRow>(), minute = (t: number) => Math.round(t / 60_000) * 60_000;
  for (const point of series.forecast) rows.set(minute(point.t), { t: minute(point.t), bz: point.bz, speed: point.speed });
  for (const point of series.ml) { const row = rows.get(minute(point.t)); rows.set(minute(point.t), { t: minute(point.t), bz: point.bz ?? row?.bz ?? null, speed: point.speed ?? row?.speed ?? null }); }
  return [...rows.values()].sort((a, b) => a.t - b.t);
}

export type WindPoint = { day: number; value: number | null };
/** One reading of the past solar wind since a given moment, in days from 1970-01-01 UTC. Short gaps are bridged and long ones stay empty. */
export function pastReadings<K extends string>(points: readonly ({ t: number } & Record<K, number | null>)[], key: K, fromMs: number): WindPoint[] {
  const known = points.filter(point => point.t >= fromMs && point[key] !== null).sort((a, b) => a.t - b.t).map(point => ({ day: point.t / (24 * HOUR_MS), value: point[key] as number }));
  const usual = stepOf(known), gap = Math.max(4 * usual, 0.01);
  return known.flatMap((point, k) => k > 0 && point.day - known[k - 1].day > gap ? [{ day: (point.day + known[k - 1].day) / 2, value: null }, point] : [point]);
}
/** Days between one reading and the next, most of the time. */
export const stepOf = (points: readonly { day: number }[]) => { const steps = points.slice(1).map((point, k) => point.day - points[k].day).sort((a, b) => a - b); return steps[steps.length >> 1] ?? 0; };

/** "in 6 hours", "for 40 minutes"… without the preposition. */
export function span(ms: number): string {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000)), hours = Math.round(minutes / 60), days = Math.round(minutes / 1440);
  return minutes < 60 ? `${minutes} min` : hours < 48 ? `${hours} ${hours === 1 ? "hour" : "hours"}` : `${days} days`;
}
const moment = (ms: number) => `${new Date(ms).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" })}, ${clockOf(ms)} UTC`;
/** When what a bulletin announces reaches the Earth, or when it did. */
export function bulletinTiming(timing: AlertTiming | null, now: number): string | null {
  const read = (iso: string | null | undefined) => iso ? Date.parse(iso) : null;
  const end = read(timing?.validToIso), start = read(timing?.validFromIso) ?? read(timing?.onsetIso) ?? end;
  if (start === null) return null;
  if (now < start) return `Expected in ${span(start - now)}, on ${moment(start)}`;
  if (end !== null && now >= end) return `Ended ${span(now - end)} ago`;
  // Without an end, an old onset says nothing about today.
  return end !== null ? `Under way, until ${moment(end)}` : now - start > 24 * HOUR_MS ? `Began on ${moment(start)}` : `Began ${span(now - start)} ago`;
}
/** What NOAA calls each bulletin, in plain words. */
const KINDS: Record<string, string> = { Watch: "Possible", Warning: "Likely", Alert: "Measured", Summary: "Over", Cancellation: "Cancelled" };
export const bulletinKind = ({ kind, timing }: Pick<HumanizedAlert, "kind" | "timing">, now: number) =>
  kind !== "Cancellation" && timing?.validToIso && Date.parse(timing.validToIso) <= now ? "Over" : KINDS[kind] ?? "Notice";
/** NOAA repeats a bulletin every day while it lasts. Only the latest of each kind is worth reading. */
export function latestBulletins(alerts: readonly NoaaAlert[]): HumanizedAlert[] {
  const latest = new Map<string, HumanizedAlert>();
  for (const alert of alerts.map(humanizeNoaaAlert)) if ((alert.issuedMs ?? 0) >= (latest.get(alert.dedupeKey)?.issuedMs ?? 0)) latest.set(alert.dedupeKey, alert);
  return [...latest.values()].sort((a, b) => (b.issuedMs ?? 0) - (a.issuedMs ?? 0));
}

const mean = (values: readonly number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
/** How active the Sun will be in the coming weeks, next to how it has been. */
export function sunLead({ observed, forecast }: Pick<SolarOutlook, "observed" | "forecast">): string {
  const why = "When the Sun is active, the upper air is denser for weeks and every satellite in low orbit loses altitude faster.";
  if (!forecast?.f107.length) return `${why} NOAA’s forecast is not available right now.`;
  const next = mean(forecast.f107)!, before = mean((observed?.f107.slice(-27) ?? []).filter(value => value !== null)), ratio = before === null ? 1 : next / before;
  const turn = before === null ? "" : ratio > 1.07 ? `, more than the ${Math.round(before)} of the last four weeks` : ratio < 0.93 ? `, less than the ${Math.round(before)} of the last four weeks` : ", much like in the last four weeks";
  return `${why} NOAA expects a solar flux of about **${Math.round(next)}** in the next ${forecast.f107.length} days${turn}. It ranges from about 70, when the Sun is quiet, to over 200.`;
}
