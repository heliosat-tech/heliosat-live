import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { altitudeFromRevolutions, deltaV, deltaVFrom, dragPerCoefficient, MU, nodeDrift, nodeLocalTime, propellantFor, readDragTable, semiMajorAxis, sunSynchronousInclination } from "../src/lib/drag-model.ts";
import { createSun, dayOf, DAY_MS, daysToLose, fitSatellite, freeFall, isoOf, outlook, runsOut, YEAR_DAYS } from "../src/lib/drag-forecast.ts";
import { designOrbit, evaluate, planFromQuery, planToQuery, PRESETS, resolveCraft, resultToCsv, roughArea, searchCatalogue, startingPlan, unknownCraft } from "../src/lib/drag-plan.ts";
import { duration, durationRange, force, mass, massRange, metres, reserveOf, speed, tidy, verdict } from "../src/lib/drag-words.ts";
import { parseForecast, parseObserved, parsePrediction } from "../src/lib/solar-outlook.ts";
import { createOutlookService } from "../src/lib/solar-outlook-service.ts";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const file = read("../public/research/drag/model.json"), solar = read("../public/research/drag/solar.json"), table = readDragTable(file);
const TODAY = "2026-12-16", NOW = Date.parse(`${TODAY}T12:00:00Z`), sun = createSun(solar, null, NOW);
const plain = text => text.replaceAll("\u00a0", " ");
const near = (value, expected, tolerance, label = "") => assert.ok(Math.abs(value / expected - 1) <= tolerance, `${label} ${value} is not within ${tolerance * 100}% of ${expected}`);

/* ---------- Physics ---------- */

test("the table reproduces NRLMSIS 2.0 evaluated directly along the orbit", () => {
  const errors = read("./fixtures/drag-reference.json").cases.map(c => {
    const day = dayOf(c.date), orbit = { altitudeKm: c.altitude_km, eccentricity: c.eccentricity, inclinationDeg: c.inclination_deg, nodeTimeH: nodeLocalTime(c.raan_deg, day + 0.5) };
    const doy = day - dayOf(`${c.date.slice(0, 4)}-01-01`) + 1.5;
    return { circular: c.eccentricity < 0.002, error: dragPerCoefficient(table, orbit, { f107: c.f107, f81: c.f81, ap: c.ap, doy }).fall / c.x - 1 };
  });
  const rms = rows => Math.sqrt(rows.reduce((sum, row) => sum + row.error ** 2, 0) / rows.length);
  const circular = errors.filter(row => row.circular);
  assert.ok(circular.length >= 30 && rms(circular) < 0.035 && Math.max(...circular.map(row => Math.abs(row.error))) < 0.08);
  assert.ok(errors.length === 48 && rms(errors) < 0.1);
});

test("a damaged table is refused", () => {
  assert.throws(() => readDragTable({ ...file, version: 2 }), /Unsupported/);
  assert.throws(() => readDragTable({ ...file, base: { ...file.base, milli: file.base.milli.slice(1) } }), /Unsupported/);
});

test("whole years cost what the full calculation of the research gives, from solar minimum to maximum", () => {
  // Delta-v (m/s) of a satellite like Sentinel-3A, from research/outputs/orbit_history_fuel_budget.json.
  for (const [altitudeKm, year, expected] of [[400, 2019, 9.765], [400, 2024, 94.51], [600, 2019, 0.2691], [600, 2024, 5.521], [800, 2019, 0.0531], [800, 2024, 0.5482]]) {
    const orbit = { altitudeKm, eccentricity: 0.0001, inclinationDeg: sunSynchronousInclination(altitudeKm), nodeTimeH: 22 };
    let lost = 0;
    for (let day = dayOf(`${year}-01-01`); day < dayOf(`${year + 1}-01-01`); day++) lost += 0.0208 * dragPerCoefficient(table, orbit, sun.air(day)).fall;
    near(deltaV(altitudeKm, lost), expected, 0.07, `${altitudeKm} km in ${year}`);
  }
});

