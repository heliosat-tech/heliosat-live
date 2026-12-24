/** What the Sun does to the drag of one satellite, over days, weeks and years. It always stays at its present altitude, so
 * that whatever changes is up to the Sun. Times are days counted from 1970-01-01 UTC, with decimals. */
import { dragPerCoefficient, EARTH_RADIUS_KM, nodeDrift, type Air, type DragTable, type Orbit } from "./drag-model";
import { heldOrbit, spreadOf, YEAR_DAYS, type Spread, type SolarFile, type Sun } from "./drag-forecast";
import type { SatelliteSummary } from "./satellite-summary";
import type { KpPoint } from "@/services/noaaStormScalesService";

/** An orbit with the ballistic coefficient (Cd·A/m, in m2/kg) of whoever flies on it. */
export type Flyer = Orbit & { coefficient: number };
export type DragModel = { table: DragTable; sun: Sun; file: SolarFile };
/** Altitude (m) that drag takes in a day, and what it would take without storms. */
export type Loss = { day: number; loss: number; calm: number };

/** Out of the summary of a satellite. Null when drag hardly touches it, or when it is falling too fast to have a present altitude. */
export function flyerOf({ drag, state, altitudeKm, perigeeKm, apogeeKm, inclinationDeg, nodeTimeH = null }: Pick<SatelliteSummary, "drag" | "state" | "altitudeKm" | "perigeeKm" | "apogeeKm" | "inclinationDeg" | "nodeTimeH">): Flyer | null {
  return !drag || state === "reentering" || state === "gone" ? null
    : { altitudeKm, inclinationDeg, nodeTimeH, eccentricity: Math.max(0, apogeeKm - perigeeKm) / 2 / (EARTH_RADIUS_KM + altitudeKm), coefficient: drag.coefficient };
}
/** A usual satellite, on the inclination where most of them fly. */
export const typicalFlyer = (altitudeKm: number, coefficient: number): Flyer => ({ altitudeKm, inclinationDeg: 53, nodeTimeH: null, eccentricity: 0, coefficient });

const BLOCK = 3 / 24, DAY_MS = 86_400_000;
/** Ap of a three-hour block for each third of Kp, from 0 to 9, as GFZ Potsdam defines it. */
const AP = [0, 2, 3, 4, 5, 6, 7, 9, 12, 15, 18, 22, 27, 32, 39, 48, 56, 67, 80, 94, 111, 132, 154, 179, 207, 236, 300, 400];
export const apOf = (kp: number) => AP[Math.max(0, Math.min(27, Math.round(kp * 3)))];
/** The Kp whose Ap is closest to that of a whole day. */
export const kpOf = (ap: number) => AP.reduce((best, value, k) => Math.abs(value - ap) < Math.abs(AP[best] - ap) ? k : best, 0) / 3;

/** Share of the extra drag of a storm that satellites really meet. On 18 satellites without engines, from 2010 to 2026, the
 * model was right within a fifth in ordinary storms, but in the strongest ones they only lost about 60% of what it says. */
export const realShare = (ap: number) => 1 - 0.4 * Math.max(0, Math.min(1, (ap - 100) / 100));

function lossWith({ table, file }: DragModel, flyer: Flyer, day: number, air: Air): Loss {
  const fall = (ap: number) => flyer.coefficient * dragPerCoefficient(table, flyer, { ...air, ap }).fall, calm = fall(Math.min(air.ap, file.storm.quiet_ap));
  return { day, loss: calm + realShare(air.ap) * (fall(air.ap) - calm), calm };
}
/** What drag would take today with the storms of another day, given by their Ap, or without any. */
export const lossWithAp = (model: DragModel, flyer: Flyer, ap = model.file.storm.quiet_ap): Loss => lossWith(model, flyer, model.sun.today, { ...model.sun.air(model.sun.today), ap });
/** The orbit on another day: its plane turns with respect to the Sun. */
const turnedTo = (flyer: Flyer, days: number): Flyer => flyer.nodeTimeH === null ? flyer : { ...flyer, nodeTimeH: flyer.nodeTimeH + nodeDrift(flyer) * days };

/** The same Sun, with the Ap of the days that NOAA's three-hour index covers in full. It is newer than the long forecast. */
export function withKp(sun: Sun, kp: readonly KpPoint[]): Sun {
  const blocks = new Map<number, number[]>();
  for (const point of kp) { const day = Math.floor(point.ms / DAY_MS); blocks.set(day, [...blocks.get(day) ?? [], apOf(point.kp)]); }
  const full = new Map([...blocks].filter(([, list]) => list.length === 8).map(([day, list]) => [day, list.reduce((sum, ap) => sum + ap, 0) / 8]));
  return { ...sun, air: day => { const air = sun.air(day), ap = day > sun.lastObserved ? full.get(day) : undefined; return ap === undefined ? air : { ...air, ap }; } };
}
/** Ap of the block that contains a moment: NOAA's three-hour index while it lasts and, after that, its daily forecast. */
export function apAround(sun: Sun, kp: readonly KpPoint[]) {
  const blocks = new Map(kp.map(point => [Math.round(point.ms / DAY_MS / BLOCK), apOf(point.kp)]));
  return (day: number) => blocks.get(Math.floor(day / BLOCK + 1e-6)) ?? sun.air(Math.floor(day)).ap;
}

