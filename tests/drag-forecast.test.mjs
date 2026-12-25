import test from "node:test";
import assert from "node:assert/strict";
import { altitudeFromRevolutions, deltaV, deltaVFrom, dragPerCoefficient, nodeDrift, nodeLocalTime, propellantFor, readDragTable, sunSynchronousInclination } from "../src/lib/drag-model.ts";
import { altitudeLimit, createSun, dayOf, DAY_MS, daysToLose, fitSatellite, freeFall, isoOf, meanLoss, outlook, pastOf, REENTRY_KM, runsOut, YEAR_DAYS } from "../src/lib/drag-forecast.ts";
import { aimAt, areaFor, designOrbit, doubtOf, evaluate, planFromQuery, planToQuery, possibleFalls, PRESETS, resolveCraft, resultToCsv, searchCatalogue, seriesRows, startingPlan, stretchBudget, unknownCraft } from "../src/lib/drag-plan.ts";
import { between, datesBetween, duration, durationRange, fallDates, fallLead, force, inScenarios, likelihood, mass, massRange, metres, pastLead, propellantLead, reserveOf, speed, tidy, tradeLead, verdict } from "../src/lib/drag-words.ts";
import { parseForecast, parseObserved, parsePrediction, parseStorms } from "../src/lib/solar-outlook.ts";
import { createOutlookService } from "../src/lib/solar-outlook-service.ts";
import { file, history, near, NOW, plain, read, revolutions, solar, sun, table, TODAY, usual } from "./drag-helpers.mjs";

/** NRLMSIS 2.0 as it is, without the correction for a quiet Sun. */
const raw = readDragTable({ ...file, quiet: undefined });
/** Drag as the page hands it over: the coefficient, how well it is known, and how far that of other satellites can miss it. */
const drag = (coefficient, spread = null, doubt = 1) => ({ coefficient, spread, doubt });

/* ---------- Physics ---------- */

test("the table reproduces NRLMSIS 2.0 evaluated directly along the orbit", () => {
  const errors = read("./fixtures/drag-reference.json").cases.map(c => {
    const day = dayOf(c.date), orbit = { altitudeKm: c.altitude_km, eccentricity: c.eccentricity, inclinationDeg: c.inclination_deg, nodeTimeH: nodeLocalTime(c.raan_deg, day + 0.5) };
    const doy = day - dayOf(`${c.date.slice(0, 4)}-01-01`) + 1.5;
    return { circular: c.eccentricity < 0.002, error: dragPerCoefficient(raw, orbit, { f107: c.f107, f81: c.f81, ap: c.ap, doy }).fall / c.x - 1 };
  });
  const rms = rows => Math.sqrt(rows.reduce((sum, row) => sum + row.error ** 2, 0) / rows.length);
  const circular = errors.filter(row => row.circular);
  assert.ok(circular.length >= 30 && rms(circular) < 0.035 && Math.max(...circular.map(row => Math.abs(row.error))) < 0.08);
  assert.ok(errors.length === 48 && rms(errors) < 0.1);
});

test("a damaged table is refused", () => {
  assert.throws(() => readDragTable({ ...file, version: 2 }), /Unsupported/);
  assert.throws(() => readDragTable({ ...file, base: { ...file.base, milli: file.base.milli.slice(1) } }), /Unsupported/);
  for (const quiet of [{ factor: [1] }, { factor: file.quiet.factor.map(() => 0) }, { none_above_km: file.quiet.full_below_km }]) assert.throws(() => readDragTable({ ...file, quiet: { ...file.quiet, ...quiet } }), /Unsupported/);
});

test("a quiet Sun leaves less air than NRLMSIS 2.0 says, as low satellites show, and only low down", () => {
  const { quiet } = file, orbit = { altitudeKm: 500, eccentricity: 0.0005, inclinationDeg: 97.4, nodeTimeH: 10.5 };
  const kept = (altitudeKm, f81) => { const at = [{ ...orbit, altitudeKm }, { f107: f81, f81, ap: 5, doy: 80 }]; return dragPerCoefficient(table, ...at).fall / dragPerCoefficient(raw, ...at).fall; };
  quiet.f81.forEach((f81, k) => near(kept(500, f81), quiet.factor[k], 1e-9, `F81 ${f81}`));
  assert.ok(quiet.factor[0] > 0.5 && quiet.factor[0] < 0.8 && quiet.factor.at(-1) === 1);
  near(kept(quiet.full_below_km, 68), kept(300, 68), 1e-9); near(kept(500, 60), quiet.factor[0], 1e-9); near(kept(500, 200), 1, 1e-9); near(kept(quiet.none_above_km, 68), 1, 1e-9); near(kept(1100, 68), 1, 1e-9);
  assert.ok(kept(750, 68) > quiet.factor[0] && kept(750, 68) < 1);
  // Drag still grows with the Sun all the way through the correction.
  const falls = Array.from({ length: 50 }, (_, k) => dragPerCoefficient(table, orbit, { f107: 64 + k, f81: 64 + k, ap: 5, doy: 80 }).fall);
  assert.ok(falls.every((fall, k) => k === 0 || fall >= falls[k - 1]));
  assert.ok(quiet.check.orbits >= 5 && quiet.check.median_error_percent < quiet.check.uncorrected_median_error_percent);
});

test("whole years cost what the full calculation of the research gives, from solar minimum to maximum", () => {
  // Delta-v (m/s) for a coefficient of 1 m2/kg, from research/outputs/orbit_history_fuel_budget.json.
  for (const [altitudeKm, year, expected] of [[400, 2019, 469.5], [400, 2024, 4544], [600, 2019, 12.94], [600, 2024, 265.4], [800, 2019, 2.555], [800, 2024, 26.35]]) {
    const orbit = { altitudeKm, eccentricity: 0.0001, inclinationDeg: sunSynchronousInclination(altitudeKm), nodeTimeH: 22 };
    let lost = 0;
    for (let day = dayOf(`${year}-01-01`); day < dayOf(`${year + 1}-01-01`); day++) lost += dragPerCoefficient(raw, orbit, sun.air(day)).fall;
    near(deltaV(altitudeKm, lost), expected, 0.07, `${altitudeKm} km in ${year}`);
  }
});

test("orbital mechanics", () => {
  near(sunSynchronousInclination(500), 97.4, 0.0005); near(sunSynchronousInclination(800), 98.6, 0.0005);
  assert.ok(Math.abs(nodeDrift({ altitudeKm: 700, eccentricity: 0, inclinationDeg: sunSynchronousInclination(700), nodeTimeH: 10 })) < 1e-9);
  near(altitudeFromRevolutions(revolutions(612)), 612, 1e-9);
  near(deltaVFrom(propellantFor(35, 250, 220), 250, 220), 35, 1e-9);
  // 44 m at 500 km are 2.4 cm/s, half the mean motion per metre.
  near(deltaV(500, 44), 0.0243, 0.01);
});

