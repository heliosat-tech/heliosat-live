/** What the tests about drag share: the files of the model, a fixed day, and satellites whose drag is known. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dragPerCoefficient, MU, nodeLocalTime, readDragTable, semiMajorAxis, sunSynchronousInclination } from "../src/lib/drag-model.ts";
import { createSun, DAY_MS, dayOf } from "../src/lib/drag-forecast.ts";
import { readUsual } from "../src/lib/drag-source.ts";

export const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
export const file = read("../public/research/drag/model.json"), solar = read("../public/research/drag/solar.json"), usualFile = read("../public/research/drag/usual.json");
export const table = readDragTable(file), usual = readUsual(usualFile);
export const TODAY = "2026-12-16", NOW = Date.parse(`${TODAY}T12:00:00Z`), sun = createSun(solar, null, NOW);

export const plain = text => text.replaceAll("\u00a0", " ");
export const near = (value, expected, tolerance, label = "") => assert.ok(Math.abs(value / expected - 1) <= tolerance, `${label} ${value} is not within ${tolerance * 100}% of ${expected}`);
/** Revolutions per day at a mean altitude. */
export const revolutions = altitudeKm => 86_400 / (2 * Math.PI) * Math.sqrt(MU / semiMajorAxis(altitudeKm) ** 3);

/** Daily public orbits of a satellite with a known coefficient, for two years unless told otherwise. `boost` returns the metres
 * gained on a day, or lost on purpose when negative. The record ends early when it comes down to `until` kilometres. */
export function history(coefficient, boost = () => 0, { noise = 4, start = "2024-12-01", length = 740, from = 520, until = 0, id = 99001, name = "TEST" } = {}) {
  const first = dayOf(start), inclination = sunSynchronousInclination(520), t = [], n = [], e = [], i = [], raan = [], events = [];
  let altitudeKm = from, seed = 7;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5) * 2;
  for (let day = first; day < first + length && altitudeKm > until; day++) {
    const orbit = { altitudeKm, eccentricity: 0.0004, inclinationDeg: inclination, nodeTimeH: 10.5 }, up = boost(day - first, altitudeKm);
    // Right ascension that keeps the node at 10:30, by inverting nodeLocalTime.
    raan.push((((10.5 - nodeLocalTime(0, day)) * 15) % 360 + 360) % 360);
    t.push(day * DAY_MS); e.push(0.0004); i.push(inclination);
    n.push(revolutions(altitudeKm + random() * noise / 1000));
    altitudeKm += (up - (typeof coefficient === "number" ? coefficient : coefficient(day, altitudeKm)) * dragPerCoefficient(table, orbit, sun.air(day)).fall) / 1000;
    if (up) events.push({ kind: up > 0 ? "raise" : "lower", start: (day + 0.1) * DAY_MS, end: (day + 0.9) * DAY_MS, alt: altitudeKm, da: up / 1000 });
  }
  return { id, name, sets: { t, n, e, i, raan }, events };
}

const pad = (value, width) => String(value).padStart(width, " ");
const withChecksum = line => line + [...line].reduce((sum, character) => sum + (character >= "0" && character <= "9" ? Number(character) : character === "-" ? 1 : 0), 0) % 10;
/** The two lines of a public orbit, with valid checksums. */
export function tle({ id = 99001, time = NOW, altitudeKm = 500, revs = revolutions(altitudeKm), e = 0.0005, i = 97.4, raan = 10, argp = 90, m = 0, name = "TEST" } = {}) {
  const year = new Date(time).getUTCFullYear(), dayOfYear = (time - Date.UTC(year, 0, 1)) / DAY_MS + 1;
  return { name,
    line1: withChecksum(`1 ${pad(id, 5)}U 19074A   ${String(year % 100).padStart(2, "0")}${dayOfYear.toFixed(8).padStart(12, "0")}  .00001000  00000-0  10000-3 0  999`),
    line2: withChecksum(`2 ${pad(id, 5)} ${i.toFixed(4).padStart(8)} ${raan.toFixed(4).padStart(8)} ${e.toFixed(7).slice(2)} ${argp.toFixed(4).padStart(8)} ${m.toFixed(4).padStart(8)} ${revs.toFixed(8).padStart(11)}    1`) };
}
