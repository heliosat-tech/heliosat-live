import assert from 'node:assert/strict';
import test from 'node:test';
import type { SatelliteTLE } from './celestrakService';
import { stillLocates } from './satellitePropagationService';

const orbit = (name: string, line1: string, line2: string): SatelliteTLE => ({ name, line1, line2, source: 'CelesTrak' });
const iss = orbit('ISS (ZARYA)', '1 25544U 98067A   26062.50000000  .00012000  00000+0  22000-3 0  9990', '2 25544  51.6300 120.0000 0005000  80.0000 280.0000 15.49000000    15');
const at = (day: number) => new Date(Date.UTC(2026, 0, 0) + day * 86_400_000);

test('a public orbit tells where its satellite is for a week', () => {
  assert.equal(stillLocates(iss, at(62.5)), true); assert.equal(stillLocates(iss, at(69.4)), true);
  assert.equal(stillLocates(iss, at(69.6)), false); assert.equal(stillLocates(iss, at(61.4)), false, 'nor long before it was measured');
  assert.equal(stillLocates({ ...iss, line1: 'nothing' }, at(62.5)), false);
});

test('an orbit that takes the satellite off its own height is not believed', () => {
  // A made-up satellite about to re-enter, whose orbit says that it climbs 115 km a day.
  const last = orbit('ABOUT TO FALL', '1 90001U 26001A   26300.25000000 -.21000000  42000-5 -62000-2 0  9990', '2 90001  65.0000 100.0000 0009000  90.0000  45.0000 16.27000000    15');
  assert.equal(stillLocates(last, at(300.25)), true); assert.equal(stillLocates(last, at(300.7)), false);
  // Far from the Earth its height says nothing about it, because the Moon and the Sun move the orbit as well.
  const far = orbit('FAR', '1 37753U 11036A   26062.50000000 -.00000050  00000+0  00000+0 0  9990', '2 37753  56.0000 120.0000 0120000  80.0000 280.0000  2.00560000    15');
  assert.equal(stillLocates(far, at(62.9)), true);
});