test("drag grows downwards, with solar activity and with storms, and turns with the Earth", () => {
  const orbit = { altitudeKm: 500, eccentricity: 0.0005, inclinationDeg: 53, nodeTimeH: null }, air = { f107: 120, f81: 120, ap: 8, doy: 80 };
  const fall = (o = {}, a = {}) => dragPerCoefficient(table, { ...orbit, ...o }, { ...air, ...a }).fall;
  assert.ok(fall({ altitudeKm: 450 }) > 1.5 * fall() && fall({}, { f107: 200, f81: 200 }) > 2 * fall() && fall({}, { ap: 150 }) > 1.2 * fall());
  assert.ok(fall({ inclinationDeg: 0 }) < fall({ inclinationDeg: 180 }));
});

/* ---------- The Sun ---------- */

test("the last solar rotation is repeated when there is no forecast, and NOAA's is used when there is", () => {
  assert.equal(sun.official, false);
  assert.equal(sun.air(sun.lastObserved + 28).f107, sun.air(sun.lastObserved + 1).f107);
  const forecast = { issued: `${TODAY}T00:00:00Z`, start: TODAY, f107: Array(45).fill(150), ap: Array(45).fill(9) };
  const live = createSun(solar, { version: 1, fetched_at: "", warnings: [], observed: null, forecast, prediction: { start: "2026-12", f107: [120, 118] } }, NOW);
  assert.equal(live.official, true);
  assert.equal(live.air(sun.today + 10).f107, 150); assert.equal(live.air(sun.today + 10).ap, 9);
  assert.equal(live.predicted(dayOf("2027-01-20")), 118); assert.equal(live.predicted(dayOf("2027-02-20")), null);
  // A forecast that ended long ago is not used.
  assert.equal(createSun(solar, { observed: null, forecast: { ...forecast, start: "2026-10-01" }, prediction: null }, NOW).official, false);
});

test("the possible futures start from today's activity and then follow their own cycle", () => {
  const now = sun.air(sun.today).f81;
  assert.deepEqual(sun.cycles, [19, 20, 21, 22, 23, 24]);
  for (const cycle of sun.cycles) near(sun.future(cycle, sun.today).f81, now, 0.03, `cycle ${cycle}`);
  const later = sun.cycles.map(cycle => sun.future(cycle, sun.today + Math.round(9 * YEAR_DAYS)).f81);
  assert.ok(Math.max(...later) > 1.3 * Math.min(...later));
  // Each one says which days of the past it repeats.
  for (const cycle of sun.cycles) assert.equal(sun.repeated(cycle, sun.today + 500) - sun.repeated(cycle, sun.today), 500);
  const years = sun.cycles.map(cycle => Number(isoOf(sun.repeated(cycle, sun.today)).slice(0, 4)));
  assert.ok(years.every((year, k) => k === 0 || year - years[k - 1] >= 9 && year - years[k - 1] <= 14) && years[0] >= 1954);
});

test("days before the daily record take the monthly means", () => {
  const active = sun.air(dayOf("1990-06-15")), quiet = sun.air(dayOf("2008-11-15"));
  assert.ok(active.f81 > 160 && active.f107 === active.f81 && quiet.f81 < 72 && quiet.ap > 0);
  near(sun.air(sun.firstDay + 40).f81, sun.air(sun.firstDay + 41).f81, 0.02);
});

/* ---------- Plans ---------- */

const plan = startingPlan(TODAY), result = evaluate(table, sun, solar, designOrbit(plan.design), drag(2.2 * 0.9 / 100), plan.craft, sun.today, false);

test("a mission plan is consistent with itself", () => {
  const { budget, now, after, trade } = result;
  assert.equal(result.outlook, null);
  assert.ok(budget.total.low < budget.total.typical && budget.total.typical < budget.total.high);
  assert.ok(budget.perCycle.every(row => row.every((value, k) => k === 0 || value > row[k - 1])));
  near(budget.total.typical, deltaV(500, budget.fall.typical * (result.endDay - result.startDay)), 0.03);
  near(result.boostDays, plan.craft.bandM / budget.fall.typical, 1e-9);
  assert.equal(now.limitDay - now.startDay, 5 * YEAR_DAYS); assert.equal(after.startDay, result.endDay);
  // Higher orbits need less propellant and take longer to come down.
  assert.deepEqual(trade.map(row => row.altitudeKm), [400, 450, 500, 550, 600, 650]);
  assert.ok(trade.every((row, k) => k === 0 || row.total.typical < trade[k - 1].total.typical && row.years.typical > trade[k - 1].years.typical && row.clears <= trade[k - 1].clears));
  // From the altitude it suggests, every future re-enters in time; a little higher, some do not.
  const ends = altitudeKm => sun.cycles.map(cycle => freeFall(table, sun, { ...result.orbit, altitudeKm }, result.coefficient, after.startDay, cycle).reentry);
  assert.ok(after.clears < 6 && ends(after.disposalKm - 1).every(day => day <= after.limitDay) && ends(after.disposalKm + 5).some(day => day > after.limitDay));
});

test("without thrust the disposal limit counts from the end of the mission", () => {
  const falling = evaluate(table, sun, solar, designOrbit(plan.design), drag(0.02), { ...plan.craft, thrust: false }, sun.today, false);
  assert.equal(falling.now, falling.after); assert.equal(falling.available, null);
  assert.equal(falling.now.limitDay, falling.endDay + 5 * YEAR_DAYS); assert.equal(falling.lasts, 6);
});

test("the altitude where something changes is found to the nearest kilometre", () => {
  assert.equal(altitudeLimit(km => km <= 474, "highest"), 474); assert.equal(altitudeLimit(km => km >= 438, "lowest"), 438);
  assert.equal(altitudeLimit(() => true, "highest"), 1200); assert.equal(altitudeLimit(() => true, "lowest"), 250);
  assert.equal(altitudeLimit(() => false, "highest"), null); assert.equal(altitudeLimit(() => false, "lowest"), null);
});

test("a mission in design is told between which altitudes it can fly", () => {
  const at = (altitudeKm, craft = plan.craft, flying = false) => evaluate(table, sun, solar, designOrbit({ ...plan.design, altitudeKm }), drag(0.0198), craft, sun.today, flying);
  const { fromKm, toKm } = at(500).limits, here = r => r.trade.find(row => row.altitudeKm === r.orbit.altitudeKm);
  assert.ok(fromKm > 250 && fromKm < toKm);
  // The card about the fall gives the same limit as the one about the altitude.
  assert.equal(result.after.disposalKm, result.limits.toKm);
  assert.equal(here(at(fromKm)).covered, 6); assert.ok(here(at(fromKm - 2)).covered < 6);
  assert.equal(here(at(toKm)).clears, 6); assert.ok(here(at(toKm + 2)).clears < 6);
  assert.equal(at(500, { ...plan.craft, fuelKg: null }).limits.fromKm, null); assert.equal(at(500, plan.craft, true).limits, null);
  // Without an engine, what counts is that it does not fall before the end.
  const cube = { ...plan.craft, thrust: false, years: 2 }, limits = at(500, cube).limits;
  assert.equal(here(at(limits.fromKm, cube)).lasts, 6); assert.ok(here(at(limits.fromKm - 2, cube)).lasts < 6);
});

