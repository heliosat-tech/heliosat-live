import test from "node:test";
import assert from "node:assert/strict";
import {
  DAY_MS, buildHistory, eventConfidence, catalogNumber, classifyLogged, coverage, crossMatch, detectEvents,
  isManoeuvre, isSureManoeuvre, loggedManoeuvres, matchLogged, meanOrbit, officialSets, parseTle, withoutThrust,
} from "../src/lib/orbit-history.ts";
import { createHistoryService, HistoryError, parseHistoryId } from "../src/lib/orbit-history-service.ts";
import { history, tle as invented } from "./drag-helpers.mjs";

const ISS1 = "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927";
const ISS2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537";

// Fixed-column TLE writer with valid checksums, for synthetic histories.
const pad = (value, width) => String(value).padStart(width, " ");
const withChecksum = line => {
  let sum = 0;
  for (const character of line) sum += character >= "0" && character <= "9" ? Number(character) : character === "-" ? 1 : 0;
  return line + (sum % 10);
};
function tle({ norad = 99001, cls = "U", time, n, e = 0.0005, i = 53, raan = 10, argp = 90, m = 0 }) {
  const year = new Date(time).getUTCFullYear(), dayOfYear = (time - Date.UTC(year, 0, 1)) / DAY_MS + 1;
  const line1 = `1 ${pad(norad, 5)}${cls} 19074A   ${String(year % 100).padStart(2, "0")}${dayOfYear.toFixed(8).padStart(12, "0")}  .00001000  00000-0  10000-3 0  999`;
  const line2 = `2 ${pad(norad, 5)} ${i.toFixed(4).padStart(8)} ${raan.toFixed(4).padStart(8)} ${e.toFixed(7).slice(2)} ${argp.toFixed(4).padStart(8)} ${m.toFixed(4).padStart(8)} ${n.toFixed(8).padStart(11)}    1`;
  assert.equal(line1.length, 68); assert.equal(line2.length, 68);
  return { epoch: new Date(time).toISOString(), data_source: "spacetrack", tle_line1: withChecksum(line1), tle_line2: withChecksum(line2) };
}
const meanMotion = a => Math.sqrt(398600.8 / a ** 3) * 86400 / (2 * Math.PI);
function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 - .5; }; }

/** 120 days, two sets a day, steady decay plus: raise on day 40, spike on day 60,
 * lowering on day 70, no sets on days 90–100, plane change on day 105. */
function syntheticRows() {
  const start = Date.UTC(2024, 0, 1), noise = random(7), rows = [];
  for (let k = 0; k < 240; k++) {
    const day = k / 2;
    if (day >= 90 && day < 100) continue;
    let a = 6928 - .05 * day + .005 * noise();
    if (day >= 40) a += .4;
    if (day >= 70) a -= .3;
    if (k === 120) a += 2;
    const i = 53 + (day >= 105 ? .02 : 0) + .0003 * noise();
    rows.push(tle({ time: start + day * DAY_MS + 3_600_000, n: meanMotion(a), i }));
  }
  return { start, rows };
}

test("parses standard, archive-variant and Alpha-5 element sets", () => {
  const iss = parseTle(ISS1, ISS2);
  assert.ok(iss);
  assert.equal(iss.norad, 25544); assert.equal(iss.classification, "U"); assert.equal(iss.standard, true);
  assert.equal(new Date(iss.t).toISOString().slice(0, 19), "2008-09-20T12:25:40");
  assert.ok(Math.abs(iss.bstar + 0.11606e-4) < 1e-12); assert.ok(Math.abs(iss.n - 15.72125391) < 1e-9);
  const archive = parseTle(`${ISS1.slice(0, 33)}+.00001421 +00000-0 +16720-2 0  292\\`, ISS2);
  assert.ok(archive); assert.equal(archive.standard, false);
  assert.ok(Math.abs(archive.bstar - 0.1672e-2) < 1e-12); assert.ok(Math.abs(archive.ndot - 0.00001421) < 1e-12);
  assert.equal(catalogNumber("A0690"), 100690); assert.equal(catalogNumber("Z9999"), 339999); assert.equal(catalogNumber("I0001"), null);
  const alpha = parseTle(ISS1.replace("25544", "A0690"), ISS2.replace("25544", "A0690"));
  assert.equal(alpha?.norad, 100690);
  assert.equal(parseTle(ISS1, ISS2.replace("25544", "25545")), null, "both lines must name the same object");
  assert.equal(parseTle(ISS1.slice(0, 60), ISS2), null);
});

