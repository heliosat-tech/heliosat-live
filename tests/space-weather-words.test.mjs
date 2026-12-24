import test from "node:test";
import assert from "node:assert/strict";
import { bulletinKind, bulletinTiming, dayName, isAhead, latestBulletins, latestKpOf, levelOf, nextHour, pastReadings, sentence, situation, span, stepOf, stormName, sunLead, windRows } from "../src/lib/space-weather-words.ts";
import { isForecastReady, isNewStorm, waitLabel } from "../src/lib/use-storm-notifications.ts";
import { humanizeNoaaAlert } from "../src/services/noaaAlertFormatService.ts";
import { parseKpForecast } from "../src/services/noaaStormScalesService.ts";

const HOUR = 3_600_000, NOW = Date.parse("2026-12-16T12:00:00Z"), iso = ms => new Date(ms).toISOString(), plain = text => text.replaceAll("**", "").replaceAll("\u00a0", " ");
const observed = (level, latestKp = null) => ({ g: { level }, latestKp });
const bar = (hoursAgo, kp, kind = "observed") => ({ ms: NOW - hoursAgo * HOUR, kp, kind });

test("Kp comes in thirds, and NOAA's levels follow the rounded value", () => {
  assert.deepEqual([0, 4, 4.33, 4.67, 5, 5.33, 5.67, 7.67, 8.67, 9].map(levelOf), [0, 0, 0, 1, 1, 1, 2, 4, 4, 5]);
  assert.equal(stormName(0), "no storm"); assert.equal(stormName(3), "strong storm"); assert.equal(sentence(stormName(1)), "Minor storm");
});

test("the present Kp is that of the newest bar that has begun", () => {
  assert.equal(latestKpOf(observed(0, 2), [bar(6, 3), bar(3, 4.33, "estimated"), bar(-1, 8, "predicted"), bar(-2, 7)], NOW), 4.33);
  assert.equal(latestKpOf(observed(0, 2), [], NOW), 2); assert.equal(latestKpOf(null, [], NOW), null);
  // NOAA calls "estimated" the hours of today that are still to come.
  assert.equal(isAhead(bar(1, 4, "estimated"), NOW), false); assert.equal(isAhead(bar(-1, 4.67, "estimated"), NOW), true); assert.equal(isAhead(bar(1, 4, "predicted"), NOW), true); assert.equal(isAhead(bar(1, 4), NOW), false);
});

test("the page says whether there is a storm, and what it means", () => {
  const say = (level, kp) => { const { title, text } = situation(observed(level), kp, NOW); return `${title}. ${plain(text)}`; };
  assert.equal(say(0, [bar(2, 2.33)]), "No geomagnetic storm right now. The Kp index, which measures it from 0 to 9, is at 2.3. Storms begin at about 5. No storm is adding drag to satellites in low orbit.");
  assert.match(say(3, [bar(2, 7)]), /^Strong geomagnetic storm right now\. The Kp index, which measures it from 0 to 9, is at 7\.0\. Drag rises clearly in low orbit\./);
  // After a storm the air is still settling, and an older one no longer counts.
  assert.match(say(0, [bar(20, 6.33), bar(2, 3)]), /In the last 24 hours it reached 6\.3, a moderate storm\. The upper air takes about a day to settle/);
  assert.doesNotMatch(say(0, [bar(40, 8), bar(2, 3)]), /reached/); assert.doesNotMatch(say(3, [bar(20, 5), bar(2, 7)]), /reached/);
  assert.match(say(0, []), /^No geomagnetic storm right now\. No storm is adding drag/); assert.equal(situation(null, [], NOW).level, null);
});

const live = (forecast, rest = {}) => ({ freshness: "fresh", latest: { transitMinutes: 41 }, geomagneticForecast: { coveragePct: 95, peak: { kp: 3.2, level: 0 }, severeEvent: null, ...forecast }, ...rest });
const storm = { firstArrivalUtc: iso(NOW + 35 * 60_000), etaMinutes: 35, peak: { level: 3, code: "G3", label: "Strong", kp: 7.2 } };

