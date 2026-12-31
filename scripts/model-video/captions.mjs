// The captions, the chapters and the text of the video: node captions.mjs timeline.json <folder for the web> <file for the page>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chapters } from "./script.mjs";
import { captions, clock, placed, rows } from "./subtitles.mjs";

const [timeline, folder, page] = process.argv.slice(2),
  times = JSON.parse(await readFile(timeline, "utf8"));
const cues = [],
  poor = [];
for (const [c, chapter] of chapters.entries())
  for (const [k, l] of chapter.lines.entries()) {
    const { out, share } = placed(l.text, times.chapters[c].lines[k].words);
    if (share < 0.9) poor.push(`${l.id} ${Math.round(share * 100)} %`);
    for (const group of captions(out)) cues.push({ start: Math.max(0, group[0].start - 0.06), end: group.at(-1).end + 0.45, text: rows(group) });
  }
cues.forEach((cue, k) => {
  if (cues[k + 1]) cue.end = Math.min(cue.end, cues[k + 1].start - 0.04);
});
await mkdir(folder, { recursive: true });
await writeFile(join(folder, "captions.en.vtt"), `WEBVTT\n\n${cues.map(c => `${clock(c.start)} --> ${clock(c.end)}\n${c.text}\n`).join("\n")}`);
await writeFile(
  join(folder, "chapters.en.vtt"),
  `WEBVTT\n\n${times.chapters.map(c => `${clock(c.start)} --> ${clock(c.end)}\n${c.title}\n`).join("\n")}`,
);
await writeFile(
  page,
  `${JSON.stringify({ seconds: Math.round(times.duration), chapters: chapters.map((c, n) => ({ title: c.title, start: Math.round(times.chapters[n].start * 10) / 10, text: c.lines.map(l => l.text) })) }, null, 1)}\n`,
);
const fast = cues.filter(c => c.text.length / (c.end - c.start) > 21);
console.log(
  `${cues.length} captions, longest ${Math.max(...cues.map(c => c.text.length))} characters, shortest ${Math.min(...cues.map(c => c.end - c.start)).toFixed(1)} s, ${fast.length} faster than 21 characters a second${poor.length ? `; words not found: ${poor.join(", ")}` : ""}`,
);
