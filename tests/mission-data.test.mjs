import test from "node:test";
import assert from "node:assert/strict";
import { getHistory, outOfRange } from "../src/lib/mission-data.ts";

test("the dashboard and planner only forecast recent near-circular LEO orbits", () => {
  const sample = { day: 100, orbit: { altitudeKm: 420, eccentricity: 0.002 } };
  assert.equal(outOfRange(sample, 120), null);
  assert.equal(outOfRange(sample, 131), "old");
  assert.equal(outOfRange({ ...sample, orbit: { ...sample.orbit, altitudeKm: 155 } }, 120), "low");
  assert.equal(outOfRange({ ...sample, orbit: { ...sample.orbit, eccentricity: 0.15 } }, 120), "far");
});

test("rapid navigation shares a history load and failures can be retried", async t => {
  const response = { id: 25544, sets: { t: [100] } };
  const fetcher = t.mock.method(globalThis, "fetch", async () => Response.json(response));
  fetcher.mock.mockImplementationOnce(async () => Response.json({ ...response, id: 41335 }));
  const first = getHistory(25544);
  assert.equal(first, getHistory(25544));
  await assert.rejects(first, /No public orbit/);
  assert.deepEqual(await getHistory(25544), response);
  assert.equal(fetcher.mock.callCount(), 2);
});
