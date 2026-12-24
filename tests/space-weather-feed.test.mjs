import test from "node:test";
import assert from "node:assert/strict";
import { hourly, parseExpectedWind, parseMeasuredWind, parseReason, readList } from "../src/lib/space-weather-feed.ts";
import { getSpaceWeather } from "../src/lib/space-weather-service.ts";
import { getSunPicture } from "../src/lib/sun-picture.ts";

const HOUR = 3_600_000, NOW = Date.parse("2026-12-16T12:00:00Z"), iso = ms => new Date(ms).toISOString();

/* ---------- What NOAA sends ---------- */

/** The record of the measured wind, with a reading every ten minutes that takes an hour to get here. */
const measured = (hours = 48, speedAt = () => 400) => [["time_tag", "speed", "density", "propagated_time_tag"],
  ...Array.from({ length: hours * 6 }, (_, k) => { const t = NOW - (hours - k / 6) * HOUR; return [iso(t - HOUR), speedAt(k / 6), 5, iso(t)]; })];
/** The model of the wind, from two days back to four ahead and with the latest first, as NOAA has it. */
const expected = (hours = 144) => Array.from({ length: hours * 4 }, (_, k) => ({ time_tag: iso(NOW - 48 * HOUR + k * HOUR / 4).slice(0, 19), v_r: 350 + Math.floor(k / 4), cloud: null })).reverse();
const THREE_DAYS = `:Product: 3-Day Forecast
A. NOAA Geomagnetic Activity Observation and Forecast

The greatest expected 3 hr Kp for Dec 16-Dec 18 2026 is 4.67 (NOAA Scale
G1).

Rationale: Isolated G1 (Minor) geomagnetic storms are expected to
persist through 16 Dec due to a coronal hole high speed stream.

B. NOAA Solar Radiation Activity Observation and Forecast

Rationale: No S1 (Minor) or greater solar radiation storms are expected.
`;

test("a list that arrives without its end keeps the rows that are whole", () => {
  const whole = JSON.stringify([["a", "b"], [1, 2], [3, 4]]), objects = JSON.stringify([{ a: 1 }, { a: 2 }]);
  assert.deepEqual(readList(whole), [["a", "b"], [1, 2], [3, 4]]);
  assert.deepEqual(readList(whole.slice(0, -4)), [["a", "b"], [1, 2]]); assert.deepEqual(readList(objects.slice(0, -3)), [{ a: 1 }]);
  for (const nonsense of ["", "<html>", "{\"error\""]) assert.throws(() => readList(nonsense));
});

test("readings turn into hourly means, and an hour without any stays empty", () => {
  const at = (hour, minute, speed) => ({ t: NOW + (hour + minute / 60) * HOUR, speed });
  assert.deepEqual(hourly([at(0, 5, 400), at(0, 40, 420), at(2, 0, 500), at(2, 30, null), at(3, 0, 9999), at(9, 0, 450)], NOW, NOW + 5 * HOUR), { start: NOW, speed: [410, null, 500] });
  assert.equal(hourly([at(0, 0, null)], NOW, NOW + HOUR), null);
});

test("the measured wind goes by the time when it reaches the Earth, and never beyond the present", () => {
  const wind = parseMeasuredWind(measured(48, hour => 400 + Math.floor(hour)), NOW);
  assert.equal(iso(wind.start), iso(NOW - 48 * HOUR)); assert.equal(wind.speed.length, 48); assert.deepEqual([wind.speed[0], wind.speed.at(-1)], [400, 447]);
  // What has been measured but has not arrived yet belongs to the forecast of the next hour.
  assert.equal(parseMeasuredWind(measured(48), NOW - 6 * HOUR).speed.length, 42);
  assert.throws(() => parseMeasuredWind(measured(5), NOW), /Incomplete/); assert.throws(() => parseMeasuredWind([["time_tag", "velocity"]], NOW), /Unexpected/); assert.throws(() => parseMeasuredWind({ error: "down" }, NOW), /Unexpected/);
});

