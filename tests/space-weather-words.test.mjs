import test from "node:test";
import assert from "node:assert/strict";
import { announcements, apWord, bulletinKind, bulletinName, bulletinTiming, dayName, gustAfter, isAhead, kpWord, kpWordNow, laterOn, latestBulletins, latestKpOf, levelOf, nextDays, nextHour, onDay, otherEffects, pastReadings, sentence, situation, span, stepOf, stormName, stormNow, sunWord, windNow, windRows, windWord } from "../src/lib/space-weather-words.ts";
import { isForecastReady, isNewStorm, waitLabel } from "../src/lib/use-storm-notifications.ts";
import { humanizeNoaaAlert } from "../src/services/noaaAlertFormatService.ts";
import { completeKp, parseKpForecast } from "../src/services/noaaStormScalesService.ts";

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

test("a storm goes on although NOAA's scale starts again from zero every three hours", () => {
  const now = (level, ...kp) => stormNow(observed(level), kp, NOW), expected = (hoursAgo, kp, reached) => ({ ...bar(hoursAgo, kp, "estimated"), reached });
  assert.equal(now(0, bar(4, 5.33), expected(1, 4.67, 3)), 1, "the block before was one and this one should be too"); assert.equal(now(0, bar(4, 3), expected(1, 4.67, 4.33)), 0, "it is only expected"); assert.equal(now(0, bar(4, 3), expected(1, 5.67, 4.67)), 1, "it has already reached the first level");
  assert.equal(now(0, bar(4, 7), expected(1, 5, 2)), 1, "it goes on, but weaker"); assert.equal(now(0, bar(4, 7), expected(1, 3, 2)), 0, "it is over"); assert.equal(now(2, bar(4, 3), expected(1, 3, 2)), 2, "what NOAA says counts"); assert.equal(now(1), 1);
  assert.equal(now(0, bar(7, 6), bar(4, 6)), 0, "there are no readings of these three hours");
  assert.match(situation(observed(0), [bar(4, 5.33), expected(1, 4.67, 3)], NOW).title, /^Minor geomagnetic storm/);
  assert.deepEqual([kpWordNow(4.67, 0), kpWordNow(4.67, 1), kpWordNow(4.67, null), kpWordNow(3, 0)], ["Close to a storm", "Minor storm", "Minor storm", "Unsettled"]);
});

test("the page says whether there is a storm, and what it means", () => {
  const say = (level, kp) => { const { title, text, effect } = situation(observed(level), kp, NOW); return `${title}. ${plain(`${text} ${effect}`.trim())}`; };
  assert.equal(say(0, [bar(2, 2.33)]), "No geomagnetic storm right now. The Kp index, which measures it from 0 to 9, is at 2.3. Storms begin at about 5. No storm is adding drag to satellites in low orbit.");
  assert.match(say(3, [bar(2, 7)]), /^Strong geomagnetic storm right now\. The Kp index, which measures it from 0 to 9, is at 7\.0\. Drag rises clearly in low orbit\./);
  // After a storm the air is still settling, and an older one no longer counts.
  assert.match(say(0, [bar(20, 6.33), bar(2, 3)]), /In the last 24 hours it reached 6\.3, a moderate storm\. The upper air takes about a day to settle/);
  assert.doesNotMatch(say(0, [bar(40, 8), bar(2, 3)]), /reached/); assert.doesNotMatch(say(3, [bar(20, 5), bar(2, 7)]), /reached/);
  assert.match(say(0, []), /^No geomagnetic storm right now\. No storm is adding drag/); assert.equal(situation(null, [], NOW).level, null);
  // What it does to satellites goes apart, for the page that has figures of its own.
  assert.doesNotMatch(situation(observed(3), [bar(2, 7)], NOW).text, /drag/i);
});

test("each reading comes with a word that says how high it is", () => {
  assert.deepEqual([300, 420, 560, 700].map(windWord), ["Slow", "Usual speed", "Fast", "Very fast"]); assert.deepEqual([4, 12, 21, 48].map(apWord), ["Quiet", "Unsettled", "Disturbed", "Stormy"]);
  assert.deepEqual([2, 3, 4.33, 4.67, 7].map(kpWord), ["Quiet", "Unsettled", "Disturbed", "Minor storm", "Strong storm"]); assert.deepEqual([70, 100, 130, 180, 230].map(sunWord), ["Very quiet Sun", "Quiet Sun", "Moderately active Sun", "Active Sun", "Very active Sun"]);
});

