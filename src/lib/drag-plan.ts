/** Inputs and results of the drag forecast tab: what the user describes, how a plan is
 * shared as a link, and everything the page shows about it. No browser APIs here. */
import {
  deltaV, deltaVFrom, sunSynchronousInclination, type DragTable, type Orbit,
} from "./drag-model";
import {
  altitudeLimit, atAltitude, budget, DAY_MS, daysToLose, disposalAltitude, freeFall, freeFalls, isoOf, outlook, runsOut, spreadOf, stormCost, yearsToReentry, YEAR_DAYS,
  type Budget, type Fall, type Outlook, type Past, type SatelliteFit, type SolarFile, type Spread, type StormCost, type Sun,
} from "./drag-forecast";
import type { DragEstimate, Kind } from "./drag-source";

export type Craft = {
  massKg: number | null; areaM2: number | null; cd: number;
  thrust: boolean; ispS: number; fuelKg: number | null;
  /** Altitude (m) it may lose before a boost. */
  bandM: number;
  years: number;
};
/** What the user typed; null leaves the value to what is known about the satellite. */
export type CraftInput = Omit<Craft, "thrust" | "bandM" | "ispS"> & { thrust: boolean | null; bandM: number | null; ispS: number | null };
export type Design = { altitudeKm: number; sunSynchronous: boolean; nodeTimeH: number; inclinationDeg: number; start: string };
export type Plan = {
  mode: "orbit" | "design";
  satellite: { id: number; name: string } | null;
  /** Use the coefficient measured from the public orbit instead of mass and area. */
  measured: boolean;
  /** Spacecraft in orbit and spacecraft in design keep separate values. */
  flying: CraftInput; craft: CraftInput; design: Design;
};

export const LIMITS = {
  massKg: [0.1, 1_000_000], areaM2: [0.0001, 10_000], cd: [1.5, 4], ispS: [20, 5000], fuelKg: [0, 500_000], bandM: [5, 20_000], years: [0.25, 25],
  altitudeKm: [250, 1100], inclinationDeg: [0, 180], nodeTimeH: [0, 24],
} as const;
export const DISPOSAL_YEARS = 5;

const craft = (massKg: number, areaM2: number, years: number, rest: Partial<Craft> = {}): Craft => ({ massKg, areaM2, cd: 2.2, thrust: true, ispS: 220, fuelKg: null, bandM: 1000, years, ...rest });
export type Preset = { label: string; craft: Craft; design: Omit<Design, "start"> };
/** Areas give coefficients like those measured on satellites of the same kind (0.015–0.03 m2/kg). */
export const PRESETS: Preset[] = [
  { label: "3U CubeSat", craft: craft(4, 0.035, 2, { thrust: false }), design: { altitudeKm: 500, sunSynchronous: true, nodeTimeH: 10.5, inclinationDeg: 97.4 } },
  { label: "100 kg imaging satellite", craft: craft(100, 0.9, 5, { fuelKg: 2 }), design: { altitudeKm: 500, sunSynchronous: true, nodeTimeH: 10.5, inclinationDeg: 97.4 } },
  { label: "250 kg communications satellite", craft: craft(250, 3, 5, { ispS: 1500, fuelKg: 2 }), design: { altitudeKm: 550, sunSynchronous: false, nodeTimeH: 10.5, inclinationDeg: 53 } },
  { label: "1 t Earth observation", craft: craft(1000, 8, 7, { fuelKg: 60, bandM: 200 }), design: { altitudeKm: 700, sunSynchronous: true, nodeTimeH: 10.5, inclinationDeg: 98.2 } },
];
/** A satellite in orbit starts without assumptions beyond five more years. */
export const unknownCraft: CraftInput = { massKg: null, areaM2: null, cd: 2.2, thrust: null, ispS: null, fuelKg: null, bandM: null, years: 5 };
export const startingPlan = (today: string): Plan => ({
  mode: "design", satellite: null, measured: true, flying: unknownCraft, craft: PRESETS[1].craft, design: { ...PRESETS[1].design, start: today },
});

/** Fills what the user left open: the mass from the catalogue, a common thruster, and propulsion and altitude band from its past.
 * It is taken to hold its altitude when thrust has given back at least half of what drag took. */