test("mean orbit follows SGP4 initialisation", () => {
  const { alt, hp, ha } = meanOrbit(15.72125391, 0.0006703, 51.6416);
  assert.ok(alt > 340 && alt < 360, `ISS 2008 mean altitude ${alt}`);
  assert.ok(hp < alt && alt < ha);
});

test("keeps one official set per epoch and separates supplemental fits", () => {
  const time = Date.UTC(2024, 0, 1, 6);
  const official = tle({ time, n: 15.05 });
  const rows = [
    { ...official, data_source: "celestrak" }, official, tle({ time: time + DAY_MS, n: 15.06 }),
    tle({ time: time + 2 * DAY_MS, n: 15.06, cls: "C" }), tle({ time, n: 15.05, norad: 99002 }), { tle_line1: "junk", tle_line2: "junk" },
  ];
  const { sets, counts } = officialSets(rows, 99001);
  assert.equal(sets.length, 2);
  assert.equal(sets[0].source, "spacetrack");
  assert.deepEqual({ ...counts }, { rows: 6, official: 2, supplemental: 1, rejected: 1, nonstandard: 0, other_object: 1 });
  const days = coverage([time, time + 3600_000, time + 2 * DAY_MS], time, time + 3 * DAY_MS);
  assert.deepEqual(days, { days: 2, span: 4, fraction: .5 });
});

test("finds steps, spikes, gaps and plane changes in a synthetic history", () => {
  const { start, rows } = syntheticRows();
  const { sets } = officialSets(rows, 99001);
  const { events } = detectEvents(sets);
  const near = (kind, day, tolerance = 1.5) => events.filter(e => e.kind === kind && Math.abs((e.start + e.end) / 2 - (start + day * DAY_MS)) < tolerance * DAY_MS);
  assert.equal(near("raise", 40).length, 1, "raise on day 40");
  assert.ok(Math.abs(near("raise", 40)[0].da - .4) < .05);
  assert.equal(near("lower", 70).length, 1, "lowering on day 70");
  assert.equal(near("outlier", 60, .6).length, 1, "spike on day 60");
  assert.equal(events.filter(e => e.kind === "gap" && e.start < start + 90 * DAY_MS && e.end > start + 99 * DAY_MS).length, 1);
  assert.equal(near("plane", 105).length, 1, "plane change on day 105");
  const spurious = events.filter(e => ["raise", "lower", "pair", "plane", "raising", "descent"].includes(e.kind) && !near(e.kind, 40).includes(e) && !near(e.kind, 70).includes(e) && !near(e.kind, 105).includes(e));
  assert.deepEqual(spurious, [], "no other manoeuvres in a quiet decay");
});

test("out-and-back steps pair up", () => {
  const start = Date.UTC(2024, 0, 1), noise = random(3), rows = [];
  for (let k = 0; k < 160; k++) {
    const day = k / 2;
    const a = 6928 - .03 * day + .004 * noise() + (day >= 30 && day < 32 ? .5 : 0);
    rows.push(tle({ time: start + day * DAY_MS, n: meanMotion(a) }));
  }
  const { events } = detectEvents(officialSets(rows, 99001).sets);
  const pairs = events.filter(e => e.kind === "pair");
  assert.equal(pairs.length, 1);
  assert.ok(pairs[0].da > .4 && pairs[0].back < -.4);
});

/** Twice a day for `days`, with the mean motion and the inclination that `at` gives for each day. */
const series = (days, at, seed = 5) => {
  const noise = random(seed), rows = [];
  for (let k = 0; k < days * 2; k++) { const { a, i = 53 } = at(k / 2); rows.push(tle({ time: Date.UTC(2024, 0, 1) + k / 2 * DAY_MS, n: meanMotion(a + .004 * noise()), i: i + .0003 * noise() })); }
  return detectEvents(officialSets(rows, 99001).sets).events.filter(isManoeuvre);
};

