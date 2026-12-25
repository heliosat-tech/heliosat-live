/** What a satellite is doing and what drag does to it, in a few kilobytes: enough for a row of the fleet and for the
 * overview, without sending its whole record and the density table to the browser. Pure; the service reads the files. */
import { altitudeFromRevolutions, type DragTable } from "./drag-model";
import {
  budget, createSun, DAY_MS, fitSatellite, outlook, stormCost, YEAR_DAYS, yearsToReentry, type SatelliteFit, type SolarFile, type Spread,
} from "./drag-forecast";
import { doubtOf, possibleFalls, stretchBudget, type CatalogueRow } from "./drag-plan";
import { estimateDrag, kinAt, kindOf, type DragEstimate, type Usual } from "./drag-source";
import { isSureManoeuvre, type EventKind, type HistoryPayload } from "./orbit-history";
import type { SolarOutlook } from "./solar-outlook";

/** Low and near-circular, which is where drag matters and where we have checked how we find manoeuvres. Further up, the Moon,
 * the Sun and the shape of the Earth change a public orbit as much as a small boost does. */
export const isLow = (altitudeKm: number, eccentricity: number) => altitudeKm <= 1500 && eccentricity <= 0.1;
/** Why drag cannot be forecast: it came down since its last public orbit, it is about to, or the table does not cover its orbit. */
export const outOfRange = ({ orbit, day }: Pick<SatelliteFit, "orbit" | "day">, today: number) => orbit.altitudeKm < 400 && today - day > 30 ? "gone"
  : orbit.altitudeKm < 200 ? "low" : isLow(orbit.altitudeKm, orbit.eccentricity) ? null : "far";
/** The name in the public archive, unless it is a placeholder. */
export const publicName = (name: string) => /^(object|tba|unknown|to be|norad)\b/i.test(name) || !/[A-Z]/.test(name) || /^\d{4}-\d{3}/.test(name) ? null : name;

/** "unknown" is for a satellite with less than a month of past orbits, or whose past orbits could not be read. */
export type SatelliteState = "holding" | "falling" | "climbing" | "reentering" | "gone" | "high" | "unknown";
export type SummaryEvent = { kind: EventKind; start: number; end: number; /** Change of altitude (km) and of inclination (degrees). */ da: number | null; di: number | null };
export type SatelliteSummary = {
  version: 1; id: number; name: string; /** Only for satellites built in series, such as the ones of Starlink. */ model: string | null; massKg: number | null;
  /** Day of the latest public orbit and the day this was worked out, counted from 1970-01-01 UTC. */
  day: number; today: number;
  altitudeKm: number; perigeeKm: number; apogeeKm: number; inclinationDeg: number;
  /** Mean local time (h) at which it crosses the equator northwards. Summaries kept from before this was here do not have it. */
  nodeTimeH?: number | null;
  state: SatelliteState;
  /** Altitude gained (km) in the last 30 days and in the last year. Null when the record is shorter than that. */
  month: number | null; year: number | null;
  /** Kilometres that it came down in the last year when that is far more than drag explains. */
  lowered: number | null;
  /** Day since which only drag has moved it, when it used to make up for it. */
  stopped: number | null;
  /** [day, mean altitude in km] over the last two years. */
  track: [number, number][];
  boosts: SatelliteFit["boosts"]; /** Day of its last climb in two years, however small. */ climbed: number | null; events: SummaryEvent[];
  drag: Pick<DragEstimate, "source" | "coefficient" | "spread"> & { method: SatelliteFit["method"]; /** Why it was not measured on its own orbit. Summaries kept from before this was here do not have it. */ problem?: SatelliteFit["problem"] } | null;
  /** [day, metres lost since today, low, high] for the coming weeks without boosts, and the days it has left when it re-enters before they are over. */
  outlook: { official: boolean; days: [number, number, number, number][]; reentry: number | null } | null;
  /** Delta-v (m/s) that a year at this altitude takes. */
  hold: Spread | null;
  /** Days on which it re-enters without any more boosts. Null when it takes over a century. */
  fall: Record<keyof Spread, number | null> | null;
  /** Altitude (m) that a storm like the one of May 2024 would take on top. */
  storm: number | null;
  /** Its past orbits could not be read, so this only knows the present one. */
  partial: boolean;
};

const TRACK_DAYS = 730, TRACK_POINTS = 150, EVENTS = 12;
/** With fewer days left than this it is about to re-enter, and neither a storm nor staying up matter any more. */
const LAST_DAYS = 14;
const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
const round = (value: number, digits: number) => Number(value.toPrecision(digits));
const spread = ({ low, typical, high }: Spread): Spread => ({ low: round(low, 3), typical: round(typical, 3), high: round(high, 3) });