test("moving a satellite costs the same up as down, and only down can it wait for drag", () => {
  const { trade, available, orbit } = evaluate(table, sun, solar, designOrbit(plan.design), drag(0.0198), plan.craft, sun.today, true), row = km => trade.find(item => item.altitudeKm === km);
  assert.equal(row(500).move, 0); near(row(450).move, deltaV(475, 50_000), 1e-9); near(row(550).move, row(450).move, 0.02);
  assert.ok(row(450).wait > 1 && row(400).wait > row(450).wait && row(500).wait === null && row(550).wait === null);
  // 2 kg give 44 m/s, enough to stay but not to move 100 km and stay there.
  assert.equal(orbit.altitudeKm, 500); assert.equal(row(500).covered, 6); assert.ok(row(600).move > available && row(600).covered === 0);
  assert.ok(result.trade.every(item => item.move === 0 && item.wait === null));
});

test("the tank runs out when the delta-v spent passes what it holds", () => {
  const { budget, startDay, endDay } = result, days = runsOut(budget, startDay, budget.total.typical);
  assert.ok(days.some(day => day === null) && days.some(day => day !== null && day > startDay && day < endDay));
  assert.ok(runsOut(budget, startDay, budget.total.high * 1.01).every(day => day === null));
});

test("the next weeks add up day by day, and the band is lost on the day they say", () => {
  const orbit = designOrbit(plan.design), near = outlook(table, sun, solar, orbit, 0.02, 0.1);
  assert.equal(near.days.length, 45);
  assert.ok(near.days.every((day, k) => Math.abs(day.drop - (near.days[k - 1]?.drop ?? 0) - day.fall) < 1e-9 && day.low < day.drop && day.high > day.drop));
  assert.ok(near.factor > 1.1 && outlook(table, sun, solar, orbit, 0.02, null).factor > near.factor);
  assert.ok(Math.abs(daysToLose(table, sun, orbit, 0.02, near.days, near.days[9].drop) - 10) < 1e-9);
  assert.ok(daysToLose(table, sun, orbit, 0.02, near.days, near.days[44].drop * 3) > 45);
  assert.equal(daysToLose(table, sun, { ...orbit, altitudeKm: 1100 }, 0.002, near.days.map(day => ({ ...day, drop: 0 })), 20_000), null);
});

test("the outlook ends when the satellite re-enters", () => {
  const orbit = { altitudeKm: 225, eccentricity: 0.0005, inclinationDeg: 53, nodeTimeH: 10 }, room = (orbit.altitudeKm - REENTRY_KM) * 1000;
  const { days, factor, reentry } = outlook(table, sun, solar, orbit, 0.02, 0.1);
  assert.ok(reentry > 1 && reentry < 15 && days.length === Math.ceil(reentry), `${reentry} days`);
  assert.equal(days.at(-1).drop, room); assert.ok(days.every((day, k) => day.high <= room && day.low < day.drop && (k === 0 || day.drop > days[k - 1].drop)));
  // It loses more every day, and the average counts the days that it really has.
  assert.ok(days.length < 3 || days.slice(0, -1).every((day, k) => k === 0 || day.fall > days[k - 1].fall)); near(meanLoss({ days, reentry }), room / reentry, 1e-9);
  near(freeFall(table, sun, orbit, 0.02, sun.today, 24).reentry - sun.today, reentry, factor - 1);
  const high = outlook(table, sun, solar, { ...orbit, altitudeKm: 500 }, 0.02, 0.1);
  assert.equal(high.reentry, null); near(meanLoss(high), high.days[44].drop / 45, 1e-9);
  // Already at the edge there is nothing left to lose, and nothing breaks.
  const edge = outlook(table, sun, solar, { ...orbit, altitudeKm: 181 }, 0.02, null);
  assert.ok(edge.reentry > 0 && edge.reentry < 1 && edge.days.length === 1 && Number.isFinite(meanLoss(edge)));
});

test("drag that is only known from other satellites widens what the Sun leaves open, and nothing else", () => {
  const { budget: plan } = result, wide = stretchBudget(plan, 1.5), spent = b => b.perCycle.map(row => row.at(-1));
  assert.equal(stretchBudget(plan, 1), plan);
  near(wide.total.high, plan.total.high * 1.5, 1e-9); near(wide.total.low, plan.total.low / 1.5, 1e-9); assert.equal(wide.total.typical, plan.total.typical);
  near(Math.max(...spent(wide)), wide.total.high, 1e-9); near(Math.min(...spent(wide)), wide.total.low, 1e-9);
  assert.equal(spent(wide).filter((value, k) => value !== spent(plan)[k]).length, 2, "the scenarios in between stay");
  const orbit = { ...result.orbit, altitudeKm: 450 }, falls = doubt => possibleFalls(table, sun, orbit, 0.02, sun.today, doubt).map(fall => fall.reentry).sort((a, b) => a - b);
  const sure = falls(1), unsure = falls(1.5);
  assert.ok(unsure[0] < sure[0] && unsure.at(-1) > sure.at(-1)); assert.deepEqual(unsure.slice(1, -1), sure.slice(1, -1));
  const at = doubt => evaluate(table, sun, solar, orbit, drag(0.02, doubt - 1, doubt), plan2(true), sun.today, true);
  const known = at(1), guessed = at(1.5);
  near(guessed.storm.extra.high, known.storm.extra.high * 1.5, 1e-9); assert.equal(guessed.storm.extra.typical, known.storm.extra.typical);
  assert.ok(guessed.budget.total.high > known.budget.total.high && guessed.now.years.high > known.now.years.high && guessed.now.years.low < known.now.years.low);
});
const plan2 = thrust => ({ ...plan.craft, thrust });

test("with days left, the dates are no better than the outlook", () => {
  assert.equal(doubtOf({ doubt: 1.2 }, null), 1.2); assert.equal(doubtOf({ doubt: 1.2 }, { factor: 1.4, reentry: null }), 1.2);
  assert.equal(doubtOf({ doubt: 1.2 }, { factor: 1.4, reentry: 5 }), 1.4); assert.equal(doubtOf({ doubt: 1.7 }, { factor: 1.4, reentry: 5 }), 1.7);
  const low = evaluate(table, sun, solar, { ...result.orbit, altitudeKm: 225 }, drag(0.02, 0.1), plan2(false), sun.today, true);
  assert.equal(low.doubt, low.outlook.factor); assert.ok(low.now.years.high / low.now.years.low > 1.3);
});

test("a storm like May 2024 costs metres of altitude but kilometres along the orbit", () => {
  const { storm } = result;
  assert.ok(storm.extra.typical > 10 && storm.extra.typical < 200 && storm.ahead.typical > 3 && storm.ahead.typical < 80 && storm.dv < 0.1);
});

/* ---------- The coefficient measured from the public orbit ---------- */

test("the coefficient of a satellite that falls freely is recovered, and it is not taken for a powered one", () => {
  const fit = fitSatellite(table, sun, history(0.021, () => 0));
  near(fit.coefficient, 0.021, 0.02); assert.equal(fit.method, "falling"); assert.equal(fit.problem, null);
  assert.ok(fit.spread < 0.1 && fit.share < 0.05 && fit.boosts === null && fit.recent.fall > 0 && fit.lowered === null);
  assert.equal(resolveCraft(unknownCraft, null, fit).thrust, false);
});

