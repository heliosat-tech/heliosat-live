import test from "node:test";
import assert from "node:assert/strict";
import { addAlert, addItem, changeSettings, emptyFleet, EXAMPLES, FLEET_KEY, fromAccount, joinAccount, MAX_FLEET, merge, nothing, OLD_KEYS, readAlerts, readFleet, removeAlert, removeItem, same, savedOf, selectItem, toAccount } from "../src/lib/fleet.ts";
import { createFleetStore } from "../src/lib/use-fleet.ts";
import { buildLiveEnv, crosses, ENV_VARIABLE_ORDER, ENV_VARS, evaluateWatchAlerts, formatEnvValue, formatThreshold } from "../src/services/watchAlertService.ts";
import { createStore, notInCatalogue } from "../src/lib/use-satellites.ts";

const [iss, hubble, sentinel, paz] = EXAMPLES, saved = (items, rest) => ({ ...nothing, items, selected: items[0]?.id ?? null, ...rest }), fleet = (items, rest) => ({ ...emptyFleet, ...saved(items), ...rest });
const kp = (id, value = 5) => ({ id, variable: "kp", comparator: "gte", value }), group = (...thresholds) => [{ id: "g", name: "Main", thresholds }];
/** What a browser keeps, under the names that it uses. */
const browser = entries => key => entries[key] ?? null, now = value => browser({ [FLEET_KEY]: JSON.stringify(value) });

/* ---------- The list ---------- */

test("the saved list is read back, and what is damaged in it is left out", () => {
  const kept = fleet([iss, hubble], { selected: hubble.id, alerts: { [iss.id]: group(kp("a")) }, settings: { zone: "local" }, owner: "me", agreed: saved([iss]), version: "v1" });
  assert.deepEqual(readFleet(now(kept)), kept);
  const messy = { items: [iss, null, { id: "x", name: "No" }, { id: 5, name: "  " }, { id: -1, name: "No" }, iss, { ...hubble, name: `  ${hubble.name} ` }], selected: 999, owner: 7, settings: { zone: 3, other: "x" },
    alerts: { [iss.id]: [null, { id: "g" }, { id: "g", thresholds: [kp("a"), { ...kp("b"), variable: "luck" }, { ...kp("c"), value: "5" }] }], junk: group(kp("a")) } };
  assert.deepEqual(readFleet(now(messy)), fleet([iss, hubble], { alerts: { [iss.id]: [{ id: "g", name: "Alerts", thresholds: [kp("a")] }] } }));
  for (const none of ["", "{", "null", "[]", "{}"]) assert.deepEqual(readFleet(browser({ [FLEET_KEY]: none })), emptyFleet, none);
  assert.deepEqual(readFleet(() => null), emptyFleet);
  assert.equal(readFleet(now(fleet(Array.from({ length: 80 }, (_, k) => ({ id: k + 1, name: `S${k}` }))))).items.length, MAX_FLEET);
});

test("what earlier versions kept on its own is taken over, unless there is something newer", () => {
  const old = { [OLD_KEYS.selection]: JSON.stringify({ items: [iss, hubble], focusedId: hubble.id }), [OLD_KEYS.alerts]: JSON.stringify({ "celestrak-active:25544": group(kp("a")) }), [OLD_KEYS.zone]: "Europe/Madrid", [OLD_KEYS.design]: "h=500" };
  const taken = { alerts: { [iss.id]: group(kp("a")) }, settings: { zone: "Europe/Madrid", design: "h=500" } };
  assert.deepEqual(readFleet(browser(old)), fleet([iss, hubble], { selected: hubble.id, ...taken }));
  // The version of December of 2026 already had one list, with the alerts and the settings apart.
  assert.deepEqual(readFleet(browser({ ...old, [FLEET_KEY]: JSON.stringify({ items: [sentinel], selected: sentinel.id, owner: "me" }) })), fleet([sentinel], { owner: "me", ...taken }));
  assert.deepEqual(readFleet(browser({ ...old, [FLEET_KEY]: JSON.stringify(emptyFleet) })), emptyFleet, "an empty list is a choice too");
});

test("satellites are added once, and removing one chooses its neighbour", () => {
  const three = [iss, hubble, sentinel].reduce((all, item) => addItem(all, item), emptyFleet);
  assert.deepEqual(three.items, [iss, hubble, sentinel]); assert.equal(three.selected, sentinel.id);
  const again = addItem(three, iss); assert.equal(again.items.length, 3); assert.equal(again.selected, iss.id);
  assert.equal(removeItem(again, iss.id).selected, hubble.id); assert.equal(removeItem(three, sentinel.id).selected, hubble.id); assert.equal(removeItem(three, iss.id).selected, sentinel.id);
  assert.equal(removeItem(three, 1), three); assert.equal(removeItem(fleet([iss]), iss.id).selected, null);
  assert.equal(selectItem(three, sentinel.id), three); assert.equal(selectItem(three, 1), three); assert.equal(selectItem(three, iss.id).selected, iss.id);
  // Undoing puts it back where it was.
  assert.deepEqual(addItem(removeItem(three, hubble.id), hubble, 1).items, three.items);
  const full = fleet(Array.from({ length: MAX_FLEET }, (_, k) => ({ id: k + 1, name: `S${k}` })));
  assert.equal(addItem(full, iss), full);
});

