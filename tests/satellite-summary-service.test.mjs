import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DAY_MS, isoOf } from "../src/lib/drag-forecast.ts";
import { history, near, tle } from "./drag-helpers.mjs";

// The services keep the fetch that they find when they are loaded, so the invented network has to be there first.
let network = {};
const asked = [];
globalThis.fetch = async url => {
  const name = Object.keys(network).find(part => String(url).includes(part));
  asked.push(String(url));
  if (!name) throw new TypeError("offline");
  return network[name](new URL(url));
};
const { getSatelliteSummary } = await import("../src/lib/satellite-summary-service.ts"), { HistoryError } = await import("../src/lib/orbit-history-service.ts"), { resetCelesTrakServiceForTests } = await import("../src/services/celestrakService.ts");

const today = Math.floor(Date.now() / DAY_MS), past = history(0.021, (day, altitudeKm) => altitudeKm < 519.6 ? 400 : 0, { start: isoOf(today - 405), length: 400 });
const archive = ({ searchParams }) => Response.json({ data: past.sets.t.map((time, k) => { const { line1, line2 } = tle({ id: Number(searchParams.get("id")), time, revs: past.sets.n[k], raan: past.sets.raan[k] }); return { data_source: "spacetrack", satellite_name: "PUBLIC NAME", tle_line1: line1, tle_line2: line2 }; }) });
const present = ({ searchParams }) => { const { name, line1, line2 } = tle({ id: Number(searchParams.get("CATNR")), time: today * DAY_MS, altitudeKm: 519.9, name: "CURRENT NAME" }); return new Response(`${name}\n${line1}\n${line2}\n`); };
const none = () => new Response("No GP data found", { status: 404 }), down = () => new Response("busy", { status: 503 });
beforeEach(() => { network = {}; asked.length = 0; resetCelesTrakServiceForTests(); });

test("the summary joins the archive with the present orbit", async () => {
  network = { "satchecker.cps.iau.org": archive, "celestrak.org": present };
  const summary = await getSatelliteSummary(99010);
  assert.equal(summary.id, 99010); assert.equal(summary.partial, false); assert.equal(summary.day, today); assert.equal(summary.today, today);
  assert.equal(summary.state, "holding"); near(summary.altitudeKm, 519.9, 1e-4); assert.equal(summary.name, "PUBLIC NAME"); assert.ok(summary.boosts.count > 3 && summary.outlook.days.length === 45);
  // Without the feeds of the Sun the last rotation is repeated, and the page says so.
  assert.equal(summary.outlook.official, false);
});

test("without the archive there is still an answer, marked as incomplete", async () => {
  network = { "satchecker.cps.iau.org": down, "celestrak.org": present };
  const summary = await getSatelliteSummary(99011);
  assert.equal(summary.partial, true); assert.equal(summary.state, "unknown"); assert.equal(summary.name, "CURRENT NAME"); assert.equal(summary.drag.source, "typical"); assert.equal(summary.outlook.days.length, 45);
});

test("without the present orbit the archive is enough", async () => {
  network = { "satchecker.cps.iau.org": archive, "celestrak.org": none };
  const summary = await getSatelliteSummary(99012);
  assert.equal(summary.partial, false); assert.equal(summary.day, today - 6);
});

test("a number without any public orbit is told apart from a failure", async () => {
  network = { "satchecker.cps.iau.org": () => Response.json({ data: [] }), "celestrak.org": none };
  await assert.rejects(getSatelliteSummary(99013), error => error instanceof HistoryError && error.status === 404);
  network = { "satchecker.cps.iau.org": down, "celestrak.org": none };
  await assert.rejects(getSatelliteSummary(99014), error => error instanceof HistoryError && error.status === 502);
});

test("the route refuses what is not a catalogue number", async () => {
  const { GET } = await import("../src/app/api/satellite-summary/route.ts");
  for (const id of ["", "0", "abc", "1.5"]) { const response = await GET(new Request(`http://localhost/api/satellite-summary?id=${id}`)); assert.equal(response.status, 400, id); assert.equal(response.headers.get("cache-control"), "no-store"); }
  assert.deepEqual(asked, []);
});
