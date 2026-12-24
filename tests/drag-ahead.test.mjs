import test from "node:test";
import assert from "node:assert/strict";
import { apAround, apOf, dragByDays, dragByHours, dragByMonths, extraOf, flyerOf, kpOf, lossAt, lostBetween, realShare, typicalFlyer, withKp } from "../src/lib/drag-ahead.ts";
import { daysLead, leftOut, repeated, roughly, stormDrag, weeksLead, yearsLead } from "../src/lib/drag-ahead-words.ts";
import { figureOf } from "../src/lib/drag-tracks.ts";
import { DAY_MS } from "../src/lib/drag-forecast.ts";
import { dragPerCoefficient } from "../src/lib/drag-model.ts";
import { summarise } from "../src/lib/satellite-summary.ts";
import { history, near, NOW, plain, solar, sun, table, usual } from "./drag-helpers.mjs";

const all = text => plain(text).replaceAll("**", ""), today = sun.today, moment = NOW / DAY_MS;
const AIR = { f107: 120, f81: 120, ap: 5, doy: 80 }, flyer = typicalFlyer(500, 0.024);
/** A Sun that never changes, but for the Ap of some days. */
const still = (ap = {}) => ({ ...sun, lastObserved: today - 1, air: day => ({ ...AIR, ap: ap[day - today] ?? 5 }) }), model = (ap = {}) => ({ table, file: solar, sun: still(ap) });
/** NOAA's three-hour index from the start of a day, counted from today. */
const blocks = (from, kps) => kps.map((kp, k) => ({ ms: (today + from) * DAY_MS + k * 3 * 3_600_000, kp, kind: (today + from) * DAY_MS + k * 3 * 3_600_000 <= NOW ? "observed" : "predicted" }));
const quiet = blocks(-4, Array(56).fill(1));
const during = (kp, from, count) => quiet.map((point, k) => k >= from && k < from + count ? { ...point, kp } : point);

/* ---------- Satellites ---------- */

test("only a satellite that drag touches and that stays up for now has a place in the charts", () => {
  const summary = { drag: { coefficient: 0.02 }, state: "holding", altitudeKm: 500, perigeeKm: 490, apogeeKm: 510, inclinationDeg: 97.4, nodeTimeH: 10.5 }, orbit = flyerOf(summary);
  assert.equal(orbit.coefficient, 0.02); near(orbit.eccentricity, 10 / 6871, 0.01); assert.equal(orbit.nodeTimeH, 10.5);
  assert.equal(flyerOf({ ...summary, drag: null }), null); assert.equal(flyerOf({ ...summary, state: "reentering" }), null); assert.equal(flyerOf({ ...summary, state: "gone" }), null);
  // Summaries kept in the browser from before do not say at what time it crosses the equator.
  assert.equal(flyerOf({ ...summary, nodeTimeH: undefined }).nodeTimeH, null);
  const real = summarise({ history: history(0.021), table, solar, usual, row: null, live: null, now: NOW, partial: false }); near(real.nodeTimeH, 10.5, 0.01); near(flyerOf(real).coefficient, 0.021, 0.05);
});

/* ---------- Storms ---------- */

test("Kp and Ap are two ways to write the same thing", () => {
  assert.deepEqual([0, 1, 4.67, 5, 7, 9].map(apOf), [0, 4, 39, 48, 132, 400]); assert.deepEqual([4, 48, 50, 400].map(kpOf), [1, 5, 5, 9]);
  for (let thirds = 1; thirds <= 27; thirds++) assert.equal(kpOf(apOf(thirds / 3)), thirds / 3);
  // In the strongest storms satellites lose less than the model says.
  assert.deepEqual([5, 100, 150, 200, 400].map(realShare), [1, 1, 0.8, 0.6, 0.6]);
});

