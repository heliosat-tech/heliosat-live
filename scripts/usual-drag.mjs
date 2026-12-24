// Builds public/research/drag/usual.json: what the drag forecast assumes about a satellite whose own orbit does not show
// its drag, and how far that can be off.
//
//   node --import ./scripts/test-register.mjs scripts/usual-drag.mjs <orbit archive> <random sample> <gcat_satcat.tsv>
//
// The archive holds one <NORAD number>.tsv.gz per satellite with its public orbits (epoch, source, –, –, line 1, line 2). It
// comes from the research repository (research/orbit_history) and stays there, because public orbits must not be passed on.
// Only the figures derived from them are published here.
//
// Starlink satellites thrust almost all the time, so their drag shows when they stop: once retired they come down with the
// air alone. For each of them we compare the altitude lost in steps of ten days with the density model. Their drag depends
// on the height, because below about 400 km they fly edge-on, so the result is a curve for each generation.
// Any other satellite gets the usual value of a random sample.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { buildHistory } from "../src/lib/orbit-history";
import { altitudeFromRevolutions, dragPerCoefficient, nodeLocalTime, readDragTable } from "../src/lib/drag-model";
import { createSun, DAY_MS, fitSatellite } from "../src/lib/drag-forecast";

const here = fileURLToPath(import.meta.url), drag = new URL("../public/research/drag/", import.meta.url), json = name => JSON.parse(readFileSync(new URL(name, drag), "utf8"));
const STEP = 10, STEPS = 12, SINCE_DAYS = 200, PARTS = 5;
const quantile = (values, p) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]; };
const middle = values => { const sorted = [...values].sort((a, b) => a - b), m = sorted.length >> 1; return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2; };
const round = (value, digits = 3) => Number(value.toPrecision(digits));