test("the next hour comes from the solar wind that has already been measured", () => {
  assert.equal(nextHour(live({})).tone, "calm"); assert.match(plain(nextHour(live({})).text), /about 41 min ahead right now\. What is coming could take Kp to about 3\.2 at most\.$/);
  const coming = nextHour(live({ severeEvent: storm }));
  assert.equal(coming.title, "Strong storm on its way"); assert.equal(coming.tone, "alarm"); assert.match(plain(coming.text), /^It should start in about 35 min and reach Kp 7\.2\./);
  // Half an answer is not a forecast.
  for (const poor of [live({ severeEvent: storm, coveragePct: 60 }), live({ severeEvent: storm }, { freshness: "degraded" })]) { assert.equal(isForecastReady(poor), false); assert.equal(nextHour(poor).tone, "paused"); }
  assert.deepEqual([0.4, 59, 60, 95].map(waitLabel), ["0 min", "59 min", "1 h", "1 h 35 min"]);
});

test("a storm is announced once, and again if it gets stronger", () => {
  const told = (level, minutesAgo, shift = 0) => JSON.stringify({ firstArrivalMs: Date.parse(storm.firstArrivalUtc) + shift * HOUR, peakLevel: level, notifiedAtMs: NOW - minutesAgo * 60_000 });
  assert.equal(isNewStorm(storm, null, NOW), true); assert.equal(isNewStorm(storm, "{", NOW), true); assert.equal(isNewStorm(storm, "{}", NOW), true);
  assert.equal(isNewStorm(storm, told(3, 10), NOW), false); assert.equal(isNewStorm(storm, told(4, 10), NOW), false); assert.equal(isNewStorm(storm, told(2, 10), NOW), true);
  assert.equal(isNewStorm(storm, told(3, 10, -5), NOW), true, "another storm"); assert.equal(isNewStorm(storm, told(3, 700), NOW), true, "a long time ago");
});

/* ---------- Solar wind ---------- */

test("the solar wind of the next hour takes the corrected values where there are any", () => {
  const point = (t, bz, speed) => ({ t, bz, speed }), rows = windRows({ series: { detected: [], forecast: [point(120_400, -2, 400), point(60_000, -1, 390)], ml: [point(119_900, -3, null), point(180_000, -4, 410)] } });
  assert.deepEqual(rows, [{ t: 60_000, bz: -1, speed: 390 }, { t: 120_000, bz: -3, speed: 400 }, { t: 180_000, bz: -4, speed: 410 }]);
});

test("short gaps in the past solar wind are bridged and long ones stay empty", () => {
  const points = [0, 1, 2, 4, 5, 20, 21].map(h => ({ t: NOW + h * HOUR, speed: h === 5 ? null : 400 + h })), rows = pastReadings(points, "speed", NOW);
  assert.deepEqual(rows.map(row => row.value), [400, 401, 402, 404, null, 420, 421]); assert.ok(rows[4].day > rows[3].day && rows[4].day < rows[5].day);
  assert.equal(pastReadings(points, "speed", NOW + 3 * HOUR)[0].value, 404); assert.ok(Math.abs(stepOf(rows.slice(0, 3)) - 1 / 24) < 1e-9); assert.equal(stepOf([]), 0); assert.deepEqual(pastReadings([], "speed", NOW), []);
});

/* ---------- NOAA's bulletins ---------- */

const bulletin = (lines, issued = "2026 Dec 16 0930 UTC", code = "WARK05") => ({ product_id: "K05W", issue_datetime: "2026-12-16 09:30:00", message: [`Space Weather Message Code: ${code}`, "Serial Number: 1", `Issue Time: ${issued}`, "", ...lines].join("\r\n") });
const warning = bulletin(["WARNING: Geomagnetic K-index of 5 expected", "Valid From: 2026 Dec 16 1500 UTC", "Valid To: 2026 Dec 16 2100 UTC", "NOAA Scale: G1 - Minor"]);