test("alerts come and go one by one, and a satellite that comes back finds its own", () => {
  const one = addAlert(fleet([iss]), iss.id, { variable: "kp", comparator: "gte", value: 5 }), two = addAlert(one, iss.id, { variable: "speed", comparator: "gt", value: 600 }), [{ id, thresholds: [first, second] }] = two.alerts[iss.id];
  assert.equal(two.alerts[iss.id].length, 1); assert.notEqual(first.id, second.id);
  assert.deepEqual(removeAlert(two, iss.id, id, first.id).alerts[iss.id][0].thresholds, [second]); assert.deepEqual(removeAlert(one, iss.id, id, first.id).alerts, {}); assert.deepEqual(removeAlert(one, hubble.id, id, first.id), one);
  const gone = removeItem(one, iss.id); assert.deepEqual(savedOf(gone).alerts, {}); assert.deepEqual(savedOf(addItem(gone, iss)).alerts, one.alerts);
});

test("a setting only counts as a change when it is another one", () => {
  const madrid = changeSettings(emptyFleet, { zone: "Europe/Madrid" });
  assert.deepEqual(madrid.settings, { zone: "Europe/Madrid" }); assert.equal(changeSettings(madrid, { zone: "Europe/Madrid" }), madrid); assert.deepEqual(changeSettings(madrid, { design: "h=500" }).settings, { zone: "Europe/Madrid", design: "h=500" });
});

/* ---------- The account ---------- */

test("everything survives the trip to the account and back", () => {
  const mine = saved([iss, hubble], { selected: hubble.id, alerts: { [iss.id]: group(kp("a")) }, settings: { zone: "local", design: "h=500" } });
  const row = toAccount({ ...mine, alerts: { ...mine.alerts, 7: group(kp("b")) } }, id => id === iss.id ? { line1: "1 25544U", line2: "2 25544" } : null);
  assert.deepEqual(fromAccount(row), mine, "but for the alerts of a satellite that is not on the list");
  // The database does not keep the order of the fields.
  const shuffled = value => Array.isArray(value) ? value.map(shuffled) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, shuffled(item)])) : value;
  assert.ok(same(fromAccount(shuffled(row)), mine));
  assert.equal(row.tracked[0].line1, "1 25544U"); assert.equal(row.tracked[1].line1, "");
});

test("a row of an earlier version is understood, and nonsense is not", () => {
  const row = { tracked: [{ name: "ISS (ZARYA)", line1: "1 25544U 98067A", line2: "2 25544" }, { name: "Junk", line1: "" }, null], instruments: { "celestrak-stations:025544": group(kp("a")) } };
  assert.deepEqual(fromAccount(row), saved([{ id: 25544, name: "ISS (ZARYA)" }], { alerts: { 25544: group(kp("a")) } }));
  for (const none of [null, { tracked: "nonsense", instruments: null }, { tracked: [], instruments: { settings: "x" } }]) assert.deepEqual(fromAccount(none), nothing);
  assert.deepEqual(readAlerts({ junk: group(kp("a")), "5": "no" }), {});
});

test("two copies that grew apart are joined without losing what either side did", () => {
  const before = saved([iss, hubble], { alerts: { [iss.id]: group(kp("a"), kp("b")) }, settings: { zone: "UTC", design: "h=500" } });
  const here = saved([hubble, paz], { alerts: { [hubble.id]: group(kp("c")) }, settings: { zone: "local", design: "h=500" } }), there = saved([iss, hubble, sentinel], { selected: sentinel.id, alerts: { [iss.id]: group(kp("b")) }, settings: { zone: "UTC", design: "h=600" } });
  const joined = merge(before, here, there);
  assert.deepEqual(joined, saved([hubble, sentinel, paz], { selected: hubble.id, alerts: { [hubble.id]: group(kp("c")) }, settings: { zone: "local", design: "h=600" } }));
  assert.deepEqual(merge(before, before, there), there, "nothing new here"); assert.equal(merge(before, here, before), here, "nothing new there");
  // An alert removed on one side stays removed, and one added on the other to the same group stays.
  assert.deepEqual(merge(before, { ...before, alerts: { [iss.id]: group(kp("b")) } }, { ...before, alerts: { [iss.id]: group(kp("a"), kp("b"), kp("d", 7)) } }).alerts, { [iss.id]: group(kp("b"), kp("d", 7)) });
  // The chosen one cannot be one that is gone.
  assert.equal(merge(saved([iss, hubble]), saved([iss, hubble], { selected: hubble.id }), saved([iss])).selected, iss.id);
  const many = from => Array.from({ length: 40 }, (_, k) => ({ id: from + k, name: `S${from + k}` })); assert.equal(merge(nothing, saved(many(100)), saved(many(200))).items.length, MAX_FLEET);
});