export function resolveCraft(input: CraftInput, known: { massKg: number | null; ispS?: number } | null, past: Pick<SatelliteFit, "share" | "boosts"> | null): Craft {
  return { ...input, massKg: input.massKg ?? known?.massKg ?? null, thrust: input.thrust ?? (past !== null && past.share >= 0.5), ispS: input.ispS ?? known?.ispS ?? 220,
    bandM: input.bandM ?? (past?.boosts ? Math.max(LIMITS.bandM[0], Number(past.boosts.metres.toPrecision(2))) : 500) };
}
/** The frontal area (m2) that gives this drag, to start from when the user prefers to describe the satellite. */
export const areaFor = (coefficient: number, massKg: number, cd: number) => Number((coefficient * massKg / cd).toPrecision(2));

/* ---------- Links ---------- */

const NUMBERS = { kg: "massKg", m2: "areaM2", cd: "cd", isp: "ispS", fuel: "fuelKg", band: "bandM", years: "years" } as const;

/** The plan as a readable query string, for example `h=500&ltan=10.5&start=2027-06-01&kg=100&m2=0.9…`. */
export function planToQuery(plan: Plan): string {
  const query = new URLSearchParams(), values = plan.mode === "orbit" ? plan.flying : plan.craft;
  if (plan.mode === "orbit") {
    if (!plan.satellite) return "";
    query.set("sat", String(plan.satellite.id));
    if (!plan.measured) query.set("from", "size");
  } else {
    query.set("h", String(plan.design.altitudeKm));
    if (plan.design.sunSynchronous) query.set("ltan", String(plan.design.nodeTimeH)); else query.set("inc", String(plan.design.inclinationDeg));
    query.set("start", plan.design.start);
  }
  for (const [key, field] of Object.entries(NUMBERS)) { const value = values[field]; if (value !== null && value !== undefined) query.set(key, String(value)); }
  if (values.thrust !== null) query.set("thrust", values.thrust ? "1" : "0");
  return query.toString();
}

export function planFromQuery(search: string, today: string): Plan | null {
  const query = new URLSearchParams(search), base = startingPlan(today);
  const read = (key: string, field: keyof typeof LIMITS): number | null => {
    const text = query.get(key), value = text === null || !text.trim() ? NaN : Number(text);
    return Number.isFinite(value) && value >= LIMITS[field][0] && value <= LIMITS[field][1] ? value : null;
  };
  const sat = query.get("sat"), altitudeKm = read("h", "altitudeKm");
  const flying = sat !== null && /^[1-9]\d{0,8}$/.test(sat);
  if (!flying && altitudeKm === null) return null;
  const given = Object.fromEntries(Object.entries(NUMBERS).flatMap(([key, field]) => { const value = read(key, field); return value === null ? [] : [[field, value]]; }));
  const thrust = query.get("thrust") === null ? null : query.get("thrust") !== "0";
  if (flying) return { ...base, mode: "orbit", satellite: { id: Number(sat), name: `NORAD ${sat}` }, measured: query.get("from") !== "size",
    flying: { ...unknownCraft, ...given, thrust } };
  const inclination = read("inc", "inclinationDeg"), start = query.get("start");
  return { ...base, craft: { ...base.craft, fuelKg: null, ...given, thrust: thrust ?? true }, design: {
    altitudeKm: altitudeKm!, sunSynchronous: inclination === null, nodeTimeH: read("ltan", "nodeTimeH") ?? base.design.nodeTimeH,
    inclinationDeg: inclination ?? base.design.inclinationDeg, start: start && /^\d{4}-\d{2}-\d{2}$/.test(start) && Number.isFinite(Date.parse(start)) ? start : today } };
}

/** The same plan for a satellite in orbit. What was typed about another one does not apply to it. */
export const aimAt = (plan: Plan, satellite: { id: number; name: string }): Plan => ({ ...plan, mode: "orbit", satellite, ...(plan.satellite?.id === satellite.id ? {} : { measured: true, flying: unknownCraft }) });

/* ---------- Search ---------- */

export type CatalogueRow = [id: number, name: string, alias: string, massKg: number | null, lengthM: number | null, diameterM: number | null, spanM: number | null, launchYear: number];
export type Catalogue = { version: 1; as_of: string; source: string; rows: CatalogueRow[] };