test("steps that drag could explain are kept, but not told", () => {
  // It loses 200 m a day, and on one day another 500 m, as when a storm swells the air.
  const only = events => { assert.equal(events.length, 1); return events[0]; }, step = (perDay, da) => only(series(60, day => ({ a: 6928 - perDay * day + (day >= 30 ? da : 0) })));
  assert.equal(step(.2, -.5).unsure, true); assert.equal(isSureManoeuvre(step(.2, -.5)), false);
  // The same step where drag is weak can only be an engine, and so is a clear one upwards.
  assert.equal(isSureManoeuvre(step(.01, -.5)), true); assert.equal(isSureManoeuvre(step(.1, .6)), true);
  // One odd public orbit is no out-and-back, unless it stands well out of the noise.
  assert.equal(only(series(60, day => ({ a: 6928 - .03 * day + (day === 30 ? .06 : 0) }))).unsure, true);
});

test("a satellite without an engine gets no manoeuvres on its way down", () => {
  const { sets } = history(0.02, () => 0, { from: 420, until: 200 }), rows = sets.t.map((time, k) => { const { line1, line2 } = invented({ time, revs: sets.n[k], i: 53 }); return { data_source: "spacetrack", tle_line1: line1, tle_line2: line2 }; });
  const events = detectEvents(officialSets(rows, 99001).sets).events;
  assert.ok(rows.length > 100); assert.deepEqual(events.filter(isSureManoeuvre), []);
});

test("a large tilt that is undone within days is another satellite in the record", () => {
  const tilts = (di, back) => series(80, day => ({ a: 6928 - .03 * day, i: 53 + (day >= 30 && day < back ? di : 0) })).filter(event => event.kind === "plane");
  const mixed = tilts(.14, 36);
  assert.equal(mixed.length, 2); assert.ok(mixed.every(event => event.unsure && !isSureManoeuvre(event)));
  // A small one, or one that stays, is a manoeuvre.
  assert.ok(tilts(.05, 36).every(isSureManoeuvre)); assert.deepEqual(tilts(.14, 999).map(isSureManoeuvre), [true]);
});

test("a tilt has to stay, and steps against each other are only what is left of them", () => {
  const tilts = tilt => series(80, day => ({ a: 6928 - .03 * day, i: 53 + tilt(day) })).filter(event => event.kind === "plane");
  // One or two wrong orbits are not an engine, neither in the middle of the record nor at its end.
  for (const wrong of [[30], [30, 31], [79]]) assert.ok(tilts(day => wrong.includes(Math.floor(day)) ? .012 : 0).every(event => !isSureManoeuvre(event)), `${wrong}`);
  // After a real one the catalogue goes back to the old orbit for a day.
  const [real, ...others] = tilts(day => day < 30 || (day >= 31 && day < 32) ? 0 : .04).filter(isSureManoeuvre);
  assert.equal(others.length, 0); assert.ok(Math.abs(real.di - .04) < .002, `${real.di}`); assert.ok(real.start >= Date.UTC(2024, 0, 1) && real.end - real.start < 5 * DAY_MS);
  // Two burns in the same direction are still two.
  assert.equal(tilts(day => day < 30 ? 0 : day < 32 ? .02 : .04).filter(isSureManoeuvre).length, 2);
});

test("sudden drops below 300 km are drag, not manoeuvres", () => {
  const start = Date.UTC(2024, 0, 1), noise = random(11), rows = [];
  for (let k = 0; k < 120; k++) {
    const day = k / 2;
    const a = 6378.135 + 290 - .2 * day + .004 * noise() - (day >= 40 ? 1.5 : 0);
    rows.push(tle({ time: start + day * DAY_MS, n: meanMotion(a) }));
  }
  const { events } = detectEvents(officialSets(rows, 99001).sets);
  assert.equal(events.filter(e => e.kind === "lower").length, 0);
  const decay = events.filter(e => e.kind === "decay" && e.note === "low altitude");
  assert.equal(decay.length, 1);
  assert.ok(decay[0].da < -1.3 && decay[0].rate < 0);
  assert.equal(eventConfidence(decay[0], { kinds: { lower: [{ min: 0, max: null, detections: 10, confirmed: 10 }] } }), null);
});

