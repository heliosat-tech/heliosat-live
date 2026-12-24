/** The rows of the chart that goes from the Sun to drag, over days, weeks and years. Pure: from the figures to what is drawn. */
import { scale } from "./chart-scale";
import { dragByDays, dragByHours, dragByMonths, extraOf, kpOf, lossAt, type DragModel, type Flyer, type Loss } from "./drag-ahead";
import { daysLead, roughly, weeksLead, yearsLead, type Subject } from "./drag-ahead-words";
import { YEAR_DAYS } from "./drag-forecast";
import { fullDay, monthYear, tidy } from "./drag-words";
import type { SpaceWeatherFeed, WindHours } from "./space-weather-feed";
import { apWord, clockOf, isAhead, kpWord, kpWordNow, levelOf, sunWord, windWord } from "./space-weather-words";
import type { KpPoint } from "@/services/noaaStormScalesService";

const DAY_MS = 86_400_000, HOUR = 1 / 24, BLOCK = 3 / 24;
/** Already past, still to come, or what there would be without storms. */
type Kind = "seen" | "next" | "calm";
export type Track = {
  id: string; name: string; range: [number, number]; ticks: number[]; tall?: boolean;
  lines?: { kind: Kind; points: readonly (readonly [at: number, value: number | null])[] }[];
  bands?: { kind: Kind; points: readonly (readonly [at: number, low: number, high: number])[] }[];
  /** With the storm level (0 to 5) that gives them their colour. */
  bars?: { from: number; to: number; value: number; level: number; ahead: boolean }[];
  /** A line to compare with, and its name. */
  mark?: { value: number; label: string };
  /** What it says at a moment, and where to put the dot. */
  read: (at: number) => { value: string; unit: string; note: string; y?: number | null } | null;
};
/** Times are days counted from 1970-01-01 UTC, with decimals. */
export type Figure = {
  lead: string; tracks: Track[]; from: number; to: number; now: number; /** How far the cursor jumps. */ step: number;
  /** Vertical lines, and the dates under them or between them. */
  lines: number[]; dates: { at: number; text: string; more?: string }[]; title: (at: number) => string;
};
export type FigureInput = { model: DragModel; flyer: Flyer; who: Subject; feed: SpaceWeatherFeed | null | undefined; kp: readonly KpPoint[]; /** Of the storm that there is now, on NOAA's scale. */ level: number | null; now: number; /** On a phone. */ narrow: boolean };

const dateOf = (day: number, options: Intl.DateTimeFormatOptions) => new Date(day * DAY_MS).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.max(0, Math.floor((to - from) / step + 1e-9) + 1) }, (_, k) => from + k * step);
/** Centimetres, metres or kilometres for a whole axis. */
const unitFor = (most: number) => most < 1.2 ? { unit: "cm", factor: 100 } : most >= 5000 ? { unit: "km", factor: 0.001 } : { unit: "m", factor: 1 };
const axisTo = (low: number, high: number, count = 3) => { const { domain, ticks } = scale(low, high, count); return { range: domain, ticks }; };
/** Lets a line go on from where the previous one ended. */
const joined = <T>(before: readonly T[], after: readonly T[]) => before.length ? [before[before.length - 1], ...after] : [...after];

/** The drag row over days and weeks. What storms add is the shaded part. */
function lossTrack({ name }: Subject, series: readonly Loss[], split: number): Track {
  const { unit, factor } = unitFor(Math.max(...series.map(point => point.loss))), scaled = series.map(({ day, loss, calm }) => ({ day, loss: loss * factor, calm: calm * factor }));
  const at = lossAt(scaled, split), past = [...scaled.filter(point => point.day < split), ...(at ? [at] : [])], ahead = joined(past, scaled.filter(point => point.day > split));
  return {
    id: "drag", name: `Drag on ${name}`, tall: true, ...axisTo(0, Math.max(...scaled.map(point => point.loss))),
    bands: [{ kind: "seen", points: past.map(({ day, loss, calm }) => [day, calm, loss] as const) }, { kind: "next", points: ahead.map(({ day, loss, calm }) => [day, calm, loss] as const) }],
    lines: [{ kind: "calm", points: scaled.map(({ day, calm }) => [day, calm] as const) }, { kind: "seen", points: past.map(({ day, loss }) => [day, loss] as const) }, { kind: "next", points: ahead.map(({ day, loss }) => [day, loss] as const) }],
    read: moment => {
      const point = lossAt(scaled, Math.max(scaled[0].day, Math.min(scaled[scaled.length - 1].day, moment)));
      return point && { value: tidy(point.loss), unit: `${unit} a day`, note: extraOf(point) < 0.025 ? "Storms add nothing" : `${roughly(extraOf(point))} more due to storms`, y: point.loss };
    },
  };
}