test("a satellite that holds its altitude is recognised, and its boosts do not spoil the fit", () => {
  const fit = fitSatellite(table, sun, history(0.021, (day, altitudeKm) => altitudeKm < 519.6 ? 400 : 0));
  near(fit.coefficient, 0.021, 0.05); assert.equal(fit.method, "falling"); assert.ok(fit.share > 0.95);
  assert.ok(fit.boosts.count > 10); near(fit.boosts.metres, 400, 1e-6);
  const craft = resolveCraft(unknownCraft, null, fit);
  assert.equal(craft.thrust, true); assert.equal(craft.bandM, 400);
});

test("moving to a lower orbit on purpose is not taken for drag, unless it is still going down", () => {
  const moved = fitSatellite(table, sun, history(0.021, (day, altitudeKm) => day >= 60 && day < 70 ? -5000 : altitudeKm < (day < 60 ? 519 : 469) ? 1200 : 0));
  near(moved.coefficient, 0.021, 0.05); assert.ok(moved.share > 0.9); assert.equal(resolveCraft(unknownCraft, null, moved).thrust, true);
  const leaving = fitSatellite(table, sun, history(0.021, (day, altitudeKm) => day >= 725 && day < 735 ? -5000 : day < 725 && altitudeKm < 519 ? 1200 : 0));
  assert.equal(leaving.share, 0); assert.equal(resolveCraft(unknownCraft, null, leaving).thrust, false);
  // What it lost last month at its old altitude says nothing about the present one.
  assert.equal(leaving.recent, null); assert.ok(moved.recent.fall > 0);
  near(leaving.lowered, 50, 0.05); assert.equal(moved.lowered, null);
});

test("a satellite that boosts every few days is measured from what its boosts win back", () => {
  const often = history(0.006, (day, altitudeKm) => day % 2 === 0 && altitudeKm < 520.002 ? 30 : 0, { noise: 1 }), fit = fitSatellite(table, sun, often);
  assert.equal(fit.method, "boosts"); near(fit.coefficient, 0.006, 0.08); assert.ok(fit.share > 0.95 && fit.recent === null && fit.months.length >= 20);
  // When most of its boosts go unseen for half a year the halves disagree, and nothing is claimed.
  const hidden = fitSatellite(table, sun, { ...often, events: often.events.filter((_, k) => k < often.events.length / 2 || k % 6 === 0) });
  assert.equal(hidden.coefficient, null); assert.ok(["thrust", "scatter"].includes(hidden.problem));
  assert.equal(resolveCraft(unknownCraft, null, hidden).thrust, true);
});

test("a satellite launched last month is only measured if its few weeks agree with each other", () => {
  const full = history(0.021), cut = (h, count) => ({ ...h, sets: Object.fromEntries(Object.entries(h.sets).map(([key, row]) => [key, row.slice(-count)])) });
  const weeks = fitSatellite(table, sun, cut(full, 25));
  assert.equal(weeks.problem, "short"); assert.equal(weeks.coefficient, null);
  // Forty days of a clean fall are enough, although less certain than years of it.
  const clean = fitSatellite(table, sun, cut(full, 41));
  assert.equal(clean.method, "recent"); near(clean.coefficient, 0.021, 0.1); assert.ok(clean.spread >= 0.23 && clean.spread > fitSatellite(table, sun, full).spread);
  assert.throws(() => fitSatellite(table, sun, { ...full, sets: { t: [], n: [], e: [], i: [], raan: [] } }), /no public orbit/);
});

/** Held by an engine too gentle to be seen, and left to the air on the last days. */
const released = (coefficient, days, from = 420) => { const h = history(day => day < sun.today - 6 - days ? 0 : coefficient, () => 0, { from }); return { ...h, events: [] }; };

test("a satellite that stopped its engine weeks ago is measured from those weeks", () => {
  const fit = fitSatellite(table, sun, released(0.03, 90));
  assert.equal(fit.method, "recent"); near(fit.coefficient, 0.03, 0.1); assert.equal(fit.problem, null); assert.ok(fit.spread >= 0.23);
  assert.ok(fit.usedMonths > 2 && fit.usedMonths < 4 && fit.recent.fall > 0 && fit.recent.days > 25);
  // For most of the last two years it held its altitude, and that no longer counts.
  assert.ok(fit.share < 0.3 && Math.abs(fit.stopped - (sun.today - 6 - 90)) <= 10); assert.equal(resolveCraft(unknownCraft, null, fit).thrust, false);
  // Two weeks of fall say too little, and an engine that lowers it at a steady rate does not follow the air.
  assert.equal(fitSatellite(table, sun, released(0.03, 15)).method, null);
  const pushed = history(0, () => 0, { from: 420 }), steady = { ...pushed, sets: { ...pushed.sets, n: pushed.sets.n.map((_, k, row) => revolutions(420 - Math.max(0, k - (row.length - 90)) * (k > row.length - 45 ? 2 : 0.4))) } };
  assert.notEqual(fitSatellite(table, sun, steady).method, "recent");
});

test("a satellite has stopped holding its altitude when it falls for longer than it ever waited between boosts", () => {
  // Every sixty days it goes back to 480 km, and the last time was `ago` days ago.
  const wait = (ago, length = 740) => history(0.021, (day, altitudeKm) => day <= length - ago && (length - ago - day) % 60 === 0 ? (480 - altitudeKm) * 1000 : 0, { from: 480 }), fit = ago => fitSatellite(table, sun, wait(ago));
  // With a quiet Sun it can wait for longer, because it takes more time to come down as far as it used to.
  for (const ago of [1, 30, 58, 90]) { const { share, stopped } = fit(ago); assert.ok(share > 0.5, `${ago} days after a boost`); assert.equal(stopped, null); }
  const late = fit(150);
  assert.ok(late.share < 0.3); assert.ok(Math.abs(late.stopped - (sun.today - 6 - 150)) <= 12, isoOf(late.stopped));
  // One that has always been falling never stopped, and neither did one that has only moved to a lower orbit.
  assert.equal(fitSatellite(table, sun, history(0.021)).stopped, null);
  const moved = ago => fitSatellite(table, sun, history(0.021, (day, altitudeKm) => day >= 740 - ago - 5 && day < 740 - ago ? -5000 : altitudeKm < (day < 740 - ago ? 519.9 : 494.9) ? 100 : 0));
  for (const ago of [35, 100]) { assert.equal(moved(ago).stopped, null); assert.ok(moved(ago).share > 0.5, `${ago} days after it moved`); }
});

test("climbs that win back next to nothing are not boosts, but it did go up", () => {
  const { boosts, climbed } = fitSatellite(table, sun, history(0.021, day => day === 500 ? 300 : 0)), first = dayOf("2024-12-01");
  assert.equal(boosts, null); assert.ok(Math.abs(climbed - (first + 500)) <= 1); assert.equal(fitSatellite(table, sun, history(0.021)).climbed, null);
});

test("a satellite that comes down in steps is not holding its altitude, however long it did before", () => {
  // It loses little for ten days of every forty, but it never climbs back.
  const steps = history(day => day < sun.today - 186 ? 0 : (sun.today - day) % 40 < 10 ? 0.006 : 0.03, () => 0, { from: 480 }), fit = fitSatellite(table, sun, { ...steps, events: [] }, [], [], { turning: { altitudeKm: [200, 600], ln: [0, 0], at: 480 }, coefficient: 0.03 });
  assert.ok(fit.share < 0.5, `${fit.share}`); assert.ok(Math.abs(fit.stopped - (sun.today - 186)) <= 20, isoOf(fit.stopped));
});

