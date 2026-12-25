import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS, isoOf } from "../src/lib/drag-forecast.ts";
import { altitudeOf, heightsOf, historyOf, withCurrent } from "../src/lib/current-orbit.ts";
import { isLow, outOfRange, publicName, summarise } from "../src/lib/satellite-summary.ts";
import { ahead, change, doing, dragFrom, elongated, eventWords, fallOf, fleetLead, identity, lossOf, noManoeuvres, rangeOf, shift, stateOf } from "../src/lib/satellite-words.ts";
import { history, near, NOW, plain, revolutions, solar, sun, table, tle, usual } from "./drag-helpers.mjs";

const all = text => plain(text).replaceAll("**", "");
/** The summary on the day after its last public orbit, or on the day of the tests. */
const sum = (h, { now = NOW, row = null, partial = false } = {}) => summarise({ history: h, table, solar, usual, row, live: null, now, partial });
const dayAfter = h => h.sets.t.at(-1) + DAY_MS;
/** The same record on other orbits. */
const flown = (altitudes, rest = {}) => { const h = history(0, () => 0, { length: altitudes.length, start: isoOf(sun.today - altitudes.length) }); return { ...h, ...rest, sets: { ...h.sets, n: altitudes.map(revolutions), ...(rest.e !== undefined && { e: altitudes.map(() => rest.e) }) } }; };

const holding = sum(history(0.021, (day, altitudeKm) => altitudeKm < 519.6 ? 400 : 0)), falling = sum(history(0.021));

test("only low and near-circular orbits have a forecast, and each of the others has a reason", () => {
  const at = (altitudeKm, eccentricity = 0.001, age = 1) => outOfRange({ day: sun.today - age, orbit: { altitudeKm, eccentricity } }, sun.today);
  assert.equal(at(420), null); assert.equal(at(1400), null); assert.equal(at(20_200), "far"); assert.equal(at(700, 0.15), "far"); assert.equal(at(190), "low");
  assert.equal(at(380, 0.001, 31), "gone"); assert.equal(at(380, 0.001, 29), null); assert.equal(at(800, 0.001, 90), null, "up there it is only an old orbit");
  assert.ok(isLow(1500, 0.1) && !isLow(1501, 0) && !isLow(500, 0.11));
});

test("a satellite that holds its altitude", () => {
  assert.equal(holding.state, "holding"); near(holding.altitudeKm, 520, 0.002); assert.ok(Math.abs(holding.month) < 1 && Math.abs(holding.year) < 1);
  assert.ok(holding.boosts.count > 10 && holding.lowered === null && holding.stopped === null && holding.partial === false);
  assert.equal(holding.drag.source, "measured"); near(holding.drag.coefficient, 0.021, 0.05);
  // What it would take to stay, what it would lose otherwise, and when it would come down.
  assert.equal(holding.outlook.days.length, 45); assert.equal(holding.outlook.reentry, null); assert.equal(holding.outlook.official, false);
  assert.ok(holding.hold.low < holding.hold.typical && holding.hold.typical < holding.hold.high && holding.storm > 0);
  assert.ok(holding.fall.low < holding.fall.typical && holding.fall.typical < holding.fall.high && holding.fall.low > sun.today);
  assert.ok(holding.track.length > 100 && holding.track.length <= 151 && holding.track.every(([day], k) => k === 0 || day > holding.track[k - 1][0]));
  assert.ok(JSON.stringify(holding).length < 8000, "small enough for a list of satellites");
});

test("its boosts are listed from the latest, without the doubtful ones", () => {
  assert.equal(holding.events.length, 12); assert.ok(holding.events.every((event, k) => event.kind === "raise" && (k === 0 || event.start < holding.events[k - 1].start)));
  const h = history(0.021, (day, altitudeKm) => altitudeKm < 519.6 ? 400 : 0), last = h.events.at(-1);
  const doubtful = sum({ ...h, events: [...h.events.slice(0, -1), { ...last, unsure: true }, { kind: "gap", start: last.start, end: last.end }] });
  assert.ok(doubtful.events.every(event => event.start < Math.floor(last.start / DAY_MS) && event.kind === "raise"));
  // Neither the count nor the date of the latest one takes them into account.
  assert.equal(doubtful.boosts.count, holding.boosts.count - 1); assert.ok(doubtful.boosts.last < holding.boosts.last); assert.equal(doubtful.climbed, doubtful.events[0].start);
});