test("a bulletin says what it is, how sure it is and when it arrives", () => {
  const read = humanizeNoaaAlert(warning);
  assert.equal(read.title, "Geomagnetic storm"); assert.equal(read.kind, "Warning"); assert.equal(read.noaaScale, "G1 — Minor"); assert.match(read.relevance, /more drag/); assert.equal(read.issuedMs, Date.parse("2026-12-16T09:30:00Z"));
  assert.equal(bulletinTiming(read.timing, NOW), "Expected in 3 hours, on 16 Dec, 15:00 UTC"); assert.equal(bulletinTiming(read.timing, NOW + 4 * HOUR), "Under way, until 16 Dec, 21:00 UTC"); assert.equal(bulletinTiming(read.timing, NOW + 10 * HOUR), "Ended 1 hour ago");
  assert.equal(bulletinKind(read, NOW), "Likely"); assert.equal(bulletinKind(read, NOW + 10 * HOUR), "Over"); assert.equal(bulletinKind({ kind: "Cancellation", timing: read.timing }, NOW + 10 * HOUR), "Cancelled");
  assert.deepEqual(["Watch", "Alert", "Summary", "Something new"].map(kind => bulletinKind({ kind, timing: null }, NOW)), ["Possible", "Measured", "Over", "Notice"]);
  const began = humanizeNoaaAlert(bulletin(["ALERT: Geomagnetic K-index of 5", "Threshold Reached: 2026 Dec 16 1100 UTC"])).timing;
  assert.equal(bulletinTiming(began, NOW), "Began 1 hour ago"); assert.equal(bulletinTiming(began, NOW + 40 * HOUR), "Began on 16 Dec, 11:00 UTC"); assert.equal(bulletinTiming(null, NOW), null);
});

test("what NOAA repeats every day is shown once, the latest first", () => {
  const daily = day => bulletin(["CONTINUED ALERT: Electron 2MeV Integral Flux exceeded 1000pfu", "Begin Time: 2026 Dec 12 1400 UTC"], `2026 Dec ${day} 0500 UTC`, "ALTEF3");
  const list = latestBulletins([daily(14), warning, daily(16), daily(15)]);
  assert.deepEqual(list.map(item => [item.title, iso(item.issuedMs).slice(8, 10)]), [["Geomagnetic storm", "16"], ["Energetic electrons", "16"]]); assert.deepEqual(latestBulletins([]), []);
});

test("time reads naturally", () => {
  assert.deepEqual([20_000, 59 * 60_000, HOUR, 5 * HOUR, 47 * HOUR, 72 * HOUR].map(span), ["1 min", "59 min", "1 hour", "5 hours", "47 hours", "3 days"]);
  assert.deepEqual(["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-15", "soon"].map(day => dayName(day, NOW)), ["Today", "Tomorrow", "Friday", "Tuesday", "soon"]);
});

/* ---------- The Sun and the Kp forecast ---------- */

test("the coming weeks of the Sun are compared with the last four", () => {
  const say = (next, before) => plain(sunLead({ forecast: next === null ? null : { f107: Array(45).fill(next) }, observed: before === null ? null : { f107: [...Array(27).fill(before), null] } }));
  assert.match(say(150, 120), /NOAA expects a solar flux of about 150 in the next 45 days, more than the 120 of the last four weeks\./); assert.match(say(100, 120), /less than the 120/); assert.match(say(120, 118), /much like in the last four weeks/);
  assert.match(say(150, null), /about 150 in the next 45 days\. It ranges/); assert.match(say(null, 120), /not available right now\.$/);
});

test("the Kp forecast is read in the two shapes that NOAA has used", () => {
  const named = [{ time_tag: "2026-12-16 09:00:00", kp: 3.33, observed: "observed" }, { time_tag: "2026-12-16 06:00:00", kp: "2.67", observed: "observed" }, { time_tag: "2026-12-16 15:00:00", kp: 5, observed: "predicted" }, { time_tag: "x", kp: 5, observed: "predicted" }, { time_tag: "2026-12-16 18:00:00", kp: 12, observed: "predicted" }, null];
  const points = parseKpForecast(named);
  assert.deepEqual(points.map(point => [iso(point.ms).slice(11, 13), point.kp, point.kind]), [["06", 2.67, "observed"], ["09", 3.33, "observed"], ["15", 5, "predicted"]]);
  assert.deepEqual(parseKpForecast([["time_tag", "kp", "observed", "noaa_scale"], ["2026-12-16 06:00:00", "2.67", "observed", null]]), [points[0]]); assert.deepEqual(parseKpForecast({ error: "down" }), []); assert.deepEqual(parseKpForecast(null), []);
});