test("a week without public orbits does not hide a fall, and neither does a week of quiet Sun", () => {
  const whole = released(0.03, 90), count = whole.sets.t.length, rows = change => ({ ...whole, sets: Object.fromEntries(Object.entries(whole.sets).map(([key, row]) => [key, change(row)])) });
  const near7 = rows(row => [...row.slice(0, count - 8), row[count - 1]]), fit = fitSatellite(table, sun, near7), usual = fitSatellite(table, sun, whole);
  assert.equal(fit.method, "recent"); near(fit.coefficient, 0.03, 0.12); assert.ok(fit.share < 0.3 && Math.abs(fit.stopped - usual.stopped) <= 1);
  // The altitude in the middle of the gap is the one between both ends, and not the one of a week before.
  const month = satellite => fitSatellite(table, sun, satellite, [], [], { turning: { altitudeKm: [200, 600], ln: [0, 0], at: 420 }, coefficient: 0.03 }).share;
  assert.ok(Math.abs(month(near7) - month(whole)) < 0.05);
  // For the last ten days it loses half as much. With no loss at all it may have its engine back.
  const last = share => { const h = history(day => day < sun.today - 96 ? 0 : day < sun.today - 16 ? 0.03 : 0.03 * share, () => 0, { from: 420 }); return fitSatellite(table, sun, { ...h, events: [] }); };
  assert.equal(last(0.5).method, "recent"); near(last(0.5).coefficient, 0.03, 0.15); assert.equal(last(0).method, null);
});

test("a measurement far from what others like it lose is turned down", () => {
  const kin = coefficient => ({ turning: { altitudeKm: [200, 600], ln: [0, 0], at: 500 }, coefficient }), falling = history(0.021);
  near(fitSatellite(table, sun, falling, [], falling.events, kin(0.015)).coefficient, 0.021, 0.02);
  const odd = fitSatellite(table, sun, falling, [], falling.events, kin(0.004));
  assert.equal(odd.coefficient, null); assert.equal(odd.problem, "scatter");
});

test("a satellite that turns its panels as it comes down is followed on the way", () => {
  // It meets three times more air at 300 km than at 500 km.
  const ln = [Math.log(3), 0], altitudeKm = [300, 500], factor = h => Math.exp(ln[0] * Math.max(0, Math.min(1, (500 - h) / 200)));
  const turner = history((_, h) => 0.01 * factor(h), () => 0, { from: 470 }), last = altitudeFromRevolutions(turner.sets.n.at(-1)), turning = { altitudeKm, ln, at: last };
  const fit = fitSatellite(table, sun, turner, [], turner.events, { turning, coefficient: 0.01 * factor(last) });
  near(fit.coefficient, 0.01 * factor(last), 0.06); assert.equal(fit.orbit.turning, turning);
  // Forecasting it as if it always kept its present attitude would leave it up for longer.
  const end = orbit => freeFall(table, sun, orbit, fit.coefficient, sun.today, 24).reentry;
  assert.ok(end(fit.orbit) < end({ ...fit.orbit, turning: undefined }) - 5);
});

test("a boost counts from the last public orbit before it, and a climb from its end", () => {
  const h = history(0.021, (day, altitudeKm) => altitudeKm < 519.6 ? 400 : 0), last = h.events.at(-1);
  assert.equal(fitSatellite(table, sun, h).boosts.last, last.start / DAY_MS);
  const climb = { ...last, kind: "raising", end: last.start + 5 * DAY_MS };
  assert.equal(fitSatellite(table, sun, { ...h, events: [...h.events.slice(0, -1), climb] }).boosts.last, climb.end / DAY_MS);
});

/* ---------- What it has done so far ---------- */

const LONG = { start: "2008-01-01", length: 6920 }, longLife = history(0.004, () => 0, LONG), longFit = fitSatellite(table, sun, longLife), longPast = pastOf(sun, longLife, longFit.months);

test("the history covers the whole record, and compares its quietest and most active years", () => {
  assert.equal(isoOf(longFit.months[0].start / DAY_MS), "2008-01-01"); assert.ok(longFit.months.length > 220 && longFit.usedMonths <= 37); near(longFit.coefficient, 0.004, 0.03);
  const { points, first, last, lowKm, highKm, quiet, active, different } = longPast;
  assert.ok(points.length <= 400 && points.every(point => point.altitudeKm !== null && point.f107 > 60) && points.every((point, k) => k === 0 || point.day > points[k - 1].day));
  near(first.altitudeKm, 520, 0.001); assert.ok(last.altitudeKm < first.altitudeKm && lowKm === last.altitudeKm && highKm <= first.altitudeKm);
  assert.equal(quiet.year, 2019); assert.equal(active.year, 2024); assert.ok(active.fall > 5 * quiet.fall && active.f107 > 180 && quiet.f107 < 72);
  assert.equal(different, null);
});

test("a satellite that changed is noticed, and a hole in the record stays blank", () => {
  const changed = history(day => day < dayOf("2016-01-01") ? 0.008 : 0.004, () => 0, LONG), past = pastOf(sun, changed, fitSatellite(table, sun, changed).months);
  assert.deepEqual(past.different, { until: 2015, more: true });
  const hole = { ...longLife, sets: Object.fromEntries(Object.entries(longLife.sets).map(([key, row]) => [key, row.filter((_, k) => k < 3000 || k > 3200)])) };
  const blank = pastOf(sun, hole, []).points.filter(point => point.altitudeKm === null);
  assert.ok(blank.length > 8 && blank.every(point => point.day > longLife.sets.t[2990] / DAY_MS && point.day < longLife.sets.t[3210] / DAY_MS));
});

test("two years with the same Sun are not compared", () => {
  const calm = history(0.01, () => 0, { start: "2018-01-01", length: 800 }), { months } = fitSatellite(table, sun, calm), past = pastOf(sun, calm, months);
  assert.ok(months.length > 24); assert.equal(past.quiet, null); assert.equal(past.active, null);
});