function windTrack(wind: WindHours | null, expected: WindHours | null, from: number, to: number, now: number): Track | null {
  const hours = ({ start, speed }: WindHours) => speed.map((value, k) => ({ day: start / DAY_MS + (k + 0.5) * HOUR, value }));
  const seen = wind ? hours(wind).filter(point => point.day >= from) : [], last = seen.findLast(point => point.value !== null)?.day ?? now - HOUR;
  const next = expected ? hours(expected).filter(point => point.day > last && point.day > now - 6 * HOUR && point.day <= to) : [];
  const all = [...seen, ...next], values = all.flatMap(point => point.value ?? []), latest = seen.findLast(point => point.value !== null && now - point.day < BLOCK);
  if (values.length < 2) return null;
  return {
    id: "wind", name: "Solar wind", ...axisTo(Math.min(300, ...values), Math.max(600, ...values)),
    lines: [{ kind: "seen", points: seen.map(point => [point.day, point.value] as const) }, { kind: "next", points: next.map(point => [point.day, point.value] as const) }],
    // The present is the latest measurement, although this hour may not have one yet.
    read: moment => { const value = (moment === now && latest || all.find(point => point.value !== null && Math.abs(point.day - moment) <= 0.51 * HOUR))?.value ?? null; return value === null ? null : { value: String(Math.round(value)), unit: "km/s", note: windWord(value), y: value }; },
  };
}

function byDays({ model, flyer, who, feed, kp, level, now, narrow }: FigureInput): Figure {
  const { sun } = model, from = sun.today - 4, to = sun.today + 5, series = dragByHours(model, flyer, kp, from, to), nowMs = now * DAY_MS;
  const blocks = kp.map(point => ({ from: point.ms / DAY_MS, to: point.ms / DAY_MS + BLOCK, value: point.kp, level: levelOf(point.kp), ahead: isAhead(point, nowMs) })).filter(bar => bar.to > from && bar.from < to);
  // Beyond the three days that NOAA breaks down in hours there is only one figure for each day.
  const covered = blocks.length ? blocks[blocks.length - 1].to : from;
  const rest = range(Math.floor(covered + 1e-6), to - 1).map(day => { const value = kpOf(sun.air(day).ap); return { from: Math.max(day, covered), to: day + 1, value, level: levelOf(value), ahead: day + 1 > now }; }), bars = [...blocks, ...rest];
  const wind = windTrack(feed?.wind ?? null, feed?.expected ?? null, from, to, now);
  const tracks: Track[] = [
    ...(wind ? [wind] : []),
    { id: "kp", name: "Magnetic field of the Earth", range: [0, 9], ticks: [3, 6, 9], mark: { value: 4.5, label: "Storm" }, bars,
      read: moment => { const bar = bars.find(item => moment >= item.from - 1e-6 && moment < item.to - 1e-6); return bar ? { value: `Kp ${bar.value.toFixed(1)}`, unit: "", note: moment === now ? kpWordNow(bar.value, level) : kpWord(bar.value) } : null; } },
    lossTrack(who, series, now),
  ];
  const days = range(from, to - 1);
  return { lead: daysLead(who, series, now), tracks, from, to, now, step: HOUR, lines: days.slice(1), dates: days.map(day => ({ at: day + 0.5, text: dateOf(day, { weekday: "short" }), ...(!narrow && { more: dateOf(day, { day: "numeric" }) }) })),
    title: moment => `${dateOf(moment, { weekday: "long", day: "numeric", month: "short" })}, ${clockOf(Math.floor(moment / HOUR + 1e-6) * HOUR * DAY_MS)} UTC` };
}