test("the three-hour index is newer than the long forecast, and takes its place on the days it covers in full", () => {
  const ap = withKp(still({ 0: 12, 1: 12, 2: 12 }), [...blocks(-2, Array(8).fill(9)), ...blocks(0, Array(8).fill(5)), ...blocks(1, Array(5).fill(5))]).air;
  assert.equal(ap(today - 2).ap, 5, "what has been measured stays"); assert.equal(ap(today).ap, 48); assert.equal(ap(today + 1).ap, 12, "a day with holes"); assert.equal(ap(today + 2).ap, 12); assert.equal(ap(today).f107, 120);
  const at = apAround(still({ 1: 20 }), blocks(0, [5, 1])); assert.deepEqual([at(today + 0.01), at(today + 0.13), at(today + 0.3), at(today + 1.5)], [48, 4, 5, 20]);
});

test("a storm raises drag within hours, and the air takes a day to settle", () => {
  // Kp 6 for a whole day, two days ago.
  const series = dragByHours(model(), flyer, during(6, 16, 8), today - 4, today + 2), at = day => lossAt(series, today + day), before = at(-2.5);
  assert.ok(extraOf(before) === 0 && extraOf(at(-1.75)) > 0.05); assert.ok(extraOf(at(-1)) > extraOf(at(-1.75)) && extraOf(at(-1)) > 0.3, "the whole day counts at its end");
  assert.ok(extraOf(at(-0.5)) < extraOf(at(-1)) && extraOf(at(-0.5)) > 0.1); assert.equal(extraOf(at(0.01)), 0);
  assert.ok(series.every(point => Math.abs(point.calm / before.calm - 1) < 0.08), "what there would be without storms hardly changes");
  // Drag is the one of the model, and grows with the coefficient of the satellite.
  near(before.loss, 0.024 * dragPerCoefficient(table, flyer, { ...AIR, ap: 4 }).fall, 1e-9); near(lossAt(dragByHours(model(), { ...flyer, coefficient: 0.048 }, quiet, today, today + 1), today + 0.5).loss, 2 * before.loss, 1e-9);
});

test("the strongest storms are lowered, but never below a smaller one", () => {
  const extra = kp => extraOf(lossAt(dragByHours(model(), flyer, during(kp, 16, 8), today - 2, today), today - 1)), raw = ap => dragPerCoefficient(table, flyer, { ...AIR, ap }).fall;
  const extras = [5, 6, 7, 8, 9].map(extra); assert.ok(extras.every((value, k) => k === 0 || value > extras[k - 1]));
  const calm = raw(solar.storm.quiet_ap); near(extras[0], raw(48) / calm - 1, 0.001); near(extras[4], 0.6 * (raw(400) / calm - 1), 0.001);
});

test("day by day it follows the light of the Sun and the days of storm", () => {
  const { air } = still(), brighter = { ...model({ [-3]: 60 }), sun: { ...still({ [-3]: 60 }), air: day => ({ ...air(day), ap: day === today - 3 ? 60 : solar.storm.quiet_ap, f107: 120 + day - today }) } }, series = dragByDays(brighter, flyer, today - 10, today + 10);
  assert.equal(series.length, 20); assert.equal(series[0].day, today - 9.5); assert.ok(extraOf(series[7]) > 0.2 && series.every((point, k) => k === 7 || extraOf(point) === 0)); assert.ok(series.every((point, k) => k === 0 || point.calm > series[k - 1].calm));
});

test("over the years it follows the cycle, and the future is a range without the jumps of each month", () => {
  const { past, next } = dragByMonths({ table, sun, file: solar }, flyer, 11);
  assert.equal(past.length, 133); assert.equal(next.length, 133); assert.equal(past.at(-1).day, today); assert.equal(next[0].day, today);
  assert.ok(past.every(({ loss }) => loss.low === loss.high)); assert.ok(next.every(({ loss, f81 }) => loss.low <= loss.typical && loss.typical <= loss.high && f81.low <= f81.high)); assert.ok(next.slice(24).every(({ loss }) => loss.high > loss.low));
  // The maximum of 2024 took many times more than the minimum of 2019.
  const of = (steps, from, to) => steps.filter(({ day }) => day >= Date.parse(from) / DAY_MS && day < Date.parse(to) / DAY_MS).map(({ loss }) => loss.typical), top = Math.max(...of(past, "2024-01-01", "2025-06-01")), low = Math.min(...of(past, "2019-01-01", "2020-06-01"));
  assert.ok(top > 10 * low); const jumps = next.slice(1).map(({ loss }, k) => Math.abs(loss.typical / next[k].loss.typical - 1)); assert.ok(Math.max(...jumps) < 0.2, `a jump of ${Math.max(...jumps)}`);
});

