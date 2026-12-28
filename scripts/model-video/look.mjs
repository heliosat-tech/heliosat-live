// Looks at moments of the video without rendering it: `node look.mjs <work folder> <name> 12.5 14 20-30:2 p3+1.5 …`.
// A moment is a second, a range with its step, or a line of the script with an offset. It writes one sheet with all of them.
import { mkdir, writeFile } from "node:fs/promises";
import { launch, open } from "./browser.mjs";
import { folders } from "./folders.mjs";
import { serve } from "./serve.mjs";

const [work, name, ...asked] = process.argv.slice(2),
  wide = Number(process.env.WIDE ?? 640),
  across = Number(process.env.ACROSS ?? 3);
const server = await serve(folders(work)),
  browser = await launch(process.env.PLAYWRIGHT ?? "playwright-core"),
  page = await open(browser, server.url);
const times = await page.evaluate(
  list =>
    list.flatMap(text => {
      const range = text.match(/^([\d.]+)-([\d.]+):([\d.]+)$/);
      if (range) {
        const [a, b, s] = range.slice(1).map(Number);
        return Array.from({ length: Math.floor((b - a) / s) + 1 }, (_, k) => a + k * s);
      }
      const line = text.match(/^([a-z]\d)([+-][\d.]+)?$/);
      return [line ? window.cueOf(line[1]) + Number(line[2] ?? 0) : Number(text)];
    }),
  asked,
);
const sheet = await page.evaluate(
  async ({ times, wide, across }) => {
    const tall = Math.round((wide * 9) / 16),
      rows = Math.ceil(times.length / across),
      all = document.createElement("canvas");
    all.width = across * (wide + 6);
    all.height = rows * (tall + 6);
    const c = all.getContext("2d");
    c.imageSmoothingQuality = "high";
    const spent = [];
    for (const [k, t] of times.entries()) {
      const start = performance.now();
      await window.frame(t);
      spent.push(performance.now() - start);
      const x = (k % across) * (wide + 6),
        y = Math.floor(k / across) * (tall + 6);
      c.drawImage(document.getElementById("stage"), x, y, wide, tall);
      if (times.length > 1) {
        c.font = "600 15px Inter";
        c.fillStyle = "#ffe066";
        c.fillText(`${t.toFixed(1)} s`, x + 6, y + tall - 8);
      }
    }
    return { url: all.toDataURL("image/jpeg", 0.9), spent };
  },
  { times, wide, across },
);
await mkdir(`${work}/looks`, { recursive: true });
await writeFile(`${work}/looks/${name}.jpg`, Buffer.from(sheet.url.split(",")[1], "base64"));
console.log(
  `${name}: ${times.length} moments, ${Math.round(sheet.spent.reduce((a, b) => a + b) / times.length)} ms each (slowest ${Math.round(Math.max(...sheet.spent))})`,
);
await browser.close();
server.close();