test("satellites without propulsion: drops are drag, other steps artefacts, servicing documented", () => {
  const d = days => Date.UTC(2000, 0, 1) + days * DAY_MS, dayNumber = days => Math.floor(d(days) / DAY_MS);
  const events = [
    { kind: "raise", start: d(5), end: d(5.5), alt: 600, da: .4, score: 30 }, { kind: "lower", start: d(20), end: d(21), alt: 600, da: -.2, score: 9 },
    { kind: "pair", start: d(30), end: d(31), alt: 600, da: .3, back: -.3, score: 7 }, { kind: "gap", start: d(40), end: d(50), alt: 600 },
    { kind: "raise", start: d(60), end: d(60.5), alt: 600, da: .5, score: 40 },
  ];
  assert.equal(withoutThrust(events, undefined), events);
  const read = withoutThrust(events, { from: null, external: [[dayNumber(59), dayNumber(61), "STS-82"]] });
  assert.deepEqual(read.map(e => [e.kind, e.was ?? null, e.note ?? null]), [
    ["outlier", "raise", "no propulsion"], ["decay", "lower", "no propulsion"], ["outlier", "pair", "no propulsion"], ["gap", null, null], ["raise", null, "external: STS-82"],
  ]);
  assert.ok(Math.abs(read[1].rate + .2) < 1e-9, "a one-day drop of 200 m is -0.2 km/day");
  assert.equal(eventConfidence(read[0], { kinds: { outlier: [{ min: 0, max: null, detections: 9, confirmed: 9 }] } }), null);
  const later = withoutThrust(events, { from: dayNumber(25) });
  assert.deepEqual(later.map(e => e.kind), ["raise", "lower", "outlier", "gap", "outlier"], "thrust allowed before the passivation day");
});

test("history payload keeps the last set of each day and every event", () => {
  const { rows } = syntheticRows();
  const payload = buildHistory(99001, rows, "2026-12-17T00:00:00Z", "https://example.invalid");
  assert.equal(payload.version, 1);
  assert.equal(payload.counts.official, rows.length);
  assert.equal(payload.sets.t.length, new Set(rows.map(row => row.epoch.slice(0, 10))).size);
  for (const key of ["n", "e", "i", "raan", "argp", "m", "bstar", "ndot", "nddot", "alt", "hp", "ha"]) assert.equal(payload.sets[key].length, payload.sets.t.length, key);
  assert.ok(payload.events.some(e => e.kind === "raise"));
  assert.ok(payload.cadence_hours > 11 && payload.cadence_hours < 13);
  assert.ok(payload.noise.a_km > 0);
});

test("logged burns are classified by delta-v and matched by geometry", () => {
  assert.equal(classifyLogged({ radial: 0, along: .01, cross: .002 }), "raise");
  assert.equal(classifyLogged({ radial: 0, along: -.01, cross: 0 }), "lower");
  assert.equal(classifyLogged({ radial: .001, along: .002, cross: .05 }), "plane");
  assert.equal(classifyLogged({ radial: .02, along: .001, cross: 0 }), "radial");
  const d = days => Date.UTC(2024, 0, 1) + days * DAY_MS;
  const detected = [
    { kind: "raise", start: d(10), end: d(10.5), alt: 500 }, { kind: "plane", start: d(20), end: d(20.5), alt: 500 },
    { kind: "gap", start: d(30), end: d(36), alt: 500 }, { kind: "raise", start: d(50), end: d(50.5), alt: 500 },
    { kind: "lower", start: d(60), end: d(60.5), alt: 500 },
  ];
  const burn = (day, kind) => ({ start: d(day), end: d(day) + 600_000, burns: 1, duration_s: 60, dv: { radial: 0, along: 0, cross: 0 }, kind });
  const logged = [burn(10.2, "raise"), burn(20.1, "plane"), burn(40, "raise"), burn(60.2, "plane")];
  const strict = crossMatch(detected, logged);
  assert.deepEqual(strict.seen, [true, true, false, false]);
  assert.deepEqual(strict.confirmed, [true, true, null, false, false]);
  const loose = crossMatch(detected, logged, .5, 2, false);
  assert.deepEqual(loose.confirmed, [true, true, null, false, true], "any geometry: a manoeuvre happened");
  assert.deepEqual(matchLogged(detected, logged), { logged: 4, found: 2, detections: 4, confirmed: 2 });
  const late = crossMatch([{ kind: "raise", start: d(41.5), end: d(42.2), alt: 500 }], logged);
  assert.deepEqual(late.confirmed, [true], "GP fits may show a burn up to two days later");
});