const live = (forecast, rest = {}) => ({ freshness: "fresh", latest: { transitMinutes: 41 }, geomagneticForecast: { coveragePct: 95, peak: { kp: 3.2, level: 0 }, severeEvent: null, ...forecast }, ...rest });
const storm = { firstArrivalUtc: iso(NOW + 35 * 60_000), etaMinutes: 35, peak: { level: 3, code: "G3", label: "Strong", kp: 7.2 } };

test("the next hour comes from the solar wind that has already been measured", () => {
  assert.equal(nextHour(live({})).tone, "calm"); assert.equal(plain(nextHour(live({})).brief), "The wind that is about to arrive could take Kp to about 3.2 at most."); assert.match(plain(nextHour(live({})).text), /about 41 min ahead right now\. What is coming could take Kp to about 3\.2 at most\.$/);
  const coming = nextHour(live({ severeEvent: storm }));
  assert.equal(coming.title, "Strong storm on its way"); assert.equal(coming.tone, "alarm"); assert.equal(plain(coming.brief), "It should start in about 35 min and reach Kp 7.2."); assert.ok(coming.text.startsWith(coming.brief));
  assert.equal(plain(nextHour(live({ severeEvent: { ...storm, etaMinutes: 0.4 } })).brief), "It is starting right now and should reach Kp 7.2.");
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

/* ---------- The next days ---------- */

const DAY = 24 * HOUR, days = (...levels) => levels.map((level, k) => ({ dateUtc: iso(NOW + k * DAY).slice(0, 10), g: { level }, sProbPct: 1 + k, rMinorProbPct: 5 }));
test("NOAA's three days fit in a sentence, with what causes the storms", () => {
  const say = (levels, reason = null) => plain(nextDays(days(...levels), reason, NOW).text);
  assert.equal(nextDays(days(0, 0, 0), null, NOW).when, "Until Friday"); assert.equal(nextDays(days(0), null, NOW).when, "Today"); assert.equal(nextDays([], null, NOW), null);
  assert.equal(say([0, 0, 0]), "NOAA expects no storm."); assert.equal(say([1, 0, 0]), "NOAA expects a minor storm today and none after it."); assert.equal(say([1, 1, 0]), "NOAA expects a minor storm today and tomorrow, and none after that.");
  assert.equal(say([1, 1, 1]), "NOAA expects a minor storm every day."); assert.equal(say([0, 3, 2]), "NOAA expects a strong storm tomorrow and a moderate one on Friday."); assert.equal(say([1, 0, 1]), "NOAA expects a minor storm today and a minor one on Friday.");
  assert.match(say([1, 0, 0], "Storms are expected due to the influence of a positive polarity coronal hole high speed stream."), / The cause is fast wind from a coronal hole, one of the dark areas of the Sun\.$/);
  assert.match(say([1, 0, 0], "Storms are likely with the arrival of a CME that left the Sun on 14 Dec."), / The cause is a cloud thrown out by an eruption of the Sun\.$/);
  assert.match(say([1, 0, 0], "Combined effects of a CME and a CH HSS."), / The causes are a cloud thrown out by an eruption of the Sun and fast wind from a coronal hole\.$/);
  // What NOAA rules out is not a cause.
  assert.doesNotMatch(say([1, 0, 0], "Minor storms are likely. No coronal mass ejections are expected."), /eruption/); assert.equal(say([0, 0, 0], "The coronal hole is no longer facing the Earth."), "NOAA expects no storm.");
});

test("further ahead, it looks for faster wind and then for disturbed days", () => {
  const start = NOW - 6 * HOUR, wind = values => ({ start, speed: values }), gust = wind([...Array(40).fill(330), 380, 430, 470, 520, ...Array(20).fill(560)]);
  assert.equal(gustAfter(gust, NOW), start + 42 * HOUR); assert.equal(gustAfter(wind(Array(60).fill(520)), NOW), null, "fast all the time is not a gust"); assert.equal(gustAfter(wind(Array(60).fill(null)), NOW), null);
  assert.equal(plain(laterOn(gust, null, NOW)), "Faster wind should arrive around Friday 18 and may disturb the field again. NOAA’s model can be a day early or late.");
  const today = Math.floor(NOW / DAY), sun = { official: true, today, lastForecast: today + 45, air: day => ({ ap: day === today + 9 ? 22 : 5 }) };
  assert.equal(plain(laterOn(null, sun, NOW + 3 * DAY)), "The next disturbed days that NOAA expects are around 25 December."); assert.match(laterOn(null, sun, NOW + 12 * DAY), /no disturbed days/);
  assert.equal(laterOn(null, { ...sun, official: false }, NOW), null, "without a forecast there is nothing to say"); assert.equal(laterOn(null, null, NOW), null);
  assert.deepEqual([0, 1, 2, 6, 7].map(away => onDay(NOW + away * DAY, NOW)), ["today", "tomorrow", "on Friday", "on Tuesday", "on 23 December"]);
});

test("particles and flares are apart from drag", () => {
  const seen = (s, r) => ({ s: { level: s }, r: { level: r } });
  assert.deepEqual(otherEffects(seen(0, 0), days(0, 0, 0)), { active: false, text: "None right now. NOAA gives a 3% chance of a radiation storm and 5% of a radio blackout each day." });
  assert.equal(otherEffects(null, []), null); const both = otherEffects(seen(2, 1), days(0)); assert.ok(both.active); assert.match(plain(both.text), /^Radiation storm S2 right now\..* Radio blackout R1 right now\./);
});

/* ---------- Solar wind ---------- */

test("the solar wind of the next hour takes the corrected values where there are any", () => {
  const point = (t, bz, speed) => ({ t, bz, speed }), rows = windRows({ series: { detected: [], forecast: [point(120_400, -2, 400), point(60_000, -1, 390)], ml: [point(119_900, -3, null), point(180_000, -4, 410)] } });
  assert.deepEqual(rows, [{ t: 60_000, bz: -1, speed: 390 }, { t: 120_000, bz: -3, speed: 400 }, { t: 180_000, bz: -4, speed: 410 }]);
});

test("the present wind is the mean of the last minutes that have reached the Earth", () => {
  const at = (minutesAgo, speed, bz = -2) => ({ t: NOW - minutesAgo * 60_000, speed, bz }), rows = [at(30, 900), at(8, 400), at(2, 420, -4), at(1, null, null), at(-5, 700, 5)];
  assert.deepEqual(windNow(rows, NOW), { bz: -3, speed: 410 }); assert.deepEqual(windNow([at(30, 900)], NOW), { bz: null, speed: null });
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

test("the bulletins about the same thing are one announcement, with where it stands", () => {
  const at = (hoursAgo, form = "") => { const [day, time] = iso(NOW - hoursAgo * HOUR).split("T"), [year, month, date] = day.split("-"); return `${year} ${["Jan", "Dec"][month === "12" ? 1 : 0]} ${date} ${time.slice(0, 5).replace(":", "")} UTC${form}`; };
  const alertOf = (kp, hoursAgo, scale) => bulletin([`ALERT: Geomagnetic K-index of ${kp}`, `Threshold Reached: ${at(hoursAgo)}`, ...(scale ? [`NOAA Scale: ${scale}`] : [])], at(hoursAgo), `ALTK0${kp}`);
  const likely = (kp, from, to, scale) => bulletin([`WARNING: Geomagnetic K-index of ${kp} expected`, `Valid From: ${at(from)}`, `Valid To: ${at(to)}`, `NOAA Scale: ${scale}`], at(from), `WARK0${kp}`);
  const watch = bulletin(["WATCH: Geomagnetic Storm Category G3 Predicted", "", "Highest Storm Level Predicted by Day:", "Dec 16:  G1 (Minor)   Dec 17:  G3 (Strong)   Dec 18:  None (Below G1)"], at(20), "WATA50");
  const say = list => announcements(list, NOW).map(({ title, text }) => `${title}: ${text}`);
  assert.deepEqual(say([alertOf(4, 5), alertOf(5, 4, "G1 - Minor"), alertOf(6, 3, "G2 - Moderate"), likely(5, 4, -9, "G1 - Minor"), watch]), ["Geomagnetic storm: G2 measured 3 hours ago. G1 likely until 21:00 UTC today. G3 possible tomorrow."]);
  assert.deepEqual(say([alertOf(5, 1, "G1 - Minor"), alertOf(6, 9, "G2 - Moderate"), alertOf(4, 11)]), ["Geomagnetic storm: G1 measured 1 hour ago, after G2 9 hours ago."]);
  assert.deepEqual(say([alertOf(4, 5)]), ["Unsettled magnetic field: Measured 5 hours ago."]); assert.deepEqual(say([alertOf(6, 100, "G2 - Moderate")]), ["Geomagnetic storm: Last announced on 12 December."]); assert.deepEqual(say([]), []);
  // Each thing on its own, the latest first. A warning that has run out no longer counts as likely.
  const burst = bulletin(["ALERT: Type II Radio Emission", `Begin Time: ${at(1)}`], at(1), "ALTTP2"), over = likely(5, 9, 3, "G1 - Minor"), both = announcements([over, burst], NOW);
  assert.deepEqual(both.map(group => group.title), ["Solar radio burst", "Geomagnetic storm"]); assert.doesNotMatch(both[1].text, /likely/);
  assert.deepEqual(announcements([alertOf(6, 3, "G2 - Moderate"), alertOf(4, 5), likely(5, 4, -9, "G1 - Minor"), watch, over, burst], NOW).flatMap(group => group.items.map(item => bulletinName(item, NOW))), ["G2 measured", "G1 likely", "Kp 4 measured", "G3 possible", "Measured"], "what is still under way goes first");
  assert.equal(bulletinName(humanizeNoaaAlert(over), NOW), "G1 over");
});

test("time reads naturally", () => {
  assert.deepEqual([20_000, 59 * 60_000, HOUR, 5 * HOUR, 47 * HOUR, 72 * HOUR].map(span), ["1 min", "59 min", "1 hour", "5 hours", "47 hours", "3 days"]);
  assert.deepEqual(["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-15", "soon"].map(day => dayName(day, NOW)), ["Today", "Tomorrow", "Friday", "Tuesday", "soon"]);
});

/* ---------- The Kp forecast ---------- */

test("the Kp forecast is read in the two shapes that NOAA has used", () => {
  const named = [{ time_tag: "2026-12-16 09:00:00", kp: 3.33, observed: "observed" }, { time_tag: "2026-12-16 06:00:00", kp: "2.67", observed: "observed" }, { time_tag: "2026-12-16 15:00:00", kp: 5, observed: "predicted" }, { time_tag: "x", kp: 5, observed: "predicted" }, { time_tag: "2026-12-16 18:00:00", kp: 12, observed: "predicted" }, null];
  const points = parseKpForecast(named);
  assert.deepEqual(points.map(point => [iso(point.ms).slice(11, 13), point.kp, point.kind]), [["06", 2.67, "observed"], ["09", 3.33, "observed"], ["15", 5, "predicted"]]);
  assert.deepEqual(parseKpForecast([["time_tag", "kp", "observed", "noaa_scale"], ["2026-12-16 06:00:00", "2.67", "observed", null]]), [points[0]]); assert.deepEqual(parseKpForecast({ error: "down" }), []); assert.deepEqual(parseKpForecast(null), []);
});

test("the block that NOAA has not worked out yet comes from its estimate minute by minute", () => {
  const at = hour => Date.parse("2026-12-16T00:00:00Z") + hour * HOUR, block = (hour, kp, kind) => ({ ms: at(hour), kp, kind }), minutes = (from, to, kpAt) => Array.from({ length: Math.round((to - from) * 60) }, (_, k) => ({ time_tag: iso(at(from + k / 60)).slice(0, 19), kp_index: 0, estimated_kp: kpAt(from + k / 60) }));
  // At 13:20 the block from 9 to 12 is missing, and the present one only has what NOAA expected.
  const blocks = [block(3, 3, "observed"), block(6, 4, "observed"), block(12, 4, "estimated"), block(15, 3, "estimated"), block(18, 2, "predicted")], growing = [...minutes(6.5, 9, hour => hour - 6), ...minutes(9, 12, hour => (hour - 9) * 5 / 3), ...minutes(12, 13.33, hour => hour - 12)];
  const full = completeKp(blocks, growing); assert.deepEqual(full.map(point => [(point.ms - at(0)) / HOUR, Math.round(point.kp), point.kind]), [[3, 3, "observed"], [6, 4, "observed"], [9, 5, "estimated"], [12, 4, "estimated"], [15, 3, "estimated"], [18, 2, "predicted"]]);
  // A storm that has already gone beyond the forecast counts, and what has only begun does not lower it.
  assert.equal(completeKp(blocks, minutes(12, 13.33, () => 6.33)).find(point => point.ms === at(12)).kp, 6.33);
  // The page can tell what it has already reached from what is only expected.
  assert.equal(Math.round(full.find(point => point.ms === at(12)).reached), 1); assert.deepEqual(full.filter(point => "reached" in point).length, 1);
  // If its readings stop half way, that block stays empty.
  assert.equal(completeKp(blocks, minutes(9, 10.5, () => 7)).some(point => point.ms === at(9)), false);
  for (const nothing of [null, { error: "down" }, [null, { time_tag: "x", estimated_kp: 3 }, { time_tag: "2026-12-16T11:59:00", estimated_kp: 44 }]]) assert.deepEqual(completeKp(blocks, nothing), blocks); assert.deepEqual(completeKp([], growing), []);
});
