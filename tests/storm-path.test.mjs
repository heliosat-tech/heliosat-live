import assert from "node:assert/strict";
import test from "node:test";
import { extraOf, lossWithAp, typicalFlyer } from "../src/lib/drag-ahead.ts";
import { airDots, CALM_DAY, dayLine, dots, edge, edgeAt, MAY_2024, minutesAhead, nightLine, shieldOf, stepsOf, stormOf, threadAt, wayIn, wayOf } from "../src/lib/storm-path.ts";
import { near, plain, solar, sun, table } from "./drag-helpers.mjs";

const loss = extra => ({ day: 0, loss: 20 * (1 + extra), calm: 20 }), says = (moment, step) => { const { value, note, text } = stepsOf({ speed: null, density: null, bz: null, kp: null, level: null, loss: null, ...moment }, "500 km")[step]; return plain([value, note, text].filter(Boolean).join(" | ")); };
const MOMENTS = [CALM_DAY, { speed: 575, density: 6, bz: -3 }, MAY_2024, { speed: null, density: null, bz: null }], GROUND = 3.5;

test("each step of the way says its reading and what it means", () => {
  assert.match(says(CALM_DAY, 0), /^350 km\/s \| Usual speed \| .*about 5 days to get here\.$/); assert.match(says(MAY_2024, 0), /^744 km\/s \| Very fast \| .*about 2 days/); assert.match(says({ speed: 1900 }, 0), /about 1 day to get here/);
  assert.match(says(CALM_DAY, 1), /^Points north \| Bz 2\.0 nT \| .*leaves it closed/); assert.match(says(MAY_2024, 1), /^Points south \| Bz −31\.0 nT \| .*opens it/); assert.match(says({ bz: -0.3 }, 1), /^Hardly any \| Bz −0\.3 nT \| .*too weak/);
  assert.match(says(CALM_DAY, 2), /^Kp 1\.0 \| Quiet \|/); assert.match(says(MAY_2024, 2), /^Kp 9\.0 \| Extreme storm \|/);
  // Nothing about a direction or an amount that nobody has measured.
  assert.deepEqual([0, 1, 2, 3].map(step => stepsOf({ speed: null, density: null, bz: null, kp: null, level: null, loss: null }, "500 km")[step].value), [null, null, null, null]);
  assert.equal(says({}, 0), "The Sun blows it all the time."); assert.match(says({}, 1), /If it points south .* if it points north/); assert.match(says({ kp: 7, level: 3 }, 3), /^Storms heat it and it swells/);
});

test("the air is told apart from the storm that heats it, because it takes hours to follow", () => {
  assert.match(says({ kp: 6, level: 2, loss: loss(0.4) }, 3), /^40% more drag \| at 500 km \| The storm heats it/); assert.match(says({ kp: 3, level: 0, loss: loss(0.4) }, 3), /still hot and swollen from the last storm/);
  assert.match(says({ kp: 6, level: 2, loss: loss(0.02) }, 3), /^Usual drag \| .*takes hours to heat it/); assert.match(says({ kp: 2, level: 0, loss: loss(0.02) }, 3), /^Usual drag \| .*stays thin/);
  // NOAA's own level goes before the one of the index, which can be what it expects of the next hours.
  assert.match(says({ kp: 4.67, level: 0 }, 2), /^Kp 4\.7 \| Close to a storm \|/); assert.match(says({ kp: 4.67, level: 1 }, 2), /Minor storm/); assert.deepEqual([stormOf({ kp: 7, level: null }), stormOf({ kp: 7, level: 0 }), stormOf({ kp: null, level: null })], [3, 0, 0]);
});

test("the direction of the field and the notice that the satellites give", () => {
  assert.deepEqual([-31, -0.5, 0, 0.5, 2].map(wayOf), ["south", "neither", "neither", "neither", "north"]); near(minutesAhead(500), 50, 1e-9);
});

test("the shield is where the published model puts it, and a storm squeezes it", () => {
  // Shue and others (1998), with a pressure of 2 nPa and no field towards either pole.
  const usual = shieldOf({ speed: 400, density: 2 / (1.94e-6 * 400 ** 2), bz: 0 }); near(usual.nose, 10.25, 0.01); near(usual.flare, 0.59, 0.01); near(edgeAt(usual, 0), usual.nose, 1e-9); near(edgeAt(usual, Math.PI / 2), usual.nose * 2 ** usual.flare, 1e-9);
  const [calm, minor, great] = MOMENTS.map(shieldOf); assert.ok(calm.nose > minor.nose && minor.nose > great.nose); near(great.nose, 5.3, 0.03); assert.ok(shieldOf({ speed: 1200, density: 60, bz: -50 }).nose > 3.5 && shieldOf({ speed: 250, density: 0.1, bz: 20 }).nose < 16, "it stays in the picture in the worst and in the calmest of days");
});