test("a satellite that comes down, on its own or on purpose", () => {
  assert.equal(falling.state, "falling"); assert.ok(falling.month < 0 && falling.year < falling.month && falling.boosts === null && falling.events.length === 0);
  const lowered = sum(history(0.021, day => day >= 725 && day < 735 ? -5000 : 0));
  assert.equal(lowered.state, "falling"); assert.ok(lowered.lowered > 50 && lowered.lowered < 75, "fifty on purpose, and what drag took in the year");
  // Its engine stopped three months ago, after more than a year at the same altitude.
  const silent = history(day => day < sun.today - 96 ? 0 : 0.03, () => 0, { from: 420 }), stopped = sum(silent);
  assert.equal(stopped.state, "falling"); assert.ok(Math.abs(stopped.stopped - (sun.today - 96)) <= 10); assert.equal(stopped.drag.method, "recent");
});

test("a satellite that climbs, and one that has just been launched", () => {
  assert.equal(sum(flown(Array.from({ length: 200 }, (_, k) => 400 + Math.max(0, k - 160)))).state, "climbing");
  const young = sum(flown(Array.from({ length: 12 }, () => 480)));
  assert.equal(young.state, "unknown"); assert.equal(young.month, null); assert.equal(young.year, null); assert.equal(young.drag.source, "typical"); assert.ok(young.outlook && young.fall && young.hold);
});

test("a satellite with days left has a date, and nothing about staying up or storms", () => {
  const h = history(0.02, () => 0, { from: 330, until: 232 }), low = sum(h, { now: dayAfter(h) });
  assert.equal(low.state, "reentering"); assert.ok(low.outlook.reentry > 0 && low.outlook.reentry < 14 && low.outlook.days.length < 15);
  assert.equal(low.hold, null); assert.equal(low.storm, null); assert.ok(low.fall.typical - low.today <= 14 && low.fall.low <= low.fall.typical && low.fall.typical <= low.fall.high);
  assert.ok(Math.abs(low.fall.typical - low.today - low.outlook.reentry) <= 2, "the date and the outlook agree");
  const edge = history(0.02, () => 0, { from: 260, until: 198 }), last = sum(edge, { now: dayAfter(edge) });
  assert.equal(last.state, "reentering"); assert.equal(last.outlook, null); assert.equal(last.fall, null); assert.equal(last.drag, null);
});

test("satellites that are gone or fly too high have no forecast", () => {
  const h = history(0.02, () => 0, { from: 420, length: 400 }), gone = sum({ ...h, sets: { ...h.sets, n: h.sets.n.map(() => revolutions(380)) } });
  assert.equal(gone.state, "gone"); assert.equal(gone.fall, null); assert.equal(gone.hold, null);
  const high = sum(flown(Array.from({ length: 400 }, () => 20_200), { events: [{ kind: "raise", start: NOW - 9 * DAY_MS, end: NOW - 8 * DAY_MS, da: 1 }] }));
  assert.equal(high.state, "high"); assert.equal(high.outlook, null); assert.equal(high.boosts, null); assert.deepEqual(high.events, [], "we do not look for manoeuvres there");
});

test("the name comes from the best source at hand", () => {
  const h = history(0.021, () => 0, { length: 60 }), row = [99001, "Pretty Name", "", 120, null, null, null, 2020];
  const named = (name, id = 99001, options = {}) => sum({ ...h, id, name }, options);
  assert.equal(named("UGLY NAME", 99001, { row }).name, "Pretty Name"); assert.equal(named("UGLY NAME", 99001, { row }).massKg, 120);
  assert.equal(named("UGLY NAME").name, "UGLY NAME"); assert.equal(named("OBJECT A").name, "NORAD 99001"); assert.equal(named("NORAD 99001").name, "NORAD 99001");
  const starlink = named("anything", 44714);
  assert.equal(starlink.name, "STARLINK-1008"); assert.equal(starlink.model, "Starlink V1.0"); assert.ok(starlink.massKg > 200);
  assert.deepEqual(["TBA - TO BE ASSIGNED", "2024-123A", "ISS (ZARYA)", "unknown", "12345"].map(publicName), [null, null, "ISS (ZARYA)", null, null]);
});

