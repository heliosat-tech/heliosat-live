/** What drag will do to one satellite: next weeks, propellant for the mission, time in
 * orbit without thrust, cost of a storm, and the coefficient measured from its own orbit.
 * Pure functions on top of drag-model.ts; days are counted from 1970-01-01 UTC. */
import {
  altitudeFromRevolutions, deltaV, dragPerCoefficient, meanMotion, nodeDrift, nodeLocalTime, sunSynchronousInclination,
  type Air, type DragTable, type Orbit, type Turning,
} from "./drag-model";
import type { SolarOutlook } from "./solar-outlook";
import { isSureManoeuvre, type HistoryPayload, type LoggedManoeuvre, type OrbitEvent } from "./orbit-history";

export const DAY_MS = 86_400_000;
export const YEAR_DAYS = 365.25;
const MONTH_DAYS = 30.4375;
/** Below this mean altitude a satellite has days left, whatever the Sun does. */
export const REENTRY_KM = 180;
export const MAX_YEARS = 100;

export const dayOf = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY_MS);
export const isoOf = (day: number) => new Date(Math.floor(day) * DAY_MS).toISOString().slice(0, 10);
const dayOfYear = (day: number) => { const date = new Date(day * DAY_MS); return (day * DAY_MS - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY_MS + 1; };

/* ---------- The Sun: observed, forecast and possible futures ---------- */

export type SolarFile = {
  version: 1; as_of: string; source: string;
  daily: { start: string; f107_tenths: number[]; ap: number[] };
  monthly: { start: string; f81_tenths: number[]; ap_tenths: number[] };
  maxima: { cycle: number; date: string }[];
  quiet_f107: number; blend_years: number;
  checks: {
    cycles: { altitude_km: number; years: number; starts: number; median_error_percent: number; inside_range_percent: number; over_highest_percent: number; highest_factor_95: number }[];
    outlook: { altitude_km: number; starts: number; two_thirds_within_percent: number }[];
    months: { months: number; two_thirds_within_percent: number };
  };
  storm: { label: string; ap: number[]; quiet_ap: number; satellites: number; measured_over_model: number[] };
};

export type Sun = {
  today: number; firstDay: number; lastObserved: number; lastForecast: number;
  /** True when the coming weeks come from NOAA; false when the last solar rotation is repeated. */
  official: boolean;
  /** Observed or forecast values. Before the daily series starts, monthly means. */
  air(day: number): Air;
  /** Past solar cycles that are replayed as possible futures, by number. */
  cycles: number[];
  future(cycle: number, day: number): Air;
  /** The day of the past that a possible future repeats on `day`. */
  repeated(cycle: number, day: number): number;
  /** NOAA's smoothed F10.7, or null outside its prediction. */
  predicted(day: number): number | null;
};

/** Joins the archived daily values with the live observations and the 45-day forecast. */
export function createSun(file: SolarFile, live: SolarOutlook | null, nowMs: number): Sun {
  if (file?.version !== 1 || !file.daily.f107_tenths.length) throw new Error("Unsupported solar activity file");
  const today = Math.floor(nowMs / DAY_MS), firstDay = dayOf(file.daily.start);
  const flux: (number | null)[] = file.daily.f107_tenths.map(v => v / 10), ap: (number | null)[] = [...file.daily.ap];
  const put = (row: (number | null)[], start: string, values: readonly (number | null)[], replace: boolean) => values.forEach((value, k) => {
    const index = dayOf(start) + k - firstDay;
    if (value === null || index < 0) return;
    while (row.length < index) row.push(null);
    if (replace || row[index] == null) row[index] = value;
  });
  if (live?.observed) { put(flux, live.observed.start, live.observed.f107, true); put(ap, live.observed.start, live.observed.ap, true); }
  const lastObserved = firstDay + Math.min(flux.length, ap.length) - 1;
  const forecastEnd = live?.forecast ? dayOf(live.forecast.start) + live.forecast.f107.length - 1 : -Infinity;
  const official = forecastEnd >= today + 20;
  if (live?.forecast && official) { put(flux, live.forecast.start, live.forecast.f107, false); put(ap, live.forecast.start, live.forecast.ap, false); }
  // Without a forecast, or beyond it, the last solar rotation is assumed to repeat.
  for (const row of [flux, ap]) while (row.length < today + 46 - firstDay) row.push(row[row.length - 27] ?? row[row.length - 1]);
  for (const row of [flux, ap]) for (let k = 0; k < row.length; k++) if (row[k] == null) {
    let next = k + 1;
    while (next < row.length && row[next] == null) next++;
    const from = row[k - 1] ?? row[next]!, to = row[next] ?? from;
    row[k] = from + (to - from) / (next - k + 1);
  }
  const f107 = flux as number[], daily = ap as number[], sums = [0];
  for (const value of f107) sums.push(sums[sums.length - 1] + value);
  const lastForecast = firstDay + Math.min(f107.length, daily.length) - 1;
  const at = (row: number[], day: number) => row[Math.max(0, Math.min(row.length - 1, day - firstDay))];
  const level = (day: number) => {
    const from = Math.max(0, day - 40 - firstDay), to = Math.min(f107.length, day + 41 - firstDay);
    return to > from ? (sums[to] - sums[from]) / (to - from) : f107[f107.length - 1];
  };

  // Monthly record since 1954. Past its end it continues at the same phase of cycle 19.
  const [year, month] = file.monthly.start.split("-").map(Number);
  const maxima = new Map(file.maxima.map(m => [m.cycle, dayOf(m.date)]));
  const newest = Math.max(...maxima.keys()), peak = maxima.get(newest)!, loop = peak - Math.min(...maxima.values());
  const position = (day: number) => { const date = new Date(day * DAY_MS); return (date.getUTCFullYear() - year) * 12 + date.getUTCMonth() + 1 - month + (date.getUTCDate() - 15.5) / 30.4; };
  const months = file.monthly.f81_tenths.length;
  const record = (row: number[], day: number) => {
    let place = position(day);
    for (let source = day; place > months - 1;) { source -= loop; place = position(source); }
    const k = Math.max(0, Math.min(months - 2, Math.floor(place))), w = Math.max(0, Math.min(1, place - k));
    return (row[k] * (1 - w) + row[k + 1] * w) / 10;
  };
  const past = (day: number): Air => { const f81 = record(file.monthly.f81_tenths, day); return { f107: f81, f81, ap: record(file.monthly.ap_tenths, day), doy: dayOfYear(day) + 0.5 }; };
  const cycles = [...maxima.keys()].filter(cycle => cycle !== newest).sort((a, b) => a - b);
  const quiet = file.quiet_f107, now = level(today);
  // Each past cycle starts from today's level: a strong Sun stays strong for a while.
  const ratio = new Map(cycles.map(cycle => [cycle, (Math.max(now, 66) - quiet) / (Math.max(record(file.monthly.f81_tenths, maxima.get(cycle)! + today - peak), 66) - quiet)]));
  const prediction = live?.prediction ?? null;
  return {
    today, firstDay, lastObserved, lastForecast, official, cycles,
    air: day => day < firstDay + 41 ? past(day) : { f107: at(f107, day - 1), f81: level(day), ap: at(daily, day), doy: dayOfYear(day) + 0.5 },
    future: (cycle, day) => {
      const source = maxima.get(cycle)! + day - peak, weight = Math.exp(-Math.max(0, day - today) / (file.blend_years * YEAR_DAYS));
      const f81 = quiet + Math.max(0, record(file.monthly.f81_tenths, source) - quiet) * ratio.get(cycle)! ** weight;
      return { f107: f81, f81, ap: record(file.monthly.ap_tenths, source), doy: dayOfYear(day) };
    },
    repeated: (cycle, day) => maxima.get(cycle)! + day - peak,
    predicted: day => {
      if (!prediction) return null;
      const [y, m] = prediction.start.split("-").map(Number), date = new Date(day * DAY_MS);
      return prediction.f107[(date.getUTCFullYear() - y) * 12 + date.getUTCMonth() + 1 - m] ?? null;
    },
  };
}

/* ---------- Ranges ---------- */

export type Spread = { low: number; typical: number; high: number };
/** Lowest, median and highest of the possible futures. */
export function spreadOf(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b), middle = (sorted.length - 1) / 2;
  return { low: sorted[0], typical: (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2, high: sorted[sorted.length - 1] };
}

/** Orbits that precess quickly see every local time within a few months. */
export const heldOrbit = (orbit: Orbit): Orbit => Math.abs(nodeDrift(orbit)) > 0.05 ? { ...orbit, nodeTimeH: null } : orbit;
export const isSunSynchronous = (orbit: Orbit) => Math.abs(nodeDrift(orbit)) < 0.006;
export const atAltitude = (orbit: Orbit, altitudeKm: number): Orbit =>
  ({ ...orbit, altitudeKm, inclinationDeg: isSunSynchronous(orbit) ? sunSynchronousInclination(altitudeKm) : orbit.inclinationDeg });

/* ---------- Next weeks ---------- */

export type OutlookDay = { day: number; f107: number; ap: number; fall: number; drop: number; low: number; high: number };
/** It ends with the satellite: `reentry` is how many days it has left when they are fewer than the ones asked for. */
export type Outlook = { days: OutlookDay[]; factor: number; reentry: number | null };
/** Average loss (m a day) over the outlook, or until it re-enters. */
export const meanLoss = ({ days, reentry }: Pick<Outlook, "days" | "reentry">) => days[days.length - 1].drop / Math.max(0.1, reentry ?? days.length);
/** Daily altitude loss (m) from today, with a band that covers about two thirds of past cases. */
export function outlook(table: DragTable, sun: Sun, file: SolarFile, orbit: Orbit, coefficient: number, ownSpread: number | null, days = 45): Outlook {
  const checks = file.checks.outlook;
  const near = checks.reduce((best, row) => Math.abs(row.altitude_km - orbit.altitudeKm) < Math.abs(best.altitude_km - orbit.altitudeKm) ? row : best, checks[0]);
  const factor = Math.exp(Math.hypot(Math.log(1 + (ownSpread ?? file.checks.months.two_thirds_within_percent / 100)), Math.log(1 + near.two_thirds_within_percent / 100)));
  const drift = nodeDrift(orbit), room = Math.max(0, orbit.altitudeKm - REENTRY_KM) * 1000, rows: OutlookDay[] = [];
  let drop = 0, reentry: number | null = null;
  for (let k = 0; k < days && reentry === null; k++) {
    const day = sun.today + k, air = sun.air(day), before = drop;
    // Down low the air gets much thicker within a single day, so the day goes in steps of a few kilometres.
    for (let left = 1; left > 1e-9 && reentry === null;) {
      const now: Orbit = { ...orbit, altitudeKm: orbit.altitudeKm - drop / 1000, nodeTimeH: orbit.nodeTimeH === null ? null : orbit.nodeTimeH + drift * k };
      const rate = coefficient * dragPerCoefficient(table, now, air).fall, step = Math.min(left, 2000 / rate);
      if (drop + rate * step >= room) { reentry = k + 1 - left + (room - drop) / rate; drop = room; }
      else { drop += rate * step; left -= step; }
    }
    rows.push({ day, f107: air.f107, ap: air.ap, fall: drop - before, drop, low: drop / factor, high: Math.min(room, drop * factor) });
  }
  return { days: rows, factor, reentry };
}

/** Days until `metres` of altitude are lost: from the outlook, then from the possible futures. */
export function daysToLose(table: DragTable, sun: Sun, orbit: Orbit, coefficient: number, rows: readonly OutlookDay[], metres: number): number | null {
  const hit = rows.findIndex(row => row.drop >= metres);
  if (hit >= 0) return hit + 1 - (rows[hit].drop - metres) / rows[hit].fall;
  const held = heldOrbit(orbit);
  let lost = rows.at(-1)?.drop ?? 0;
  for (let day = sun.today + rows.length; day < sun.today + 20 * YEAR_DAYS; day += 10) {
    const fall = spreadOf(sun.cycles.map(cycle => coefficient * dragPerCoefficient(table, held, sun.future(cycle, day + 5)).fall)).typical;
    if (lost + fall * 10 >= metres) return day - sun.today + (metres - lost) / fall;
    lost += fall * 10;
  }
  return null;
}

/* ---------- Holding the altitude ---------- */

export type Budget = {
  /** End of each step, with the delta-v spent so far (m/s) for every past cycle. */
  days: number[]; perCycle: number[][]; band: Spread[];
  /** The same with NOAA's prediction, as long as it lasts. */
  noaa: (number | null)[];
  total: Spread; fall: Spread;
  /** Share of past forecasts in which reality exceeded the highest case, and the factor that covers 95%. */
  check: SolarFile["checks"]["cycles"][number];
};

export function budget(table: DragTable, sun: Sun, file: SolarFile, orbit: Orbit, coefficient: number, startDay: number, endDay: number): Budget {
  const held = heldOrbit(orbit), length = Math.max(1, endDay - startDay), steps = Math.max(1, Math.ceil(length / MONTH_DAYS)), step = length / steps;
  const days = Array.from({ length: steps }, (_, k) => startDay + (k + 1) * step);
  const fallAt = (air: Air) => coefficient * dragPerCoefficient(table, held, air).fall * step;
  const lost = sun.cycles.map(cycle => { let sum = 0; return days.map(day => sum += fallAt(sun.future(cycle, day - step / 2))); });
  const perCycle = lost.map(row => row.map(metres => deltaV(orbit.altitudeKm, metres)));
  let sum: number | null = 0;
  const noaa = days.map(day => {
    const middle = day - step / 2, f81 = sun.predicted(middle);
    if (sum === null || f81 === null) return sum = null;
    const ap = spreadOf(sun.cycles.map(cycle => sun.future(cycle, middle).ap)).typical;
    sum += deltaV(orbit.altitudeKm, fallAt({ f107: f81, f81, ap, doy: dayOfYear(middle) }));
    return sum;
  });
  const years = length / YEAR_DAYS;
  const check = file.checks.cycles.reduce((best, row) => {
    const distance = (r: typeof row) => Math.abs(Math.log(r.years / years)) + Math.abs(r.altitude_km - orbit.altitudeKm) / 100;
    return distance(row) < distance(best) ? row : best;
  }, file.checks.cycles[0]);
  return { days, perCycle, band: days.map((_, k) => spreadOf(perCycle.map(row => row[k]))), noaa,
    total: spreadOf(perCycle.map(row => row[steps - 1])), fall: spreadOf(lost.map(row => row[steps - 1] / length)), check };
}

/** Day on which each possible future uses up `available` m/s, or null if it never does. */
export function runsOut(plan: Budget, startDay: number, available: number): (number | null)[] {
  return plan.perCycle.map(row => {
    const k = row.findIndex(value => value > available);
    if (k < 0) return null;
    const before = k ? row[k - 1] : 0, from = k ? plan.days[k - 1] : startDay;
    return from + (plan.days[k] - from) * (available - before) / (row[k] - before);
  });
}

/* ---------- Without thrust ---------- */

export type Fall = { cycle: number; points: { day: number; altitudeKm: number }[]; reentry: number | null };
/** Free decay from `startDay` until re-entry, for one possible future. */
export function freeFall(table: DragTable, sun: Sun, orbit: Orbit, coefficient: number, startDay: number, cycle: number, maxYears = MAX_YEARS): Fall {
  let { altitudeKm, eccentricity } = orbit, day = startDay, nodeTimeH = orbit.nodeTimeH;
  const points = [{ day, altitudeKm }], end = startDay + maxYears * YEAR_DAYS;
  while (day < end) {
    const now: Orbit = { ...orbit, altitudeKm, eccentricity, nodeTimeH }, drift = nodeDrift(now);
    // Once the node drifts quickly, months no longer resolve it: use the average over local times.
    if (Math.abs(drift) > 0.05) now.nodeTimeH = nodeTimeH = null;
    const first = dragPerCoefficient(table, now, sun.future(cycle, day));
    const step = Math.min(MONTH_DAYS, 4000 / (coefficient * first.fall));
    const middle: Orbit = { ...now, altitudeKm: altitudeKm - coefficient * first.fall * step / 2000, eccentricity: Math.max(0, eccentricity - coefficient * first.rounding * step / 2) };
    const rates = dragPerCoefficient(table, middle, sun.future(cycle, day + step / 2));
    altitudeKm -= coefficient * rates.fall * step / 1000;
    eccentricity = Math.max(0, eccentricity - coefficient * rates.rounding * step);
    if (nodeTimeH !== null) nodeTimeH += drift * step;
    day += step;
    points.push({ day, altitudeKm: Math.max(altitudeKm, REENTRY_KM) });
    if (altitudeKm <= REENTRY_KM) return { cycle, points, reentry: day };
  }
  return { cycle, points, reentry: null };
}
export const freeFalls = (table: DragTable, sun: Sun, orbit: Orbit, coefficient: number, startDay: number, maxYears = MAX_YEARS) =>
  sun.cycles.map(cycle => freeFall(table, sun, orbit, coefficient, startDay, cycle, maxYears));

/** The altitude (km, to the nearest one) where `holds` changes: the highest that passes when low orbits do,
 * or the lowest that passes when high orbits do. Null when none in the range does. */
export function altitudeLimit(holds: (altitudeKm: number) => boolean, side: "highest" | "lowest", from = 250, to = 1200): number | null {
  let good = side === "highest" ? from : to, bad = side === "highest" ? to : from;
  if (!holds(good)) return null;
  if (holds(bad)) return bad;
  while (Math.abs(good - bad) > 1) { const middle = Math.round((good + bad) / 2); if (holds(middle)) good = middle; else bad = middle; }
  return good;
}

/** Highest mean altitude (km) up to the present one from which every future re-enters before `limitDay`, or null
 * when not even the lowest orbit does. Used for disposal rules such as five years in orbit. */
export const disposalAltitude = (table: DragTable, sun: Sun, orbit: Orbit, coefficient: number, startDay: number, limitDay: number) =>
  altitudeLimit(altitudeKm => sun.cycles.every(cycle => freeFall(table, sun, atAltitude(orbit, altitudeKm), coefficient, startDay, cycle, (limitDay - startDay) / YEAR_DAYS).reentry !== null),
    "highest", REENTRY_KM + 20, Math.ceil(orbit.altitudeKm));

/** Years to re-entry; futures that outlast the limit count as infinite. */
export const yearsToReentry = (falls: readonly Fall[], startDay: number): Spread => spreadOf(falls.map(f => f.reentry === null ? Infinity : (f.reentry - startDay) / YEAR_DAYS));

/* ---------- A storm like May 2024 ---------- */

export type StormCost = { extra: Spread; ahead: Spread; dv: number; quietDrop: number };
/** Altitude (m) lost on top of a quiet spell in the four storm days, scaled to what
 * satellites really lost, and how far ahead (km) of a quiet prediction they end up. */
export function stormCost(table: DragTable, sun: Sun, file: SolarFile, orbit: Orbit, coefficient: number): StormCost {
  const today = sun.air(sun.today), held = heldOrbit(orbit), motion = meanMotion(orbit.altitudeKm);
  const fall = (ap: number) => coefficient * dragPerCoefficient(table, held, { ...today, ap }).fall;
  const quiet = fall(file.storm.quiet_ap), extra = file.storm.ap.map(ap => fall(ap) - quiet);
  let lost = 0, ahead = 0;
  for (const metres of extra) { ahead += 1.5 * motion * 86_400 * (lost + metres / 2); lost += metres; }
  const [low, typical, high] = file.storm.measured_over_model;
  const scale = (value: number): Spread => ({ low: value * low, typical: value * typical, high: value * high });
  return { extra: scale(lost), ahead: scale(ahead / 1000), dv: deltaV(orbit.altitudeKm, lost * typical), quietDrop: quiet * file.storm.ap.length };
}

/* ---------- The coefficient, measured from the public orbit ---------- */

export type FitMonth = { start: number; days: number; measured: number; modelled: number };
export type SatelliteFit = {
  orbit: Orbit; day: number; perigeeKm: number; apogeeKm: number;
  /** Ballistic coefficient Cd·A/m in m2/kg, or null when drag cannot be told apart from thrust. */
  coefficient: number | null;
  /** Measured while it falls between boosts, from the altitude its boosts win back when it never falls for long, or
   * over its last weeks when it is coming down after a life of manoeuvres. */
  method: "falling" | "boosts" | "recent" | null;
  /** Two out of three months (half-years with the second method) fall within this fraction of the model. */
  spread: number | null;
  months: FitMonth[]; usedMonths: number;
  /** Altitude (m) lost per day in the last month, as long as it was near its present altitude. */
  recent: { fall: number; days: number } | null;
  /** Share of the altitude taken by drag that thrust has given back, from 0 to 1. The highest of the last two years, year,
   * quarter and month, so that moving to a lower orbit on purpose does not count against it for long. Once it has stopped
   * making up for drag, only the present fall counts. */
  share: number;
  /** Day since which only drag has moved it, give or take ten days, when it used to make up for it. */
  stopped: number | null;
  /** Altitude (km) lost in the last year when it is far more than drag explains, which means it was lowered on purpose. */
  lowered: number | null;
  /** Boosts in the last two years, unless they add up to less than 5% of the loss: that is noise in the public orbit. */
  boosts: { count: number; years: number; last: number; metres: number } | null;
  /** Day of the last time that it went up in those two years, however little. */
  climbed: number | null;
  problem: "short" | "thrust" | "scatter" | null;
};

const median = (values: readonly number[]) => { const s = [...values].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const THRUST = new Set(["raise", "lower", "pair", "plane", "raising", "descent"]);
const FIT_MONTHS = 36;
/** Stand in for the coefficient of a satellite that could not be measured, when judging whether it holds its altitude
 * and whether it came down faster than any drag explains. */
const USUAL_COEFFICIENT = 0.01, HIGH_COEFFICIENT = 0.04;
/** Satellites with an engine are heavy for their size, but not more than this. Less means that boosts too small to be seen spoil the measurement. */
const LEAST_WITH_ENGINE = 0.004;
/** What satellites of the same kind lose, to turn down measurements that cannot be right and to follow those that turn as they come down. */
export type Kin = { turning: Turning; /** Usual coefficient at the altitude of `turning.at`. */ coefficient: number };
const KIN_FACTOR = 2.5;
/** Metres of altitude that stand out from the noise of the public orbit. */
const CLEAR_LOSS = 500;
/** Sets this close to a day tell its altitude. */
const AROUND_DAYS = 2.5;

/** Altitude taken by drag (m) over a stretch of the record: what is missing at the end plus what thrust put in.
 * `unit` is the loss of a satellite with a coefficient of 1 m2/kg on the same days. */
type Stretch = { from: number; to: number; net: number; thrust: number; unit: number };

/** For satellites that boost every few days: the altitude their boosts win back is the altitude drag takes.
 * It only counts when half-years agree with each other, because boosts too small to be seen would spoil it. */
function fitFromBoosts(stretch: (from: number, to: number) => Stretch, first: number, last: number) {
  const all: Stretch[] = [];
  for (let k = 0; last - (k + 1) * MONTH_DAYS >= first; k++) all.unshift(stretch(last - (k + 1) * MONTH_DAYS, last - k * MONTH_DAYS));
  const months = all.slice(-FIT_MONTHS);
  const lost = (rows: Stretch[]) => rows.reduce((sum, row) => sum + row.net + row.thrust, 0), unit = (rows: Stretch[]) => rows.reduce((sum, row) => sum + row.unit, 0);
  const halves = Array.from({ length: Math.floor(months.length / 6) }, (_, k) => months.slice(months.length - 6 * (k + 1), months.length - 6 * k));
  if (halves.length < 2) return null;
  const coefficient = lost(months) / unit(months);
  const errors = halves.map(rows => { const ratio = lost(rows) / unit(rows) / coefficient; return ratio > 0 ? Math.abs(Math.log(ratio)) : Infinity; }).sort((a, b) => a - b);
  const spread = Math.exp(errors[Math.min(errors.length - 1, Math.floor(errors.length * 0.68))]) - 1;
  if (!(coefficient > LEAST_WITH_ENGINE && coefficient < 0.5) || spread > 0.5 || errors[errors.length - 1] > Math.log(1.6)) return null;
  return { coefficient, spread, used: months.length, months: all.map(row => ({ start: row.from * DAY_MS, days: row.to - row.from, measured: (row.net + row.thrust) / MONTH_DAYS, modelled: coefficient * row.unit / MONTH_DAYS })) };
}

/** Whether it has stopped making up for drag, after having done it for months or years. A gentle engine works all the time and
 * one that boosts does it every so often, so what tells is how far it has come down, or for how long, against the falls that
 * it came back from. Stretches of the record go from the latest to the first, one after another. */
function lettingGo(blocks: readonly Stretch[], taking: number): { share: number; /** Day since which only drag has moved it. */ since: number | null } | null {
  /** Metres above the present altitude at the start of each stretch. */
  const above = [0], taken = blocks.map(({ unit }) => taking * unit), onPurpose = blocks.map(({ net }, k) => net > 2 * taken[k]);
  for (const { net } of blocks) above.push(above[above.length - 1] + net);
  let share = 1, fallen = 0, falling = 0, alone = 0;
  for (let k = 0, total = 0, pure = true; k < blocks.length; k++) {
    total += taken[k]; pure = pure && !onPurpose[k];
    const kept = 1 - above[k + 1] / total;
    // It began to come down after the last time that it went up.
    if (kept >= 0.7 || blocks[k].net < -0.3 * taken[k]) break;
    if (k >= 2 && kept < 0.5) { share = Math.min(share, Math.max(0, kept)); fallen = Math.max(fallen, above[k + 1]); falling = k + 1; }
    // A descent far faster than drag is its engine at work, so the days left to the air begin after it.
    if (pure && kept < 0.3 && blocks[k].net > 0.3 * taken[k]) alone = k + 1;
  }
  // The deepest and the longest of the falls that it made up for later.
  let deepest = 0, longest = 0;
  for (let k = blocks.length, top = above[k], run = 0; k >= 0; k--) {
    const later = Math.max(...above.slice(0, k + 1)) - above[k];
    if (k < blocks.length) {
      if (onPurpose[k]) top -= blocks[k].net;
      run = blocks[k].net > 0.3 * taken[k] ? run + 1 : 0;
      if (run && later > 0.7 * (above[k + run] - above[k])) longest = Math.max(longest, run);
    }
    top = Math.max(top, above[k]);
    deepest = Math.max(deepest, Math.min(top - above[k], later));
  }
  if (fallen <= 1.5 * deepest && falling <= 2.5 * longest) return null;
  const before = blocks.map((_, k) => k).slice(alone).filter(k => !onPurpose[k]), sum = (value: (k: number) => number) => before.reduce((total, k) => total + value(k), 0);
  const held = before.length >= 3 && sum(k => blocks[k].net) < 0.5 * sum(k => taken[k]);
  return { share, since: alone >= 3 && held ? blocks[alone - 1].from : null };
}

const STEP_DAYS = 10, STEPS = 12, LEAST_LOSS = 60;
/** What satellites measured in this way lost over the following month was within this fraction of the forecast two out of three
 * times (`recent` in public/research/drag/usual.json). */
const RECENT_SPREAD = 0.23;
/** For satellites that are coming down after a life of manoeuvres: their last weeks, as far back as they lose altitude in
 * step with the air. An engine that lowers them would not follow the density, which doubles every few tens of kilometres. */
function fitFromLastWeeks(days: readonly number[], altitude: readonly number[], unitAt: (k: number) => number, raises: readonly number[]) {
  const last = days.length - 1;
  let from = last;
  while (from > 0 && days[last] - days[from - 1] <= STEPS * STEP_DAYS + 1) from--;
  // Altitude against what one square metre per kilogram would have lost: a satellite left to the air draws a straight line.
  const points: { day: number; unit: number; lost: number }[] = [];
  for (let k = from, unit = 0, before = 0; k <= last; k++) {
    const rate = unitAt(k);
    if (k > from) unit += (before + rate) / 2 * (days[k] - days[k - 1]);
    before = rate; points.push({ day: days[k], unit, lost: (altitude[from] - altitude[k]) * 1000 });
  }
  const slope = (rows: typeof points) => {
    const x = rows.reduce((sum, row) => sum + row.unit, 0) / rows.length, y = rows.reduce((sum, row) => sum + row.lost, 0) / rows.length;
    return rows.reduce((sum, row) => sum + (row.unit - x) * (row.lost - y), 0) / rows.reduce((sum, row) => sum + (row.unit - x) ** 2, 0);
  };
  const steps = (first: number) => {
    const slopes: number[] = [];
    let used: typeof points = [];
    for (let step = first; step < STEPS; step++) {
      const end = days[last] - step * STEP_DAYS, start = end - STEP_DAYS, rows = points.filter(row => row.day >= start - 0.01 && row.day <= end + 0.01);
      if (rows.length < 4 || rows[rows.length - 1].day - rows[0].day < 0.7 * STEP_DAYS || raises.some(day => day > start && day <= end)) break;
      const next = slope(rows), all = [...slopes, next];
      if (!(next * (rows[rows.length - 1].unit - rows[0].unit) > LEAST_LOSS) || Math.max(...all) > 1.6 * Math.min(...all)) break;
      slopes.push(next); used = points.filter(row => row.day >= start - 0.01);
    }
    return slopes.length < 3 ? null : { slopes, used, coefficient: slope(used) };
  };
  // The last days can be the odd ones out, because the Sun has changed or few orbits have been published. They only have to
  // show that it keeps coming down.
  const before = points.findLast(row => row.day <= days[last] - STEP_DAYS), end = points[points.length - 1];
  const down = (coefficient: number) => !!before && end.lost - before.lost > 0.4 * coefficient * (end.unit - before.unit) && !raises.some(day => day > before.day);
  const found = steps(0) ?? [steps(1)].find(late => late && down(late.coefficient));
  if (!found) return null;
  const { slopes, used, coefficient } = found, errors = slopes.map(value => Math.abs(Math.log(value / coefficient))).sort((a, b) => a - b);
  if (!(coefficient > 0.003 && coefficient < 0.2)) return null;
  const month = used.filter(row => row.day >= days[last] - 30.5), span = days[last] - month[0].day;
  return { coefficient, spread: Math.max(RECENT_SPREAD, Math.exp(errors[Math.floor((errors.length - 1) * 0.68)]) - 1), used: slopes.length * STEP_DAYS / MONTH_DAYS, months: [] as FitMonth[],
    recent: { fall: coefficient * (month[month.length - 1].unit - month[0].unit) / span, days: span } };
}
/** The day of a boost. A step shows in the first public orbit after it, but in the logs of the operators it happened on the
 * day of the one before 78 % of the time, against 37 % for the one after. A climb of several days counts from its end. */
const dateOf = ({ start, end }: Pick<OrbitEvent, "start" | "end">) => (end - start > 2 * DAY_MS ? end : start) / DAY_MS;

/** Compares the altitude lost between manoeuvres with the model, month by month. The
 * coefficient is the median of the last three years, so a few disturbed months do not move it. */
export function fitSatellite(table: DragTable, sun: Sun, history: HistoryPayload, logged: readonly LoggedManoeuvre[] = [], events: readonly OrbitEvent[] = history.events, kin: Kin | null = null): SatelliteFit {
  const { t, n, e, i, raan } = history.sets, last = t.length - 1;
  if (last < 0) throw new Error("This satellite has no public orbit");
  const altitude = n.map(altitudeFromRevolutions), days = t.map(ms => ms / DAY_MS);
  const orbitAt = (k: number): Orbit => ({ altitudeKm: altitude[k], eccentricity: e[k], inclinationDeg: i[k], nodeTimeH: nodeLocalTime(raan[k], days[k]), ...(kin && { turning: kin.turning }) });
  const believable = <T extends { coefficient: number }>(found: T | null) => found && kin && Math.abs(Math.log(found.coefficient / kin.coefficient)) > Math.log(KIN_FACTOR) ? null : found;

  // Element sets take up to two days to absorb a burn, so its surroundings are left out. A tilt that did not stay was no burn.
  const busy = events.filter(event => THRUST.has(event.kind) && !(event.kind === "plane" && event.unsure)).map(event => [event.start / DAY_MS - 0.5, event.end / DAY_MS + 1.5])
    .concat(logged.map(burn => [burn.start / DAY_MS - 1, burn.end / DAY_MS + 2.5])).sort((a, b) => a[0] - b[0]);
  const spans: { k: number; span: number; fall: number }[] = [];
  let next = 0, busyUntil = -Infinity;
  for (let k = 1; k <= last; k++) {
    while (next < busy.length && busy[next][0] <= days[k]) busyUntil = Math.max(busyUntil, busy[next++][1]);
    const span = days[k] - days[k - 1];
    if (span <= 0 || span > 3 || busyUntil >= days[k - 1] || altitude[k] > 1500) continue;
    spans.push({ k, span, fall: (altitude[k - 1] - altitude[k]) * 1000 / span });
  }
  // Spans far from their neighbours are bad element sets or small burns nobody reported.
  const near = spans.map((_, j) => median(spans.slice(Math.max(0, j - 15), j + 16).map(s => s.fall)));
  const scatter = spans.length ? 1.4826 * median(spans.map((s, j) => Math.abs(s.fall - near[j]))) : 0;
  const byMonth = new Map<number, { days: number; lost: number; unit: number }>();
  const recent = { days: 0, lost: 0 };
  spans.forEach((s, j) => {
    if (Math.abs(s.fall - near[j]) > 5 * scatter + 0.5 * Math.abs(near[j])) return;
    const unit = [s.k - 1, s.k].reduce((sum, k) => sum + dragPerCoefficient(table, orbitAt(k), sun.air(Math.floor(days[k]))).fall / 2, 0);
    const date = new Date(t[s.k]), start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
    const month = byMonth.get(start) ?? { days: 0, lost: 0, unit: 0 };
    month.days += s.span; month.lost += s.fall * s.span; month.unit += unit * s.span; byMonth.set(start, month);
    if (days[s.k] > days[last] - 30 && Math.abs(altitude[s.k] - altitude[last]) < 10) { recent.days += s.span; recent.lost += s.fall * s.span; }
  });
  const usable = [...byMonth.entries()].filter(([, m]) => m.days >= 8).sort((a, b) => a[0] - b[0]);
  const latest = usable.filter(([start]) => start / DAY_MS > days[last] - FIT_MONTHS * MONTH_DAYS - 31);
  const ratios = latest.map(([, m]) => m.lost / m.unit);
  const coefficient = ratios.length ? median(ratios) : NaN;
  const errors = ratios.map(r => r > 0 ? Math.abs(Math.log(r / coefficient)) : Infinity).sort((a, b) => a - b);
  const spread = coefficient > 0 && errors.length ? Math.exp(errors[Math.min(errors.length - 1, Math.floor(errors.length * 0.68))]) - 1 : Infinity;

  const recordDays = days[last] - Math.max(days[0], days[last] - 3 * YEAR_DAYS), usedDays = latest.reduce((sum, [, m]) => sum + m.days, 0);
  let problem: SatelliteFit["problem"] = recordDays < 60 ? "short" : ratios.length < 3 || usedDays < 0.12 * recordDays ? "thrust" : !(coefficient > 1e-4 && coefficient < 0.5) || spread > 1 ? "scatter" : null;

  // Altitude on a day: the middle one of the sets around it, or a straight line where the record has a gap.
  const level = (k: number) => { const around: number[] = []; for (let j = Math.max(0, k - 2); j <= Math.min(last, k + 2); j++) if (Math.abs(days[j] - days[k]) <= AROUND_DAYS) around.push(altitude[j]); return median(around); };
  const altitudeOn = (day: number) => {
    const found = days.findIndex(value => value >= day), k = found < 0 ? last : found;
    if (k === 0 || days[k] <= day || days[k] - days[k - 1] <= AROUND_DAYS) return level(k);
    return level(k - 1) + (level(k) - level(k - 1)) * (day - days[k - 1]) / (days[k] - days[k - 1]);
  };
  const stretch = (from: number, to: number): Stretch => {
    const thrust = events.reduce((sum, event) => { const middle = (event.start + event.end) / 2 / DAY_MS; return THRUST.has(event.kind) && middle > from && middle <= to ? sum + (event.da ?? 0) * 1000 : sum; }, 0);
    let unit = 0, k = Math.max(0, days.findIndex(value => value >= from));
    for (let day = Math.ceil(from); day < to; day++) { while (k < last && days[k + 1] <= day) k++; unit += dragPerCoefficient(table, orbitAt(k), sun.air(day)).fall; }
    return { from, to, net: (altitudeOn(from) - altitudeOn(to)) * 1000, thrust, unit };
  };
  const fallen = problem ? null : believable({ coefficient, spread, months: usable.map(([start, m]) => ({ start, days: m.days, measured: m.lost / m.days, modelled: coefficient * m.unit / m.days })) });
  if (!problem && !fallen) problem = "scatter";
  const up = events.filter(event => (event.kind === "raise" || event.kind === "raising") && (event.da ?? 0) > 0);
  const latestWeeks = fallen ? null : believable(fitFromLastWeeks(days, altitude, k => dragPerCoefficient(table, orbitAt(k), sun.air(Math.floor(days[k]))).fall, up.map(event => event.end / DAY_MS)));
  const boosted = !fallen && !latestWeeks && problem !== "short" ? believable(fitFromBoosts(stretch, days[0], days[last])) : null;
  const found = fallen ?? latestWeeks ?? boosted;
  if (found) problem = null;

  const taking = found?.coefficient ?? kin?.coefficient ?? USUAL_COEFFICIENT;
  const lately = (years: number) => { const since = Math.max(days[0], days[last] - years * YEAR_DAYS), { net, unit } = stretch(since, days[last]); return { since, net, unit, taken: taking * unit }; };
  const two = lately(2), one = lately(1), quarter = lately(0.25), { since, taken } = two;
  const kept = ({ net, unit }: Pick<Stretch, "net" | "unit">) => unit > 0 ? Math.max(0, Math.min(1, 1 - net / (taking * unit))) : 0;
  const block = Math.max(STEP_DAYS, CLEAR_LOSS / 3 * (days[last] - quarter.since) / quarter.taken), blocks: Stretch[] = [];
  for (let to = days[last]; to - block >= since; to -= block) blocks.push(stretch(to - block, to));
  const lost = 3 * block <= YEAR_DAYS ? lettingGo(blocks, taking) : null;
  const raises = up.filter(event => event.start / DAY_MS > since && isSureManoeuvre(event)), climbed = raises.length ? Math.max(...raises.map(dateOf)) : null, raised = raises.reduce((sum, event) => sum + event.da! * 1000, 0);
  const orbit = orbitAt(last), a = altitude[last] + 6378.137;
  return {
    orbit, day: days[last], perigeeKm: a * (1 - e[last]) - 6378.137, apogeeKm: a * (1 + e[last]) - 6378.137,
    coefficient: found?.coefficient ?? null, spread: found?.spread ?? null, months: found?.months ?? [], problem,
    method: fallen ? "falling" : latestWeeks ? "recent" : boosted ? "boosts" : null, usedMonths: (latestWeeks ?? boosted)?.used ?? ratios.length,
    recent: fallen && recent.days >= 8 ? { fall: recent.lost / recent.days, days: recent.days } : latestWeeks?.recent ?? null,
    // A few weeks only tell when drag takes far more than the noise of the public orbit.
    share: lost?.share ?? Math.max(...[two, one, ...[quarter, lately(1 / 12)].filter(span => span.taken > CLEAR_LOSS)].map(kept)),
    stopped: lost?.since ?? null,
    lowered: one.net > 2 * (found || kin ? one.taken : HIGH_COEFFICIENT * one.unit) + 1000 ? one.net / 1000 : null,
    boosts: !raises.length || raised < 0.05 * taken ? null
      : { count: raises.length, years: Math.min(2, (days[last] - days[0]) / YEAR_DAYS), last: climbed!, metres: median(raises.map(event => event.da! * 1000)) }, climbed,
  };
}

/* ---------- What happened so far ---------- */

/** One year of the record: metres of altitude lost to drag per day, mean F10.7 of the same months and usual altitude. */
export type YearLoss = { year: number; fall: number; f107: number; altitudeKm: number };
export type Past = {
  /** Mean altitude and solar activity (81-day mean of F10.7) at regular steps. The altitude is null where the public record has a gap. */
  points: { day: number; altitudeKm: number | null; f107: number }[];
  first: { day: number; altitudeKm: number }; last: { day: number; altitudeKm: number };
  /** Usual altitudes: lowest and highest yearly medians, and the present one. */
  lowKm: number; highKm: number;
  /** Quietest and most active Sun among recent years, when both were measured and the satellite noticed the difference. */
  quiet: YearLoss | null; active: YearLoss | null;
  /** The first years, when nearly all of them lost clearly more (or less) than the model gives with the present
   * coefficient. It means that the satellite was different then, as Hubble before its solar panels were replaced in 2002. */
  different: { until: number; more: boolean } | null;
};
const PAST_POINTS = 400, GAP_DAYS = 45, RECENT_YEARS = 12;

export function pastOf(sun: Sun, history: HistoryPayload, months: readonly FitMonth[]): Past {
  const altitude = history.sets.n.map(altitudeFromRevolutions), days = history.sets.t.map(ms => ms / DAY_MS);
  const from = days[0], to = days[days.length - 1], count = Math.max(1, Math.min(PAST_POINTS, Math.ceil((to - from) / 2))), step = (to - from) / count;
  const cells = Array.from({ length: count }, (): number[] => []), byYear = new Map<number, number[]>();
  const yearOf = (day: number) => new Date(day * DAY_MS).getUTCFullYear();
  days.forEach((day, k) => {
    cells[Math.min(count - 1, Math.floor((day - from) / (step || 1)))].push(altitude[k]);
    const year = yearOf(day); byYear.set(year, [...byYear.get(year) ?? [], altitude[k]]);
  });
  const points = cells.map((cell, k) => { const day = from + (k + 0.5) * step; return { day, altitudeKm: cell.length ? median(cell) : null as number | null, f107: sun.air(Math.round(day)).f81 }; });
  // Short gaps are bridged; long ones stay blank.
  for (let k = 1; k < count; k++) if (points[k].altitudeKm === null) {
    let next = k + 1;
    while (next < count && points[next].altitudeKm === null) next++;
    const a = points[k - 1], b = points[next];
    if (b && a.altitudeKm !== null && b.day - a.day <= GAP_DAYS) for (let j = k; j < next; j++) points[j].altitudeKm = a.altitudeKm + (b.altitudeKm! - a.altitudeKm) * (points[j].day - a.day) / (b.day - a.day);
    k = next;
  }
  const usual = new Map([...byYear].map(([year, values]) => [year, median(values)]));
  // The first weeks go into climbing to its orbit, so a launch late in the year does not count as flying low.
  const settled = [...usual].filter(([year]) => year > yearOf(from) || Date.UTC(year + 1, 0, 1) / DAY_MS - from > 90 || usual.size === 1).map(([, value]) => value);
  const every = [...usual.keys()].flatMap(year => {
    const mine = months.filter(month => yearOf(month.start / DAY_MS) === year), mean = (value: (month: FitMonth) => number) => mine.reduce((sum, month) => sum + value(month) * month.days, 0) / mine.reduce((sum, month) => sum + month.days, 0);
    const fall = mean(month => month.measured);
    return mine.length < 8 ? [] : [{ year, fall, altitudeKm: usual.get(year)!, f107: mine.reduce((sum, month) => sum + sun.air(Math.round(month.start / DAY_MS) + 15).f81, 0) / mine.length, agreement: fall / mean(month => month.modelled) }];
  });
  // Losses that are lost in the noise of the public orbit would exaggerate the difference.
  const yearly = every.filter(row => row.year > yearOf(to) - RECENT_YEARS && row.agreement > 0.6 && row.agreement < 1.7).sort((a, b) => a.f107 - b.f107);
  const quiet = yearly[0], active = yearly[yearly.length - 1], clear = yearly.length > 1 && quiet.fall > 0 && active.fall > 1.5 * quiet.fall && active.f107 > 1.3 * quiet.f107;
  let different: Past["different"] = null;
  for (const more of [true, false]) {
    let off = 0;
    every.forEach((row, k) => {
      if (!(more ? row.agreement > 1.25 : row.agreement < 0.8)) return;
      off++;
      if (k >= 5 && k < every.length - 3 && off >= 0.85 * (k + 1)) different = { until: row.year, more };
    });
  }
  const now = altitude[altitude.length - 1];
  return { different, points, first: { day: from, altitudeKm: median(altitude.slice(0, 15)) }, last: { day: to, altitudeKm: now },
    lowKm: Math.min(now, ...settled), highKm: Math.max(now, ...usual.values()), quiet: clear ? quiet : null, active: clear ? active : null };
}