function catalogue(path) {
  const [head, ...lines] = readFileSync(path, "utf8").split("\n"), keys = head.replace(/^#/, "").split("\t"), rows = [];
  let updated = null;
  for (const line of lines) {
    if (line.startsWith("#")) { updated ??= line.replace("# Updated", "").trim(); continue; }
    const cells = line.split("\t"), row = Object.fromEntries(keys.map((key, k) => [key, (cells[k] ?? "").trim()])), id = Number(row.Satcat);
    const number = /^Starlink (\d+)$/.exec(row.Name)?.[1];
    if (id && number && ["O", "OX"].includes(row.Status)) rows.push({ id, number: Number(number), bus: row.Bus, mass: Number(row.Mass) });
  }
  return { updated, rows };
}
// The two generations, with the names and masses of the catalogue. The first one drew its thrust from krypton and the
// second from argon; 1,500 s is a common figure for thrusters of that size.
const MODELS = [
  { label: "Starlink V1.0", mass_kg: 260, family: 0, is: row => row.bus === "Starlink" && row.mass <= 270 },
  { label: "Starlink V1.5", mass_kg: 300, family: 0, is: row => row.bus === "Starlink" && row.mass > 270 },
  { label: "Starlink V2 Mini", mass_kg: 730, family: 1, is: row => row.bus === "Starlink V2M" },
  { label: "Starlink V2 Mini Optimized", mass_kg: 575, family: 1, is: row => row.bus === "Starlink V2MO" },
  { label: "Starlink V2 Mini Direct to Cell", mass_kg: 960, family: 1, is: row => row.bus === "Starlink V2MD" },
];
const FAMILIES = [{ label: "first-generation Starlink", isp_s: 1500 }, { label: "Starlink V2 Mini", isp_s: 2500 }];
/** Heights (km) at which each curve is read, and how far around. */
const HEIGHTS = [[250, 50], [312, 13], [337, 13], [362, 13], [387, 13], [412, 13], [437, 13], [462, 13], [487, 13], [512, 13], [540, 20]];

function read(path, since = "") {
  const rows = gunzipSync(readFileSync(path)).toString("utf8").split("\n").filter(line => line > since).map(line => { const cell = line.split("\t"); return { epoch: cell[0], data_source: cell[1], tle_line1: cell[4], tle_line2: cell[5] }; });
  return rows;
}

/** Runs in several processes: the last months of a share of the satellites. */
function part(archive, files, now) {
  const table = readDragTable(json("model.json")), sun = createSun(json("solar.json"), null, now), since = new Date(now - SINCE_DAYS * DAY_MS).toISOString();
  for (const file of files) {
    const id = Number(file.split(".")[0]), history = buildHistory(id, read(`${archive}/${file}`, since), "", ""), { t, n, e, i, raan } = history.sets;
    if (t.length < 20 || now - t[t.length - 1] > 10 * DAY_MS) continue;
    const altitude = n.map(altitudeFromRevolutions), days = t.map(ms => ms / DAY_MS), last = days[days.length - 1];
    const near = day => { const k = days.findIndex(value => value >= day), at = k < 0 ? days.length - 1 : k; return middle(altitude.slice(Math.max(0, at - 1), at + 2)); };
    const raises = history.events.filter(event => event.kind === "raise" || event.kind === "raising").map(event => event.end / DAY_MS), steps = [];
    for (let j = 0; j < STEPS && last - (j + 1) * STEP >= days[0]; j++) {
      const to = last - j * STEP, from = to - STEP;
      if (raises.some(day => day > from && day <= to)) break;
      let unit = 0, k = Math.max(0, days.findIndex(value => value >= from));
      for (let day = Math.ceil(from); day < to; day++) {
        while (k < days.length - 1 && days[k + 1] <= day) k++;
        unit += dragPerCoefficient(table, { altitudeKm: altitude[k], eccentricity: e[k], inclinationDeg: i[k], nodeTimeH: nodeLocalTime(raan[k], days[k]) }, sun.air(day)).fall;
      }
      const lost = (near(from) - near(to)) * 1000, ratios = [...steps.map(step => step.lost / step.unit), lost / unit];
      if (lost < 60 || Math.max(...ratios) > 1.6 * Math.min(...ratios)) break;
      steps.push({ lost, unit, altitude: near(to) });
    }
    // Stand 30 days before the end, measure with the method of the site, and look at what happened next.
    let check = null;
    const cut = t.findIndex(ms => ms > (last - 30) * DAY_MS), quiet = !raises.some(day => day > last - 30);
    if (cut > 20 && quiet && now - t[t.length - 1] < 4 * DAY_MS) {
      const past = { ...history, sets: Object.fromEntries(Object.entries(history.sets).map(([key, values]) => [key, values.slice(0, cut)])), events: history.events.filter(event => event.end < t[cut]) };
      const fit = fitSatellite(table, sun, past);
      if (fit.method === "recent") {
        let unit = 0;
        for (let k = cut; k < t.length; k++) unit += (days[k] - days[k - 1]) * dragPerCoefficient(table, { altitudeKm: altitude[k], eccentricity: e[k], inclinationDeg: i[k], nodeTimeH: nodeLocalTime(raan[k], days[k]) }, sun.air(Math.floor(days[k]))).fall;
        check = (altitude[cut - 1] - altitude[altitude.length - 1]) * 1000 / (unit * fit.coefficient);
      }
    }
    if (steps.length >= 3 || check !== null) process.stdout.write(JSON.stringify({ id, steps: steps.length >= 3 ? steps : [], check }) + "\n");
  }
}

function inParts(archive, files, now) {
  return Promise.all(Array.from({ length: PARTS }, (_, k) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", fileURLToPath(new URL("test-register.mjs", import.meta.url)), here, "--part", String(k), archive, String(now)], { stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", chunk => out += chunk);
    child.on("error", reject);
    child.on("close", code => code ? reject(new Error(`part ${k} ended with ${code}`)) : resolve(out.split("\n").filter(Boolean).map(line => JSON.parse(line))));
    child.stdin.end(files.filter((_, j) => j % PARTS === k).join("\n"));
  }))).then(rows => rows.flat());
}