test("orbital mechanics", () => {
  near(sunSynchronousInclination(500), 97.4, 0.0005); near(sunSynchronousInclination(800), 98.6, 0.0005);
  assert.ok(Math.abs(nodeDrift({ altitudeKm: 700, eccentricity: 0, inclinationDeg: sunSynchronousInclination(700), nodeTimeH: 10 })) < 1e-9);
  near(altitudeFromRevolutions(86_400 / (2 * Math.PI) * Math.sqrt(MU / semiMajorAxis(612) ** 3)), 612, 1e-9);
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
});

/* ---------- Plans ---------- */

const plan = startingPlan(TODAY), result = evaluate(table, sun, solar, designOrbit(plan.design), 2.2 * 0.9 / 100, plan.craft, sun.today, false, null);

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
  const falling = evaluate(table, sun, solar, designOrbit(plan.design), 0.02, { ...plan.craft, thrust: false }, sun.today, false, null);
  assert.equal(falling.now, falling.after); assert.equal(falling.available, null);
  assert.equal(falling.now.limitDay, falling.endDay + 5 * YEAR_DAYS); assert.equal(falling.lasts, 6);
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

test("a storm like May 2024 costs metres of altitude but kilometres along the orbit", () => {
  const { storm } = result;
  assert.ok(storm.extra.typical > 10 && storm.extra.typical < 200 && storm.ahead.typical > 3 && storm.ahead.typical < 80 && storm.dv < 0.1);
});

/* ---------- The coefficient measured from the public orbit ---------- */

/** Two years of daily orbits with a known coefficient. `boost` returns the metres gained on a day, or lost on purpose when negative. */
function history(coefficient, boost, noise = 4) {
  const first = dayOf("2024-12-01"), t = [], n = [], e = [], i = [], raan = [], events = [];
  let altitudeKm = 520, seed = 7;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5) * 2;
  for (let day = first; day < first + 740; day++) {
    const orbit = { altitudeKm, eccentricity: 0.0004, inclinationDeg: sunSynchronousInclination(520), nodeTimeH: 10.5 }, up = boost(day - first, altitudeKm);
    // Right ascension that keeps the node at 10:30, by inverting nodeLocalTime.
    raan.push((((10.5 - nodeLocalTime(0, day)) * 15) % 360 + 360) % 360);
    t.push(day * DAY_MS); e.push(0.0004); i.push(orbit.inclinationDeg);
    n.push(86_400 / (2 * Math.PI) * Math.sqrt(MU / semiMajorAxis(altitudeKm + random() * noise / 1000) ** 3));
    altitudeKm += (up - coefficient * dragPerCoefficient(table, orbit, sun.air(day)).fall) / 1000;
    if (up) events.push({ kind: up > 0 ? "raise" : "lower", start: (day + 0.1) * DAY_MS, end: (day + 0.9) * DAY_MS, alt: altitudeKm, da: up / 1000 });
  }
  return { id: 99001, name: "TEST", sets: { t, n, e, i, raan }, events };
}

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
  const often = history(0.006, (day, altitudeKm) => day % 2 === 0 && altitudeKm < 520.002 ? 30 : 0, 1), fit = fitSatellite(table, sun, often);
  assert.equal(fit.method, "boosts"); near(fit.coefficient, 0.006, 0.08); assert.ok(fit.share > 0.95 && fit.recent === null && fit.months.length >= 20);
  // When most of its boosts go unseen for half a year the halves disagree, and nothing is claimed.
  const hidden = fitSatellite(table, sun, { ...often, events: often.events.filter((_, k) => k < often.events.length / 2 || k % 6 === 0) });
  assert.equal(hidden.coefficient, null); assert.ok(["thrust", "scatter"].includes(hidden.problem));
  assert.equal(resolveCraft(unknownCraft, null, hidden).thrust, true);
});

test("a satellite launched last month cannot be measured yet", () => {
  const full = history(0.021, () => 0), sets = Object.fromEntries(Object.entries(full.sets).map(([key, row]) => [key, row.slice(-40)]));
  const fit = fitSatellite(table, sun, { ...full, sets });
  assert.equal(fit.problem, "short"); assert.equal(fit.coefficient, null);
  assert.throws(() => fitSatellite(table, sun, { ...full, sets: { t: [], n: [], e: [], i: [], raan: [] } }), /no public orbit/);
});