function byWeeks({ model, flyer, who, now, narrow }: FigureInput): Figure {
  const { sun } = model, back = 60, ahead = 45, from = sun.today - back, to = sun.today + ahead, days = range(from, to - 1), series = dragByDays(model, flyer, from, to);
  const flux = days.map(day => ({ day, value: sun.air(day + 1).f107 })), split = Math.min(sun.today, sun.lastObserved + 1), seen = flux.filter(point => point.day < split), next = joined(seen, flux.filter(point => point.day >= split));
  const bars = days.map(day => { const value = sun.air(day).ap; return { from: day, to: day + 1, value, level: levelOf(kpOf(value)), ahead: day >= split }; }), of = (moment: number) => Math.max(0, Math.min(days.length - 1, Math.floor(moment) - from));
  const step = narrow ? 21 : 14, first = from + ((8 - new Date(from * DAY_MS).getUTCDay()) % 7), marks = range(first, to - 3, step);
  return {
    lead: weeksLead(who, series, flux, sun.today), from, to, now, step: 1, lines: marks, dates: marks.map(day => ({ at: day, text: dateOf(day, { day: "numeric", month: "short" }) })), title: moment => fullDay(Math.floor(moment)),
    tracks: [
      { id: "flux", name: "Light of the Sun, F10.7", ...axisTo(Math.min(...flux.map(point => point.value)), Math.max(...flux.map(point => point.value))),
        lines: [{ kind: "seen", points: seen.map(point => [point.day + 0.5, point.value] as const) }, { kind: "next", points: next.map(point => [point.day + 0.5, point.value] as const) }],
        read: moment => { const { value } = flux[of(moment)]; return { value: String(Math.round(value)), unit: "sfu", note: sunWord(value), y: value }; } },
      { id: "ap", name: "Magnetic field of the Earth", ...axisTo(0, Math.max(45, ...bars.map(bar => bar.value)), 3), mark: { value: 30, label: "Storm" }, bars,
        read: moment => { const { value } = bars[of(moment)]; return { value: `Ap ${Math.round(value)}`, unit: "", note: apWord(value) }; } },
      lossTrack(who, series, split + 0.5),
    ],
  };
}

const YEARS = 11;
function byYears({ model, flyer, who, narrow }: FigureInput): Figure {
  const steps = dragByMonths(model, flyer, YEARS), { past, next } = steps, from = past[0].day, to = next[next.length - 1].day, all = [...past, ...next.slice(1)], near = (moment: number) => all.reduce((best, step) => Math.abs(step.day - moment) < Math.abs(best.day - moment) ? step : best);
  const row = (key: "f81" | "loss", factor: number, low: number, count: number): Pick<Track, "range" | "ticks" | "lines" | "bands"> => ({
    ...axisTo(low, Math.max(...all.map(step => step[key].high)) * factor, count),
    bands: [{ kind: "next", points: next.map(step => [step.day, step[key].low * factor, step[key].high * factor] as const) }],
    lines: [{ kind: "seen", points: past.map(step => [step.day, step[key].typical * factor] as const) }, { kind: "next", points: next.map(step => [step.day, step[key].typical * factor] as const) }],
  });
  const { unit, factor } = unitFor(Math.max(...all.map(step => step.loss.high))), size = (value: number) => tidy(value * factor), first = new Date(from * DAY_MS).getUTCFullYear() + 1, every = narrow ? 4 : 2;
  const marks = range(first, first + 2 * YEARS).filter(year => year % every === 0).map(year => Date.UTC(year, 0, 1) / DAY_MS).filter(day => day > from + 60 && day < to - 60);
  return {
    lead: yearsLead(who, steps), from, to, now: past[past.length - 1].day, step: YEAR_DAYS / 12, lines: marks, dates: marks.map(day => ({ at: day, text: String(new Date(day * DAY_MS).getUTCFullYear()) })), title: monthYear,
    tracks: [
      { id: "flux", name: "Light of the Sun, F10.7", ...row("f81", 1, 60, 4), read: moment => { const { f81 } = near(moment); return { value: String(Math.round(f81.typical)), unit: "sfu", note: f81.high > f81.low ? `Between ${Math.round(f81.low)} and ${Math.round(f81.high)}` : sunWord(f81.typical), y: f81.typical }; } },
      { id: "drag", name: `Drag on ${who.name}`, tall: true, ...row("loss", factor, 0, 3), read: moment => { const { loss } = near(moment); return { value: size(loss.typical), unit: `${unit} a day`, note: loss.high > loss.low ? `Between ${size(loss.low)} and ${size(loss.high)}` : `At ${who.altitude}`, y: loss.typical * factor }; } },
    ],
  };
}

export const RANGES = { days: "Days", weeks: "Weeks", years: "Years" } as const;
export type Range = keyof typeof RANGES;
const FIGURES: Record<Range, (input: FigureInput) => Figure> = { days: byDays, weeks: byWeeks, years: byYears };
export const figureOf = (range: Range, input: FigureInput) => FIGURES[range](input);
