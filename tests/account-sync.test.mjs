import test from "node:test";
import assert from "node:assert/strict";
import { createSync } from "../src/lib/account-sync.ts";
import { addItem, emptyFleet, EXAMPLES, nothing, removeItem, savedOf, selectItem } from "../src/lib/fleet.ts";

const [iss, hubble, sentinel, paz] = EXAMPLES, ids = value => value.items.map(item => item.id);
const settle = async () => { for (let k = 0; k < 40; k++) await Promise.resolve(); };

/** An account that only accepts changes to its latest version, as the database does. */
function server(saved = null) {
  const state = { saved: saved ?? nothing, version: saved ? 1 : 0, reads: 0, writes: 0, down: false, before: null };
  const answer = () => { if (state.down) throw new Error("down"); };
  return Object.assign(state, {
    read: async () => { state.reads++; answer(); return { saved: state.saved, version: state.version ? `v${state.version}` : null }; },
    write: async (next, version) => { answer(); await state.before?.(); if (version !== (state.version ? `v${state.version}` : null)) return null; state.writes++; state.saved = next; return `v${++state.version}`; },
    /** Another device saves something. */
    elsewhere: change => { state.saved = savedOf(change({ ...emptyFleet, ...state.saved })); state.version++; },
  });
}
/** A browser: its list outlives the page, and the page can be opened again. */
function browser(remote, fleet = emptyFleet) {
  const said = [], device = { fleet, said, sync: null };
  const store = { get: () => ({ fleet: device.fleet }), change: update => { device.fleet = update(device.fleet); device.sync.changed(); } };
  return Object.assign(device, { change: store.change, open: async () => { device.sync?.stop(); device.sync = createSync("me", remote, store, saving => { if (said.at(-1) !== saving) said.push(saving); }); await device.sync.start(); } });
}
const timers = t => t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 }), pass = async (t, ms) => { await settle(); t.mock.timers.tick(ms); await settle(); };

test("what a guest chose goes to a new account, and later changes follow in one go", async t => {
  timers(t); const remote = server(), here = browser(remote, addItem(emptyFleet, iss)); await here.open();
  assert.deepEqual(ids(remote.saved), [iss.id]); assert.equal(here.said.at(-1), "saved"); assert.equal(here.fleet.owner, "me");
  here.change(all => addItem(all, hubble)); here.change(all => addItem(all, sentinel)); assert.equal(here.said.at(-1), "saving"); await pass(t, 1000);
  assert.deepEqual(ids(remote.saved), [iss.id, hubble.id, sentinel.id]); assert.equal(remote.writes, 2); assert.equal(remote.reads, 1, "it knows the version, so it does not have to ask"); assert.equal(here.said.at(-1), "saved");
  await pass(t, 60_000); assert.equal(remote.writes, 2, "nothing else to save");
});

test("closing the page before it was saved loses nothing, neither what was added nor what was removed", async t => {
  timers(t); const remote = server(savedOf([iss, hubble].reduce((all, item) => addItem(all, item), emptyFleet))), here = browser(remote); await here.open();
  here.change(all => addItem(all, paz)); here.change(all => removeItem(all, iss.id)); here.sync.stop(); await pass(t, 5000); assert.deepEqual(ids(remote.saved), [iss.id, hubble.id]);
  remote.elsewhere(all => addItem(all, sentinel)); await here.open();
  assert.deepEqual(ids(remote.saved), [hubble.id, sentinel.id, paz.id]); assert.deepEqual(ids(here.fleet), ids(remote.saved));
});

test("two devices open at once end up with the same, whoever is faster", async t => {
  timers(t); const remote = server(), one = browser(remote), two = browser(remote); await one.open(); await two.open();
  one.change(all => addItem(all, iss)); await pass(t, 1000); two.change(all => addItem(all, hubble)); await pass(t, 1000);
  assert.deepEqual(ids(remote.saved), [iss.id, hubble.id]); assert.deepEqual(ids(two.fleet), [iss.id, hubble.id]);
  // Another device gets there between reading and writing.
  let once = true; remote.before = () => { if (once) { once = false; remote.elsewhere(all => addItem(all, paz)); } };
  two.change(all => removeItem(all, iss.id)); await pass(t, 1000); assert.deepEqual(ids(remote.saved), [hubble.id, paz.id]);
  await pass(t, 20_000); one.sync.refresh(); await settle(); assert.deepEqual(ids(one.fleet), [hubble.id, paz.id]);
});

