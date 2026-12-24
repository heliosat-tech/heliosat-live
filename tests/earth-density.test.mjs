import test from 'node:test';
import assert from 'node:assert/strict';
import { densityColor, densityDomain, densityPalette, sampleLogDensity, scientificDensity } from '../src/lib/earth-density.ts';

// A periodic global volume: longitude varies fastest, then latitude, then
// altitude. Pole rows are constant and the ±180° meridian is duplicated.
// Density falls by one order of magnitude per 100 km, on uneven altitude steps.
const grid = {
  latitudes: [-90, 0, 90],
  longitudes: [-180, -90, 0, 90, 180],
  altitudes_km: [200, 300, 500],
  log10_density_kg_m3: [
    -13, -13, -13, -13, -13,
    -12.6, -12.3, -12.2, -12.4, -12.6,
    -12.9, -12.9, -12.9, -12.9, -12.9,
    -14, -14, -14, -14, -14,
    -13.6, -13.3, -13.2, -13.4, -13.6,
    -13.9, -13.9, -13.9, -13.9, -13.9,
    -16, -16, -16, -16, -16,
    -15.6, -15.3, -15.2, -15.4, -15.6,
    -15.9, -15.9, -15.9, -15.9, -15.9,
  ],
};

function close(actual, expected, tolerance = 1e-12) {
  assert.equal(typeof actual, 'number');
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
}

test('reads the alt–lat–lon flattened volume without transposing axes', () => {
  for (const [latitude, longitude, altitude, expected] of [
    [-90, -180, 200, -13],
    [0, -90, 200, -12.3],
    [0, 90, 200, -12.4],
    [90, 0, 200, -12.9],
    [0, 0, 300, -13.2],
    [0, -180, 500, -15.6],
    [90, 90, 500, -15.9],
  ]) close(sampleLogDensity(grid, latitude, longitude, altitude), expected);
});

test('interpolates log density over physical altitude, yielding geometric density interpolation', () => {
  const log = sampleLogDensity(grid, 0, 0, 400);
  close(log, -14.2);
  const density = 10 ** log;
  const geometricMean = Math.sqrt(10 ** -13.2 * 10 ** -15.2);
  close(density / geometricMean, 1);
  const arithmeticMean = (10 ** -13.2 + 10 ** -15.2) / 2;
  assert.ok(density < arithmeticMean / 4, 'Density must not be interpolated arithmetically');
  close(sampleLogDensity(grid, 0, 0, 350), -13.7);
});

test('interpolates jointly across latitude, longitude and altitude', () => {
  // At 200 km the equator is -12.3 at 45° longitude; north pole is -12.9.
  // Halfway north is -12.6, and 50 km higher lowers the log density by 0.5.
  close(sampleLogDensity(grid, 45, 45, 250), -13.1);
});

test('wraps longitudes across the antimeridian and multiple complete rotations', () => {
  for (const longitude of [-540, -180, 180, 540]) {
    close(sampleLogDensity(grid, 0, longitude, 200), -12.6);
  }
  close(sampleLogDensity(grid, 0, 179, 200), -12.4 - 0.2 * 89 / 90);
  close(sampleLogDensity(grid, 0, -179, 200), -12.6 + 0.3 / 90);
  close(sampleLogDensity(grid, 0, -181, 200), sampleLogDensity(grid, 0, 179, 200));
  close(sampleLogDensity(grid, 0, 181, 200), sampleLogDensity(grid, 0, -179, 200));
  close(sampleLogDensity(grid, 0, 765, 200), sampleLogDensity(grid, 0, 45, 200));
  const west = sampleLogDensity(grid, 0, 180 - 1e-6, 200);
  const east = sampleLogDensity(grid, 0, -180 + 1e-6, 200);
  assert.ok(Math.abs(west - east) < 1e-8, 'The periodic seam must remain continuous');
});

test('samples both poles without longitude artefacts or latitude extrapolation', () => {
  for (const longitude of [-180, -137, 0, 77, 180, 720]) {
    close(sampleLogDensity(grid, -90, longitude, 250), -13.5);
    close(sampleLogDensity(grid, 90, longitude, 250), -13.4);
  }
  assert.equal(sampleLogDensity(grid, -90.001, 0, 250), null);
  assert.equal(sampleLogDensity(grid, 90.001, 0, 250), null);
});

test('includes altitude boundaries but never extrapolates beyond the model volume', () => {
  close(sampleLogDensity(grid, 0, 0, 200), -12.2);
  close(sampleLogDensity(grid, 0, 0, 500), -15.2);
  for (const altitude of [0, 199.999, 500.001, 1000]) {
    assert.equal(sampleLogDensity(grid, 0, 0, altitude), null);
  }
});

test('returns unavailable for absent volumes and non-finite sample coordinates', () => {
  for (const volume of [null, undefined]) assert.equal(sampleLogDensity(volume, 0, 0, 300), null);
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.equal(sampleLogDensity(grid, invalid, 0, 300), null);
    assert.equal(sampleLogDensity(grid, 0, invalid, 300), null);
    assert.equal(sampleLogDensity(grid, 0, 0, invalid), null);
  }
  const missing = { ...grid, log10_density_kg_m3: [] };
  assert.equal(sampleLogDensity(missing, 0, 0, 300), null);
});

test('maps a fixed log-density domain to palette stops and clamps its outer edges', () => {
  for (let i = 0; i < densityPalette.length; i++) {
    assert.deepEqual(densityColor(-15 + i, -15, -10), [...densityPalette[i]]);
  }
  assert.deepEqual(densityColor(-20, -15, -10), [...densityPalette[0]]);
  assert.deepEqual(densityColor(-5, -15, -10), [...densityPalette.at(-1)]);
  assert.deepEqual(densityColor(-12.5, -15, -10), [124, 210, 152]);
});

test('encloses every sampled altitude slice in a stable half-decade legend domain', () => {
  assert.deepEqual(densityDomain(grid, 200), [-13, -12]);
  assert.deepEqual(densityDomain(grid, 250), [-13.5, -12.5]);
  assert.deepEqual(densityDomain(grid, 300), [-14, -13]);
  assert.deepEqual(densityDomain(grid, 500), [-16, -15]);
  const uniform = { ...grid, log10_density_kg_m3: grid.log10_density_kg_m3.map(() => -12) };
  assert.deepEqual(densityDomain(uniform, 300), [-12, -11.5], 'Uniform slices still need a nonzero legend range');
  for (const volume of [null, undefined]) assert.deepEqual(densityDomain(volume, 300), [-14, -10]);
  assert.deepEqual(densityDomain(grid, 501), [-14, -10], 'Outside the volume, return the fallback legend');
});

test('formats logarithmic values as physical density and preserves unavailable values', () => {
  assert.equal(scientificDensity(-12), '1.0·10⁻¹²');
  assert.equal(scientificDensity(Math.log10(2.345e-12)), '2.3·10⁻¹²');
  for (const value of [null, undefined, NaN, Infinity, -Infinity]) {
    assert.equal(scientificDensity(value), 'Unavailable');
  }
});