test("reading a series between its points", () => {
  const series = [0, 1, 2].map(day => ({ day, loss: 10 + 10 * day, calm: 10 }));
  assert.deepEqual(lossAt(series, 0.5), { day: 0.5, loss: 15, calm: 10 }); assert.deepEqual(lossAt(series, 0), series[0]); assert.equal(lossAt(series, -0.1), null); assert.equal(lossAt(series, 2.1), null); assert.equal(lossAt([], 0), null);
  near(lostBetween(series, 0, 2), 40, 1e-9); assert.equal(extraOf({ loss: 12, calm: 10 }).toFixed(3), "0.200"); assert.equal(extraOf({ loss: 9, calm: 10 }), 0); assert.equal(extraOf({ loss: 0, calm: 0 }), 0);
});

/* ---------- Sentences ---------- */

const who = { name: "a typical satellite", altitude: "500 km", typical: true }, own = { name: "STARLINK-1008", altitude: "350 km", typical: false };
/** Extra drag every half a day, from today. */
const extras = list => list.map((extra, k) => ({ day: today + k / 2, loss: 20 * (1 + extra), calm: 20 }));

test("what storms add now, and until when", () => {
  assert.deepEqual([0.02, 0.31, 0.33, 1.02].map(roughly), ["0%", "30%", "35%", "100%"]);
  const say = (list, now = today) => all(stormDrag(extras(list), now, "500 km"));
  assert.equal(say([0, 0, 0.03]), "Storms are not adding drag to satellites in low orbit."); assert.equal(say([0, 0, 0.3, 0.1]), "Storms are not adding drag yet, but at 500 km they could raise it by about 30% tomorrow.");
  assert.equal(say([0.35, 0.3, 0.12, 0.05]), "At 500 km, satellites meet about 35% more drag than without storms. That should wear off by tomorrow."); assert.equal(say([0.35, 0.05]), "At 500 km, satellites meet about 35% more drag than without storms. That should wear off by today.");
  assert.equal(say([0.2, 0.3, 0.5, 0.4]), "At 500 km, satellites meet about 20% more drag than without storms, and it could be 50% tomorrow."); assert.equal(say([0.2, 0.2, 0.18]), "At 500 km, satellites meet about 20% more drag than without storms.");
  assert.equal(stormDrag(extras([0]), today + 3, "500 km"), null);
});

test("each range opens with why drag changes and with its figures", () => {
  const days = extras([0.2, 0.2, 0, 0, 0, 0, 0]);
  assert.match(all(daysLead(who, days, today)), /Right now drag takes 24 m a day from a typical satellite at 500 km, about 20% more than without storms\. In the next three days it will take about 63 m\.$/);
  assert.match(all(daysLead(own, extras([0, 0, 0, 0, 0, 0, 0]), today)), /takes 20 m a day from STARLINK-1008, with next to nothing due to storms\. .* about 60 m\.$/); assert.doesNotMatch(daysLead(own, [], today), /Right now/);
  const flat = Array.from({ length: 20 }, (_, k) => ({ day: today - 10 + k + 0.5, loss: k < 10 ? 20 : 15, calm: 15 })), flux = Array.from({ length: 20 }, (_, k) => ({ day: today - 10 + k, value: k < 10 ? 130 : 110 }));
  assert.match(all(weeksLead(own, flat, flux, today)), /NOAA expects it to average 110 in the next 10 days, against 130 in the 10 before\. In that time, drag should take about 150 m from STARLINK-1008, against 200 m\.$/); assert.match(all(weeksLead(own, flat, flux.slice(10), today)), /flux follows it\.$/);
  const step = (date, typical) => ({ day: Date.parse(date) / DAY_MS, loss: { low: typical, typical, high: typical } });
  assert.match(all(yearsLead(who, { past: [step("2019-07-10", 3), step("2024-10-10", 180), step("2026-12-10", 25)], next: [step("2026-12-10", 25), step("2030-06-10", 4), step("2036-06-10", 120)] })), /At 500 km, it would have taken 180 m a day from a typical satellite in Oct 2024, but only 3 m in Jul 2019\. It should be at its lowest again around 2030\./);
});

