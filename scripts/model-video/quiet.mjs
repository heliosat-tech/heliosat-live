// How much less than the model's fall satellites really lose when the Sun is very quiet, in each of the eight orbits from which the
// site learned its correction. It follows quiet_sun.mjs of the research repository, with the same satellites and dates, and only
// reads there: node --experimental-strip-types --no-warnings quiet.mjs <lab>
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";

const lab = process.argv[2],
  read = path => readFileSync(join(lab, path)),
  json = path => JSON.parse(read(path)),
  load = name => import(join(lab, "web/lib", name));
const { buildHistory } = await load("orbit-history.ts"),
  { readDragTable } = await load("drag-model.ts"),
  { createSun, dayOf, DAY_MS, fitSatellite } = await load("drag-forecast.ts");
/** The satellites and the dates between which they did not change, as that program writes them. */
const satellites = [
  ...read("research/orbit_history/quiet_sun.mjs")
    .toString()
    .matchAll(/\[(\d+), "([^"]+)", "([^"]+)", "([\d-]+)", "([\d-]+)"\]/g),
].map(([, id, name, orbit, from, to]) => ({ id: Number(id), name, orbit, from: dayOf(from), to: dayOf(to) }));
const NAMES = {
    "swarm-ac": "Swarm A, C",
    "swarm-b": "Swarm B",
    "grace-fo": "GRACE-FO",
    grace: "GRACE",
    champ: "CHAMP",
    hubble: "Hubble",
    "ers-2": "ERS-2",
    iss: "ISS",
  },
  QUIET = 73,
  AWAKE = 100;
const settings = json("web/public/research/drag/model.json"),
  table = readDragTable({ ...settings, quiet: undefined }),
  solar = json("web/public/research/drag/solar.json"),
  sun = createSun(solar, null, Date.parse(`${solar.as_of}T12:00:00Z`));
const median = values => {
  const s = [...values].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const months = ({ id, orbit, from, to }) => {
  const rows = gunzipSync(read(`research/data/orbit_history/tle/${id}.tsv.gz`))
    .toString()
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map(l => l.split("\t"))
    .map(p => ({ epoch: p[0], data_source: p[1], tle_line1: p[4], tle_line2: p[5] }));
  const fit = fitSatellite(table, sun, buildHistory(id, rows, solar.as_of, "local"));
  return fit.months
    .filter(m => m.start / DAY_MS >= from && m.start / DAY_MS < to && m.measured > 0)
    .map(m => ({ orbit, ratio: (m.measured * fit.coefficient) / m.modelled, f81: sun.air(Math.round(m.start / DAY_MS + 15)).f81 }));
};
const all = satellites.flatMap(months);
// The satellite's own B comes from the months with an active Sun, so what is left is what the quiet Sun changes.
const orbits = Object.keys(NAMES).map(orbit => {
  const own = all.filter(m => m.orbit === orbit),
    usual = median(own.filter(m => m.f81 > AWAKE).map(m => m.ratio));
  return [NAMES[orbit], Number((median(own.filter(m => m.f81 < QUIET).map(m => m.ratio)) / usual).toFixed(3))];
});
console.log(JSON.stringify({ curve: settings.quiet.f81.map((f, k) => [f, settings.quiet.factor[k]]), full: settings.quiet.full_below_km, orbits }));