export function searchCatalogue(rows: readonly CatalogueRow[], text: string, limit = 8): CatalogueRow[] {
  const terms = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  if (!terms.length) return [];
  const whole = terms.join(" "), found: [number, CatalogueRow][] = [];
  for (const row of rows) {
    const name = row[1].toLowerCase().replace(/[^a-z0-9]+/g, " "), all = `${name} ${row[2].toLowerCase().replace(/[^a-z0-9]+/g, " ")} ${row[0]}`;
    if (terms.every(term => all.includes(term))) found.push([String(row[0]) === whole ? 0 : name === whole ? 1 : name.startsWith(whole) ? 2 : 3, row]);
  }
  return found.sort((a, b) => a[0] - b[0] || a[1][1].length - b[1][1].length || inOrder.compare(a[1][1], b[1][1])).slice(0, limit).map(([, row]) => row);
}
const inOrder = new Intl.Collator("en", { numeric: true });
/** Satellites built in series, in the shape of the catalogue, so that one search finds them all. */
export const seriesRows = (kinds: Iterable<Kind>): CatalogueRow[] => Array.from(kinds, ({ id, name, model, massKg }) => [id, name, model, massKg, null, null, null, 0]);

/* ---------- Results ---------- */

export type TradeRow = {
  altitudeKm: number; total: Spread; years: Spread; clears: number; lasts: number;
  /** Delta-v (m/s) to move there with the engine, which is the same up as down. Zero for a mission in design. */
  move: number;
  /** Typical years that drag alone would take to bring it down there; null when it is not lower, or takes over a century. */
  wait: number | null;
  /** Possible futures in which the tank pays for the move and the mission, or null when its size is unknown. */
  covered: number | null;
};
export type Result = {
  orbit: Orbit; coefficient: number; startDay: number; endDay: number;
  /** One when the drag is that of the satellite itself. Otherwise the factor by which that of others can miss it, already in every range. */
  doubt: number;
  outlook: Outlook | null;
  budget: Budget;
  /** Delta-v in the tank and the day it runs out in each possible future. */
  available: number | null; empty: (number | null)[];
  boostDays: number | null;
  /** Without thrust from the start, and from the end of the mission when it holds its altitude until then. */
  now: Decay; after: Decay;
  /** Possible futures, and how many of them keep it up for the whole mission without thrust. */
  futures: number; lasts: number;
  storm: StormCost; trade: TradeRow[];
  /** A mission in design: the lowest altitude that completes it (the tank lasts, or it does not fall before the end)
   * and the highest from which it falls in time afterwards, in every possible future. */
  limits: { fromKm: number | null; toKm: number | null } | null;
};
/** Fall from `startDay`, with the day by which a disposal rule wants it gone. */
export type Decay = {
  startDay: number; limitDay: number; falls: Fall[]; years: Spread;
  /** Possible futures that meet the limit, and the altitude from which all of them would (null when all do). */
  clears: number; disposalKm: number | null;
};

export const designOrbit = (design: Design): Orbit => ({
  altitudeKm: design.altitudeKm, eccentricity: 0.0005,
  inclinationDeg: design.sunSynchronous ? sunSynchronousInclination(design.altitudeKm) : design.inclinationDeg,
  nodeTimeH: design.sunSynchronous ? design.nodeTimeH : null,
});

/** The most and the least that the scenarios need, stretched by what is not known about the drag of the satellite. The ones in between stay. */
export function stretchBudget(plan: Budget, doubt: number): Budget {
  if (doubt === 1) return plan;
  const wider = ({ low, typical, high }: Spread): Spread => ({ low: low / doubt, typical, high: high * doubt });
  const totals = plan.perCycle.map(row => row[row.length - 1]), most = totals.indexOf(Math.max(...totals)), least = totals.indexOf(Math.min(...totals));
  return { ...plan, total: wider(plan.total), fall: wider(plan.fall), band: plan.band.map(wider), perCycle: plan.perCycle.map((row, k) => k === most ? row.map(dv => dv * doubt) : k === least ? row.map(dv => dv / doubt) : row) };
}
/** The falls in every scenario. When the drag is uncertain, the first one also meets more of it and the last one less. */
export function possibleFalls(table: DragTable, sun: Sun, orbit: Orbit, coefficient: number, startDay: number, doubt: number): Fall[] {
  const falls = freeFalls(table, sun, orbit, coefficient, startDay);
  if (doubt === 1) return falls;
  const ends = falls.map(fall => fall.reentry ?? Infinity), first = ends.indexOf(Math.min(...ends)), last = ends.lastIndexOf(Math.max(...ends));
  return falls.map((fall, k) => k === first ? freeFall(table, sun, orbit, coefficient * doubt, startDay, fall.cycle) : k === last ? freeFall(table, sun, orbit, coefficient / doubt, startDay, fall.cycle) : fall);
}