test("the satellites that a table leaves out come with their reason", () => {
  const out = (name, why) => ({ name, why });
  assert.equal(leftOut([out("GALILEO 25", "high")]), "GALILEO 25 is not here because it flies too high for drag to matter."); assert.equal(leftOut([]), "");
  assert.equal(leftOut([out("A", "gone"), out("B", "high"), out("C", "high"), out("D", "unread"), out("E", "reentering")]), "B and C are not here because they fly too high for drag to matter. A is not here because it is no longer in orbit. E is not here because it is about to re-enter the atmosphere. The past orbits of D could not be read.");
  assert.match(leftOut("ABCDEF".split("").map(name => out(name, "high"))), /^A, B, C and 3 more are not here because they fly/);
});

test("a forecast that is missing is never passed off as one", () => {
  for (const range of ["days", "weeks", "years"]) assert.equal(repeated(range, true, true), null); assert.equal(repeated("years", false, false), null);
  assert.match(repeated("weeks", false, true), /repeats the last 27 days/); assert.match(repeated("days", false, true), /after its first three days/); assert.match(repeated("days", false, false), /^NOAA’s readings are not available/);
});

/* ---------- The rows of the chart ---------- */

const hours = (from, values) => ({ start: (today + from) * DAY_MS, speed: values });
const feed = { version: 1, at: NOW, wind: hours(-5, [...Array(130).fill(400), null, null, 410]), expected: hours(-2, Array(144).fill(500)), reason: null, picture: null };
const input = (rest = {}) => ({ model: model({ 4: 48 }), flyer, who, feed, kp: during(6, 32, 4), now: moment, narrow: false, ...rest }), row = (figure, id) => figure.tracks.find(track => track.id === id);
/** Every value has a place inside its axis, and every row covers the same days. */
function sound(figure) {
  assert.ok(figure.from < figure.now && figure.now < figure.to); assert.ok(figure.dates.length >= 4 && figure.dates.every(({ at }) => at >= figure.from && at <= figure.to));
  for (const { id, range: [low, high], ticks, lines = [], bands = [], bars = [], read } of figure.tracks) {
    const fits = value => value >= low - 1e-9 && value <= high + 1e-9, inside = at => at >= figure.from - 1e-6 && at <= figure.to + 1e-6;
    assert.ok(ticks.every(fits), id); assert.ok(lines.every(line => line.points.every(([at, value]) => inside(at) && (value === null || fits(value)))), id); assert.ok(bands.every(band => band.points.every(([at, from, to]) => inside(at) && fits(from) && fits(to) && to >= from - 1e-9)), id);
    assert.ok(bars.every((bar, k) => fits(bar.value) && bar.to > bar.from && (k === 0 || bar.from >= bars[k - 1].to - 1e-6)), `${id} has bars one over another`);
    const now = read(figure.now); assert.ok(now && now.value && now.note, id); if (now.y != null) assert.ok(fits(now.y), id);
  }
}

