/** What the chart of a whole record shows, apart from the page so that it can be tested. Days are counted from 1970-01-01 UTC. */
import { altitudeFromRevolutions } from "./drag-model";
import { YEAR_DAYS, type Sun } from "./drag-forecast";
import type { EventKind, HistoryPayload } from "./orbit-history";
import type { SolarOutlook } from "./solar-outlook";
import { levelOf } from "./space-weather-words";

const DAY_MS = 86_400_000;
export type Span = readonly [from: number, to: number];

/* ---------- The stretch on screen ---------- */

/** Fewer days than these would be a handful of public orbits. */
const LEAST_DAYS = 10;
/** The same stretch, moved or widened as little as possible to be a valid one of the record. */
export function within([from, to]: Span, [first, last]: Span): Span {
  const size = Math.min(last - first, Math.max(LEAST_DAYS, to - from)), start = Math.max(first, Math.min(last - size, (from + to - size) / 2));
  return [start, start + size];
}
/** Moves one end and leaves the other where it is. */
export const withEnd = ([from, to]: Span, end: 0 | 1, day: number, [first, last]: Span): Span =>
  end ? [from, Math.min(last, Math.max(day, from + LEAST_DAYS))] : [Math.max(first, Math.min(day, to - LEAST_DAYS)), to];

/* ---------- The altitude ---------- */

export type Track = { day: number[]; km: number[] };
/** The same mean altitude as in the rest of the page. */
export const trackOf = ({ sets }: Pick<HistoryPayload, "sets">): Track => ({ day: sets.t.map(time => time / DAY_MS), km: sets.n.map(altitudeFromRevolutions) });

/** Position of the first day that is not before another one. */
function firstFrom(days: readonly number[], day: number): number {
  let low = 0, high = days.length;
  while (low < high) { const middle = (low + high) >> 1; if (days[middle] < day) low = middle + 1; else high = middle; }
  return low;
}
/** The public orbit closest to a moment. */
export function closest({ day }: Pick<Track, "day">, moment: number): number {
  const k = firstFrom(day, moment);
  return k > 0 && (k === day.length || moment - day[k - 1] <= day[k] - moment) ? k - 1 : k;
}

/** A line across more days than these would claim that we know what happened in between. */
const GAP_DAYS = 6;
/** The line of a stretch, with no more points than the screen can show: the first, the lowest, the highest and the last one of
 * each column. A null is a gap. The points next to both ends come too, so that the line reaches them. */
export function lineIn({ day, km }: Track, [from, to]: Span, columns: number): (readonly [day: number, km: number] | null)[] {
  const start = Math.max(0, firstFrom(day, from) - 1), end = Math.min(day.length, firstFrom(day, to) + 1), column = (k: number) => Math.floor((day[k] - from) / (to - from) * columns);
  const out: (readonly [number, number] | null)[] = [];
  for (let k = start; k < end;) {
    if (k > start && day[k] - day[k - 1] > GAP_DAYS) out.push(null);
    let last = k, low = k, high = k;
    while (last + 1 < end && column(last + 1) === column(k) && day[last + 1] - day[last] <= GAP_DAYS) { last++; if (km[last] < km[low]) low = last; if (km[last] > km[high]) high = last; }
    for (const at of [...new Set([k, low, high, last])].sort((a, b) => a - b)) out.push([day[at], km[at]]);
    k = last + 1;
  }
  return out;
}

/** The scale never gets finer than this, because public orbits are only good to a few metres. */
const LEAST_KM = 0.05;
/** After a launch it takes some weeks to get to its orbit. */
const ARRIVAL_DAYS = 60;
/** Lowest and highest altitude of a stretch. When what it moved on its way to its orbit is several times what it has moved since,
 * the scale leaves those first weeks out, because next to them nothing else would show. `began` is then the altitude it came from
 * and the day that it reaches the scale. */
export function heightsIn({ day, km }: Track, [from, to]: Span): { low: number; high: number; began: { km: number; until: number } | null } {
  const range = (start: number, end: number): [number, number] => { let low = Infinity, high = -Infinity; for (let k = start; k < end; k++) { low = Math.min(low, km[k]); high = Math.max(high, km[k]); } return [low, high]; };
  const end = Math.max(1, firstFrom(day, to + 1e-6)), start = Math.min(end - 1, firstFrom(day, from)), all = range(start, end);
  const settled = firstFrom(day, day[0] + ARRIVAL_DAYS), since = settled > start && end - settled > ARRIVAL_DAYS ? range(settled, end) : null;
  const late = since !== null && (since[1] - since[0]) * 4 < all[1] - all[0], [low, high] = late ? since : all, room = Math.max(0, LEAST_KM - (high - low)) / 2;
  let reached = settled;
  while (late && reached > start && km[reached - 1] >= low && km[reached - 1] <= high) reached--;
  return { low: low - room, high: high + room, began: late ? { km: km[start], until: day[reached] } : null };
}