/* ---------- Links, search and words ---------- */

test("a plan survives the trip through its link", () => {
  const design = { ...plan, craft: { massKg: 42, areaM2: 0.35, cd: 2.3, thrust: true, ispS: 1500, fuelKg: 0.8, bandM: 250, years: 3 }, design: { altitudeKm: 560, sunSynchronous: false, nodeTimeH: 10.5, inclinationDeg: 53, start: "2027-06-01" } };
  assert.deepEqual(planFromQuery(planToQuery(design), TODAY), design);
  const orbit = { ...plan, mode: "orbit", satellite: { id: 41335, name: "NORAD 41335" }, measured: false, flying: { ...unknownCraft, massKg: 1250, thrust: false, years: 7 } };
  assert.deepEqual(planFromQuery(planToQuery(orbit), TODAY), orbit);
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

test("the catalogue fills in what the user leaves open", () => {
  const row = [99001, "TEST", "", 100, 1, 0.6, 3, 2024], craft = resolveCraft(unknownCraft, row, null);
  assert.equal(craft.massKg, 100); assert.equal(craft.areaM2, 0.9); assert.equal(craft.thrust, false);
  assert.equal(resolveCraft({ ...unknownCraft, massKg: 80, thrust: true }, row, null).massKg, 80);
  assert.equal(roughArea([99001, "TEST", "", 100, null, 0.6, 3, 2024]), null);
});

test("numbers read naturally", () => {
  const text = [tidy(1234.5), tidy(0.361), mass(0.547), mass(0.9996), mass(69.3), metres(0.48), metres(3542), metres(21.4), speed(11.8), force(7.6e-6), force(0.0015), duration(1 / 365.25), duration(0.17), duration(3.92), duration(Infinity)].map(plain);
  assert.deepEqual(text, ["1,200", "0.36", "550 g", "1 kg", "69 kg", "48 cm", "3.5 km", "21 m", "12 m/s", "7.6 µN", "1.5 mN", "1 day", "2 months", "3.9 years", "over 100 years"]);
  assert.equal(plain(durationRange({ low: 2.8, typical: 4, high: 6.1 })), "2.8 to 6.1 years");
  assert.equal(plain(durationRange({ low: 1.5, typical: 2, high: 2.4 })), "18 months to 2.4 years");
  assert.equal(plain(durationRange({ low: 60, typical: 90, high: Infinity })), "60 years to over 100 years");
  assert.equal(plain(massRange({ low: 9, typical: 12, high: 15 }, plan.craft)), "420 to 690 g");
});

test("the answer says what it costs and whether it can afford it", () => {
  const answer = verdict("This satellite", false, plan.craft, result), craft = { ...plan.craft, fuelKg: null };
  assert.match(plain(answer.title), /^Holding 500 km for 5 years takes about \d+ m\/s$/); assert.equal(answer.check.good, true);
  assert.equal(verdict("This satellite", false, craft, { ...result, available: null, empty: [] }).check, null);
  const dry = verdict("This satellite", false, { ...plan.craft, fuelKg: 0.4 }, { ...result, available: 8, empty: runsOut(result.budget, result.startDay, 8) });
  assert.equal(dry.check.good, false); assert.match(plain(dry.check.text), /^The 0\.4 kg of propellant on board would run out early in .*solar scenario.*, the first in \w{3,4} 20\d\d\.$/);
  const tight = (result.budget.total.high + reserveOf(result)) / 2;
  assert.match(verdict("This satellite", false, plan.craft, { ...result, available: tight, empty: runsOut(result.budget, result.startDay, tight) }).check.text, /little margin/);
});

test("without thrust the answer is a date", () => {
  const say = (altitudeKm, years, flying = false) => verdict("Cube", flying, { ...plan.craft, thrust: false, years }, evaluate(table, sun, solar, { ...result.orbit, altitudeKm }, 0.02, { ...plan.craft, thrust: false, years }, sun.today, flying, null));
  const low = say(380, 3), high = say(900, 3), flying = say(500, 3, true);
  assert.match(plain(low.text), /^Without thrust, it re-enters around \w{3,4} 20\d\d/); assert.equal(low.check.good, false); assert.match(low.check.text, /^It does not last the .* of mission in any solar scenario\.$/);
  assert.match(high.text, /more than a century/); assert.equal(high.check.good, true);
  assert.match(plain(flying.title), /^Cube could lose about \d+ m per day without boosts$/); assert.match(plain(flying.check.text), /^It stays up for the next 3 years in every solar scenario\.$/);
});

test("the spreadsheet holds the daily outlook and the mission", () => {
  const orbit = { altitudeKm: 500, eccentricity: 0.0005, inclinationDeg: 97.4, nodeTimeH: 10.5 }, flying = evaluate(table, sun, solar, orbit, 0.02, plan.craft, sun.today, true, 0.1);
  const lines = resultToCsv(flying, 'Cube, "one"').split("\r\n");
  assert.equal(lines[0], 'HELIOSAT drag forecast,"Cube, ""one"""');
  assert.equal(lines.filter(line => /^20\d\d-\d\d-\d\d,/.test(line)).length, 45 + flying.budget.days.length); assert.ok(lines.some(line => line.startsWith(isoOf(sun.today))));
  assert.ok(PRESETS.every(preset => preset.craft.massKg && preset.craft.areaM2));
});

/* ---------- Live solar data ---------- */

const days = (first, count, make) => Array.from({ length: count }, (_, k) => make(new Date(Date.parse(first) + k * DAY_MS).toISOString(), k));
const feeds = {
  Ap: { datetime: days("2026-10-01", 60, time => time), Ap: Array(60).fill(7) },
  Fobs: { datetime: days("2026-10-01", 60, time => time), Fobs: days("2026-10-01", 60, (_, k) => k === 5 ? 900 : 130) },
  "45-day": { issued: "2026-12-16T00:00:00Z", data: days("2026-12-16", 45, time => time).flatMap(time => [{ time, metric: "ap", value: 8 }, { time, metric: "f107", value: 125 }]) },
  predicted: days("2026-12-01", 24, (_, k) => ({ "time-tag": `${2026 + Math.floor((11 + k) / 12)}-${String((11 + k) % 12 + 1).padStart(2, "0")}`, "predicted_f10.7": 120 - k })),
};

test("the solar feeds are read as published and refused when they are not", () => {
  const observed = parseObserved(feeds.Ap, feeds.Fobs);
  assert.equal(observed.start, "2026-10-01"); assert.equal(observed.f107.length, 60); assert.equal(observed.f107[5], null, "a flare is not a daily value");
  const forecast = parseForecast(feeds["45-day"]);
  assert.equal(forecast.start, "2026-12-16"); assert.equal(forecast.ap.length, 45);
  assert.deepEqual(parsePrediction(feeds.predicted).f107.slice(0, 3), [120, 119, 118]);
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
  assert.equal(calls, 4, "simultaneous requests share one download"); assert.deepEqual(first.warnings, []); assert.equal(first.forecast.f107[0], 125);
  clock += 3600_000; await get(); assert.equal(calls, 4);
  clock += 3 * 3600_000; broken = ["45-day"];
  const later = await get();
  assert.equal(later.forecast.f107[0], 125); assert.equal(later.warnings.length, 1); assert.match(later.warnings[0], /45-day.*copy in use is from 2026-12-16/);
  const before = calls; await get(); assert.equal(calls, before, "a failing source is not asked again at once");
  clock += 8 * 24 * 3600_000;
  assert.equal((await get()).forecast, null, "a week-old forecast is dropped");
});

test("zero propellant is distinct from an unspecified fuel load", () => {
  const craft = { ...plan.craft, fuelKg: 0 };
  const empty = evaluate(table, sun, solar, result.orbit, result.coefficient, craft, sun.today, true, null);
  assert.equal(empty.available, 0);
  assert.equal(verdict("Test craft", true, craft, empty).check.good, false);
  assert.equal(evaluate(table, sun, solar, result.orbit, result.coefficient,
    { ...craft, fuelKg: craft.massKg }, sun.today, true, null).available, null);
});

test("satellite names are exported as text", () => {
  assert.ok(resultToCsv(result, "=1+2").startsWith("HELIOSAT drag forecast,'=1+2"));
});
