/** What the readings of NOAA and of the solar wind mean for a satellite, in plain words. Key figures go between double asterisks. */
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import { humanizeNoaaAlert, type AlertTiming, type HumanizedAlert } from "@/services/noaaAlertFormatService";
import type { NoaaAlert } from "@/services/noaaAlertsService";
import type { KpPoint, NoaaOutlookDay, ObservedStormScales } from "@/services/noaaStormScalesService";
import type { Sun } from "./drag-forecast";
import type { WindHours } from "./space-weather-feed";
import { isForecastReady, waitLabel } from "./use-storm-notifications";

const HOUR_MS = 3_600_000, DAY_MS = 24 * HOUR_MS;
const mean = (values: readonly number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const SIZES = ["", "minor", "moderate", "strong", "severe", "extreme"] as const;
const sizeOf = (level: number) => SIZES[Math.max(0, Math.min(5, Math.round(level)))];
/** "minor storm" for level 1. */
export const stormName = (level: number) => sizeOf(level) ? `${sizeOf(level)} storm` : "no storm";
export const sentence = (words: string) => words[0].toUpperCase() + words.slice(1);
/** NOAA's G level for a Kp index. Kp comes in thirds: 4.67 already counts as 5, but only a full 9 is extreme. */
export const levelOf = (kp: number) => kp >= 9 ? 5 : Math.max(0, Math.min(4, Math.round(kp) - 4));
export const clockOf = (ms: number) => new Date(ms).toISOString().slice(11, 16);

const grade = (value: number, steps: readonly (readonly [below: number, name: string])[], top: string) => steps.find(([below]) => value < below)?.[1] ?? top;
/** What a reading means, in a word or two. */
export const windWord = (speed: number) => grade(speed, [[350, "Slow"], [500, "Usual speed"], [600, "Fast"]], "Very fast");
export const kpWord = (kp: number) => levelOf(kp) ? sentence(stormName(levelOf(kp))) : grade(kp, [[2.5, "Quiet"], [3.5, "Unsettled"]], "Disturbed");
/** The same for the three hours under way. NOAA already gives them the Kp that it expects of them, so it can be that of a storm
 * while its scale still says that there is none. */
export const kpWordNow = (kp: number, level: number | null) => level === 0 && levelOf(kp) ? "Close to a storm" : kpWord(kp);
export const apWord = (ap: number) => grade(ap, [[8, "Quiet"], [16, "Unsettled"], [30, "Disturbed"]], "Stormy");
export const sunWord = (flux: number) => grade(flux, [[80, "Very quiet Sun"], [110, "Quiet Sun"], [150, "Moderately active Sun"], [200, "Active Sun"]], "Very active Sun");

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

/** Level of the storm that there is now. NOAA's scale goes back to zero every three hours, until the index grows again. That does
 * not end a storm if this block has already reached it, or if the one before had it and NOAA expects it to last. */
export function stormNow(observed: ObservedStormScales, kp: readonly KpPoint[], now: number): number {
  const [before, here] = kp.filter(point => !isAhead(point, now)).slice(-2), last = here ?? before, official = Math.max(0, observed.g.level);
  return !last || now >= last.ms + 3 * HOUR_MS ? official : Math.max(official, levelOf(last.reached ?? 0), here ? Math.min(levelOf(before.kp), levelOf(here.kp)) : 0);
}

/** `effect` is what it does to satellites, apart from the rest so that a page with better figures can say it on its own. */
export type Situation = { title: string; text: string; effect: string; level: number | null };
/** The answer to "is there a storm?", with what it means. */
export function situation(observed: ObservedStormScales | null, kp: readonly KpPoint[], now: number): Situation {
  if (!observed) return { title: "NOAA’s readings are not available right now", text: "The forecast of the next hour comes from the solar wind and may still work.", effect: "", level: null };
  const level = stormNow(observed, kp, now), seen = kp.filter(point => !isAhead(point, now)), latest = latestKpOf(observed, kp, now);
  const peak = seen.filter(point => point.ms > now - 27 * HOUR_MS).reduce<KpPoint | null>((best, point) => !best || point.kp > best.kp ? point : best, null);
  const index = latest === null ? "" : `The Kp index, which measures it from 0 to 9, is at **${latest.toFixed(1)}**${level ? "" : ". Storms begin at about 5"}.`;
  const passed = peak && levelOf(peak.kp) > level ? ` In the last 24 hours it reached **${peak.kp.toFixed(1)}**, a ${stormName(levelOf(peak.kp))}.` : "";
  const effect = passed && !level ? "The upper air takes about a day to settle after a storm, so drag may still be higher than usual." : EFFECTS[Math.min(5, level)];
  return { title: level ? `${sentence(sizeOf(level))} geomagnetic storm right now` : "No geomagnetic storm right now", text: `${index}${passed}`.trim(), effect, level };
}

/** What the solar wind that has already been measured will bring in the next hour. */
export function nextHour(data: L1ForecastPanelData): { title: string; text: string; /** Only what is coming, without how we know. */ brief: string; tone: "calm" | "alarm" | "paused" } {
  const { geomagneticForecast: forecast, latest } = data, wait = latest.transitMinutes;
  const pause = "The readings of the solar wind are old or incomplete. It comes back by itself when they do.";
  if (!isForecastReady(data)) return { title: "Forecast paused", text: pause, brief: pause, tone: "paused" };
  const event = forecast.severeEvent, peak = forecast.peak;
  const arrival = event && event.etaMinutes < 1.5 ? `It is starting **right now** and should reach Kp\u00a0${event.peak.kp.toFixed(1)}.` : event && `It should start in about **${waitLabel(event.etaMinutes)}** and reach Kp\u00a0${event.peak.kp.toFixed(1)}.`;
  if (event) return { title: `${sentence(stormName(event.peak.level))} on its way`, tone: "alarm", brief: arrival!,
    text: `${arrival} We see it because the solar wind passes the satellites at L1, 1.5 million km away, before it gets here.` };
  return { title: "No strong storm on its way", tone: "calm", brief: peak ? `The wind that is about to arrive could take Kp to about **${peak.kp.toFixed(1)}** at most.` : "",
    text: `Satellites 1.5 million km away measure the solar wind before it gets here${wait === null ? "" : `, about **${waitLabel(wait)}** ahead right now`}. ${peak ? `What is coming could take Kp to about **${peak.kp.toFixed(1)}** at most.` : ""}`.trim() };
}

const dated = (ms: number, options: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
/** "Today", "Tomorrow" or the day of the week. */
export function dayName(dateUtc: string, now: number): string {
  const day = Math.floor(Date.parse(dateUtc) / DAY_MS), away = day - Math.floor(now / DAY_MS);
  return !Number.isFinite(day) ? dateUtc : away === 0 ? "Today" : away === 1 ? "Tomorrow" : dated(day * DAY_MS, { weekday: "long" });
}
/** The same inside a sentence: "today", "tomorrow", "on Friday" or, further away, "on 2 January". */
export function onDay(ms: number, now: number): string {
  const away = Math.floor(ms / DAY_MS) - Math.floor(now / DAY_MS);
  return away === 0 ? "today" : away === 1 ? "tomorrow" : `on ${away > 1 && away < 7 ? dated(ms, { weekday: "long" }) : dated(ms, { day: "numeric", month: "long" })}`;
}

const and = (list: readonly string[]) => list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
/** What NOAA's text blames for the storms it expects. What it rules out does not count. */
function causeOf(reason: string | null): string {
  const said = (reason ?? "").split(/(?<=[.;])\s+/).filter(part => !/^no\b/i.test(part)).join(" "), hole = /coronal hole|high[- ]speed stream|\bCH ?HSS\b/i.test(said), cloud = /\bCMEs?\b|coronal mass|ejecta/i.test(said);
  return cloud && hole ? " The causes are a cloud thrown out by an eruption of the Sun and fast wind from a coronal hole." : cloud ? " The cause is a cloud thrown out by an eruption of the Sun." : hole ? " The cause is fast wind from a coronal hole, one of the dark areas of the Sun." : "";
}
/** The storms of NOAA's forecast for three days, and what brings them. */
export function nextDays(outlook: readonly NoaaOutlookDay[], reason: string | null, now: number): { when: string; text: string } | null {
  if (!outlook.length) return null;
  const last = outlook[outlook.length - 1], name = dayName(last.dateUtc, now), when = outlook.length > 1 ? `Until ${/^To/.test(name) ? name.toLowerCase() : name}` : name;
  const spells: { level: number; days: string[] }[] = [];
  outlook.forEach(({ g, dateUtc }, k) => {
    if (!g.level) return;
    if (k && outlook[k - 1].g.level === g.level) spells[spells.length - 1].days.push(onDay(Date.parse(dateUtc), now)); else spells.push({ level: g.level, days: [onDay(Date.parse(dateUtc), now)] });
  });
  if (!spells.length) return { when, text: "NOAA expects no storm." };
  const storms = spells.map(({ level, days }, k) => `a **${k ? `${stormName(level).split(" ")[0]} one` : stormName(level)}** ${days.length === outlook.length ? "every day" : and(days)}`);
  return { when, text: `NOAA expects ${and(storms)}${last.g.level ? "" : spells.length > 1 || spells[0].days.length > 1 ? ", and none after that" : " and none after it"}.${causeOf(reason)}` };
}

/** When the wind picks up in NOAA's model: at least 80 km/s in a day, up to what counts as fast. */
export function gustAfter({ start, speed }: WindHours, from: number): number | null {
  const k = speed.findIndex((value, hour) => value !== null && value >= 450 && start + hour * HOUR_MS >= from && value - Math.min(...speed.slice(Math.max(0, hour - 24), hour).flatMap(before => before ?? [])) >= 80);
  return k < 0 ? null : start + k * HOUR_MS;
}
/** What is in sight after `from`: faster wind in NOAA's model or, further ahead, the next disturbed days of its long forecast. */
export function laterOn(expected: WindHours | null, sun: Pick<Sun, "air" | "today" | "lastForecast" | "official"> | null, from: number): string | null {
  const gust = expected && gustAfter(expected, from);
  if (gust) return `Faster wind should arrive around **${dated(gust, { weekday: "long", day: "numeric" })}** and may disturb the field again. NOAA’s model can be a day early or late.`;
  if (!sun?.official) return null;
  for (let day = Math.ceil(from / DAY_MS); day <= sun.lastForecast; day++) if (sun.air(day).ap >= 15) return `The next disturbed days that NOAA expects are around **${dated(day * DAY_MS, { day: "numeric", month: "long" })}**.`;
  return "NOAA expects no disturbed days in the next six weeks.";
}
/** Radiation storms and radio blackouts, which do not change drag. */
export function otherEffects(observed: ObservedStormScales | null, outlook: readonly NoaaOutlookDay[]): { text: string; active: boolean } | null {
  const s = observed?.s.level ?? 0, r = observed?.r.level ?? 0;
  if (s || r) return { active: true, text: [s && `**Radiation storm S${s}** right now. Particles from the Sun can upset electronics, above all in high orbits and over the poles.`, r && `**Radio blackout R${r}** right now. A solar flare is cutting radio links on the day side of the Earth.`].filter(Boolean).join(" ") };
  const most = (key: "sProbPct" | "rMinorProbPct") => outlook.reduce<number | null>((best, day) => day[key] === null ? best : Math.max(best ?? 0, day[key]), null), storm = most("sProbPct"), blackout = most("rMinorProbPct");
  return storm === null || blackout === null ? null : { active: false, text: `None right now. NOAA gives a ${storm}% chance of a radiation storm and ${blackout}% of a radio blackout each day.` };
}

export type WindRow = { t: number; bz: number | null; speed: number | null };
/** The solar wind at the time it reaches the Earth, corrected by the model where it can. */
export function windRows({ series }: Pick<L1ForecastPanelData, "series">): WindRow[] {
  const rows = new Map<number, WindRow>(), minute = (t: number) => Math.round(t / 60_000) * 60_000;
  for (const point of series.forecast) rows.set(minute(point.t), { t: minute(point.t), bz: point.bz, speed: point.speed });
  for (const point of series.ml) { const row = rows.get(minute(point.t)); rows.set(minute(point.t), { t: minute(point.t), bz: point.bz ?? row?.bz ?? null, speed: point.speed ?? row?.speed ?? null }); }
  return [...rows.values()].sort((a, b) => a.t - b.t);
}

/** The wind that is reaching the Earth, averaged over the last few minutes. */
export function windNow(rows: readonly WindRow[], now: number): { bz: number | null; speed: number | null } {
  const near = rows.filter(row => row.t <= now && row.t > now - 10 * 60_000), of = (key: "bz" | "speed") => mean(near.flatMap(row => row[key] ?? []));
  return { bz: of("bz"), speed: of("speed") };
}

export type WindPoint = { day: number; value: number | null };
/** One reading of the past solar wind since a given moment, in days from 1970-01-01 UTC. Short gaps are bridged and long ones stay empty. */
export function pastReadings<K extends string>(points: readonly ({ t: number } & Record<K, number | null>)[], key: K, fromMs: number): WindPoint[] {
  const known = points.filter(point => point.t >= fromMs && point[key] !== null).sort((a, b) => a.t - b.t).map(point => ({ day: point.t / DAY_MS, value: point[key] as number }));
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
  return end !== null ? `Under way, until ${moment(end)}` : now - start > DAY_MS ? `Began on ${moment(start)}` : `Began ${span(now - start)} ago`;
}
/** What NOAA calls each bulletin, in plain words. */
const KINDS: Record<string, string> = { Watch: "Possible", Warning: "Likely", Alert: "Measured", Summary: "Over", Cancellation: "Cancelled" };
export const bulletinKind = ({ kind, timing }: Pick<HumanizedAlert, "kind" | "timing">, now: number) =>
  kind !== "Cancellation" && timing?.validToIso && Date.parse(timing.validToIso) <= now ? "Over" : KINDS[kind] ?? "Notice";
/** "G2 measured", "Kp 4 likely" or, for what has no level, "Measured". */
export function bulletinName(item: HumanizedAlert, now: number): string {
  const level = /[GSR][1-5]/.exec(item.noaaScale ?? item.condition ?? "")?.[0], index = /K-?index of (\d)/i.exec(item.condition ?? "")?.[1];
  return sentence([level ?? (index && `Kp ${index}`), bulletinKind(item, now).toLowerCase()].filter(Boolean).join(" "));
}
/** NOAA repeats a bulletin every day while it lasts. Only the latest of each kind is worth reading. */
export function latestBulletins(alerts: readonly NoaaAlert[]): HumanizedAlert[] {
  const latest = new Map<string, HumanizedAlert>();
  for (const alert of alerts.map(humanizeNoaaAlert)) if ((alert.issuedMs ?? 0) >= (latest.get(alert.dedupeKey)?.issuedMs ?? 0)) latest.set(alert.dedupeKey, alert);
  return [...latest.values()].sort((a, b) => (b.issuedMs ?? 0) - (a.issuedMs ?? 0));
}

/** The day-by-day levels of a watch, "Dec 24:  G1 (Minor)", as days from 1970-01-01 UTC. */
function watchDays({ raw, issuedMs }: HumanizedAlert): { day: number; level: number }[] {
  const year = new Date(issuedMs ?? 0).getUTCFullYear();
  return [...raw.matchAll(/([A-Z][a-z]{2}) (\d{1,2}):\s+(?:None|G([1-5]))/g)].map(([, month, date, level]) => {
    const inYear = (y: number) => Math.floor(Date.parse(`${date} ${month} ${y} 00:00 UTC`) / DAY_MS), day = inYear(year);
    return { day: day * DAY_MS < (issuedMs ?? 0) - 30 * DAY_MS ? inYear(year + 1) : day, level: Number(level ?? 0) };
  });
}
const levelIn = (item: HumanizedAlert) => Number(/[GSR]([1-5])/.exec(item.noaaScale ?? "")?.[1] ?? 0);
const timeOf = (iso: string | null | undefined) => iso ? Date.parse(iso) : null;
/** "21:00 UTC today" */
const hourOn = (ms: number, now: number) => `${clockOf(ms)} UTC ${onDay(ms, now)}`;

export type Announcement = { title: string; tone: HumanizedAlert["tone"]; text: string; relevance: string | null; /** The last moment it is about. */ at: number; items: HumanizedAlert[] };
/** NOAA sends a bulletin when a storm is possible, another when it is likely and others at each level that it reaches. This
 * puts together the ones about the same thing, with where it stands in one sentence. */
export function announcements(alerts: readonly NoaaAlert[], now: number): Announcement[] {
  const groups = new Map<string, HumanizedAlert[]>(), STORM = "Geomagnetic storm", UNSETTLED = "Unsettled magnetic field";
  for (const item of latestBulletins(alerts)) { const topic = item.title === UNSETTLED ? STORM : item.title; groups.set(topic, [...groups.get(topic) ?? [], item]); }
  return [...groups.values()].map((items): Announcement => {
    // Next to a storm, that the field is unsettled adds nothing.
    const main = items.some(item => item.title === STORM) ? items.filter(item => item.title !== UNSETTLED) : items, strongest = [...main].sort((a, b) => levelIn(b) - levelIn(a));
    const code = (item: HumanizedAlert) => /[GSR][1-5]/.exec(item.noaaScale ?? "")?.[0], say = (item: HumanizedAlert, words: string) => sentence([code(item), words].filter(Boolean).join(" "));
    const begun = (item: HumanizedAlert) => timeOf(item.timing?.onsetIso) ?? timeOf(item.timing?.validFromIso) ?? item.issuedMs ?? 0, end = (item: HumanizedAlert) => timeOf(item.timing?.validToIso);
    const measured = strongest.filter(item => item.kind !== "Watch" && item.kind !== "Warning" && item.kind !== "Cancellation" && now - begun(item) < 3 * DAY_MS), seen = measured.at(0), newest = measured.reduce((best, item) => begun(item) > begun(best) ? item : best, measured[0]);
    const likely = strongest.find(item => item.kind === "Warning" && (end(item) ?? 0) > now);
    const watched = strongest.filter(item => item.kind === "Watch").flatMap(watchDays).filter(({ day, level }) => level > (likely ? levelIn(likely) : 0) && day >= Math.floor(now / DAY_MS));
    const at = Math.max(...main.map(item => Math.max(begun(item), end(item) ?? 0, ...(item.kind === "Watch" ? watchDays(item).filter(({ level }) => level).map(({ day }) => (day + 1) * DAY_MS - 1) : []))));
    const text = [
      // The latest one and, when there was a stronger one before it, that one too.
      seen && (code(seen) && code(newest) && levelIn(newest) < levelIn(seen) ? say(newest, `measured ${span(now - begun(newest))} ago, after ${code(seen)} ${span(now - begun(seen))} ago`) : say(seen, `measured ${span(now - begun(seen))} ago`)),
      likely && say(likely, `likely ${begun(likely) > now ? `from ${hourOn(begun(likely), now)} ` : ""}until ${hourOn(end(likely)!, now)}`),
      watched.length > 0 && `G${Math.max(...watched.map(({ level }) => level))} possible ${and([...new Set(watched.map(({ day }) => onDay(day * DAY_MS, now)))])}`,
    ].filter(Boolean).join(". ");
    const latest = main[0], title = main.some(item => item.title === STORM) ? STORM : latest.title;
    return { title, tone: strongest[0].tone, relevance: strongest[0].relevance, at, items, text: text ? `${text}.` : latest.kind === "Cancellation" ? "Cancelled." : `Last announced ${onDay(latest.issuedMs ?? at, now)}.` };
  }).sort((a, b) => b.at - a.at);
}