test("over days, the wind, the magnetic field and drag share the same dates", () => {
  const figure = figureOf("days", input()), wind = row(figure, "wind"), kp = row(figure, "kp"), drag = row(figure, "drag");
  sound(figure); assert.deepEqual(figure.tracks.map(track => track.id), ["wind", "kp", "drag"]); assert.equal(figure.dates.length, 9); assert.deepEqual(figure.dates[0], { at: today - 3.5, text: "Sat", more: "12" }); assert.equal(plain(figure.title(moment)), "Wednesday 16 Dec, 12:00 UTC");
  // The forecast of the wind starts where the measurements end, and a gap stays as a gap.
  const seen = wind.lines[0].points, next = wind.lines[1].points; assert.ok(next[0][0] > seen.at(-1)[0]); assert.ok(seen.some(([, value]) => value === null)); assert.equal(wind.read(next[3][0]).value, "500"); assert.equal(wind.read(today + 4.9), null);
  assert.equal(wind.read(moment).value, "410", "the present is the latest measurement"); assert.equal(wind.read(moment - 1.2 / 24), null, "and a past hour without any says so");
  // Up to NOAA's last block there is a bar every three hours. After that, one for each day.
  assert.equal(kp.bars.length, 56 + 2); assert.equal(kp.bars.filter(bar => bar.ahead).length, 56 - 37 + 2); near(kp.bars.at(-2).value, 1.0, 0.4); near(kp.bars.at(-1).value, kpOf(48), 1e-9); assert.deepEqual(kp.read(moment - 0.1), { value: "Kp 6.0", unit: "", note: "Moderate storm" });
  // The reading of now goes by the storm that there is, and not by the one that this block should have.
  assert.deepEqual([0, 2, null].map(level => row(figureOf("days", input({ level, kp: during(6, 36, 1) })), "kp").read(moment).note), ["Close to a storm", "Moderate storm", "Moderate storm"]);
  const now = drag.read(moment); assert.equal(now.unit, "m a day"); assert.match(now.note, /^\d+% more due to storms$/); assert.equal(drag.lines.find(line => line.kind === "seen").points.at(-1)[0], moment); assert.equal(drag.lines.find(line => line.kind === "next").points[0][0], moment);
  assert.deepEqual(drag.read(today - 3), { ...drag.read(today - 3), note: "Storms add nothing" });
});

test("a feed that fails leaves its row out, and nothing else", () => {
  for (const missing of [null, undefined, { ...feed, wind: null, expected: null }]) { const figure = figureOf("days", input({ feed: missing })); sound(figure); assert.deepEqual(figure.tracks.map(track => track.id), ["kp", "drag"]); }
  const only = figureOf("days", input({ feed: { ...feed, wind: null } })); assert.deepEqual(only.tracks.map(track => track.id), ["wind", "kp", "drag"]); assert.equal(row(only, "wind").lines[0].points.length, 0);
  // Without the three-hour index, the daily one fills every day.
  const daily = figureOf("days", input({ kp: [] })); sound(daily); assert.equal(row(daily, "kp").bars.length, 9);
});

test("the block of today that has begun counts as measured, and an uneven end does not leave a hole", () => {
  // NOAA gives the first block of the fourth day too.
  const figure = figureOf("days", input({ kp: [...quiet, ...blocks(3, [2])] })), { bars } = row(figure, "kp"); sound(figure);
  assert.ok(bars.every((bar, k) => k === 0 || Math.abs(bar.from - bars[k - 1].to) < 1e-6)); assert.equal(bars.at(-1).to, figure.to);
});

test("over weeks and years", () => {
  const real = { model: { table, file: solar, sun }, flyer, who, feed, kp: [], now: moment, narrow: false }, weeks = figureOf("weeks", real), years = figureOf("years", real);
  sound(weeks); assert.deepEqual(weeks.tracks.map(track => track.id), ["flux", "ap", "drag"]); assert.equal(weeks.to - weeks.from, 105); assert.ok(weeks.dates.every(({ at }) => new Date(at * DAY_MS).getUTCDay() === 1), "dates fall on Mondays"); assert.equal(row(weeks, "ap").bars.length, 105);
  assert.match(row(weeks, "flux").read(moment).note, /Sun$/); assert.equal(plain(weeks.title(moment)), "16 Dec 2026");
  sound(years); assert.deepEqual(years.tracks.map(track => track.id), ["flux", "drag"]); assert.equal(row(years, "drag").read(years.now).note, "At 500 km"); assert.match(row(years, "drag").read(years.to - 400).note, /^Between .+ and .+$/); assert.equal(plain(years.title(moment)), "Dec 2026");
  assert.ok(figureOf("years", { ...real, narrow: true }).dates.length < years.dates.length);
  // A satellite that hardly loses anything is read in centimetres, and one about to fall in kilometres.
  assert.equal(row(figureOf("weeks", { ...real, flyer: typicalFlyer(800, 0.005) }), "drag").read(moment).unit, "cm a day"); assert.equal(row(figureOf("weeks", { ...real, flyer: typicalFlyer(220, 0.024) }), "drag").read(moment).unit, "km a day");
});