/* ---------- The present orbit ---------- */

test("the present orbit completes an archive that is days behind, or stands in for it", () => {
  const h = history(0.021), current = tle({ altitudeKm: 505, time: NOW }), joined = withCurrent({ ...h, first: "x", last: "y" }, current);
  assert.equal(joined.sets.t.length, h.sets.t.length + 1); for (const row of Object.values(joined.sets)) assert.equal(row.length, joined.sets.t.length);
  assert.ok(Math.abs(joined.sets.t.at(-1) - NOW) < 2000); near(altitudeOf(current), 505, 1e-6); assert.equal(sum(joined).day, sun.today);
  // One from the same day, or none, changes nothing.
  assert.equal(withCurrent(h, tle({ time: h.sets.t.at(-1) + 1000 })), h); assert.equal(withCurrent(h, null), h);
  const alone = sum(historyOf(99001, current), { partial: true });
  assert.equal(alone.state, "unknown"); assert.equal(alone.partial, true); assert.equal(alone.name, "TEST"); assert.equal(alone.outlook.days.length, 45);
  assert.equal(altitudeOf(null), null); assert.equal(altitudeOf({ line1: "junk", line2: "junk" }), null);
});

test("the lowest and the highest altitude of the present orbit are those of its summary", () => {
  // SSB, of 1983: at 967 km on average, but it comes down to 460 km in every lap.
  const ssb = { name: "SSB", line1: "1 13845U 83008F   26358.58375070  .00000675  00000+0  12584-3 0  9999", line2: "2 13845  63.3103 213.2521 0689744 139.0695 226.4304 13.79132574371156" };
  const heights = heightsOf(ssb), summary = sum(historyOf(13845, ssb), { partial: true });
  near(heights.altitudeKm, 966.97, 1e-4); near(heights.perigeeKm, 460.3, 1e-3); near(heights.apogeeKm, 1473.6, 1e-3);
  for (const key of ["altitudeKm", "perigeeKm", "apogeeKm"]) near(summary[key], heights[key], 1e-4);
  assert.equal(plain(rangeOf(summary)), "460 to 1,474 km"); assert.equal(rangeOf(heights), rangeOf(summary));
  // That is why it loses so much: a round orbit at its mean altitude would lose over ten times less.
  const round = sum(historyOf(99001, tle({ altitudeKm: heights.altitudeKm, time: NOW })), { partial: true });
  assert.ok(lossOf(summary).perDay > 10 * lossOf(round).perDay, `${lossOf(summary).perDay} m a day against ${lossOf(round).perDay}`);
  assert.equal(heightsOf(null), null);
});

/* ---------- In words ---------- */

