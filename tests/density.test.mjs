import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareDensityInputs, parseGfzIndex } from '../src/lib/density-inputs.ts';
import { computeDensityGrid, getDensityModel } from '../src/lib/density-model.ts';

const now = Date.parse('2026-09-15T10:00:00Z');
const day = 86400000, interval = 10800000;
function feeds() {
  const today = Math.floor(now / day) * day;
  const solar = { Fobs: [], datetime: [] };
  for (let i = 90; i >= 1; i--) { solar.datetime.push(new Date(today - i * day).toISOString()); solar.Fobs.push(100 + i); }
  const geomagnetic = { ap: [], datetime: [], status: [] };
  for (let i = 30; i >= 0; i--) {
    geomagnetic.datetime.push(new Date(Math.floor(now / interval) * interval - i * interval).toISOString());
    geomagnetic.ap.push(i + 2); geomagnetic.status.push('pre');
  }
  return { solar, geomagnetic };
}

test('compiled NRLMSISE-00 matches original published GTD7 test in SI units', async () => {
  const m = await getDensityModel();
  const value = m._heliosat_density(172, 29000, 400, 60, -70, 16, 150, 150, 4, 0, 0, 0, 0, 0, 0, 0);
  // Upstream DOCUMENTATION test output: 4.074714e-15 g/cm³ = 4.074714e-12 kg/m³.
  assert.ok(Math.abs(value / 4.074714e-12 - 1) < 1e-6);
});

test('portable JavaScript agrees with independently compiled native C over altitude and geomagnetic extremes', async () => {
  const m = await getDensityModel();
  const refs = JSON.parse(readFileSync(new URL('../src/lib/density-model-source/native-reference.json', import.meta.url), 'utf8'));
  for (const ref of refs) assert.ok(Math.abs(m._heliosat_density(...ref.input) / ref.density_kg_m3 - 1) < 1e-10);
});

test('GFZ inputs preserve the previous day, a complete causal 81-day average and 57h ap history', () => {
  const { solar, geomagnetic } = feeds();
  const { inputs, stale } = prepareDensityInputs(solar, geomagnetic, now, now);
  assert.equal(inputs.f107_sfu, 101);
  assert.equal(inputs.f107a_sfu, 141);
  assert.equal(inputs.f107_date, '2026-09-14');
  assert.equal(inputs.ap, 2);
  assert.equal(inputs.ap_status, 'provisional');
  assert.equal(inputs.ap_history.length, 7);
  assert.deepEqual(inputs.ap_history.slice(1), [2, 3, 4, 5, 9.5, 17.5]);
  assert.equal(stale, false);
  assert.equal(inputs.ap_held_intervals, 0);
});

test('missing recent ap is explicitly persisted, stale indices are labelled, old data and historical holes are rejected', () => {
  const { solar, geomagnetic } = feeds();
  const missingLatest = structuredClone(geomagnetic);
  for (const array of Object.values(missingLatest)) array.pop();
  const held = prepareDensityInputs(solar, missingLatest, now, now);
  assert.equal(held.inputs.ap_held_intervals, 1);
  assert.equal(held.inputs.ap, 3);
  assert.ok(held.warnings.some(s => s.includes('held')));
  for (const array of Object.values(missingLatest)) array.pop();
  assert.equal(prepareDensityInputs(solar, missingLatest, now, now).stale, true);
  for (const array of Object.values(missingLatest)) array.splice(-3);
  assert.throws(() => prepareDensityInputs(solar, missingLatest, now, now), /last 12 hours/);
  geomagnetic.ap[18] = null;
  assert.throws(() => prepareDensityInputs(solar, geomagnetic, now, now), /missing interval|previous complete/);
});

test('invalid, future and missing solar observations cannot silently become a plausible density input', () => {
  const { solar, geomagnetic } = feeds();
  solar.Fobs[15] = null;
  assert.throws(() => prepareDensityInputs(solar, geomagnetic, now, now), /81 complete/);
  assert.deepEqual(parseGfzIndex({ ap: [null, -1, 401, 5], datetime: Array(4).fill('2026-09-16T00:00:00Z') }, 'ap', now), []);
});

test('global grid has physical SI density, altitude dependence, invariant poles and identical meridian edges', async () => {
  const { solar, geomagnetic } = feeds();
  const { inputs } = prepareDensityInputs(solar, geomagnetic, now, now);
  const grid = await computeDensityGrid(now, inputs);
  const nx = grid.longitudes.length, ny = grid.latitudes.length, plane = nx * ny;
  assert.deepEqual(grid.altitudes_km, [250, 300, 400, 500, 600, 700, 800]);
  assert.equal(grid.longitudes[0], -180); assert.equal(grid.longitudes.at(-1), 180);
  assert.equal(grid.log10_density_kg_m3.length, plane * 7);
  assert.ok(grid.log10_density_kg_m3.every(v => Number.isFinite(v) && v > -18 && v < -7));
  for (let alt = 0; alt < 7; alt++) {
    for (let lat = 0; lat < ny; lat++) {
      const offset = alt * plane + lat * nx;
      assert.equal(grid.log10_density_kg_m3[offset], grid.log10_density_kg_m3[offset + nx - 1]);
      if (lat === 0 || lat === ny - 1) assert.ok(grid.log10_density_kg_m3.slice(offset, offset + nx).every(v => v === grid.log10_density_kg_m3[offset]));
      if (alt > 0) assert.ok(grid.log10_density_kg_m3[offset] < grid.log10_density_kg_m3[offset - plane]);
    }
  }
});
