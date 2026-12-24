import test from "node:test";
import assert from "node:assert/strict";
import { closest, eventsAt, eventsOf, fluxIn, heightsIn, isInside, laneOf, LANES, lineIn, namedStorms, stormsOf, trackOf, withEnd, within } from "../src/lib/orbit-record.ts";
import { altitudeFromRevolutions } from "../src/lib/drag-model.ts";
import { dayOf, isoOf } from "../src/lib/drag-forecast.ts";
import { read, revolutions, sun } from "./drag-helpers.mjs";

const file = read("../public/research/drag/storms.json");
/** One orbit a day, with the altitude that a function gives. */
const daily = (days, km, first = 0) => ({ day: Array.from({ length: days }, (_, k) => first + k), km: Array.from({ length: days }, (_, k) => km(k)) });

/* ---------- The stretch on screen ---------- */

test("a stretch always stays inside the record and never gets shorter than ten days", () => {
  const whole = [100, 1100];
  assert.deepEqual(within([300, 400], whole), [300, 400]); assert.deepEqual(within([50, 150], whole), [100, 200], "moved, not cut"); assert.deepEqual(within([1050, 1150], whole), [1000, 1100]);
  assert.deepEqual(within([-500, 5000], whole), whole); assert.deepEqual(within([600, 602], whole), [596, 606], "widened around its middle"); assert.deepEqual(within([1099, 1100], whole), [1090, 1100]);
  assert.deepEqual(within([3, 4], [0, 6]), [0, 6], "a record of six days is shown whole");
});

test("moving one end leaves the other in its place", () => {
  const whole = [100, 1100];
  assert.deepEqual(withEnd([300, 400], 0, 350, whole), [350, 400]); assert.deepEqual(withEnd([300, 400], 0, 399, whole), [390, 400]); assert.deepEqual(withEnd([300, 400], 0, -5, whole), [100, 400]);
  assert.deepEqual(withEnd([300, 400], 1, 350, whole), [300, 350]); assert.deepEqual(withEnd([300, 400], 1, 200, whole), [300, 310]); assert.deepEqual(withEnd([300, 400], 1, 9999, whole), [300, 1100]);
});

/* ---------- The altitude ---------- */

test("the track has the same altitude as the rest of the page", () => {
  const track = trackOf({ sets: { t: [0, 86_400_000 * 1.5], n: [revolutions(500), revolutions(499)] } });
  assert.deepEqual(track.day, [0, 1.5]); assert.ok(Math.abs(track.km[0] - 500) < 1e-6 && track.km[1] === altitudeFromRevolutions(revolutions(499)));
});

test("a moment is read from the closest public orbit", () => {
  const day = [0, 1, 2, 10];
  assert.deepEqual([-5, 0.4, 0.6, 2, 5.9, 6.1, 99].map(moment => closest({ day }, moment)), [0, 0, 1, 2, 2, 3, 3]);
});

test("a line of many years keeps every peak with no more points than the screen shows", () => {
  const long = daily(10_000, k => 500 - k / 100 + (k === 4321 ? 7 : 0) - (k === 7654 ? 9 : 0)), line = lineIn(long, [0, 9999], 800), kept = line.filter(Boolean);
  assert.ok(kept.length <= 4 * 801, `${kept.length} points`); assert.ok(line.every(Boolean), "there are no gaps");
  assert.ok(kept.some(([day]) => day === 4321) && kept.some(([day]) => day === 7654), "the only high orbit and the only low one are there");
  assert.ok(kept.every(([day], k) => !k || day > kept[k - 1][0]), "in order and without repeating any");
  assert.deepEqual([kept[0][0], kept.at(-1)[0]], [0, 9999]);
});

test("a line reaches both sides of the screen and breaks where there are no public orbits", () => {
  const track = { day: [0, 1, 2, 3, 12, 13, 14, 15], km: [8, 7, 6, 5, 4, 3, 2, 1] };
  assert.deepEqual(lineIn(track, [1.5, 13.5], 1000), [[1, 7], [2, 6], [3, 5], null, [12, 4], [13, 3], [14, 2]]);
  // Orbits of the same column that are too far apart are not joined either.
  assert.equal(lineIn(track, [0, 15], 1).filter(point => point === null).length, 1);
});

test("the scale never makes noise look like a change", () => {
  const { low, high, began } = heightsIn(daily(400, k => 800 + 0.004 * (k % 2)), [0, 399]);
  assert.ok(Math.abs(high - low - 0.05) < 1e-9 && Math.abs((high + low) / 2 - 800.002) < 1e-9); assert.equal(began, null);
});

test("the scale leaves out the way to its orbit when nothing else would show next to it", () => {
  const raised = daily(1000, k => k < 20 ? 700 + 5 * k : 800 + 0.03 * (k % 30) / 30), all = heightsIn(raised, [0, 999]);
  assert.ok(all.low > 799.9 && all.high < 800.1); assert.deepEqual(all.began, { km: 700, until: 20 });
  assert.equal(heightsIn(raised, [100, 999]).began, null, "away from the launch there is nothing to leave out");
  assert.equal(heightsIn(raised, [0, 70]).low, 700, "and somebody who looks at the launch sees it");
  // One that keeps falling moves far more afterwards, so its scale has everything.
  assert.deepEqual(heightsIn(daily(1000, k => 500 - k / 10), [0, 999]), { low: 500 - 99.9, high: 500, began: null });
});