async function main([archive, sample, catalogPath]) {
  if (![archive, sample, catalogPath].every(path => path && existsSync(path))) throw new Error("Give the orbit archive, the random sample and gcat_satcat.tsv");
  const { updated, rows } = catalogue(catalogPath), model = new Map(rows.map(row => [row.id, MODELS.findIndex(item => item.is(row))]));
  if ([...model.values()].some(k => k < 0)) throw new Error("A Starlink has a model that this script does not know");
  // The archive ends where its newest file ends.
  const files = readdirSync(archive).filter(file => file.endsWith(".tsv.gz") && model.has(Number(file.split(".")[0])));
  const newest = Math.max(...files.filter((_, k) => k % 200 === 0).map(file => Date.parse(read(`${archive}/${file}`).at(-1).epoch.replace(" ", "T").slice(0, 19) + "Z"))), now = Math.ceil(newest / DAY_MS) * DAY_MS;
  const found = await inParts(archive, files, now);
  const curves = FAMILIES.map((family, f) => {
    const mine = found.filter(row => row.steps.length && MODELS[model.get(row.id)].family === f).filter(row => { const b = row.steps.reduce((s, x) => s + x.lost, 0) / row.steps.reduce((s, x) => s + x.unit, 0); return b > 0.003 && b < 0.3; });
    const at = (row, low, high) => { const steps = row.steps.filter(step => step.altitude >= low && step.altitude < high); return steps.length ? steps.reduce((s, x) => s + x.lost, 0) / steps.reduce((s, x) => s + x.unit, 0) : null; };
    const nodes = HEIGHTS.flatMap(([height, half]) => { const values = mine.map(row => at(row, height - half, height + half)).filter(value => value !== null); return values.length < 5 ? [] : [{ height, value: middle(values), n: values.length }]; });
    const curve = height => { const k = Math.max(0, Math.min(nodes.length - 2, nodes.findIndex(node => node.height > height) - 1)), a = nodes[k], b = nodes[k + 1], w = Math.max(0, Math.min(1, (height - a.height) / (b.height - a.height))); return Math.exp((1 - w) * Math.log(a.value) + w * Math.log(b.value)); };
    const errors = mine.map(row => Math.abs(Math.log(row.steps.reduce((s, x) => s + x.lost, 0) / row.steps.reduce((s, x) => s + x.unit * curve(x.altitude), 0))));
    console.log(family.label, mine.length, "satellites", nodes.map(node => `${node.height} km ${node.value.toFixed(4)} (${node.n})`).join(", "), "two thirds within", (Math.exp(quantile(errors, 0.68)) - 1).toFixed(2), "nine in ten", (Math.exp(quantile(errors, 0.9)) - 1).toFixed(2));
    return { ...family, satellites: mine.length, altitude_km: nodes.map(node => node.height), coefficient: nodes.map(node => round(node.value)), two_thirds_within_percent: Math.round(100 * (Math.exp(quantile(errors, 0.68)) - 1)) };
  });
  const checks = found.map(row => row.check).filter(value => value !== null), off = checks.map(value => value > 0 ? Math.abs(Math.log(value)) : Infinity);
  console.log("last weeks", checks.length, "satellites, next month over forecast p10, 50, 90:", [0.1, 0.5, 0.9].map(p => quantile(checks, p).toFixed(2)).join(" "), "two thirds within", (Math.exp(quantile(off, 0.68)) - 1).toFixed(2));

  const table = readDragTable(json("model.json")), sun = createSun(json("solar.json"), null, now), measured = [];
  const others = readdirSync(sample).filter(file => file.endsWith(".tsv.gz"));
  for (const file of others) {
    const history = buildHistory(Number(file.split(".")[0]), read(`${sample}/${file}`), "", "");
    if (!history.sets.t.length) continue;
    const fit = fitSatellite(table, sun, history);
    if (fit.coefficient && fit.method !== "recent" && fit.orbit.altitudeKm > 200 && fit.orbit.altitudeKm < 1000) measured.push(fit.coefficient);
  }
  const typical = { coefficient: round(middle(measured), 2), low: round(quantile(measured, 1 / 6), 2), high: round(quantile(measured, 5 / 6), 2), satellites: measured.length };
  console.log("typical", typical, "of", others.length, "within a factor of two:", (measured.filter(value => Math.abs(Math.log(value / typical.coefficient)) < Math.log(2)).length / measured.length).toFixed(2));

  rows.sort((a, b) => a.id - b.id);
  const file = { version: 1, as_of: new Date(now).toISOString().slice(0, 10), source: "Names, models and masses: GCAT, Jonathan C. McDowell, planet4589.org/space/gcat (CC BY 4.0). Drag: derived from public orbits with scripts/usual-drag.mjs.", catalogue: updated,
    typical, recent: { satellites: checks.length, two_thirds_within_percent: Math.round(100 * (Math.exp(quantile(off, 0.68)) - 1)) }, families: curves,
    // Numbers as steps from one satellite to the next, and one digit for the model of each.
    starlink: { models: MODELS.map(({ label, mass_kg, family }) => ({ label, mass_kg, family })), id: rows.map((row, k) => row.id - (rows[k - 1]?.id ?? 0)), number: rows.map(row => row.number), model: rows.map(row => model.get(row.id)).join("") } };
  writeFileSync(new URL("usual.json", drag), JSON.stringify(file) + "\n");
  console.log("written", rows.length, "Starlink satellites", Math.round(JSON.stringify(file).length / 1000), "kB");
}

if (process.argv[2] === "--part") part(process.argv[4], readFileSync(0, "utf8").split("\n").filter(Boolean), Number(process.argv[5]));
else await main(process.argv.slice(2));