test("what it is doing is said in one or two sentences, with how we can tell", () => {
  assert.match(all(doing(holding)), /^It is holding its altitude at 520 km\. We have seen \d+ boosts in the last two years, the latest on \d+ \w{3,4} 2026\.$/);
  assert.match(all(doing({ ...holding, boosts: null })), /in steps too small to tell apart\.$/); assert.match(all(doing({ ...holding, boosts: { count: 1, years: 0.5, last: sun.today - 5, metres: 9 } })), /We have seen 1 boost in the last 6 months,/);
  assert.match(all(doing(falling)), /^It is coming down\. It is at \d+ km, .* lower than a month ago\. We have seen no boosts in the last two years\.$/);
  assert.match(all(doing({ ...falling, lowered: 55, stopped: null })), /It has come down 55 km in the last year, far more than drag explains, so it was probably lowered on purpose\.$/);
  assert.match(all(doing({ ...falling, stopped: sun.today - 90 })), /It used to hold its altitude, but nothing has made up for drag since about Sept? 2026\.$/);
  assert.match(all(doing({ ...falling, lowered: 55, stopped: sun.today - 90 })), /lowered on purpose\. Nothing has made up for drag since about Sept? 2026\.$/);
  assert.match(all(doing({ ...falling, climbed: sun.today - 200 })), /It has gone up a few times in the last two years, but that is very little next to what drag takes\.$/);
  assert.match(all(doing({ ...falling, boosts: holding.boosts })), /Its boosts do not make up for what drag takes\. The latest was on /);
  assert.match(all(doing({ ...falling, fall: { low: sun.today + 9e3, typical: sun.today + 2e4, high: null } })), /^It is coming down, but very slowly\./);
  const say = (state, rest = {}) => all(doing({ ...falling, state, ...rest }));
  assert.match(say("climbing", { month: 12 }), /^It is climbing with its engine\. It is at \d+ km, 12 km higher than a month ago\.$/); assert.match(say("reentering"), /only days left\.$/); assert.match(say("gone"), /most likely re-entered since\.$/);
  assert.match(say("high", { perigeeKm: 20_100, apogeeKm: 20_300 }), /hardly any air/); assert.match(say("high", { perigeeKm: 650, apogeeKm: 3840 }), /^Its orbit goes from 650 to 3,840 km\./);
  assert.match(say("unknown"), /less than a month/); assert.match(say("unknown", { partial: true }), /not available right now/);
});

test("an orbit that goes up and down a lot says from where to where", () => {
  const at = (perigeeKm, apogeeKm) => { const text = rangeOf({ altitudeKm: (perigeeKm + apogeeKm) / 2, perigeeKm, apogeeKm }); return text && plain(text); };
  assert.equal(at(460, 1474), "460 to 1,474 km"); assert.equal(at(500, 701), "500 to 701 km"); assert.equal(at(600, 39_700), "600 to 39,700 km");
  // Not for the usual ups and downs, which are a small part of the altitude further up.
  assert.equal(at(500, 700), null); assert.equal(at(413, 422), null); assert.equal(at(19_700, 20_700), null);
  const wide = { altitudeKm: 967, perigeeKm: 460, apogeeKm: 1474 }, say = (base, rest = {}) => all(doing({ ...base, ...wide, ...rest }));
  assert.match(say(falling, { month: null, year: -6.165 }), /^It is coming down\. Its orbit goes from 460 to 1,474 km, and most of its drag comes from the low end\. Its mean altitude is 6\.2 km lower than a year ago\. We have seen no boosts in the last two years\.$/);
  assert.match(say(holding), /^It is holding its altitude\. Its orbit goes from 460 to 1,474 km, and most of its drag comes from the low end\. We have seen \d+ boosts/);
  assert.match(say(falling, { state: "climbing", month: 12 }), /^It is climbing with its engine\. Its orbit goes from .* Its mean altitude is 12 km higher than a month ago\.$/);
  assert.match(say(falling, { state: "unknown", month: null, year: null, partial: true }), /^Its orbit goes from 460 to 1,474 km, and most of its drag comes from the low end\. Its past orbits are not available right now/);
  assert.match(all(doing({ ...falling, state: "high", altitudeKm: 20_000, perigeeKm: 2000, apogeeKm: 38_000 })), /^It flies from 2,000 to 38,000 km up, where there is hardly any air\./);
});

test("it says where its drag comes from and, when it is not its own, why", () => {
  assert.equal(dragFrom(holding), "We measured its drag on its own orbit."); assert.equal(dragFrom({ ...holding, drag: null }), null);
  const young = sum(flown(Array.from({ length: 12 }, () => 480))), alone = sum(historyOf(99001, tle({ altitudeKm: 505, time: NOW })), { partial: true });
  // An electric engine that makes up for drag little by little, without a step that shows how much.
  const busy = sum(history(0)), kin = { ...busy, drag: { ...busy.drag, source: "kin" } };
  assert.deepEqual([young, alone, busy].map(({ drag }) => [drag.source, drag.problem === "short"]), [["typical", true], ["typical", true], ["typical", false]]);
  assert.match(dragFrom(young), /^It has been up for too little time to measure its drag, so these figures are for a typical satellite in its orbit\. In its drag forecast you can enter its mass and area instead\.$/);
  assert.match(dragFrom(alone), /^Its past orbits are not available right now, so these figures are for a typical satellite/);
  assert.match(dragFrom({ ...kin, partial: true }), /^Its past orbits are not available right now, so these figures come from other satellites like it\.$/);
  // The reason is not given twice in a row.
  for (const summary of [young, alone]) assert.match(dragFrom(summary, true), /^For the same reason, these figures are for a typical satellite/);
  assert.equal(dragFrom(holding, true), dragFrom(holding));
  assert.equal(busy.state, "holding"); assert.match(dragFrom(busy, true), /^Its own drag cannot be told apart from its manoeuvres, so these figures are for a typical satellite/);
});