/** With only weeks left, the exact density of the air matters more than the Sun, so the dates are no better than the outlook. */
export const doubtOf = ({ doubt }: Pick<DragEstimate, "doubt">, near: Outlook | null) => near?.reentry == null ? doubt : Math.max(doubt, near.factor);

export function evaluate(table: DragTable, sun: Sun, file: SolarFile, orbit: Orbit, { coefficient, spread, doubt: own }: Pick<DragEstimate, "coefficient" | "spread" | "doubt">, craft: Craft, startDay: number, flying: boolean): Result {
  const endDay = startDay + Math.max(30, Math.round(craft.years * YEAR_DAYS)), grace = DISPOSAL_YEARS * YEAR_DAYS;
  const near = flying ? outlook(table, sun, file, orbit, coefficient, spread) : null, doubt = doubtOf({ doubt: own }, near);
  const plan = stretchBudget(budget(table, sun, file, orbit, coefficient, startDay, endDay), doubt);
  const clear = (falls: readonly Fall[], limitDay: number) => falls.filter(fall => fall.reentry !== null && fall.reentry <= limitDay).length;
  const last = (falls: readonly Fall[]) => falls.filter(fall => fall.reentry === null || fall.reentry >= endDay).length;
  const decay = (from: number, limitDay: number): Decay => {
    const falls = possibleFalls(table, sun, orbit, coefficient, from, doubt), clears = clear(falls, limitDay);
    return { startDay: from, limitDay, falls, years: yearsToReentry(falls, from), clears, disposalKm: clears === falls.length ? null : disposalAltitude(table, sun, orbit, coefficient / doubt, from, limitDay) };
  };
  // Losing its thrust ends the mission of a satellite that needs it, so the limit counts from that day.
  const now = decay(startDay, (craft.thrust ? startDay : endDay) + grace), after = craft.thrust ? decay(endDay, endDay + grace) : now;
  const available = craft.thrust && craft.fuelKg !== null && craft.massKg && craft.fuelKg < craft.massKg ? deltaVFrom(craft.fuelKg, craft.massKg, craft.ispS) : null;
  const moveTo = (altitudeKm: number) => flying ? deltaV((altitudeKm + orbit.altitudeKm) / 2, Math.abs(altitudeKm - orbit.altitudeKm) * 1000) : 0;
  const waitFor = (altitudeKm: number) => {
    if (!flying || altitudeKm >= orbit.altitudeKm) return null;
    const years = spreadOf(now.falls.map(fall => (fall.points.find(point => point.altitudeKm <= altitudeKm)?.day ?? Infinity) - startDay)).typical / YEAR_DAYS;
    return Number.isFinite(years) ? years : null;
  };
  const covers = (altitudeKm: number, total: Budget) => total.perCycle.filter(row => row[row.length - 1] + moveTo(altitudeKm) <= available!).length;
  const budgetAt = (altitudeKm: number) => altitudeKm === orbit.altitudeKm ? plan : stretchBudget(budget(table, sun, file, atAltitude(orbit, altitudeKm), coefficient, startDay, endDay), doubt);
  const falls = (altitudeKm: number, from: number, to: number) => sun.cycles.filter(cycle => freeFall(table, sun, atAltitude(orbit, altitudeKm), coefficient, from, cycle, (to - from) / YEAR_DAYS).reentry !== null).length;
  const inTime = (altitudeKm: number) => falls(altitudeKm, after.startDay, after.limitDay) === sun.cycles.length;
  const completes = (altitudeKm: number) => craft.thrust ? covers(altitudeKm, budgetAt(altitudeKm)) === sun.cycles.length : falls(altitudeKm, startDay, endDay) === 0;
  const steps = [-100, -50, 0, 50, 100, 150].map(step => orbit.altitudeKm + step).filter(h => h >= 250 && h <= 1200 || h === orbit.altitudeKm);
  const storm = stormCost(table, sun, file, orbit, coefficient), wider = ({ low, typical, high }: Spread): Spread => ({ low: low / doubt, typical, high: high * doubt });
  return {
    orbit, coefficient, doubt, startDay, endDay, outlook: near, budget: plan, available, empty: available === null ? [] : runsOut(plan, startDay, available),
    boostDays: near ? daysToLose(table, sun, orbit, coefficient, near.days, craft.bandM) : craft.bandM / plan.fall.typical,
    now, after, futures: sun.cycles.length, lasts: last(now.falls),
    storm: { ...storm, extra: wider(storm.extra), ahead: wider(storm.ahead) },
    trade: steps.map(altitudeKm => {
      const there = budgetAt(altitudeKm), falls = altitudeKm === orbit.altitudeKm ? after.falls : possibleFalls(table, sun, atAltitude(orbit, altitudeKm), coefficient, after.startDay, doubt);
      return { altitudeKm, total: there.total, move: moveTo(altitudeKm), wait: waitFor(altitudeKm), covered: available === null ? null : covers(altitudeKm, there),
        years: yearsToReentry(falls, after.startDay), clears: clear(falls, after.limitDay), lasts: last(falls) };
    }),
    limits: flying ? null : { fromKm: craft.thrust && available === null ? null : altitudeLimit(completes, "lowest"), toKm: altitudeLimit(inTime, "highest") },
  };
}