test("signing in adds what was made before, and never what somebody else left", () => {
  const guest = fleet([sentinel, iss], { settings: { zone: "local" } }), account = saved([iss, hubble], { alerts: { [iss.id]: group(kp("a")) }, settings: { zone: "UTC", design: "h=500" } });
  assert.deepEqual(joinAccount(guest, "me", account, "v1"), { ...saved([iss, hubble, sentinel], { selected: sentinel.id, alerts: account.alerts, settings: { zone: "local", design: "h=500" } }), owner: "me", agreed: account, version: "v1" });
  const stranger = fleet([paz], { owner: "other", agreed: saved([paz]), version: "x", alerts: { [paz.id]: group(kp("z")) } });
  assert.deepEqual(joinAccount(stranger, "me", account, "v1"), { ...account, owner: "me", agreed: account, version: "v1" });
  // With nothing saved yet, a guest keeps everything and what another account left does not count.
  assert.deepEqual(joinAccount(guest, "me", nothing, null), { ...guest, owner: "me", agreed: nothing }); assert.deepEqual(joinAccount(stranger, "me", nothing, null), { ...emptyFleet, owner: "me", agreed: nothing });
});

test("coming back joins what was left to save with what changed elsewhere", () => {
  const agreed = saved([iss, hubble]), mine = fleet([iss, hubble, paz], { selected: paz.id, owner: "me", agreed, version: "v1" });
  assert.deepEqual(joinAccount(mine, "me", saved([hubble, sentinel]), "v2").items, [hubble, sentinel, paz]);
  // Versions that took no note of the last agreement only have a copy of the account, unless it never got there.
  const copy = { ...mine, agreed: null, version: null };
  assert.deepEqual(joinAccount(copy, "me", saved([hubble]), "v2").items, [hubble]); assert.deepEqual(joinAccount(copy, "me", nothing, null).items, mine.items);
  // On opening, the chosen one is that of the last device. With the page open it stays as it is.
  const quiet = fleet([iss, hubble], { owner: "me", agreed, version: "v1" }), elsewhere = { ...agreed, selected: hubble.id };
  assert.equal(joinAccount(quiet, "me", elsewhere, "v2").selected, hubble.id); assert.equal(joinAccount(quiet, "me", elsewhere, "v2", true).selected, iss.id); assert.equal(joinAccount(quiet, "me", saved([hubble]), "v2", true).selected, hubble.id);
  // Undoing a removal still finds the alerts, and removing the satellite on another device takes them away.
  const removed = removeItem({ ...quiet, alerts: { [iss.id]: group(kp("a")) } }, iss.id);
  assert.deepEqual(joinAccount(removed, "me", agreed, "v2").alerts, { [iss.id]: group(kp("a")) }); const watched = { alerts: { [iss.id]: group(kp("a")) } }; assert.deepEqual(joinAccount({ ...quiet, ...watched, agreed: { ...agreed, ...watched } }, "me", saved([hubble]), "v2").alerts, {});
});

/* ---------- The browser ---------- */

test("every change starts from what another tab has written", () => {
  const disk = new Map(), open = () => createFleetStore({ get: key => disk.get(key) ?? null, set: (key, value) => { disk.set(key, value); } });
  const one = open(), two = open(); let drawn = 0; one.subscribe(() => { drawn++; });
  assert.equal(one.get().ready, false); one.refresh(); two.refresh(); assert.equal(one.get().ready, true); assert.equal(drawn, 1);
  one.change(all => addItem(all, iss)); two.change(all => addItem(all, hubble)); assert.deepEqual(two.get().fleet.items, [iss, hubble], "it had not heard of the first one");
  one.refresh(); assert.deepEqual(one.get().fleet.items, [iss, hubble]); drawn = 0; one.refresh(); one.change(all => selectItem(all, hubble.id)); assert.equal(drawn, 0, "nothing new, nothing drawn");
  disk.clear(); one.refresh(); assert.deepEqual(one.get().fleet.items, [iss, hubble], "clearing the storage does not empty an open page");
});

test("a browser that refuses storage keeps the list for as long as the page", () => {
  const no = () => { throw new Error("no"); }, store = createFleetStore({ get: no, set: no });
  store.change(all => addItem(all, iss)); store.change(all => addItem(all, hubble)); store.refresh(); assert.deepEqual(store.get().fleet.items, [iss, hubble]);
  // One that is full keeps what it had, which is older than the page.
  const full = createFleetStore({ get: now(fleet([paz])), set: no }); full.change(all => addItem(all, iss)); full.refresh(); assert.deepEqual(full.get().fleet.items, [paz, iss]);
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