test("each state has a short name and a tone", () => {
  const of = (state, rest = {}) => stateOf({ ...falling, state, ...rest });
  assert.deepEqual(of("holding"), { label: "Holding its altitude", tone: "good" }); assert.deepEqual(of("falling"), { label: "Coming down", tone: "note" });
  assert.deepEqual(of("falling", { fall: { low: null, typical: null, high: null } }), { label: "Coming down slowly", tone: "off" }); assert.equal(of("reentering").tone, "bad");
  assert.equal(of("high", { perigeeKm: 650, apogeeKm: 3840 }).label, "Elongated orbit"); assert.equal(of("high", { perigeeKm: 20_100, apogeeKm: 20_300 }).label, "Too high for drag");
  assert.ok(elongated({ perigeeKm: 650, apogeeKm: 3840 }) && !elongated({ perigeeKm: 20_100, apogeeKm: 20_900 }));
});

test("the change of altitude comes from the last month or, when nothing shows in it, from the last year", () => {
  const say = (month, year, brief) => { const text = change({ month, year }, brief); return text && plain(text); };
  assert.equal(say(-8.82, -199), "8.8 km lower than a month ago"); assert.equal(say(-8.82, -199, true), "Down 8.8 km in a month"); assert.equal(say(0.4, 1, true), "Up 400 m in a month");
  assert.equal(say(0.004, -0.17), "170 m lower than a year ago"); assert.equal(say(null, null), null); assert.equal(say(0.001, 0.002), null);
});

test("one that holds its altitude says how far it has moved, when that is a kilometre or more", () => {
  const say = (month, year, brief, boosts = null) => { const text = shift({ month, year, boosts }, brief); return text && plain(text); };
  assert.equal(say(-4.6, -4.6), "4.6 km lower than a month ago"); assert.equal(say(-0.055, -77), "77 km lower than a year ago"); assert.equal(say(-0.055, -77, true), "Down 77 km in a year");
  assert.equal(say(-0.055, 0.4), null); assert.equal(say(null, null), null);
  // The Space Station goes up two kilometres every few weeks and comes down again.
  const big = { count: 24, years: 2, last: sun.today - 90, metres: 2000 };
  assert.equal(say(-1.2, -3.9, false, big), null); assert.equal(say(-1.2, -30, false, big), "30 km lower than a year ago"); assert.equal(say(-1.2, -3.9, false, { ...big, metres: 60 }), "1.2 km lower than a month ago");
  const at = (month, year) => all(doing({ ...holding, month, year, boosts: null }));
  assert.match(at(-4.6, -5), /^It is holding its altitude at 520 km, 4\.6 km lower than a month ago\. Its engine makes up/); assert.match(at(-0.2, 0.3), /^It is holding its altitude at 520 km\. Its engine makes up/);
});