test("without an answer nothing is lost, it says so and it tries again", async t => {
  timers(t); const remote = server(savedOf(addItem(emptyFleet, iss))), here = browser(remote, addItem(emptyFleet, paz)); remote.down = true; await here.open();
  assert.equal(here.said.at(-1), "failed"); assert.deepEqual(ids(here.fleet), [paz.id]); assert.equal(here.fleet.owner, null);
  here.change(all => addItem(all, hubble)); await pass(t, 1000); assert.equal(here.said.at(-1), "failed"); assert.equal(remote.writes, 0);
  remote.down = false; await pass(t, 10_000); assert.deepEqual(ids(remote.saved), [iss.id, paz.id, hubble.id]); assert.equal(here.said.at(-1), "saved");
  // The connection comes back before the next try.
  remote.down = true; here.change(all => addItem(all, sentinel)); await pass(t, 1000); remote.down = false; here.sync.refresh(); await settle(); assert.ok(ids(remote.saved).includes(sentinel.id));
});

test("a change made while the account is answering is kept", async t => {
  timers(t); const remote = server(savedOf(addItem(emptyFleet, iss))), here = browser(remote, addItem(emptyFleet, paz)), read = remote.read; let answer;
  remote.read = async () => { const now = await read(); await new Promise(resolve => { answer = resolve; }); return now; };
  const opening = here.open(); await settle(); here.change(all => addItem(all, hubble)); answer(); await opening; assert.deepEqual(ids(remote.saved), [iss.id, paz.id, hubble.id]);
  // The same while it is being written.
  let changed = false; remote.before = () => { if (!changed) { changed = true; here.change(all => addItem(all, sentinel)); } };
  here.change(all => removeItem(all, paz.id)); await pass(t, 1000); assert.deepEqual(ids(remote.saved), [iss.id, hubble.id, sentinel.id]); assert.equal(here.said.at(-1), "saved");
});

test("leaving the page does not wait, and coming back does not ask at every blink", async t => {
  timers(t); const remote = server(), here = browser(remote); await here.open();
  here.change(all => addItem(all, iss)); here.sync.flush(); await settle(); assert.deepEqual(ids(remote.saved), [iss.id]);
  const { reads } = remote; here.sync.refresh(); await settle(); assert.equal(remote.reads, reads); await pass(t, 11_000); here.sync.refresh(); await settle(); assert.equal(remote.reads, reads + 1); assert.equal(remote.writes, 1);
});

test("the chosen satellite follows to the next device, and does not jump on an open page", async t => {
  timers(t); const both = [iss, hubble].reduce((all, item) => addItem(all, item), emptyFleet), remote = server(savedOf(both)), one = browser(remote), two = browser(remote); await one.open(); await two.open();
  one.change(all => selectItem(all, iss.id)); await pass(t, 1000); await pass(t, 20_000); two.sync.refresh(); await settle(); assert.equal(two.fleet.selected, hubble.id);
  const three = browser(remote); await three.open(); assert.equal(three.fleet.selected, remote.saved.selected);
});

test("signing out stops everything, and signing in again brings what was done in between", async t => {
  timers(t); const remote = server(savedOf(addItem(emptyFleet, iss))), here = browser(remote); await here.open(); here.sync.stop(); assert.equal(here.said.at(-1), "off");
  here.change(all => addItem(all, hubble)); here.sync.flush(); here.sync.refresh(); await pass(t, 60_000); assert.deepEqual(ids(remote.saved), [iss.id]);
  await here.open(); assert.deepEqual(ids(remote.saved), [iss.id, hubble.id]);
});

test("an account that never accepts a change is not asked for ever", async t => {
  timers(t); const remote = server(savedOf(addItem(emptyFleet, iss))), here = browser(remote); await here.open(); remote.write = async () => null; const { reads } = remote;
  here.change(all => addItem(all, hubble)); await pass(t, 1000); assert.equal(here.said.at(-1), "failed"); assert.ok(remote.reads - reads <= 6); assert.deepEqual(ids(here.fleet), [iss.id, hubble.id]);
});