/* ---------- What it did ---------- */

/** An event with whole days, as the lists show it, and its exact place on the chart. */
export type PlacedEvent = { kind: EventKind; start: number; end: number; da: number | null; di: number | null; from: number; to: number };
/** Manoeuvres and other events of a record, without the odd single orbits and those that drag could explain just as well. */
export const eventsOf = (history: Pick<HistoryPayload, "events">): PlacedEvent[] => history.events.filter(event => event.kind !== "outlier" && !event.unsure)
  .map(({ kind, start, end, da, di }) => ({ kind, start: Math.floor(start / DAY_MS), end: Math.floor(end / DAY_MS), da: da ?? null, di: di ?? null, from: start / DAY_MS, to: end / DAY_MS }));
export const isInside = ({ from, to }: Pick<PlacedEvent, "from" | "to">, [first, last]: Span) => to >= first && from <= last;

export const LANES = [
  { id: "raised", label: "Raised", kinds: ["raise", "raising"] }, { id: "lowered", label: "Lowered", kinds: ["lower", "descent"] }, { id: "pair", label: "Moved and came back", kinds: ["pair"] },
  { id: "tilted", label: "Tilted", kinds: ["plane"] }, { id: "decay", label: "Fell faster than usual", kinds: ["decay"] },
] as const satisfies readonly { id: string; label: string; kinds: readonly EventKind[] }[];
export type LaneId = typeof LANES[number]["id"];
export const laneOf = (kind: EventKind) => LANES.find(lane => (lane.kinds as readonly EventKind[]).includes(kind));

/** The events at a place of the chart, the closest first. Those that are as close as it, such as a boost and a tilt of the same day, come with it. */
export function eventsAt(events: readonly PlacedEvent[], day: number, reach: number): PlacedEvent[] {
  const away = ({ from, to }: PlacedEvent) => Math.max(from - day, day - to, 0), found = events.filter(event => away(event) <= reach).sort((a, b) => away(a) - away(b) || Math.abs(a.from + a.to - 2 * day) - Math.abs(b.from + b.to - 2 * day));
  return found.filter(event => away(event) - away(found[0]) <= reach / 4);
}

/* ---------- The Sun ---------- */

/** Days that reached a strong storm (G3 or more) and the highest Kp index of each one, in thirds as GFZ Potsdam gives it. */
export type StormFile = { as_of: string; days: [day: number, thirds: number][] };
export type Storm = { start: number; /** Its last day. */ end: number; kp: number; level: number };
/** Days in a row are the same storm. The file is only renewed now and then, so the last year also comes from the live service. */
export function stormsOf(file: Pick<StormFile, "days"> | null, recent: SolarOutlook["storms"] = null): Storm[] {
  const days = new Map<number, number>(file?.days);
  for (const [iso, thirds] of recent?.days ?? []) days.set(Math.floor(Date.parse(iso) / DAY_MS), thirds);
  const storms: Storm[] = [];
  for (const [day, thirds] of [...days].sort(([a], [b]) => a - b)) {
    const last = storms.at(-1), kp = thirds / 3;
    if (last && day - last.end <= 1) { last.end = day; last.kp = Math.max(last.kp, kp); last.level = levelOf(last.kp); } else storms.push({ start: day, end: day, kp, level: levelOf(kp) });
  }
  return storms;
}
/** The ones worth naming on a chart: the strongest, as long as their names fit. Among equals, the latest. */
export function namedStorms(storms: readonly Storm[], apart: number, most: number): Storm[] {
  const chosen: Storm[] = [];
  for (const storm of [...storms].sort((a, b) => b.kp - a.kp || b.start - a.start)) if (chosen.length < most && chosen.every(other => Math.abs(other.start - storm.start) >= apart)) chosen.push(storm);
  return chosen;
}

/** Solar activity over a stretch. Over a few years it goes day by day, and over more it is the average of 81 days, because its daily
 * ups and downs would be a blur. */
export function fluxIn(sun: Pick<Sun, "air" | "firstDay">, [from, to]: Span, columns: number): { daily: boolean; read: (day: number) => number; points: [day: number, value: number][] } {
  // The model of the air takes the flux of the day before. Until some weeks into the daily record there are only monthly means.
  const daily = to - from <= 3.2 * YEAR_DAYS && from >= sun.firstDay + 41, read = (day: number) => daily ? sun.air(Math.floor(day) + 1).f107 : sun.air(Math.floor(day)).f81;
  const step = Math.max(1, (to - from) / columns), many = Math.max(1, Math.round((to - from) / step));
  return { daily, read, points: Array.from({ length: many + 1 }, (_, k) => { const day = from + (to - from) * k / many; return [day, read(day)]; }) };
}