test("what is ahead says what it will lose, or when it falls", () => {
  assert.match(all(ahead(holding)), /^Without boosts it would lose about \d+ m a day, which adds up to .* by 30 Jan 2027\.$/); assert.match(all(ahead(falling)), /^Drag will take about \d+ m a day from it, which adds up to /);
  const loss = lossOf(falling); assert.equal(loss.days, 45); near(loss.perDay, loss.total / 45, 1e-9); assert.equal(loss.reenters, false);
  const h = history(0.02, () => 0, { from: 330, until: 232 }), low = sum(h, { now: dayAfter(h) });
  assert.match(all(ahead(low)), /^It loses about \d+(\.\d)? km a day, more and more as the air gets thicker\. It will re-enter around \d+ \w{3,4} 20\d\d\.$/); assert.equal(lossOf(low).reenters, true); near(lossOf(low).perDay, lossOf(low).total / low.outlook.reentry, 1e-9);
  assert.equal(ahead({ ...low, outlook: null }), null);
  const fall = fallOf(falling); assert.match(plain(fall.range), / to /); assert.match(plain(fall.wait), /years|months/);
  assert.equal(fallOf({ fall: { low: sun.today + 2e4, typical: null, high: null }, today: sun.today }).typical, "In over a century"); assert.equal(fallOf({ fall: null, today: sun.today }), null);
});

test("satellites are identified without repeating their number", () => {
  assert.equal(plain(identity(44714, "STARLINK-1008", { model: "Starlink V1.0", massKg: 260 })), "NORAD 44714 · Starlink V1.0 · 260 kg");
  assert.equal(identity(99001, "NORAD 99001", { model: null, massKg: null }), ""); assert.equal(identity(20580, "Hubble", null), "NORAD 20580");
});

test("manoeuvres say what, how much and when", () => {
  const say = event => { const { title, when } = eventWords({ da: null, di: null, start: sun.today - 1, end: sun.today, ...event }); return `${plain(title)}, ${plain(when)}`; };
  assert.equal(say({ kind: "raise", da: 2.13 }), "Raised by 2.1 km, 15 Dec 2026"); assert.equal(say({ kind: "lower", da: -0.4 }), "Lowered by 400 m, 15 Dec 2026"); assert.equal(say({ kind: "plane", di: -0.021 }), "Tilted its orbit by 0.021°, 15 Dec 2026");
  assert.equal(say({ kind: "raising", da: 60, start: sun.today - 12 }), "Climbed 60 km, 4 to 16 Dec 2026"); assert.equal(say({ kind: "pair", da: 0.3 }), "Moved 300 m up and came back, 15 Dec 2026");
  assert.match(noManoeuvres(true, "Hubble"), /^We have not seen Hubble manoeuvre\./); assert.match(noManoeuvres(false), /^We only look for manoeuvres in near-circular orbits/);
});

test("the fleet is summed up in a sentence", () => {
  const row = (name, summary) => ({ name, summary }), a = row("A", holding), b = row("B", { ...falling, fall: { low: sun.today + 200, typical: sun.today + 300, high: sun.today + 400 } });
  assert.equal(fleetLead([a]), null); assert.equal(fleetLead([a, row("C", null)]), null, "not while one is still being read");
  assert.match(all(fleetLead([a, b])), /^Of your two satellites, one holds its altitude and one is coming down\. B will be the first to fall, around Oct 2027\.$/);
  assert.match(all(fleetLead([b, b])), /^Both satellites are coming down\./); assert.match(all(fleetLead([a, a, a])), /^All three satellites hold their altitude\. Without boosts, A would be the first to fall/);
  // Not knowing what they do is not the same as saying that they feel no drag.
  const far = { low: null, typical: null, high: null }, blind = row("D", { ...falling, state: "unknown", partial: true, fall: far }), young = row("E", { ...blind.summary, partial: false }), high = row("F", { ...falling, state: "high", fall: null });
  const say = (...rows) => all(fleetLead(rows)).replace(/ (Without boosts, )?\w+ (will|would) be the first to fall.*/, "");
  assert.equal(say(blind, blind, blind), "We cannot tell yet what your three satellites are doing, because their past orbits are not available right now."); assert.equal(say(blind, young), "We cannot tell yet what your two satellites are doing.");
  assert.equal(say(a, blind, blind), "Of your three satellites, one holds its altitude. We cannot tell yet about the other two."); assert.equal(say(a, b, blind), "Of your three satellites, one holds its altitude and one is coming down. We cannot tell yet about the other one.");
  assert.equal(say(a, blind, high), "Of your three satellites, one holds its altitude. We cannot tell yet about one."); assert.equal(say(blind, high), "We cannot tell yet what one of your two satellites is doing."); assert.equal(say(high, high), "Of your two satellites, none feels much drag.");
});
