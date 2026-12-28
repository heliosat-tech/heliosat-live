// Real pictures of the Sun for the video, from the archive of NASA's Solar Dynamics Observatory (171 Å, extreme ultraviolet):
// one per month since 2010, to see the solar cycle, and one every half hour from 8 to 12 May 2024, to see the storm.
// Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.
//
//   node sun.mjs <folder>
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

const folder = process.argv[2],
  archive = "https://sdo.gsfc.nasa.gov/assets/img/browse/",
  BAND = "0171";
const pad = n => String(n).padStart(2, "0"),
  sleep = ms => new Promise(done => setTimeout(done, ms));
async function ask(url, kind) {
  for (let turn = 0; ; turn++)
    try {
      const answer = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (answer.status === 404) return null;
      if (!answer.ok) throw new Error(`NASA answered ${answer.status}`);
      return kind === "text" ? await answer.text() : Buffer.from(await answer.arrayBuffer());
    } catch (error) {
      if (turn === 3) throw error;
      await sleep(1500 * (turn + 1));
    }
}
/** Names of the pictures of a day, with the minute at which each was taken. */
async function day(date) {
  const path = `${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/`,
    page = await ask(archive + path, "text");
  return [...new Set(page?.match(new RegExp(`\\d{8}_\\d{6}_1024_${BAND}\\.jpg`, "g")) ?? [])].map(name => ({
    url: archive + path + name,
    minute: Number(name.slice(9, 11)) * 60 + Number(name.slice(11, 13)),
  }));
}
async function keep(url, file) {
  if (!existsSync(file)) {
    const data = await ask(url);
    if (data) await writeFile(file, data);
  }
}
/** Four at a time, so as not to trouble the server. */
async function each(list, work) {
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < list.length) await work(list[next++]);
    }),
  );
}

await mkdir(folder + "/cycle", { recursive: true });
await mkdir(folder + "/storm", { recursive: true });
const months = [];
for (let k = 2010 * 12 + 5; k <= 2026 * 12 + 10; k++) months.push([Math.floor(k / 12), k % 12]);
await each(months, async ([year, month]) => {
  const file = `${folder}/cycle/${year}-${pad(month + 1)}.jpg`;
  if (existsSync(file)) return;
  for (const offset of [15, 16, 14, 18, 12, 20, 10, 23, 7, 26, 4]) {
    const list = await day(new Date(Date.UTC(year, month, offset)));
    if (list.length) {
      const best = list.reduce((a, b) => (Math.abs(b.minute - 720) < Math.abs(a.minute - 720) ? b : a));
      await keep(best.url, file);
      return;
    }
  }
  console.log("nothing for", year, month + 1);
});
await each([8, 9, 10, 11, 12], async date => {
  const list = await day(new Date(Date.UTC(2024, 4, date)));
  for (let half = 0; half < 48; half++) {
    const target = half * 30,
      best = list.reduce((a, b) => (Math.abs(b.minute - target) < Math.abs(a.minute - target) ? b : a));
    if (Math.abs(best.minute - target) <= 20)
      await keep(best.url, `${folder}/storm/05${pad(date)}_${pad(Math.floor(half / 2))}${half % 2 ? "30" : "00"}.jpg`);
  }
});
console.log("done");