export function summarise({ history, table, solar, usual, row, live, now, partial = false }: {
  history: HistoryPayload; table: DragTable; solar: SolarFile; usual: Usual; row: CatalogueRow | null; live: SolarOutlook | null; now: number; partial?: boolean;
}): SatelliteSummary {
  const { id } = history, sun = createSun(solar, live, now), kind = kindOf(usual, id, history.name);
  const altitude = history.sets.n.map(altitudeFromRevolutions), days = history.sets.t.map(ms => ms / DAY_MS), last = days.length - 1;
  const fit = fitSatellite(table, sun, history, [], history.events, kind && kinAt(kind, altitude[last]));
  const { orbit } = fit, out = outOfRange(fit, sun.today);
  // The middle of a few days: single element sets are noisy.
  const altitudeAt = (day: number) => { const near = altitude.filter((_, k) => Math.abs(days[k] - day) <= 2); return near.length ? middle(near) : null; };
  const gained = (span: number) => { const before = altitudeAt(days[last] - span); return days[last] - days[0] < span || before === null ? null : round(altitudeAt(days[last])! - before, 4); };
  const month = gained(30), year = gained(365);

  const from = Math.max(days[0], days[last] - TRACK_DAYS), cells = new Map<number, [number, number][]>(), step = Math.max(1, (days[last] - from) / TRACK_POINTS);
  days.forEach((day, k) => { if (day >= from) { const cell = Math.floor((day - from) / step); cells.set(cell, [...cells.get(cell) ?? [], [day, altitude[k]]]); } });
  const track = [...cells.values()].map((cell): [number, number] => [Math.round(middle(cell.map(([day]) => day))), Number(middle(cell.map(([, km]) => km)).toFixed(3))]);

  const estimate = out ? null : estimateDrag(usual, kind, orbit.altitudeKm, fit);
  const flown = estimate?.turning ? { ...orbit, turning: estimate.turning } : orbit;
  const near = estimate && outlook(table, sun, solar, flown, estimate.coefficient, estimate.spread), doubt = estimate && doubtOf(estimate, near);
  const falls = estimate && possibleFalls(table, sun, flown, estimate.coefficient, sun.today, doubt!), years = falls && yearsToReentry(falls, sun.today);
  const fallsOn = (after: number) => Number.isFinite(after) ? Math.floor(sun.today + after * YEAR_DAYS) : null;
  // Drag of a month, to tell a satellite that is being lowered from one that waits for its next boost.
  const monthly = near ? near.days.slice(0, 30).reduce((sum, day) => sum + day.fall, 0) / 1000 : 0;
  const state: SatelliteState = out === "gone" ? "gone" : out === "low" ? "reentering" : out === "far" ? "high" : month === null ? "unknown"
    : month > 8 ? "climbing" : !(fit.share < 0.5 || month < -2 * monthly - 1) ? "holding" : years && years.typical * YEAR_DAYS < LAST_DAYS ? "reentering" : "falling";
  return {
    version: 1, id, name: row?.[1] ?? kind?.name ?? publicName(history.name) ?? `NORAD ${id}`, model: kind?.model ?? null, massKg: row?.[3] ?? kind?.massKg ?? null,
    day: Math.floor(fit.day), today: sun.today, altitudeKm: round(orbit.altitudeKm, 6), perigeeKm: round(fit.perigeeKm, 5), apogeeKm: round(fit.apogeeKm, 5), inclinationDeg: round(orbit.inclinationDeg, 5),
    nodeTimeH: orbit.nodeTimeH === null ? null : round(orbit.nodeTimeH, 4),
    state, month, year, lowered: fit.lowered === null || out === "far" ? null : round(fit.lowered, 3), stopped: fit.stopped === null || out === "far" ? null : Math.floor(fit.stopped), track, boosts: out === "far" ? null : fit.boosts, climbed: fit.climbed === null || out === "far" ? null : Math.floor(fit.climbed),
    events: (out === "far" ? [] : history.events).filter(isSureManoeuvre).slice(-EVENTS).reverse().map(({ kind, start, end, da, di }) => ({ kind, start: Math.floor(start / DAY_MS), end: Math.floor(end / DAY_MS), da: da ?? null, di: di ?? null })),
    drag: estimate && { source: estimate.source, coefficient: round(estimate.coefficient, 3), spread: estimate.spread === null ? null : round(estimate.spread, 3), method: fit.method, problem: fit.problem },
    outlook: near && { official: sun.official, days: near.days.map(({ day, drop, low, high }) => [day, round(drop, 4), round(low, 4), round(high, 4)]), reentry: near.reentry && round(near.reentry, 3) },
    hold: estimate && state !== "reentering" ? spread(stretchBudget(budget(table, sun, solar, flown, estimate.coefficient, sun.today, sun.today + 365), doubt!).total) : null,
    fall: years && { low: fallsOn(years.low), typical: fallsOn(years.typical), high: fallsOn(years.high) },
    storm: estimate && !(near!.reentry !== null && near!.reentry < LAST_DAYS) ? round(stormCost(table, sun, solar, flown, estimate.coefficient).extra.typical, 3) : null, partial,
  };
}