/* ---------- What it did ---------- */

const at = (kind, start, end = start, more = {}) => ({ kind, start: start * 86_400_000, end: end * 86_400_000, alt: 500, ...more });
test("odd single orbits and doubtful changes are not events", () => {
  const events = eventsOf({ events: [at("raise", 10.25, 10.75, { da: 0.02 }), at("lower", 11, 12, { da: -0.02, unsure: true }), at("outlier", 13), at("plane", 14.5, 15.5, { di: 0.01 }), at("gap", 20, 30)] });
  assert.deepEqual(events, [{ kind: "raise", start: 10, end: 10, da: 0.02, di: null, from: 10.25, to: 10.75 }, { kind: "plane", start: 14, end: 15, da: null, di: 0.01, from: 14.5, to: 15.5 }, { kind: "gap", start: 20, end: 30, da: null, di: null, from: 20, to: 30 }]);
  assert.ok(isInside(events[2], [25, 26]) && isInside(events[2], [30, 40]) && !isInside(events[2], [31, 40]));
});

test("every kind has one row at most, and a gap has none", () => {
  const kinds = LANES.flatMap(lane => lane.kinds);
  assert.equal(new Set(kinds).size, kinds.length); assert.equal(laneOf("raising").id, "raised"); assert.equal(laneOf("descent").id, "lowered"); assert.equal(laneOf("gap"), undefined);
});

test("the pointer finds the closest event and those of the same day", () => {
  const events = eventsOf({ events: [at("raise", 10), at("plane", 10.2), at("lower", 14), at("descent", 30, 60)] }), found = (day, reach) => eventsAt(events, day, reach).map(event => event.kind);
  assert.deepEqual(found(9, 2), ["raise", "plane"]); assert.deepEqual(found(13, 2), ["lower"]); assert.deepEqual(found(20, 2), []); assert.deepEqual(found(45, 2), ["descent"], "a long one is found anywhere on it");
});

/* ---------- The Sun ---------- */

test("the file of strong storms has the great ones and nothing below G3", () => {
  const days = new Map(file.days.map(([day, thirds]) => [isoOf(day), thirds]));
  assert.deepEqual(["1989-03-13", "2003-10-29", "2024-05-10", "2024-05-11"].map(day => days.get(day)), [27, 27, 26, 27]);
  assert.ok(file.days.every(([day, thirds], k) => thirds >= 20 && thirds <= 27 && (!k || day > file.days[k - 1][0]))); assert.ok(days.size > 700); assert.equal(days.has("2009-07-01"), false, "2009 was one of the quietest years");
});

test("days in a row are one storm, and the live service adds the latest ones", () => {
  const day = dayOf("2026-03-01"), storms = stormsOf({ days: [[day, 20], [day + 1, 27], [day + 2, 23], [day + 5, 24]] }, { days: [["2026-03-06", 26], ["2026-04-01", 21]] });
  assert.deepEqual(storms.map(({ start, end, level }) => [isoOf(start), isoOf(end), level]), [["2026-03-01", "2026-03-03", 5], ["2026-03-06", "2026-03-06", 4], ["2026-04-01", "2026-04-01", 3]]);
  assert.equal(storms[0].kp, 9); assert.deepEqual(stormsOf(null, null), []);
  const may = stormsOf(file).find(storm => isoOf(storm.start) === "2024-05-10"); assert.ok(may && may.level === 5 && may.end > may.start);
});

test("the strongest storms get their name, as many as fit", () => {
  const storm = (start, kp) => ({ start, end: start, kp, level: 3 }), some = [storm(0, 7), storm(5, 9), storm(100, 8), storm(200, 8), storm(205, 7)];
  assert.deepEqual(namedStorms(some, 20, 6).map(({ start }) => start), [5, 200, 100]); assert.deepEqual(namedStorms(some, 20, 1).map(({ start }) => start), [5]); assert.deepEqual(namedStorms([], 20, 6), []);
});

test("solar activity goes day by day up close and smoothed over many years", () => {
  const from = dayOf("2024-01-01"), near = fluxIn(sun, [from, from + 200], 500), far = fluxIn(sun, [from - 3000, from + 200], 500), step = ({ points }) => Math.max(...points.slice(1).map(([, value], k) => Math.abs(value - points[k][1])));
  assert.equal(near.daily, true); assert.equal(near.points.length, 201, "no more points than days"); assert.equal(far.daily, false); assert.equal(far.points.length, 501);
  assert.ok(step(far) < step(near) / 4, `${step(near)} and ${step(far)}`);
  assert.deepEqual([near.points[0][0], near.points.at(-1)[0]], [from, from + 200]); assert.equal(near.read(from + 10), sun.air(from + 11).f107, "the flux of that very day");
  assert.equal(fluxIn(sun, [sun.firstDay - 900, sun.firstDay - 800], 500).daily, false, "there are no daily values that far back");
});