test("the wind goes round the shield without ever crossing it", () => {
  for (const moment of MOMENTS) {
    const shield = shieldOf(moment), thread = threadAt(shield), outline = edge(shield, 0, 40), heights = [0.5, 2, 5, 10, 18];
    // Its height at the points of the shield itself, and that no thread catches up with the next one.
    for (const [x, y] of outline) { const at = heights.map(far => thread(x, far)); assert.ok(at[0] >= y - 0.02, `${at[0]} is inside ${y} at ${x}`); assert.ok(at.every((value, k) => k === 0 || value > at[k - 1])); }
    for (const far of heights) near(thread(shield.nose + 12, far), far, 0.001, "far from the Earth it goes straight");
  }
});

test("the lines of the field of the Earth stay inside the shield and touch the ground", () => {
  for (const moment of MOMENTS) {
    const shield = shieldOf(moment), inside = ([x, y]) => Math.hypot(x, y) <= edgeAt(shield, Math.atan2(Math.abs(y), x)) * 1.001;
    for (const size of [0.42, 0.62, 0.82, 0.96]) { const line = dayLine(shield, size, GROUND); assert.ok(line.every(inside)); if (line.length) { near(Math.hypot(...line[0]), GROUND, 0.25); near(line.at(-1)[0], size * shield.nose, 1e-9); } }
    for (const size of [0.05, 0.35, 0.8, 1.4]) { const line = nightLine(size, GROUND); near(Math.hypot(...line[0]), GROUND, 1e-6); assert.ok(line.every(([x, y]) => x <= 0 && y >= -1e-9) && line.every(inside)); }
    const way = wayIn(shield, 0.93, GROUND); assert.ok(way.every(inside)); near(Math.hypot(...way.at(-1)), GROUND, 1e-6); assert.ok(way.at(-1)[1] > 0.9 * GROUND, "it ends near the pole");
  }
  assert.deepEqual(dayLine(shieldOf(MAY_2024), 0.42, GROUND), [], "there is no room for a line between the ground and a squeezed shield");
});

test("chance is the same every time, and seeds in a row do not look alike", () => {
  assert.deepEqual(dots(5, 9), dots(5, 9)); const first = Array.from({ length: 200 }, (_, seed) => dots(1, seed)[0]); assert.ok(first.every(value => value >= 0 && value < 1));
  const mean = first.reduce((sum, value) => sum + value, 0) / 200, spread = first.reduce((sum, value) => sum + (value - mean) ** 2, 0), next = first.slice(1).reduce((sum, value, k) => sum + (value - mean) * (first[k] - mean), 0); near(mean, 0.5, 0.12); assert.ok(Math.abs(next / spread) < 0.2);
});

test("a storm adds dots of air in the share that drag grows, and moves none of the usual ones", () => {
  const calm = airDots(298, 228, 128, 0); assert.equal(calm.added.length, 0); assert.ok(calm.usual.length > 100);
  for (const size of [[298, 228, 128], [326, 150, 82], [690, 150, 82]]) for (const extra of [0.1, 0.4, 1.45]) { const { usual, added } = airDots(...size, extra); assert.deepEqual(usual, airDots(...size, 0).usual); const due = extra * usual.length; assert.ok(Math.abs(added.length - due) <= Math.max(3, 0.1 * due), `${added.length} instead of ${due} in ${size}`); }
  const below = height => calm.usual.filter(([, y]) => y < height).length; assert.ok(below(60) > calm.usual.length / 2, "most of the air is near the ground"); assert.deepEqual(airDots(0, 228, 128, 1), { usual: [], added: [] });
});

test("drag with the storms of another day", () => {
  const model = { table, file: solar, sun }, flyer = typicalFlyer(500, 0.024), [none, minor, great] = [undefined, 48, MAY_2024.ap].map(ap => lossWithAp(model, flyer, ap));
  assert.ok(Math.abs(extraOf(none)) < 1e-9); assert.equal(none.calm, great.calm); assert.ok(minor.loss > none.loss && great.loss > minor.loss); assert.ok(extraOf(great) > 0.8 && extraOf(great) < 3, `${extraOf(great)}`);
});
