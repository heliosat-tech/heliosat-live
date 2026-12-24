// Builds public/research/drag/storms.json: the days with a strong geomagnetic storm (G3 or more) since the first satellites,
// for the chart of the orbit history.
//
//   node --import ./scripts/test-register.mjs scripts/storm-days.mjs [Kp_ap_since_1932.txt]
//
// Without a file it downloads the record of GFZ Potsdam (16 MB, CC BY 4.0). The page adds the storms of the last 400 days on
// its own, so running it once a year is enough.
import { readFileSync, writeFileSync } from "node:fs";
import { levelOf } from "../src/lib/space-weather-words";

const RECORD = "https://kp.gfz.de/app/files/Kp_ap_since_1932.txt", OUT = new URL("../public/research/drag/storms.json", import.meta.url), DAY_MS = 86_400_000, STRONG = 3;
const text = process.argv[2] ? readFileSync(process.argv[2], "utf8") : await fetch(RECORD).then(answer => { if (!answer.ok) throw new Error(`HTTP ${answer.status}`); return answer.text(); });

const most = new Map();
for (const line of text.split("\n")) {
  if (!/^\d{4} /.test(line)) continue;
  const [year, month, date, , , , , kp] = line.trim().split(/\s+/).map(Number), day = Date.UTC(year, month - 1, date) / DAY_MS;
  // A missing index is written as -1.
  if (year >= 1957 && kp >= 0) most.set(day, Math.max(most.get(day) ?? 0, kp));
}
const all = [...most.keys()], last = Math.max(...all);
if (all.length < 20_000 || last - Math.min(...all) + 1 !== all.length) throw new Error("The record is not complete");
const days = [...most].filter(([, kp]) => levelOf(kp) >= STRONG).map(([day, kp]) => [day, Math.round(kp * 3)]);
writeFileSync(OUT, `${JSON.stringify({ as_of: new Date(last * DAY_MS).toISOString().slice(0, 10), source: "Kp index, GFZ Potsdam, CC BY 4.0", days })}\n`);
console.log(`${days.length} days with a strong storm, up to ${new Date(last * DAY_MS).toISOString().slice(0, 10)}`);
