import test from "node:test";
import assert from "node:assert/strict";
import { turned } from "../src/lib/drag-model.ts";
import { estimateDrag, kinAt, kindOf, readUsual } from "../src/lib/drag-source.ts";
import { sourceOf } from "../src/lib/drag-words.ts";
import { near, plain, usual, usualFile } from "./drag-helpers.mjs";

test("the list of Starlinks is read, and a damaged one is refused", () => {
  assert.ok(usual.kinds.size > 10_000);
  const first = usual.kinds.get(44714);
  assert.equal(first.name, "STARLINK-1008"); assert.equal(first.model, "Starlink V1.0"); assert.ok(first.massKg > 200 && first.massKg < 300 && first.ispS > 1000);
  for (const { id, name, family } of usual.kinds.values()) if (!Number.isSafeInteger(id) || !/^STARLINK-\d+$/.test(name) || !family.coefficient.length) assert.fail(`${id} ${name}`);
  assert.throws(() => readUsual({ ...usualFile, version: 2 }), /Unsupported/); assert.throws(() => readUsual(null), /Unsupported/);
  assert.throws(() => readUsual({ ...usualFile, starlink: { ...usualFile.starlink, model: usualFile.starlink.model.slice(1) } }), /Unsupported/);
});

test("a Starlink launched after the list was made counts as one of the newest", () => {
  const known = kindOf(usual, 44714, "anything"), later = kindOf(usual, 999_999, "STARLINK-99999");
  assert.equal(known.name, "STARLINK-1008"); assert.equal(later.id, 999_999); assert.equal(later.name, "STARLINK-99999"); assert.equal(later.model, usual.newest.model);
  assert.equal(kindOf(usual, 25544, "ISS (ZARYA)"), null); assert.equal(kindOf(usual, 25544), null);
});

test("what satellites like it lose depends on the altitude, and is followed on the way down", () => {
  const kind = usual.kinds.get(44714), { family } = kind;
  assert.ok(family.altitude_km.every((h, k) => k === 0 || h > family.altitude_km[k - 1]) && family.satellites > 30);
  family.altitude_km.forEach((h, k) => near(kinAt(kind, h).coefficient, family.coefficient[k], 1e-9, `${h} km`));
  const { turning, coefficient } = kinAt(kind, 400), [low] = family.altitude_km;
  assert.equal(turned({ altitudeKm: 400, turning }), 1); near(coefficient * turned({ altitudeKm: low, turning }), family.coefficient[0], 1e-9);
  assert.equal(turned({ altitudeKm: 400 }), 1);
});

test("the drag comes from its own orbit, from others like it or from a usual satellite, in this order", () => {
  const kind = usual.kinds.get(44714), fit = { coefficient: 0.02, spread: 0.1 }, nothing = { coefficient: null, spread: null }, { typical } = usual;
  const typed = estimateDrag(usual, kind, 400, fit, 0.05);
  assert.deepEqual(typed, { source: "size", coefficient: 0.05, spread: null, doubt: 1 }, "the numbers of the user go first");
  const own = estimateDrag(usual, kind, 400, fit);
  assert.equal(own.source, "measured"); assert.equal(own.coefficient, 0.02); assert.equal(own.spread, 0.1); assert.equal(own.doubt, 1); assert.ok(own.turning);
  assert.equal(estimateDrag(usual, null, 400, fit).turning, undefined);
  for (const missing of [nothing, null]) {
    const kin = estimateDrag(usual, kind, 400, missing);
    assert.equal(kin.source, "kin"); assert.equal(kin.coefficient, kinAt(kind, 400).coefficient); assert.ok(kin.spread >= 0.2 && kin.doubt === 1 + kin.spread);
    const other = estimateDrag(usual, null, 400, missing);
    assert.equal(other.source, "typical"); assert.equal(other.coefficient, typical.coefficient); near(other.doubt ** 2, typical.high / typical.low, 1e-9);
  }
  assert.ok(typical.low < typical.coefficient && typical.coefficient < typical.high && typical.satellites >= 30);
});

test("the page says where the drag comes from, and why it is not that of the satellite", () => {
  const kind = usual.kinds.get(44714), say = (estimate, fit, of = null) => { const { title, why, text } = sourceOf(estimate, fit, of, usual); return { title, why, text: plain(text) }; };
  const none = { coefficient: null, spread: null }, typical = estimateDrag(usual, null, 500, none), own = estimateDrag(usual, null, 500, { coefficient: 0.02, spread: 0.1 });
  assert.match(say(typical, { problem: "short" }).why, /too little time/); assert.match(say(typical, { problem: "thrust" }).why, /too often/); assert.match(say(typical, null).why, /not available/);
  assert.match(say(typical, null).text, /^We use the middle value of \d+ satellites chosen at random\. Two out of three feel between 0\.\d+ and 1\.\d+ times this\. Its mass and frontal area would narrow it down\.$/);
  const kin = say(estimateDrag(usual, kind, 400, none), { problem: "thrust" }, kind);
  assert.equal(kin.title, "Drag of other satellites like it"); assert.match(kin.text, /other first-generation Starlink satellites .* within \d+% of this\.$/);
  const measured = method => say(own, { problem: null, method, usedMonths: 2.96 });
  assert.equal(measured("falling").why, undefined); assert.match(measured("falling").text, /between boosts in the last three years/);
  assert.match(measured("boosts").text, /altitude its boosts win back/); assert.match(measured("recent").text, /^In the last 90 days it has lost altitude in step with the air/);
  assert.equal(say(estimateDrag(usual, null, 500, none, 0.03), null).title, "Drag from the mass and area you entered");
});