test("context logs become UTC manoeuvres with burn times", () => {
  const context = { logs: { "36508": { file: "cs2man.txt", manoeuvres: [
    { s: 1271353586, e: 1271353646, b: 1, d: 60, r: 0, a: .0055, c: 0, k: "raise", t: [1271353620] },
    { s: 1272909266, e: 1272933266, b: 2, d: 420, r: 0, a: -.0397, c: 0, k: "lower" },
    { s: 1, e: 2, b: 0, d: 0, r: 0, a: 0, c: 0, k: "bogus" },
  ] } } };
  const logged = loggedManoeuvres(context, 36508);
  assert.equal(logged.length, 2);
  assert.equal(logged[0].start, 1271353586000);
  assert.deepEqual(logged[0].times, [1271353620000]);
  assert.equal(logged[1].times, undefined);
  assert.deepEqual(loggedManoeuvres(context, 1), []);
});

test("history ids are validated", () => {
  assert.equal(parseHistoryId("25544"), 25544);
  assert.equal(parseHistoryId("100690"), 100690);
  for (const value of [null, "", "0", "-1", "25544.0", "1e5", "1234567890", " 25544"]) assert.equal(parseHistoryId(value), null, String(value));
});

test("service caches, coalesces, serves stale copies and reports upstream failures", async () => {
  const { rows } = syntheticRows();
  let clock = Date.UTC(2026, 11, 17), calls = 0, mode = "ok";
  const fetcher = async url => {
    calls++;
    assert.equal(url, "https://satchecker.cps.iau.org/tools/get-tle-data/?id=99001&id_type=catalog");
    if (mode === "down") throw new TypeError("fetch failed");
    if (mode === "500") return new Response("oops", { status: 500 });
    if (mode === "html") return new Response("<html>", { status: 200 });
    return Response.json({ data: rows });
  };
  const get = createHistoryService({ fetcher, now: () => clock });
  const [first, second] = await Promise.all([get(99001), get(99001)]);
  assert.equal(calls, 1, "concurrent requests share one download");
  assert.equal(first, second); assert.equal(first.stale, undefined);
  await get(99001); assert.equal(calls, 1, "fresh copy served from memory");
  clock += 7 * 3600_000; mode = "down";
  const stale = await get(99001);
  assert.equal(stale.stale, true); assert.equal(calls, 2);
  await get(99001); assert.equal(calls, 2, "backs off after a failure");
  const failing = createHistoryService({ fetcher, now: () => clock });
  mode = "500";
  await assert.rejects(failing(99001), error => error instanceof HistoryError && error.status === 502);
  await assert.rejects(failing(99001), HistoryError); assert.equal(calls, 3, "a recent failure is not retried at once");
  clock += 20_000; mode = "html";
  await assert.rejects(failing(99001), /unexpected response/);
});

test("service: every wait ends, and a stuck download neither blocks its slot nor stays shared", async () => {
  const { rows } = syntheticRows();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let clock = Date.UTC(2026, 11, 17);
  const hung = new Set([99101, 99102, 99103, 99105]), calls = new Map(), kept = [];
  // A download that never settles, as when the runtime drops a cancelled request's timers.
  const fetcher = async url => {
    const id = Number(new URL(url).searchParams.get("id"));
    calls.set(id, (calls.get(id) ?? 0) + 1);
    return hung.has(id) ? new Promise(() => {}) : Response.json({ data: rows });
  };
  const get = createHistoryService({ fetcher, now: () => clock, deadlineMs: 100 });
  const keepAlive = work => { kept.push(work); };
  const timedOut = error => error instanceof HistoryError && error.status === 504;

  const stuck = [99101, 99102, 99103].map(id => get(id, { keepAlive }));
  await sleep(40);
  const queued = get(99104);
  await sleep(10);
  assert.equal(calls.get(99104), undefined, "a fourth download waits while three are in progress");
  for (const request of stuck) await assert.rejects(request, timedOut);
  assert.equal((await queued).id, 99104, "the slots of stuck downloads are released at the deadline");
  assert.equal(calls.get(99104), 1);
  assert.equal(kept.length, 3, "each new download is offered to keepAlive once");
  assert.deepEqual(await Promise.all(kept), [undefined, undefined, undefined], "kept work never rejects");

  const first = get(99105);
  clock += 1000;
  const second = get(99105);
  assert.equal(calls.get(99105), 2, "a shared download older than the deadline is not reused");
  await assert.rejects(first, timedOut); await assert.rejects(second, timedOut);

  const outside = await get(99106, { keepAlive: () => { throw new Error("called outside a request scope"); } });
  assert.equal(outside.id, 99106, "a failing keepAlive does not break the request");
});
