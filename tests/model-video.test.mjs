import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL(`../${path}`, import.meta.url)), film = JSON.parse(await read("src/components/mission/model-video.json"));
const seconds = clock => clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
const cues = text => text.split(/\n{2,}/).map(block => block.trim().match(/^(?:.*\n)?([\d:.]+) --> ([\d:.]+).*\n([\s\S]+)$/)).filter(Boolean).map(([, from, to, words]) => ({ from: seconds(from), to: seconds(to), text: words.replace(/\n/g, " ").trim() }));
/** The boxes of an MP4 file, in their order. */
function* boxes(file, from = 0, to = file.length) { for (let at = from; at + 8 <= to;) { let size = file.readUInt32BE(at), head = 8; if (size === 1) { size = Number(file.readBigUInt64BE(at + 8)); head = 16; } yield { type: file.toString("latin1", at + 4, at + 8), start: at + head, end: at + size }; if (!size) return; at += size; } }

test("each copy of the film lasts what the page says and can start before it is all here", async () => {
  for (const name of ["model.mp4", "model-720.mp4"]) {
    const file = await read(`public/video/${name}`), all = [...boxes(file)], index = all.findIndex(box => box.type === "moov"), moov = all[index];
    assert.ok(index >= 0 && index < all.findIndex(box => box.type === "mdat"), `${name} has its index at the end`); assert.ok(file.length < 50e6, `${name} is too heavy for the repository`);
    const { start } = [...boxes(file, moov.start, moov.end)].find(box => box.type === "mvhd"), long = file[start] === 1; const length = long ? Number(file.readBigUInt64BE(start + 24)) / file.readUInt32BE(start + 20) : file.readUInt32BE(start + 16) / file.readUInt32BE(start + 12);
    assert.ok(Math.abs(length - film.seconds) < 1, `${name} lasts ${length} s and the page says ${film.seconds}`);
    assert.equal([...boxes(file, moov.start, moov.end)].filter(box => box.type === "trak").length, 2, "picture and sound");
  }
});

test("the chapters of the page are the ones of the player", async () => {
  const own = cues((await read("public/video/chapters.en.vtt")).toString()); assert.deepEqual(own.map(cue => cue.text), film.chapters.map(chapter => chapter.title)); assert.equal(film.chapters[0].start, 0);
  own.forEach((cue, n) => { assert.ok(Math.abs(cue.from - film.chapters[n].start) < 0.1); assert.ok(cue.to > cue.from && (n === 0 || Math.abs(cue.from - own[n - 1].to) < 0.01)); }); assert.ok(Math.abs(own.at(-1).to - film.seconds) < 1);
});

test("the captions say the whole text, in order and with time to read them", async () => {
  const own = cues((await read("public/video/captions.en.vtt")).toString()), plain = text => text.replace(/\s+/g, " ").trim();
  assert.equal(plain(own.map(cue => cue.text).join(" ")), plain(film.chapters.flatMap(chapter => chapter.text).join(" ")));
  own.forEach((cue, n) => { assert.ok(cue.to - cue.from >= 1 && cue.text.length / (cue.to - cue.from) <= 21, `too fast: ${cue.text}`); assert.ok(n === 0 || cue.from >= own[n - 1].to, `two at the same time: ${cue.text}`); });
});
