// Pieces that several chapters share.
import { W, H, ink, back, SUN } from "./engine.js";
const MARK = [new Path2D("M5 17a15.3 15.3 0 0 1 30 0H5Zm0 6h30a15.3 15.3 0 0 1-30 0Z"), new Path2D("M0 19h40l-5 2H0z")];
/** The mark and the name of the site, centred at x. */
export function brand(p, x, y, s = 1, { a = 1 } = {}) {
  const size = 44,
    wide = p.width("HelioSat", size, 640),
    all = 58 + wide;
  p.group({ a, x, y, s }, c => {
    c.save();
    c.translate(-all / 2 - 4, -38);
    c.scale(1.32, 1.32);
    c.translate(20, 20);
    c.rotate((-32 * Math.PI) / 180);
    c.translate(-20, -20);
    c.fillStyle = SUN;
    MARK.forEach(m => c.fill(m));
    c.restore();
    p.text("HelioSat", -all / 2 + 58, 4, { size, weight: 640, fill: ink });
  });
}
let round = null;
/** A picture of the Sun by NASA's SDO, cut in a circle that fades out. `r` is the radius of the Sun itself. `next` is the picture
 *  that comes after it, and `blend` how much of it is already there. */
export function disc(p, picture, x, y, r, { a = 1, halo = true, next = null, blend = 0 } = {}) {
  if (a <= 0.002) return;
  const size = 1024,
    own = 396,
    k = r / own;
  round ??= Object.assign(document.createElement("canvas"), { width: size, height: size });
  const c = round.getContext("2d");
  c.globalCompositeOperation = "copy";
  c.drawImage(picture, 0, 0, size, size);
  if (next && blend > 0.004) {
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = blend;
    c.drawImage(next, 0, 0, size, size);
    c.globalAlpha = 1;
  }
  c.globalCompositeOperation = "destination-in";
  const g = c.createRadialGradient(512, 512, own, 512, 512, 474);
  g.addColorStop(0, "#000");
  g.addColorStop(0.5, "rgba(0,0,0,.6)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = "source-over";
  if (halo) p.glow(x, y, r * 2.1, "#ff9d4d", 0.34 * a);
  p.group({ a }, ctx => ctx.drawImage(round, x - 512 * k, y - 512 * k, size * k, size * k));
}
/** The satellite as a small drawing, for the charts. */
export function craftIcon(p, x, y, s = 1, { a = 1, body = "#f0c27f", wing = "#5b86c9", tilt = 0 } = {}) {
  p.group({ a, x, y, s, r: tilt }, () => {
    p.box(-52, -9, 34, 18, { r: 2, fill: wing });
    p.box(18, -9, 34, 18, { r: 2, fill: wing });
    for (const x0 of [-52, 18])
      for (const k of [1, 2])
        p.line(
          [
            [x0 + (k * 34) / 3, -9],
            [x0 + (k * 34) / 3, 9],
          ],
          { stroke: "rgba(9,11,14,.55)", width: 1.5, cap: "butt" },
        );
    p.line(
      [
        [-18, 0],
        [18, 0],
      ],
      { stroke: "#c9d0d9", width: 3 },
    );
    p.box(-13, -14, 26, 28, { r: 4, fill: body });
    p.box(-6, 14, 12, 5, { r: 1.5, fill: "#8d97a4" });
  });
}
/** Goes through the shots of a chapter, from one to the next through the background colour. */
export const cutter =
  (ctx, cross = 0.5) =>
  shots =>
  async t => {
    const n = Math.max(
        0,
        shots.findLastIndex(([from]) => t >= from),
      ),
      into = n ? Math.min(1, (t - shots[n][0]) / cross) : 1;
    ctx.save();
    await shots[into < 0.5 ? n - 1 : n][1](t);
    ctx.restore();
    if (into < 1) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1 - Math.abs(1 - into * 2);
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  };
