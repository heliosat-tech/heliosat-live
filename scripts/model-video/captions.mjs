// The captions, the chapters and the text of the video: node captions.mjs timeline.json <folder for the web> <file for the page>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chapters } from "./script.mjs";

const [timeline, folder, page] = process.argv.slice(2),
  times = JSON.parse(await readFile(timeline, "utf8")),
  LONG = 84,
  HALF = 44;
const UNITS =
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "),
  TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const spoken = n =>
  n < 20
    ? [UNITS[n]]
    : n < 100
      ? [TENS[Math.floor(n / 10)], ...(n % 10 ? [UNITS[n % 10]] : [])]
      : n < 1000
        ? [...(n < 200 ? ["a"] : [UNITS[Math.floor(n / 100)]]), "hundred", ...(n % 100 ? ["and", ...spoken(n % 100)] : [])]
        : [...spoken(Math.floor(n / 1000)), "thousand", ...(n % 1000 ? [...(n % 1000 < 100 ? ["and"] : []), ...spoken(n % 1000)] : [])];
/** What each written word sounds like, to find it among those that the narrator says. */
const sounds = word =>
  (
    word
      .toLowerCase()
      .replace(/(\d),(\d{3})/g, "$1$2")
      .match(/\d+\.\d+|\d+|[a-z']+/g) ?? []
  ).flatMap(bit =>
    /^(19|20)\d\d$/.test(bit)
      ? [bit.startsWith("20") ? "twenty" : "nineteen", ...spoken(Number(bit.slice(2)))]
      : bit.includes(".")
        ? [...spoken(Number(bit.split(".")[0])), "point", ...[...bit.split(".")[1]].map(d => UNITS[d])]
        : /^\d+$/.test(bit)
          ? spoken(Number(bit))
          : [bit.replace("'", "")],
  );

/** The words of the text with the time of each one. Both sides say the same, so the longest common run of sounds puts them together. */
function placed(text, words) {
  const own = text.split(" "),
    a = own.flatMap((w, k) => sounds(w).map(s => [s, k])),
    b = words.flatMap(([w], k) => sounds(w).map(s => [s, k])),
    best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i][0] === b[j][0] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const found = own.map(() => []);
  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[i][0] === b[j][0]) {
      found[a[i][1]].push(words[b[j][1]]);
      i++;
      j++;
    } else if (best[i + 1][j] >= best[i][j + 1]) i++;
    else j++;
  const out = own.map((word, k) => ({ word, start: found[k][0]?.[1] ?? null, end: found[k].at(-1)?.[2] ?? null }));
  out.forEach((w, k) => {
    if (w.start === null) w.start = w.end = out[k - 1]?.end ?? words[0][1];
  });
  return { out, share: found.filter(f => f.length).length / own.length };
}
/** Cuts a line in captions of up to two rows, where the sentence breathes. */
function captions(words) {
  const n = words.length,
    size = (i, j) => words.slice(i, j).reduce((s, w) => s + w.word.length + 1, -1),
    cost = Array(n + 1).fill(Infinity),
    from = Array(n + 1).fill(0);
  cost[0] = 0;
  for (let j = 1; j <= n; j++)
    for (let i = j - 1; i >= 0; i--) {
      const long = size(i, j);
      if (long > LONG) break;
      const tail = words[j - 1].word,
        next = words[j]?.word.toLowerCase(),
        stop =
          j === n || /[.?!]$/.test(tail)
            ? 0
            : /[,;:]$/.test(tail)
              ? 6
              : /^(and|but|so|that|which|when|of|in|on|with|to|for|as|than|it)$/.test(next)
                ? 22
                : 45;
      const c =
        cost[i] +
        12 +
        stop +
        Math.max(0, 26 - long) * 1.2 +
        (words[j - 1].end - words[i].start < 1.1 ? 30 : 0) +
        (words.slice(i, j - 1).some(w => /[.?!]$/.test(w.word)) ? 9 : 0);
      if (c < cost[j]) {
        cost[j] = c;
        from[j] = i;
      }
    }
  const cuts = [];
  for (let j = n; j > 0; j = from[j]) cuts.unshift([from[j], j]);
  return cuts.map(([i, j]) => words.slice(i, j));
}
/** Two rows of about the same width, or one if it fits. */
function rows(words) {
  const text = words.map(w => w.word).join(" ");
  if (text.length <= HALF) return text;
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words
        .slice(0, k)
        .map(w => w.word)
        .join(" "),
      b = words
        .slice(k)
        .map(w => w.word)
        .join(" "),
      score = Math.max(a.length, b.length) - (/[,.?!;:]$/.test(a) ? 7 : 0);
    if (!best || score < best[0]) best = [score, `${a}\n${b}`];
  }
  return best[1];
}
const clock = t =>
  `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}:${(t % 60).toFixed(3).padStart(6, "0")}`;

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