test("the history is told in plain words", () => {
  const say = (past, holds, today = sun.today) => plain(pastLead(past, holds, today)), now = Math.round(longPast.last.altitudeKm);
  const falling = say(longPast, false);
  assert.ok(falling.startsWith(`Since 2008 it has flown as high as 520 km, and it is now at **${now} km**, the lowest so far. How much it loses depends above all on the Sun. It lost **`), falling);
  assert.match(falling, /a day in 2019\*\*, when the Sun was quiet, and \*\*\d+ m a day in 2024\*\*, when it was very active, although it was also flying \d+ km lower\.$/);
  assert.match(say(longPast, false, sun.today + 400), new RegExp(`^It flew as high as 520 km, and its last public orbit, from Dec 2026, was at \\*\\*${now} km\\*\\*\\.`));
  const steady = history(0.021, (day, altitudeKm) => altitudeKm < 519.6 ? 400 : 0), kept = pastOf(sun, steady, []);
  assert.equal(say(kept, true), "It has stayed at about **520 km** since 2024, because its boosts win back what drag takes.");
  // In an orbit that goes up and down a lot, those are not the heights at which it flies.
  const wide = (past, holds, today = sun.today) => plain(pastLead(past, holds, today, true));
  assert.ok(wide(longPast, false).startsWith(`Since 2008 its mean altitude has been as high as 520 km, and it is now at **${now} km**, the lowest so far. How much it loses`));
  assert.match(wide(longPast, false, sun.today + 400), /^Its mean altitude was as high as 520 km, and its last public orbit, from Dec 2026, was at /); assert.match(wide(kept, true), /^Its mean altitude has stayed at about \*\*520 km\*\* since 2024, because/);
  // It started lower, on the way to its orbit, so this is not the lowest it has been.
  const climbed = { ...longPast, points: [{ ...longPast.points[0], altitudeKm: 350 }, ...longPast.points.slice(1)], quiet: null };
  assert.equal(say(climbed, false), `Since 2008 it has flown as high as 520 km, and it is now at **${now} km**.`);
});

/* ---------- Links, search and words ---------- */

test("a plan survives the trip through its link", () => {
  const design = { ...plan, craft: { massKg: 42, areaM2: 0.35, cd: 2.3, thrust: true, ispS: 1500, fuelKg: 0.8, bandM: 250, years: 3 }, design: { altitudeKm: 560, sunSynchronous: false, nodeTimeH: 10.5, inclinationDeg: 53, start: "2027-06-01" } };
  assert.deepEqual(planFromQuery(planToQuery(design), TODAY), design);
  const orbit = { ...plan, mode: "orbit", satellite: { id: 41335, name: "NORAD 41335" }, measured: false, flying: { ...unknownCraft, massKg: 1250, thrust: false, years: 7 } };
  assert.deepEqual(planFromQuery(planToQuery(orbit), TODAY), orbit);
});

test("choosing another satellite forgets what was typed about the previous one", () => {
  const mine = { ...plan, mode: "orbit", satellite: { id: 41335, name: "Sentinel-3A" }, measured: false, flying: { ...unknownCraft, massKg: 1250 } };
  assert.deepEqual(aimAt(mine, { id: 41335, name: "Sentinel-3A" }), mine);
  assert.deepEqual(aimAt(mine, { id: 20580, name: "Hubble" }), { ...mine, satellite: { id: 20580, name: "Hubble" }, measured: true, flying: unknownCraft });
  assert.equal(aimAt(plan, { id: 20580, name: "Hubble" }).mode, "orbit"); assert.deepEqual(aimAt(plan, { id: 20580, name: "Hubble" }).craft, plan.craft);
});

test("links with missing or impossible values fall back to the usual ones", () => {
  assert.equal(planFromQuery("", TODAY), null); assert.equal(planFromQuery("?view=starlink", TODAY), null); assert.equal(planFromQuery("?sat=abc", TODAY), null);
  assert.deepEqual(planFromQuery("?sat=20580", TODAY), { ...plan, mode: "orbit", satellite: { id: 20580, name: "NORAD 20580" }, flying: unknownCraft });
  const read = planFromQuery("?h=500&kg=-3&isp=banana&start=2027-99-99&ltan=6", TODAY);
  assert.equal(read.craft.massKg, 100); assert.equal(read.craft.ispS, 220); assert.equal(read.design.start, TODAY); assert.equal(read.design.nodeTimeH, 6);
  assert.equal(planFromQuery("?h=5000", TODAY), null);
});

test("satellites are found by name, number and other names, the closest first", () => {
  const { rows } = read("../public/research/drag/satellites.json"), names = text => searchCatalogue(rows, text).map(row => row[1]);
  assert.equal(searchCatalogue(rows, "20580")[0][0], 20580); assert.equal(names("sentinel 3a")[0], "Sentinel-3A"); assert.equal(names("  ")[0], undefined);
  assert.ok(names("flock").length === 8 && names("no such satellite").length === 0);
});

test("the Starlinks, which the catalogue leaves out, are found in the same search", () => {
  const { rows } = read("../public/research/drag/satellites.json"), all = [...rows, ...seriesRows(usual.kinds.values())];
  assert.equal(searchCatalogue(all, "starlink-1008")[0][0], 44714); assert.equal(searchCatalogue(all, "44714")[0][1], "STARLINK-1008");
  const few = searchCatalogue(all, "starlink 10").map(row => row[1]);
  assert.equal(few.length, 8); assert.ok(few.every(name => name.startsWith("STARLINK-10")));
});

test("what is known about a satellite fills in what the user leaves open", () => {
  const known = { massKg: 100, ispS: 2500 }, craft = resolveCraft(unknownCraft, known, null);
  assert.equal(craft.massKg, 100); assert.equal(craft.ispS, 2500); assert.equal(craft.areaM2, null); assert.equal(craft.thrust, false); assert.equal(craft.bandM, 500);
  const typed = resolveCraft({ ...unknownCraft, massKg: 80, ispS: 300, thrust: true }, known, null);
  assert.equal(typed.massKg, 80); assert.equal(typed.ispS, 300); assert.equal(typed.thrust, true);
  assert.equal(resolveCraft(unknownCraft, null, null).massKg, null);
  // The area to start from is the one that gives the drag already in use.
  near(areaFor(0.0198, 100, 2.2), 0.9, 1e-9);
});

test("numbers read naturally", () => {
  const text = [tidy(1234.5), tidy(0.361), mass(0.547), mass(0.9996), mass(69.3), metres(0.48), metres(3542), metres(21.4), speed(11.8), force(7.6e-6), force(0.0015), duration(1 / 365.25), duration(0.17), duration(3.92), duration(Infinity)].map(plain);
  assert.deepEqual(text, ["1,200", "0.36", "550 g", "1 kg", "69 kg", "48 cm", "3.5 km", "21 m", "12 m/s", "7.6 µN", "1.5 mN", "1 day", "2 months", "3.9 years", "over 100 years"]);
  assert.equal(plain(durationRange({ low: 2.8, typical: 4, high: 6.1 })), "2.8 to 6.1 years");
  assert.equal(plain(durationRange({ low: 1.5, typical: 2, high: 2.4 })), "18 months to 2.4 years");
  assert.equal(plain(durationRange({ low: 60, typical: 90, high: Infinity })), "60 years to over 100 years");
  assert.equal(plain(massRange({ low: 9, typical: 12, high: 15 }, plan.craft)), "420 to 690 g");
  assert.equal(between("52 to 87 kg"), "between 52 and 87 kg"); assert.equal(between("52 kg"), "52 kg");
  assert.deepEqual([0, 1, 6].map(n => inScenarios(n, 6)), ["none of the six solar scenarios", "one of the six solar scenarios", "all six solar scenarios"]);
  assert.deepEqual([0, 2, 3, 5, 6].map(n => likelihood(n, 6)), ["No", "Unlikely", "Even odds", "Likely", "Yes"]);
});

