/** What drag will do to one satellite: next weeks, propellant for the mission, time in
 * orbit without thrust, cost of a storm, and the coefficient measured from its own orbit.
 * Pure functions on top of drag-model.ts; days are counted from 1970-01-01 UTC. */
import {
  altitudeFromRevolutions, deltaV, dragPerCoefficient, meanMotion, nodeDrift, nodeLocalTime, sunSynchronousInclination,
  type Air, type DragTable, type Orbit,
} from "./drag-model";
import type { SolarOutlook } from "./solar-outlook";
import type { HistoryPayload, LoggedManoeuvre, OrbitEvent } from "./orbit-history";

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
  air(day: number): Air;
  /** Past solar cycles that are replayed as possible futures, by number. */
  cycles: number[];
  future(cycle: number, day: number): Air;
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
  const cycles = [...maxima.keys()].filter(cycle => cycle !== newest).sort((a, b) => a - b);
  const quiet = file.quiet_f107, now = level(today);
  // Each past cycle starts from today's level: a strong Sun stays strong for a while.
  const ratio = new Map(cycles.map(cycle => [cycle, (Math.max(now, 66) - quiet) / (Math.max(record(file.monthly.f81_tenths, maxima.get(cycle)! + today - peak), 66) - quiet)]));
  const prediction = live?.prediction ?? null;
  return {
    today, firstDay, lastObserved, lastForecast, official, cycles,
    air: day => ({ f107: at(f107, day - 1), f81: level(day), ap: at(daily, day), doy: dayOfYear(day) + 0.5 }),
    future: (cycle, day) => {
      const source = maxima.get(cycle)! + day - peak, weight = Math.exp(-Math.max(0, day - today) / (file.blend_years * YEAR_DAYS));
      const f81 = quiet + Math.max(0, record(file.monthly.f81_tenths, source) - quiet) * ratio.get(cycle)! ** weight;
      return { f107: f81, f81, ap: record(file.monthly.ap_tenths, source), doy: dayOfYear(day) };
    },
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
const heldOrbit = (orbit: Orbit): Orbit => Math.abs(nodeDrift(orbit)) > 0.05 ? { ...orbit, nodeTimeH: null } : orbit;
export const isSunSynchronous = (orbit: Orbit) => Math.abs(nodeDrift(orbit)) < 0.006;
export const atAltitude = (orbit: Orbit, altitudeKm: number): Orbit =>
  ({ ...orbit, altitudeKm, inclinationDeg: isSunSynchronous(orbit) ? sunSynchronousInclination(altitudeKm) : orbit.inclinationDeg });

/* ---------- Next weeks ---------- */

export type OutlookDay = { day: number; f107: number; ap: number; fall: number; drop: number; low: number; high: number };
/** Daily altitude loss (m) from today, with a band that covers about two thirds of past cases. */
export function outlook(table: DragTable, sun: Sun, file: SolarFile, orbit: Orbit, coefficient: number, ownSpread: number | null, days = 45): { days: OutlookDay[]; factor: number } {
  const checks = file.checks.outlook;
  const near = checks.reduce((best, row) => Math.abs(row.altitude_km - orbit.altitudeKm) < Math.abs(best.altitude_km - orbit.altitudeKm) ? row : best, checks[0]);
  const factor = Math.exp(Math.hypot(Math.log(1 + (ownSpread ?? file.checks.months.two_thirds_within_percent / 100)), Math.log(1 + near.two_thirds_within_percent / 100)));
  const drift = nodeDrift(orbit), rows: OutlookDay[] = [];
  let drop = 0;
  for (let k = 0; k < days; k++) {
    const day = sun.today + k, air = sun.air(day);
    const now: Orbit = { ...orbit, altitudeKm: orbit.altitudeKm - drop / 1000, nodeTimeH: orbit.nodeTimeH === null ? null : orbit.nodeTimeH + drift * k };
    const fall = coefficient * dragPerCoefficient(table, now, air).fall;
    drop += fall;
    rows.push({ day, f107: air.f107, ap: air.ap, fall, drop, low: drop / factor, high: drop * factor });
  }
  return { days: rows, factor };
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

/** Highest mean altitude (km) from which every future re-enters before `limitDay`, or null
 * when not even the lowest orbit does. Used for disposal rules such as five years in orbit. */
export function disposalAltitude(table: DragTable, sun: Sun, orbit: Orbit, coefficient: number, startDay: number, limitDay: number): number | null {
  const clears = (altitudeKm: number) => sun.cycles.every(cycle =>
    freeFall(table, sun, { ...orbit, altitudeKm }, coefficient, startDay, cycle, (limitDay - startDay) / YEAR_DAYS).reentry !== null);
  if (clears(orbit.altitudeKm)) return orbit.altitudeKm;
  let low = REENTRY_KM + 20, high = orbit.altitudeKm;
  if (!clears(low)) return null;
  while (high - low > 1) { const middle = (low + high) / 2; if (clears(middle)) low = middle; else high = middle; }
  return low;
}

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
  /** Measured while it falls between boosts, or from the altitude its boosts win back when it never falls for long. */
  method: "falling" | "boosts" | null;
  /** Two out of three months (half-years with the second method) fall within this fraction of the model. */
  spread: number | null;
  months: FitMonth[]; usedMonths: number;
  /** Altitude (m) lost per day in the last month, as long as it was near its present altitude. */
  recent: { fall: number; days: number } | null;
  /** Share of the altitude taken by drag that thrust has given back, from 0 to 1. The higher of the last two years
   * and the last one, so that moving to a lower orbit on purpose does not count against it for long. */
  share: number;
  /** Altitude (km) lost in the last year when it is far more than drag explains, which means it was lowered on purpose. */
  lowered: number | null;
  /** Boosts in the last two years, unless they add up to less than 5% of the loss: that is noise in the public orbit. */
  boosts: { count: number; years: number; last: number; metres: number } | null;
  problem: "short" | "thrust" | "scatter" | null;
};

const median = (values: readonly number[]) => { const s = [...values].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const THRUST = new Set(["raise", "lower", "pair", "plane", "raising", "descent"]);
const FIT_MONTHS = 36;
/** Stands in for the coefficient of a satellite that could not be measured when judging whether it holds its altitude. */
const USUAL_COEFFICIENT = 0.01;

/** Altitude taken by drag (m) over a stretch of the record: what is missing at the end plus what thrust put in.
 * `unit` is the loss of a satellite with a coefficient of 1 m2/kg on the same days. */
type Stretch = { from: number; to: number; net: number; thrust: number; unit: number };

/** For satellites that boost every few days: the altitude their boosts win back is the altitude drag takes.
 * It only counts when half-years agree with each other, because boosts too small to be seen would spoil it. */
function fitFromBoosts(stretch: (from: number, to: number) => Stretch, first: number, last: number) {
  const months: Stretch[] = [];
  for (let k = 0; k < FIT_MONTHS && last - (k + 1) * MONTH_DAYS >= first; k++) months.unshift(stretch(last - (k + 1) * MONTH_DAYS, last - k * MONTH_DAYS));
  const lost = (rows: Stretch[]) => rows.reduce((sum, row) => sum + row.net + row.thrust, 0), unit = (rows: Stretch[]) => rows.reduce((sum, row) => sum + row.unit, 0);
  const halves = Array.from({ length: Math.floor(months.length / 6) }, (_, k) => months.slice(months.length - 6 * (k + 1), months.length - 6 * k));
  if (halves.length < 2) return null;
  const coefficient = lost(months) / unit(months);
  const errors = halves.map(rows => { const ratio = lost(rows) / unit(rows) / coefficient; return ratio > 0 ? Math.abs(Math.log(ratio)) : Infinity; }).sort((a, b) => a - b);
  const spread = Math.exp(errors[Math.min(errors.length - 1, Math.floor(errors.length * 0.68))]) - 1;
  if (!(coefficient > 1e-3 && coefficient < 0.5) || spread > 0.5 || errors[errors.length - 1] > Math.log(1.6)) return null;
  return { coefficient, spread, months: months.map(row => ({ start: row.from * DAY_MS, days: row.to - row.from, measured: (row.net + row.thrust) / MONTH_DAYS, modelled: coefficient * row.unit / MONTH_DAYS })) };
}

/** Compares the altitude lost between manoeuvres with the model, month by month. The
 * coefficient is the median of the last three years, so a few disturbed months do not move it. */
export function fitSatellite(table: DragTable, sun: Sun, history: HistoryPayload, logged: readonly LoggedManoeuvre[] = [], events: readonly OrbitEvent[] = history.events): SatelliteFit {
  const { t, n, e, i, raan } = history.sets, last = t.length - 1;
  if (last < 0) throw new Error("This satellite has no public orbit");
  const altitude = n.map(altitudeFromRevolutions), days = t.map(ms => ms / DAY_MS);
  const orbitAt = (k: number): Orbit => ({ altitudeKm: altitude[k], eccentricity: e[k], inclinationDeg: i[k], nodeTimeH: nodeLocalTime(raan[k], days[k]) });
  const first = Math.max(0, days.findIndex(day => day >= sun.firstDay + 41));

  // Element sets take up to two days to absorb a burn, so its surroundings are left out.
  const busy = events.filter(event => THRUST.has(event.kind)).map(event => [event.start / DAY_MS - 0.5, event.end / DAY_MS + 1.5])
    .concat(logged.map(burn => [burn.start / DAY_MS - 1, burn.end / DAY_MS + 2.5])).sort((a, b) => a[0] - b[0]);
  const spans: { k: number; span: number; fall: number }[] = [];
  let next = 0, busyUntil = -Infinity;
  for (let k = Math.max(1, first + 1); k <= last; k++) {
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

  const stretch = (from: number, to: number): Stretch => {
    const near = (day: number) => { const k = days.findIndex(value => value >= day), at = k < 0 ? last : k; return median(altitude.slice(Math.max(0, at - 2), at + 3)); };
    const thrust = events.reduce((sum, event) => { const middle = (event.start + event.end) / 2 / DAY_MS; return THRUST.has(event.kind) && middle > from && middle <= to ? sum + (event.da ?? 0) * 1000 : sum; }, 0);
    let unit = 0, k = Math.max(0, days.findIndex(value => value >= from));
    for (let day = Math.ceil(from); day < to; day++) { while (k < last && days[k + 1] <= day) k++; unit += dragPerCoefficient(table, orbitAt(k), sun.air(day)).fall; }
    return { from, to, net: (near(from) - near(to)) * 1000, thrust, unit };
  };
  const boosted = problem === "thrust" || problem === "scatter" ? fitFromBoosts(stretch, Math.max(days[0], days[first] ?? days[0]), days[last]) : null;
  const fallen = problem ? null : { coefficient, spread, months: usable.map(([start, m]) => ({ start, days: m.days, measured: m.lost / m.days, modelled: coefficient * m.unit / m.days })) };
  if (boosted) problem = null;
  const found = fallen ?? boosted;

  const lately = (years: number) => { const since = Math.max(days[0], days[last] - years * YEAR_DAYS), { net, unit } = stretch(since, days[last]); return { since, net, taken: (found?.coefficient ?? USUAL_COEFFICIENT) * unit }; };
  const two = lately(2), one = lately(1), { since, taken } = two;
  const raises = events.filter(event => (event.kind === "raise" || event.kind === "raising") && event.start / DAY_MS > since && (event.da ?? 0) > 0);
  const orbit = orbitAt(last), a = altitude[last] + 6378.137;
  return {
    orbit, day: days[last], perigeeKm: a * (1 - e[last]) - 6378.137, apogeeKm: a * (1 + e[last]) - 6378.137,
    coefficient: found?.coefficient ?? null, spread: found?.spread ?? null, months: found?.months ?? [], problem,
    method: fallen ? "falling" : boosted ? "boosts" : null, usedMonths: boosted ? boosted.months.length : ratios.length,
    recent: fallen && recent.days >= 8 ? { fall: recent.lost / recent.days, days: recent.days } : null,
    share: Math.max(0, ...[two, one].map(span => span.taken > 0 ? Math.min(1, 1 - span.net / span.taken) : 0)),
    lowered: found && one.net > 2 * one.taken + 1000 ? one.net / 1000 : null,
    boosts: raises.reduce((sum, event) => sum + event.da! * 1000, 0) < 0.05 * taken ? null
      : { count: raises.length, years: Math.min(2, (days[last] - days[0]) / YEAR_DAYS), last: Math.max(...raises.map(event => event.end)) / DAY_MS, metres: median(raises.map(event => event.da! * 1000)) },
  };
}
