// Draws any frame of the video: window.frame(second). It only depends on the second, so frames can be drawn in any order.
import { W, H, Pen, back, seg, smooth, out, soft, SUN } from "./engine.js";

const NAMES = ["problem", "sun", "drag", "data", "model", "hidden", "spheres", "cost", "storm", "answer"];
const canvas = document.getElementById("stage"),
  ctx = canvas.getContext("2d", { alpha: false }),
  pen = new Pen(ctx);
ctx.imageSmoothingQuality = "high";
const pictures = new Map();
/** A picture, kept while it is one of the last ones used. */
function picture(url) {
  if (pictures.has(url)) {
    const kept = pictures.get(url);
    pictures.delete(url);
    pictures.set(url, kept);
    return kept;
  }
  const made = fetch(url)
    .then(r => {
      if (!r.ok) throw new Error("missing " + url);
      return r.blob();
    })
    .then(createImageBitmap);
  pictures.set(url, made);
  if (pictures.size > 24) {
    const [first, old] = pictures.entries().next().value;
    pictures.delete(first);
    old.then(b => b.close());
  }
  return made;
}
try {
  const [data, times] = await Promise.all(["/work/data.json", "/work/timeline.json"].map(u => fetch(u).then(r => r.json())));
  await Promise.all([100, 300, 400, 500, 600, 700, 800].map(w => document.fonts.load(`${w} 40px Inter`, "Aaρμ")));
  const lines = new Map(times.chapters.flatMap(c => c.lines).map(l => [l.id, l])),
    plain = w =>
      w
        .toLowerCase()
        .replace(/[^a-z0-9.-]/g, "")
        .replace(/[.-]+$/, "");
  /** When a line starts. */
  const cue = id => lines.get(id).start,
    ends = id => lines.get(id).end;
  /** When a word of a line is said. `nth` for words that come more than once. */
  const said = (id, word, nth = 0) => {
    const found = lines.get(id).words.filter(([w]) => plain(w).startsWith(word));
    if (!found[nth]) throw new Error(`"${word}" is not in ${id}`);
    return found[nth][1];
  };
  const kit = { p: pen, ctx, data, times, cue, ends, said, picture };
  const only = new URLSearchParams(location.search).get("only")?.split(","),
    scenes = {};
  for (const name of NAMES) {
    if (only && !only.includes(name)) continue;
    const made = await import(`./scenes/${name}.js`).catch(error => {
      if (/Failed to fetch/.test(error.message)) return null;
      throw error;
    });
    if (made) scenes[name] = await made.make({ ...kit, chapter: times.chapters.find(c => c.id === name) });
  }
  const FADE = 0.55;
  window.cueOf = cue;
  window.length = times.duration;
  window.frame = async t => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, W, H);
    for (const [n, c] of times.chapters.entries()) {
      const draw = scenes[c.id];
      if (!draw || t < c.start - 0.001 || t >= c.end) continue;
      const a = Math.min(
        n ? smooth(seg(t, c.start, c.start + FADE)) : 1,
        n < times.chapters.length - 1 ? 1 - smooth(seg(t, c.end - FADE, c.end)) : 1,
      );
      ctx.save();
      await draw(t);
      ctx.restore();
      if (a < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - a;
        ctx.fillStyle = back;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      // The name of the chapter, in the corner, from its first second on.
      if (n || t > times.card.end) {
        const e =
          Math.min(out(seg(t, c.start + 0.3, c.start + 1.2)), 1 - smooth(seg(t, c.end - 0.7, c.end - 0.2))) *
          (c.id === "answer" ? 1 - smooth(seg(t, times.credits.start - 0.4, times.credits.start)) : 1);
        if (e > 0) {
          pen.text(String(n + 1), 84 - (1 - e) * 20, 84, { size: 24, weight: 650, fill: SUN, a: e });
          pen.text(c.title, 100 + pen.width(String(n + 1), 24, 650) - (1 - e) * 20, 84, { size: 24, weight: 560, fill: soft, a: e });
        }
      }
    }
  };
  window.ready = true;
} catch (error) {
  console.error(error);
  window.failed = `${error.message}\n${error.stack}`;
}