test("the answer says what it costs and whether it can afford it", () => {
  const answer = verdict("This satellite", false, plan.craft, result), craft = { ...plan.craft, fuelKg: null };
  assert.match(plain(answer.title), /^Staying at 500 km for 5 years takes about \d+ m\/s$/); assert.equal(answer.check.good, true);
  assert.equal(verdict("This satellite", false, craft, { ...result, available: null, empty: [] }).check, null);
  const dry = verdict("This satellite", false, { ...plan.craft, fuelKg: 0.4 }, { ...result, available: 8, empty: runsOut(result.budget, result.startDay, 8) });
  assert.equal(dry.check.good, false); assert.match(plain(dry.check.text), /^The 0\.4 kg of propellant on board would run out early in (all six|\w+ of the six) solar scenarios, the first in \w{3,4} 20\d\d\.$/);
  const tight = (result.budget.total.high + reserveOf(result)) / 2;
  assert.match(verdict("This satellite", false, plan.craft, { ...result, available: tight, empty: runsOut(result.budget, result.startDay, tight) }).check.text, /little margin/);
});

test("without thrust the answer is a date", () => {
  const say = (altitudeKm, years, flying = false) => verdict("Cube", flying, { ...plan.craft, thrust: false, years }, evaluate(table, sun, solar, { ...result.orbit, altitudeKm }, drag(0.02), { ...plan.craft, thrust: false, years }, sun.today, flying));
  const low = say(380, 3), high = say(900, 3), flying = say(500, 3, true);
  assert.match(plain(low.text), /^Without boosts, it will keep falling until it burns up in the atmosphere, around \w{3,4} 20\d\d\./); assert.equal(low.check.good, false); assert.match(low.check.text, /^It falls before the .* of the mission are over in all six solar scenarios\.$/);
  assert.match(high.text, /more than a century/); assert.equal(high.check.good, true);
  assert.match(plain(flying.title), /^Cube is losing about \d+ m of altitude a day$/); assert.match(plain(flying.check.text), /^It stays up for the next 3 years in all six solar scenarios\.$/);
});

test("dates that share the month or the year say it once", () => {
  const say = (a, b) => plain(datesBetween(a, b)), nb = text => text.replaceAll(" ", "\u00a0");
  assert.equal(say(nb("26 Dec 2026"), nb("29 Dec 2026")), "26 to 29 Dec 2026"); assert.equal(say(nb("26 Nov 2026"), nb("29 Dec 2026")), "26 Nov to 29 Dec 2026");
  assert.equal(say(nb("Mar 2027"), nb("May 2027")), "Mar to May 2027"); assert.equal(say(nb("Dec 2026"), nb("Feb 2027")), "Dec 2026 to Feb 2027"); assert.equal(say("2034", "2036"), "2034 to 2036");
  assert.equal(say("2034", nb("over 100 years")), "2034 to over 100 years"); assert.equal(say(nb("19 Apr 2024"), nb("19 Apr 2024")), "19 Apr 2024");
});

test("a fall is dated by the day, the month or the year, depending on how far it is", () => {
  const at = (low, typical, high) => fallDates({ startDay: sun.today, years: { low, typical, high } });
  assert.match(plain(at(0.02, 0.03, 0.04).typical), /^\d+ Dec 2026$/); assert.match(plain(at(0.5, 0.7, 1).typical), /^\w{3,4} 2027$/); assert.equal(at(7, 9, 12).typical, "2035");
  assert.equal(at(80, 101, Infinity), null);
  const open = at(40, 90, Infinity);
  assert.equal(open.last, null); assert.equal(open.others, "as early as 2066 or after more than a century");
});

test("a satellite about to fall is told so, without advice that no longer applies", () => {
  const at = (altitudeKm, craft) => evaluate(table, sun, solar, { ...result.orbit, altitudeKm }, drag(0.02, 0.1), craft, sun.today, true), free = plan2(false), low = at(225, free), answer = verdict("Cube", true, free, low);
  assert.match(plain(answer.title), /^Cube will fall around \d+ (Dec 2026|Jan 2027)$/); assert.equal(answer.check, null);
  assert.match(plain(answer.text), /^It is at 225 km and loses about \d+ km of altitude a day, more and more as the air gets thicker\. Depending on the Sun and on how much drag it really feels, it could re-enter the atmosphere as early as/);
  // With an engine, or before we know whether it has one, it is what would happen without boosts.
  assert.match(plain(verdict("Cube", true, plan2(true), at(225, plan2(true))).title), /^Without boosts, Cube would fall around/);
  assert.match(plain(verdict("Cube", true, free, low, false).title), /^Without boosts, Cube would fall around/);
  assert.match(plain(verdict("Cube", true, free, at(500, free), false).title), /^Without boosts, Cube would lose about \d+ m of altitude a day$/);
});

test("each card opens by saying what it is about", () => {
  const free = { ...plan.craft, thrust: false, years: 3 }, high = { ...result.orbit, altitudeKm: 900 }, all = text => plain(text).replaceAll("**", "");
  const run = (craft, flying = false, orbit = result.orbit) => evaluate(table, sun, solar, orbit, drag(0.0198), craft, sun.today, flying), flown = run(plan.craft, true), fallen = run(free);
  assert.match(all(fallLead(fallen.now, free, true, 500, 1)), /^Nothing pushes it back up, so drag will bring it down .* burns up\. That will happen around .*, because nobody knows how active the Sun will be\.$/);
  assert.match(all(fallLead(flown.now, plan.craft, true, 500, 1)), /^This is what would happen if its boosts stopped today\. .* That would happen around /);
  assert.match(all(fallLead(result.after, plan.craft, false, 500, 1)), /^When the mission ends, in Dec 2031, nothing pushes it back up any more\./);
  assert.match(all(fallLead(run(free, false, high).now, free, true, 900, 1)), /From 900 km that will take more than a century\.$/);

  const need = craft => all(propellantLead(run(craft), craft));
  assert.match(need(plan.craft), /^Drag pulls it down all the time, so its engine has to push it back up\. Staying at 500 km until Dec 2031 takes about \d+ g of propellant\. .* The 2 kg on board is enough in all six solar scenarios\.$/);
  assert.match(need({ ...plan.craft, fuelKg: 0.5 }), /would run out before the end in (one|two|three|four|five) of the six solar scenarios, the first in \w{3,4} 20\d\d\.$/);
  assert.match(need({ ...plan.craft, fuelKg: 0.1 }), /would last until about \w{3,4} 20\d\d, or only until \w{3,4} 20\d\d with a more active Sun\.$/);
  assert.match(need({ ...plan.craft, fuelKg: null }), /Add the propellant on board/); assert.match(need({ ...plan.craft, massKg: null, fuelKg: null }), /m\/s of delta-v, .* Add its mass/);

  const trade = (craft, flying) => all(tradeLead(run(craft, flying), craft));
  assert.match(trade(plan.craft), /Between \d+ and \d+ km, 2 kg on board is enough and it falls in time in all six solar scenarios\.$/);
  assert.match(trade({ ...plan.craft, fuelKg: 0.5 }), /No altitude meets both in all six solar scenarios\. To make 0\.5 kg last it has to fly at \d+ km or higher, and to fall in time, at \d+ km or lower\.$/);
  assert.match(trade({ ...plan.craft, fuelKg: null }), /To fall in time in all six solar scenarios, it has to end the mission at \d+ km or lower\.$/);
  assert.match(trade({ ...free, years: 2 }), /^Higher up the air is thinner, so it stays up longer\. .* it lasts the 2 years of the mission and it falls in time/);
  assert.match(trade(plan.craft, true), /Moving there costs propellant too, although to come down it can also wait for drag to do it\.$/);
});