/** Everything on screen as a spreadsheet: daily outlook, the mission month by month, the falls, and what the satellite has done so far. */
export function resultToCsv(result: Result, title: string, source: string, history: { past: Past; fit: SatelliteFit; sun: Sun } | null = null): string {
  const cell = (value: string | number | null) => value === null ? "" : typeof value === "number" ? String(Number(value.toPrecision(6))) : /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  // Names come from public catalogues: a spreadsheet must read them as text, never as a formula.
  const label = /^\s*[=+@-]/.test(title) ? "'" + title : title;
  const rows: (string | number | null)[][] = [["HELIOSAT drag forecast", label], ["Ballistic coefficient (m2/kg)", result.coefficient], ["Source of the coefficient", source], ["Mean altitude (km)", result.orbit.altitudeKm],
    ["Density model", "NRLMSIS 2.0"], ["Status", "Research estimate, not for operations"], []];
  if (result.outlook) {
    rows.push(["Date (UTC)", "F10.7 (sfu)", "Ap", "Altitude loss (m/day)", "Loss since today (m)", "Low (m)", "High (m)"]);
    for (const day of result.outlook.days) rows.push([isoOf(day.day), day.f107, day.ap, day.fall, day.drop, day.low, day.high]);
    rows.push([]);
  }
  rows.push(["Date (UTC)", "Delta-v lowest (m/s)", "Delta-v typical (m/s)", "Delta-v highest (m/s)", "Delta-v with NOAA prediction (m/s)"]);
  result.budget.days.forEach((day, k) => rows.push([isoOf(day), result.budget.band[k].low, result.budget.band[k].typical, result.budget.band[k].high, result.budget.noaa[k]]));
  rows.push([], ["Solar scenario (cycle)", "Re-entry without thrust from today", ...(result.after === result.now ? [] : ["Re-entry without thrust from the end of the mission"])]);
  const fallen = (fall: Fall) => fall.reentry === null ? "after 100 years" : isoOf(fall.reentry);
  result.now.falls.forEach((fall, k) => rows.push([fall.cycle, fallen(fall), ...(result.after === result.now ? [] : [fallen(result.after.falls[k])])]));
  if (history) {
    const { past, fit, sun } = history, near = (day: number) => past.points.reduce((best, point) => Math.abs(point.day - day) < Math.abs(best.day - day) ? point : best);
    rows.push([], ["Month", "Mean altitude (km)", "F10.7, 81-day mean (sfu)", "Altitude loss measured (m/day)", "Altitude loss with the model (m/day)"]);
    if (fit.months.length) for (const month of fit.months) { const day = month.start / DAY_MS + 15; rows.push([isoOf(day).slice(0, 7), near(day).altitudeKm, sun.air(Math.round(day)).f81, month.measured, month.modelled]); }
    else for (const point of past.points) rows.push([isoOf(point.day), point.altitudeKm, point.f107, null, null]);
  }
  return rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
