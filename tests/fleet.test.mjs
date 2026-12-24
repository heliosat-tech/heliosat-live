import test from "node:test";
import assert from "node:assert/strict";
import { addItem, emptyFleet, EXAMPLES, fromAccount, joinAccount, MAX_FLEET, readFleet, removeItem, toAccount, watchById } from "../src/lib/fleet.ts";
import { buildLiveEnv, crosses, ENV_VARIABLE_ORDER, ENV_VARS, evaluateWatchAlerts, formatEnvValue, formatThreshold } from "../src/services/watchAlertService.ts";
import { createStore, notInCatalogue } from "../src/lib/use-satellites.ts";

const [iss, hubble, sentinel] = EXAMPLES, fleet = (items, selected = items[0]?.id ?? null, owner = null) => ({ items, selected, owner });

/* ---------- The list ---------- */

test("the saved list is read back, and what is damaged in it is left out", () => {
  const saved = fleet([iss, hubble], hubble.id, "me");
  assert.deepEqual(readFleet(JSON.stringify(saved)), saved);
  const messy = { items: [iss, null, { id: "x", name: "No" }, { id: 5, name: "  " }, { id: -1, name: "No" }, iss, { ...hubble, name: `  ${hubble.name} ` }], selected: 999, owner: 7 };
  assert.deepEqual(readFleet(JSON.stringify(messy)), fleet([iss, hubble]));
  for (const nothing of [null, "", "{", "null", "[]", "{}"]) assert.deepEqual(readFleet(nothing), emptyFleet, String(nothing));
  assert.equal(readFleet(JSON.stringify(fleet(Array.from({ length: 80 }, (_, k) => ({ id: k + 1, name: `S${k}` }))))).items.length, MAX_FLEET);
});

test("the list that the drag forecast used to keep is taken over, unless there is a newer one", () => {
  const old = JSON.stringify({ items: [iss, hubble], focusedId: hubble.id });
  assert.deepEqual(readFleet(null, old), fleet([iss, hubble], hubble.id)); assert.deepEqual(readFleet(JSON.stringify(fleet([sentinel])), old), fleet([sentinel]));
  assert.deepEqual(readFleet(JSON.stringify(emptyFleet), old), emptyFleet, "an empty list is a choice too");
});

test("satellites are added once, and removing one chooses its neighbour", () => {
  const three = [iss, hubble, sentinel].reduce((all, item) => addItem(all, item), emptyFleet);
  assert.deepEqual(three.items, [iss, hubble, sentinel]); assert.equal(three.selected, sentinel.id);
  const again = addItem(three, iss); assert.equal(again.items.length, 3); assert.equal(again.selected, iss.id);
  assert.equal(removeItem(again, iss.id).selected, hubble.id); assert.equal(removeItem(three, sentinel.id).selected, hubble.id); assert.equal(removeItem(three, iss.id).selected, sentinel.id);
  assert.equal(removeItem(three, 1), three); assert.equal(removeItem(fleet([iss]), iss.id).selected, null);
  // Undoing puts it back where it was.
  assert.deepEqual(addItem(removeItem(three, hubble.id), hubble, 1).items, three.items);
  const full = fleet(Array.from({ length: MAX_FLEET }, (_, k) => ({ id: k + 1, name: `S${k}` })));
  assert.equal(addItem(full, iss), full);
});

/* ---------- The account ---------- */

const alert = [{ id: "a", name: "Main", thresholds: [{ id: "t", variable: "kp", comparator: "gte", value: 5 }] }];

test("a list survives the trip to the account and back, in the shape that earlier versions wrote", () => {
  const { tracked, instruments } = toAccount([iss, hubble], { [iss.id]: alert, [hubble.id]: [], 7: alert }, id => id === iss.id ? { line1: "1 25544U", line2: "2 25544" } : null);
  assert.deepEqual(fromAccount(tracked), [iss, hubble]); assert.deepEqual(watchById(instruments), { [iss.id]: alert }, "only the alerts of the satellites in the list");
  assert.equal(tracked[0].line1, "1 25544U"); assert.equal(tracked[1].line1, "");
  // Earlier versions only wrote the two lines of the orbit.
  assert.deepEqual(fromAccount([{ name: "ISS (ZARYA)", line1: "1 25544U 98067A", line2: "2 25544" }, { name: "Junk", line1: "" }, null]), [{ id: 25544, name: "ISS (ZARYA)" }]);
  assert.deepEqual(fromAccount("nonsense"), []); assert.deepEqual(watchById(null), {}); assert.deepEqual(watchById({ "celestrak-stations:025544": alert, junk: alert, "5": "no" }), { 25544: alert });
});

test("signing in adds what was chosen before, and never the list of somebody else", () => {
  const guest = fleet([sentinel, iss]), saved = [iss, hubble];
  const joined = joinAccount(guest, "me", saved);
  assert.deepEqual(joined, fleet([iss, hubble, sentinel], sentinel.id, "me"));
  assert.deepEqual(joinAccount(fleet([sentinel], sentinel.id, "me"), "me", saved), fleet(saved, iss.id, "me"), "the account is newer than the copy of this browser");
  assert.deepEqual(joinAccount(fleet([sentinel], sentinel.id, "other"), "me", saved), fleet(saved, iss.id, "me"));
  // With nothing saved yet, a guest keeps the list and the one of another account does not count.
  assert.deepEqual(joinAccount(guest, "me", null), { ...guest, owner: "me" }); assert.deepEqual(joinAccount(fleet([sentinel], sentinel.id, "other"), "me", null), fleet([], null, "me"));
});

