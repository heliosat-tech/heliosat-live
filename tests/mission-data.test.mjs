import test from "node:test";
import assert from "node:assert/strict";
import { getHistory, getJson, getOrbits, getSummary } from "../src/lib/mission-data.ts";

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

test("a summary for another satellite is not taken for good", async t => {
  t.mock.method(globalThis, "fetch", async url => Response.json({ id: String(url).endsWith("id=1") ? 2 : 3 }));
  await assert.rejects(getSummary(1), /No public orbit/); assert.deepEqual(await getSummary(3), { id: 3 });
});

test("the same satellites always ask for the same address, in any order", async t => {
  const fetcher = t.mock.method(globalThis, "fetch", async () => Response.json({ tles: [] }));
  await Promise.all([getOrbits([41335, 25544, 41335]), getOrbits([25544, 41335])]);
  assert.deepEqual(fetcher.mock.calls.map(call => call.arguments[0]), ["/api/tle?ids=25544,41335"]);
});

test("what the server says about a failure reaches the reader", async t => {
  const fetcher = t.mock.method(globalThis, "fetch", async () => Response.json({ error: "The public archive is busy." }, { status: 503 }));
  await assert.rejects(getJson("/x"), /The public archive is busy\./);
  fetcher.mock.mockImplementation(async () => new Response("<html>", { status: 200 }));
  await assert.rejects(getJson("/x"), /No answer/);
});