test("the expected wind is put in order", () => {
  const wind = parseExpectedWind(expected());
  assert.equal(iso(wind.start), iso(NOW - 48 * HOUR)); assert.equal(wind.speed.length, 144); assert.deepEqual([wind.speed[0], wind.speed.at(-1)], [350, 493]);
  assert.throws(() => parseExpectedWind([]), /Incomplete/); assert.throws(() => parseExpectedWind([{ time_tag: "x", v_r: "fast" }, null]), /Incomplete/); assert.throws(() => parseExpectedWind("down"), /Unexpected/);
});

test("the reason of the forecast is the one about magnetic storms", () => {
  assert.equal(parseReason(THREE_DAYS), "Isolated G1 (Minor) geomagnetic storms are expected to persist through 16 Dec due to a coronal hole high speed stream.");
  assert.throws(() => parseReason("Service unavailable"), /Unexpected/); assert.throws(() => parseReason(THREE_DAYS.replace(/A\. NOAA Geomagnetic/, "A. Other")), /Unexpected/);
});

/* ---------- The picture of the Sun ---------- */

const image = (rest = {}, status = 200) => new Response("picture", { status, headers: { "content-type": "image/jpeg", "content-length": "700", "last-modified": new Date(NOW - 10 * 60_000).toUTCString(), ...rest } });
test("the picture of the Sun comes from NASA and, when it fails or is old, from NOAA", async () => {
  const ask = (nasa, noaa = () => image({ "content-type": "image/png" })) => { const asked = []; return getSunPicture({ now: NOW, fetcher: async url => { asked.push(new URL(url).host); return /nasa/.test(url) ? nasa() : noaa(); } }).then(picture => ({ by: picture?.by ?? null, at: picture?.at, asked: asked.length })); };
  assert.deepEqual(await ask(() => image()), { by: "SDO", at: NOW - 10 * 60_000, asked: 1 });
  for (const wrong of [() => image({}, 500), () => { throw new Error("timeout"); }, () => image({ "last-modified": new Date(NOW - 30 * HOUR).toUTCString() }), () => image({ "content-type": "text/html" }), () => image({ "content-length": "9000000" }), () => new Response("no date", { headers: { "content-type": "image/jpeg" } })]) assert.deepEqual(await ask(wrong), { by: "GOES", at: NOW - 10 * 60_000, asked: 2 });
  assert.equal((await ask(() => image({}, 500), () => image({}, 404))).by, null);
});

/* ---------- All together ---------- */

async function gather(answers) {
  const real = globalThis.fetch;
  globalThis.fetch = async url => { const answer = answers[Object.keys(answers).find(part => String(url).includes(part))]; if (!answer) throw new Error("no answer"); return typeof answer === "string" ? new Response(answer) : answer; };
  try { return await getSpaceWeather(NOW); } finally { globalThis.fetch = real; }
}
const ALL = () => ({ "propagated-solar-wind": JSON.stringify(measured()), enlil: JSON.stringify(expected()), "3-day-forecast": THREE_DAYS, "sdo.gsfc.nasa.gov": image() });

test("the feeds arrive together, and one that fails does not hide the others", async () => {
  const feed = await gather(ALL());
  assert.equal(feed.version, 1); assert.equal(feed.at, NOW); assert.equal(feed.wind.speed.length, 48); assert.equal(feed.expected.speed.length, 144); assert.match(feed.reason, /coronal hole/); assert.deepEqual(feed.picture, { at: NOW - 10 * 60_000, by: "SDO" });
  assert.ok(JSON.stringify(feed).length < 3000, "a few kilobytes");
  for (const [source, part] of [["propagated-solar-wind", "wind"], ["enlil", "expected"], ["3-day-forecast", "reason"], ["sdo.gsfc.nasa.gov", "picture"]]) {
    const poor = await gather({ ...ALL(), [source]: new Response("down", { status: 503 }) });
    assert.equal(poor[part], null, source); assert.equal(Object.values(poor).filter(value => value === null).length, 1);
  }
  assert.deepEqual(await gather({}), { version: 1, at: NOW, wind: null, expected: null, reason: null, picture: null });
});
