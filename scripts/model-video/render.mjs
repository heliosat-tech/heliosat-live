// Renders the video without sound: `node render.mjs <work folder> <out.mkv> [from] [to]`, in seconds.
// The film is cut in stretches that several pages draw at the same time, and that are joined at the end. WORKERS says how many.
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launch, open } from "./browser.mjs";
import { folders } from "./folders.mjs";
import { serve } from "./serve.mjs";

const [work, file, from = "0", to] = process.argv.slice(2),
  FPS = 30,
  STRETCH = 8 * FPS,
  workers = Number(process.env.WORKERS ?? 4),
  ffmpeg = process.env.FFMPEG ?? "ffmpeg",
  folder = join(work, "stretches");
const run = (args, input = "ignore") => {
  const child = spawn(ffmpeg, ["-v", "error", "-y", ...args], { stdio: [input, "inherit", "inherit"] });
  child.done = new Promise((yes, no) => child.on("close", code => (code ? no(new Error(`ffmpeg ended with ${code}`)) : yes())));
  return child;
};
await rm(folder, { recursive: true, force: true });
await mkdir(folder, { recursive: true });

// Each stretch goes to its own ffmpeg, frame by frame and in order. It is kept almost without loss: the final copies come out of it.
const encoders = new Map(),
  name = n => join(folder, `${String(n).padStart(3, "0")}.mkv`);
const encoder = n => {
  if (!encoders.has(n))
    encoders.set(
      n,
      run(
        [
          "-f",
          "image2pipe",
          "-framerate",
          String(FPS),
          "-c:v",
          "mjpeg",
          "-i",
          "-",
          "-vf",
          "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv444p10le",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "9",
          "-threads",
          "2",
          "-colorspace",
          "bt709",
          "-color_primaries",
          "bt709",
          "-color_trc",
          "bt709",
          "-color_range",
          "tv",
          name(n),
        ],
        "pipe",
      ),
    );
  return encoders.get(n);
};
const server = await serve(folders(work), async (path, body) => {
  const [, , n] = path.split("/"),
    { stdin } = encoder(Number(n));
  if (!stdin.write(body)) await new Promise(done => stdin.once("drain", done));
});
const browser = await launch(process.env.PLAYWRIGHT ?? "playwright-core"),
  pages = await Promise.all(Array.from({ length: workers }, () => open(browser, server.url)));
const first = Math.round(Number(from) * FPS),
  last = Math.round((to ? Number(to) : await pages[0].evaluate(() => window.length)) * FPS),
  stretches = [];
for (let k = first; k < last; k += STRETCH) stretches.push([stretches.length, k, Math.min(last, k + STRETCH)]);
const start = Date.now(),
  count = stretches.length;
let ready = 0,
  told = 0;
await Promise.all(
  pages.map(async page => {
    for (let next; (next = stretches.shift());) {
      const [n, a, b] = next;
      await page.evaluate(
        async ({ n, a, b, FPS }) => {
          const canvas = document.getElementById("stage");
          let sent = Promise.resolve();
          // The next frame is drawn while the one before is on its way.
          for (let k = a; k < b; k++) {
            await window.frame((k + 0.5) / FPS);
            const picture = await new Promise(done => canvas.toBlob(done, "image/jpeg", 1));
            await sent;
            sent = fetch(`/frame/${n}`, { method: "POST", body: picture }).then(r => {
              if (!r.ok) throw new Error("the frame did not arrive");
            });
          }
          await sent;
        },
        { n, a, b, FPS },
      );
      const child = encoder(n);
      child.stdin.end();
      await child.done;
      ready += b - a;
      const spent = (Date.now() - start) / 1000;
      if (spent - told > 20 || ready === last - first) {
        told = spent;
        console.log(
          `${ready} of ${last - first} frames, ${(ready / spent).toFixed(1)} a second, ${Math.round((last - first - ready) / (ready / spent))} s to go`,
        );
      }
    }
  }),
);
await browser.close();
server.close();
await writeFile(join(folder, "list.txt"), Array.from({ length: count }, (_, n) => `file '${String(n).padStart(3, "0")}.mkv'`).join("\n"));
await run(["-f", "concat", "-safe", "0", "-i", join(folder, "list.txt"), "-c", "copy", file]).done;
await rm(folder, { recursive: true, force: true });
console.log(`${file} in ${Math.round((Date.now() - start) / 1000)} s`);