/** Every three hours. The upper air takes hours to heat up and to cool down, so each value counts the storms of the 24 hours before it. */
export function dragByHours(model: DragModel, flyer: Flyer, kp: readonly KpPoint[], from: number, to: number): Loss[] {
  const { sun } = model, ap = apAround(sun, kp);
  return Array.from({ length: Math.round((to - from) / BLOCK) + 1 }, (_, k) => {
    const day = from + k * BLOCK, whole = Math.floor(day), part = day - whole, before = sun.air(whole), after = sun.air(whole + 1), between = (a: number, b: number) => a + (b - a) * part;
    let sum = 0;
    for (let back = 0.5; back < 8; back++) sum += ap(day - back * BLOCK);
    return lossWith(model, turnedTo(flyer, day - sun.today), day, { f107: between(before.f107, after.f107), f81: between(before.f81, after.f81), ap: sum / 8, doy: before.doy });
  });
}
/** Day by day, placed at noon. */
export function dragByDays(model: DragModel, flyer: Flyer, from: number, to: number): Loss[] {
  return Array.from({ length: to - from }, (_, k) => lossWith(model, turnedTo(flyer, from + k - model.sun.today), from + k + 0.5, model.sun.air(from + k)));
}

/** One step of the solar cycle: the solar flux, averaged over 81 days, and what drag takes with it. */
export type CycleStep = { day: number; f81: Spread; loss: Spread };
const MONTH = YEAR_DAYS / 12, AROUND = 6;
/** Averages each month with the six before and the six after it. The first one stays as it is, and the last six only help the others. */
const smoothed = (values: readonly number[]) => values.slice(0, -AROUND).map((_, k) => { const half = Math.min(AROUND, k), near = values.slice(k - half, k + half + 1); return near.reduce((sum, value) => sum + value, 0) / near.length; });
/** Month by month. Up to today it is what happened; from then on, how each of the past cycles went on from this point, without
 * the ups and downs of each month, which nobody can tell in advance. */
export function dragByMonths({ table, sun }: DragModel, flyer: Flyer, years: number): { past: CycleStep[]; next: CycleStep[] } {
  const held = { ...heldOrbit(flyer), coefficient: flyer.coefficient }, months = Math.round(years * 12), fall = (air: Air) => held.coefficient * dragPerCoefficient(table, held, air).fall;
  const same = (value: number): Spread => ({ low: value, typical: value, high: value });
  const past = Array.from({ length: months + 1 }, (_, k): CycleStep => {
    const day = sun.today - (months - k) * MONTH, whole = Math.floor(day), air = sun.air(whole);
    let ap = 0;
    // The last month only has the days that have already gone by.
    const half = Math.min(15, sun.today - whole);
    for (let away = -15; away <= half; away++) ap += sun.air(whole + away).ap;
    return { day, f81: same(air.f81), loss: same(fall({ ...air, f107: air.f81, ap: ap / (16 + half) })) };
  });
  const days = Array.from({ length: months + 1 + AROUND }, (_, k) => sun.today + k * MONTH), futures = sun.cycles.map(cycle => { const airs = days.map(day => sun.future(cycle, day)); return { f81: smoothed(airs.map(air => air.f81)), loss: smoothed(airs.map(fall)) }; });
  const next = days.slice(0, -AROUND).map((day, k): CycleStep => ({ day, f81: spreadOf(futures.map(cycle => cycle.f81[k])), loss: spreadOf(futures.map(cycle => cycle.loss[k])) }));
  return { past, next };
}

/** The value of a series at a moment, between its two nearest points. */
export function lossAt(series: readonly Loss[], day: number): Loss | null {
  const k = series.findIndex(point => point.day >= day);
  if (k < 0 || !series.length || day < series[0].day) return null;
  if (k === 0) return series[0];
  const a = series[k - 1], b = series[k], w = (day - a.day) / (b.day - a.day);
  return { day, loss: a.loss + (b.loss - a.loss) * w, calm: a.calm + (b.calm - a.calm) * w };
}
/** Altitude (m) lost between two moments. */
export function lostBetween(series: readonly Loss[], from: number, to: number): number {
  const steps = Math.max(1, Math.round((to - from) / BLOCK)), step = (to - from) / steps;
  let sum = 0;
  for (let k = 0; k < steps; k++) sum += (lossAt(series, from + (k + 0.5) * step)?.loss ?? 0) * step;
  return sum;
}
/** Extra drag that storms add, as a fraction of what there would be without them. */
export const extraOf = ({ loss, calm }: Pick<Loss, "loss" | "calm">) => calm > 0 ? Math.max(0, loss / calm - 1) : 0;