/* ---------- Alerts ---------- */

const wind = { speed: 612.4, bz: -11.23, density: 8, bt: 14 }, ahead = kp => ({ peak: kp === null ? null : { kp } });

test("alerts look at recent readings, and at the higher Kp of the measured one and the one on its way", () => {
  const live = (freshness, next, seen) => buildLiveEnv({ latest: wind, freshness, geomagneticForecast: ahead(next) }, seen);
  assert.equal(live("fresh", 5.3, 4).kp, 5.3); assert.equal(live("fresh", 3, 4).kp, 4); assert.equal(live("fresh", null, 4).kp, 4); assert.equal(live("fresh", null, null).kp, null);
  assert.equal(live("fresh", 3, 4).speed, 612.4); assert.ok(Math.abs(live("fresh", 3, 4).dynamicPressure - 1.6726e-6 * 8 * 612.4 ** 2) < 1e-9);
  // Old readings do not set off anything, and NOAA's Kp still does.
  assert.deepEqual(live("stale", 8, 4), { speed: null, bz: null, density: null, bt: null, kp: 4, dynamicPressure: null });
});

test("an alert goes off for the satellites that asked for it", () => {
  const limits = [{ id: "t1", variable: "speed", comparator: "gt", value: 600 }, { id: "t2", variable: "bz", comparator: "lt", value: -20 }, { id: "t3", variable: "density", comparator: "gt", value: 1 }];
  const config = { [iss.id]: [{ id: "a", name: "Main", thresholds: limits }], [hubble.id]: [], 999: [{ id: "b", name: "Gone", thresholds: limits }] };
  const live = { speed: 612.4, bz: -11.2, density: null, bt: 14, kp: 4, dynamicPressure: 5 }, fired = evaluateWatchAlerts(config, [iss, hubble, sentinel], live);
  assert.deepEqual(fired.map(({ id, satelliteName, threshold, currentValue }) => [id, satelliteName, threshold.id, currentValue]), [[iss.id, iss.name, "t1", 612.4]]);
  assert.deepEqual([crosses(5, "gte", 5), crosses(5, "gt", 5), crosses(5, "lte", 5), crosses(5, "lt", 5)], [true, false, true, false]);
  assert.equal(formatThreshold(limits[0]), "Solar-wind speed > 600 km/s"); assert.equal(formatThreshold({ id: "k", variable: "kp", comparator: "gte", value: 5 }), "Kp index ≥ 5");
  assert.equal(formatEnvValue("speed", 612.4), "612 km/s"); assert.equal(formatEnvValue("kp", 4.67), "4.7"); assert.deepEqual([...ENV_VARIABLE_ORDER].sort(), Object.keys(ENV_VARS).sort());
});

/* ---------- Asking the server ---------- */

const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test("each satellite is asked for once, in small groups, and a failure does not touch the others", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const asked = [], broken = new Set([3]);
  const store = createStore(async ids => { asked.push(ids); if (ids.some(id => broken.has(id))) throw new Error("down"); return new Map(ids.filter(id => id !== 4).map(id => [id, `orbit ${id}`])); }, { freshMs: 60_000, together: 2, atOnce: 1 });
  let changes = 0; const stop = store.subscribe(() => { changes++; });
  store.want([1, 2, 3]); store.want([1, 2]); await settle();
  assert.deepEqual(asked, [[1, 2], [3]]); assert.equal(store.get().get(1).value, "orbit 1"); assert.deepEqual({ ...store.get().get(3) }, { value: null, at: 1_000_000, busy: false, failed: true }); assert.ok(changes >= 3);
  store.want([1, 3]); await settle(); assert.equal(asked.length, 2, "neither what is recent nor what has just failed");
  store.retry(3); broken.clear(); await settle(); assert.equal(asked.length, 3);
  // An answer without one of them counts as a failure of that one.
  store.want([4]); await settle(); assert.equal(store.get().get(4).failed, true);
  t.mock.timers.setTime(1_070_000); store.want([1]); await settle();
  assert.deepEqual(asked.at(-1), [1]); assert.equal(store.get().get(1).value, "orbit 1"); stop();
});

test("a satellite is only missing from the catalogue once the catalogue has said so", async () => {
  let answer; const store = createStore(ids => new Promise((resolve, reject) => { answer = { none: () => resolve(new Map(ids.map(id => [id, null]))), down: () => reject(new Error("down")) }; }), { freshMs: 60_000, together: 1, atOnce: 1 });
  const missing = id => notInCatalogue(store.get().get(id));
  assert.equal(missing(7), false); store.want([7]); assert.equal(store.get().get(7).busy, true); assert.equal(missing(7), false, "it has not answered yet");
  answer.down(); await settle(); assert.equal(missing(7), false, "it could not be read");
  store.retry(7); assert.equal(missing(7), false); answer.none(); await settle(); assert.equal(missing(7), true);
  store.retry(7); assert.equal(missing(7), true, "asking again does not forget the last answer"); answer.none();
});