test("the spreadsheet holds the daily outlook and the mission", () => {
  const orbit = { altitudeKm: 500, eccentricity: 0.0005, inclinationDeg: 97.4, nodeTimeH: 10.5 }, flying = evaluate(table, sun, solar, orbit, drag(0.02, 0.1), plan.craft, sun.today, true);
  const lines = resultToCsv(flying, 'Cube, "one"', "Measured on its own orbit").split("\r\n");
  assert.equal(lines[0], 'HELIOSAT drag forecast,"Cube, ""one"""'); assert.ok(lines.includes("Source of the coefficient,Measured on its own orbit"));
  // Names come from public catalogues, and a spreadsheet must not run them.
  assert.ok(resultToCsv(result, "=1+2", "").startsWith("HELIOSAT drag forecast,'=1+2"));
  assert.equal(lines.filter(line => /^20\d\d-\d\d-\d\d,/.test(line)).length, 45 + flying.budget.days.length); assert.ok(lines.some(line => line.startsWith(isoOf(sun.today))));
  assert.ok(PRESETS.every(preset => preset.craft.massKg && preset.craft.areaM2));
  // With a history it adds one row for each month measured, or its altitude when no month could be.
  const rows = months => resultToCsv(flying, "Cube", "Measured on its own orbit", { past: longPast, fit: { ...longFit, months }, sun }).split("\r\n"), added = rows(longFit.months), head = added.findIndex(line => line.startsWith("Month,"));
  assert.ok(added.filter(line => line.startsWith("Solar scenario")).length === 1 && head > 0);
  assert.equal(added.slice(head + 1).filter(line => /^20\d\d-\d\d,\d{3}/.test(line)).length, longFit.months.length); assert.match(added[head + 1], /^2008-01,5\d\d\.?\d*,7\d/);
  assert.equal(rows([]).slice(head + 1).filter(line => /^20\d\d-\d\d-\d\d,\d{3}/.test(line)).length, longPast.points.length);
});

/* ---------- Live solar data ---------- */

const days = (first, count, make) => Array.from({ length: count }, (_, k) => make(new Date(Date.parse(first) + k * DAY_MS).toISOString(), k));
const feeds = {
  Ap: { datetime: days("2026-10-01", 60, time => time), Ap: Array(60).fill(7) },
  Fobs: { datetime: days("2026-10-01", 60, time => time), Fobs: days("2026-10-01", 60, (_, k) => k === 5 ? 900 : 130) },
  Kp: { datetime: days("2026-10-01", 60, time => time).flatMap(time => [time, time.replace("T00", "T03")]), Kp: days("2026-10-01", 60, (_, k) => k === 9 ? [6.667, 8] : k === 20 ? [6.333, 6.333] : k === 30 ? [null, 7] : [2, 3.333]).flat() },
  "45-day": { issued: "2026-12-16T00:00:00Z", data: days("2026-12-16", 45, time => time).flatMap(time => [{ time, metric: "ap", value: 8 }, { time, metric: "f107", value: 125 }]) },
  predicted: days("2026-12-01", 24, (_, k) => ({ "time-tag": `${2026 + Math.floor((11 + k) / 12)}-${String((11 + k) % 12 + 1).padStart(2, "0")}`, "predicted_f10.7": 120 - k })),
};

test("the solar feeds are read as published and refused when they are not", () => {
  const observed = parseObserved(feeds.Ap, feeds.Fobs);
  assert.equal(observed.start, "2026-10-01"); assert.equal(observed.f107.length, 60); assert.equal(observed.f107[5], null, "a flare is not a daily value");
  const forecast = parseForecast(feeds["45-day"]);
  assert.equal(forecast.start, "2026-12-16"); assert.equal(forecast.ap.length, 45);
  assert.deepEqual(parsePrediction(feeds.predicted).f107.slice(0, 3), [120, 119, 118]);
  assert.deepEqual(parseStorms(feeds.Kp).days, [["2026-10-10", 24], ["2026-10-31", 21]], "the highest Kp of each day, from 7- on"); assert.throws(() => parseStorms({ datetime: [], Kp: [1] }), /GFZ/); assert.throws(() => parseStorms({ datetime: ["2026-10-01T00:00:00Z"], Kp: [9] }), /Too few/);
  assert.throws(() => parseObserved({ datetime: [], Ap: [1] }, feeds.Fobs), /GFZ/); assert.throws(() => parseForecast({}), /NOAA/);
  assert.throws(() => parseForecast({ issued: "", data: feeds["45-day"].data.filter((_, k) => k < 20 || k > 23) }), /Incomplete/); assert.throws(() => parsePrediction([{}]), /NOAA/);
});

test("each solar source is cached on its own, and an old copy stands in for a source that fails", async () => {
  let clock = NOW, broken = [], calls = 0;
  const fetcher = async url => {
    calls++;
    const key = Object.keys(feeds).find(name => String(url).includes(name) || String(url).includes(`index=${name}`));
    return broken.includes(key) ? new Response("down", { status: 503 }) : Response.json(feeds[key]);
  };
  const get = createOutlookService({ fetcher, now: () => clock });
  const [first] = await Promise.all([get(), get()]);
  assert.equal(calls, 5, "simultaneous requests share one download"); assert.deepEqual(first.warnings, []); assert.equal(first.forecast.f107[0], 125); assert.equal(first.storms.days.length, 2);
  clock += 3600_000; await get(); assert.equal(calls, 5);
  clock += 3 * 3600_000; broken = ["45-day"];
  const later = await get();
  assert.equal(later.forecast.f107[0], 125); assert.equal(later.warnings.length, 1); assert.match(later.warnings[0], /45-day.*copy in use is from 2026-12-16/);
  const before = calls; await get(); assert.equal(calls, before, "a failing source is not asked again at once");
  clock += 8 * 24 * 3600_000;
  assert.equal((await get()).forecast, null, "a week-old forecast is dropped");
});

test("nobody is told when only the storms of the chart are missing", async () => {
  const fetcher = async url => { const key = Object.keys(feeds).find(name => String(url).includes(name) || String(url).includes(`index=${name}`)); return key === "Kp" ? new Response("down", { status: 503 }) : Response.json(feeds[key]); };
  const outlook = await createOutlookService({ fetcher, now: () => NOW })();
  assert.equal(outlook.storms, null); assert.deepEqual(outlook.warnings, []); assert.ok(outlook.observed && outlook.forecast && outlook.prediction);
});

test("zero propellant is distinct from an unspecified fuel load", () => {
  const craft = { ...plan.craft, fuelKg: 0 }, run = craft => evaluate(table, sun, solar, result.orbit, drag(result.coefficient), craft, sun.today, true), empty = run(craft);
  assert.equal(empty.available, 0); assert.equal(verdict("Test craft", true, craft, empty).check.good, false);
  assert.equal(run({ ...craft, fuelKg: craft.massKg }).available, null);
});
