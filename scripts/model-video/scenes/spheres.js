// 7. A scale and a known weight: why the model needs another test, the spheres that give it, and the weak spot that they and others show.
import { W, H, ink, soft, line, SUN, AIR, SAT, MODEL, RED, clamp, lerp, seg, smooth, inOut, out, outBack, alpha, number, Chart } from "../engine.js";
import { THREE, view, mirrorBall, lights, reflections } from "../space.js";
import { cutter, disc } from "../parts.js";

export async function make({ p, ctx, cue, said, data, picture, chapter }) {
  const cut = cutter(ctx),
    K2 = cue("k2") - 0.4,
    K3 = cue("k3") - 0.4,
    K4 = cue("k4") - 0.4;

  // ---------- Two errors that hide each other
  function trap(t) {
    const come = smooth(seg(t, chapter.start + 0.2, chapter.start + 0.9)),
      go = said("k1", "wrong") - 0.3,
      amp = smooth(seg(t, go, go + 0.7)),
      swing = amp * (0.36 + 0.1 * Math.sin((t - go) * 1.9)),
      factor = 1 - swing,
      base = 800,
      h = 380,
      xs = [480, 960, 1440],
      colours = [SUN, SAT, ink],
      names = ["X", "B", "metres lost"],
      comp = seg(t, said("k1", "quietly") - 0.3, said("k1", "make") + 0.6),
      b = lerp(1, 1 / factor, smooth(comp)),
      values = [factor, b, factor * b];
    values.forEach((v, n) => {
      const x = xs[n],
        height = h * v * 0.86;
      p.line(
        [
          [x - 120, base - h * 0.86],
          [x + 120, base - h * 0.86],
        ],
        { stroke: soft, width: 3, dash: [4, 10], a: come },
      );
      p.box(x - 86, base - height, 172, height, { r: 14, fill: alpha([SUN, SAT, "#eff2f5"][n], n === 2 ? 0.9 : 0.85), a: come });
      p.text(names[n], x, base + 66, { size: n === 2 ? 42 : 60, weight: 680, fill: colours[n], align: "center", a: come });
    });
    p.text("×", 720, base - 130, { size: 90, weight: 500, fill: soft, align: "center", a: come });
    p.text("=", 1200, base - 130, { size: 90, weight: 500, fill: soft, align: "center", a: come });
    p.text("too low", xs[0], base - h * 0.86 - 26, { size: 36, weight: 600, fill: SUN, align: "center", a: amp });
    p.text("makes up for it", xs[1], base - h * 0.86 * b - 26, { size: 36, weight: 600, fill: SAT, align: "center", a: smooth(comp) });
    const ok = smooth(seg(t, said("k1", "never") - 0.4, said("k1", "never") + 0.2));
    p.text("looks right", xs[2] + 22, base - h * 0.86 - 26, { size: 36, weight: 600, align: "center", a: ok });
    p.line(
      [
        [xs[2] - 112, base - h * 0.86 - 38],
        [xs[2] - 101, base - h * 0.86 - 27],
        [xs[2] - 82, base - h * 0.86 - 52],
      ],
      { stroke: MODEL, width: 6, a: ok, part: ok },
    );
  }

  // ---------- The scale
  const room = new THREE.Scene(),
    ball = mirrorBall("#b9a06a", 60, 0.13),
    sun = lights([0.6, 0.8, 0.9], { ground: 0.5 }),
    eye = new THREE.PerspectiveCamera(24, W / H, 0.1, 100);
  room.add(ball, sun);
  reflections(room, { sun: [0.5, 0.7, 0.9], strength: 0.95 });
  eye.position.set(0, 0, 12);
  eye.updateMatrixWorld();
  function scale(t) {
    const come = smooth(seg(t, K2 + 0.1, K2 + 0.8)),
      drop = seg(t, said("k2", "known") - 0.55, said("k2", "known") + 0.05),
      land = said("k2", "known") + 0.05,
      shake = t > land ? Math.exp(-(t - land) * 5) * Math.sin((t - land) * 26) * 7 : 0,
      swap = inOut(seg(t, said("k2", "ours") - 0.3, said("k2", "ours") + 0.9)),
      x = lerp(960, 560, swap),
      y = 690 + shake * (1 - swap),
      read = t < land ? 0 : 1000 + Math.round(40 * Math.exp(-(t - land) * 4) * Math.cos((t - land) * 20));
    const a = come * (1 - swap);
    p.group({ a }, () => {
      p.box(x - 250, y, 500, 26, { r: 10, fill: "#aeb8c4" });
      p.box(x - 26, y + 26, 52, 40, { r: 4, fill: "#55606c" });
      p.box(x - 300, y + 62, 600, 170, { r: 26, fill: "#1b2129", stroke: "#3a4552", width: 3 });
      p.box(x - 130, y + 92, 260, 96, { r: 12, fill: "#07090b", stroke: "#2a313a" });
      p.text(`${number(read)} g`, x + 104, y + 160, { size: 60, weight: 640, fill: MODEL, align: "right" });
      const wy = lerp(y - 640, y, drop * drop);
      p.shape(
        [
          [x - 92, wy],
          [x - 76, wy - 170],
          [x - 40, wy - 190],
          [x - 40, wy - 214],
          [x + 40, wy - 214],
          [x + 40, wy - 190],
          [x + 76, wy - 170],
          [x + 92, wy],
        ],
        { fill: "#c99a4b" },
      );
      p.box(x - 30, wy - 246, 60, 34, { r: 14, fill: "#b2843a" });
      p.text("1 kg", x, wy - 66, { size: 56, weight: 700, fill: "#2a1f0c", align: "center" });
    });
    if (swap <= 0) return;
    ball.rotation.y = t * 0.5;
    ball.rotation.x = 0.25;
    ball.position.set(-1.86, 0.25, 0);
    ball.scale.setScalar(1.32 * lerp(0.7, 1, out(swap)));
    ctx.save();
    ctx.globalAlpha = swap;
    ctx.drawImage(view(room, eye), 0, 0);
    ctx.restore();
    const same = smooth(seg(t, said("k2", "same") - 0.3, said("k2", "same") + 0.4)),
      size = smooth(seg(t, said("k2", "size") - 0.3, said("k2", "size") + 0.4)),
      mass = smooth(seg(t, said("k2", "mass") - 0.3, said("k2", "mass") + 0.4)),
      fit = smooth(seg(t, said("k2", "published") - 0.1, said("k2", "published") + 0.5)),
      X = 1080;
    p.text("Starlette", X, 280, { size: 64, weight: 670, a: swap });
    p.text("a sphere that lasers measure, in orbit since 1975", X, 330, { size: 30, fill: soft, a: swap });
    p.text("The same face to the air, however it turns", X, 420, { size: 38, weight: 600, fill: AIR, a: same });
    p.rich(
      [
        ["24 cm", { size: 76, weight: 690 }],
        ["  across", { fill: soft }],
      ],
      X,
      548,
      { size: 36, a: size },
    );
    p.rich(
      [
        ["47 kg", { size: 76, weight: 690 }],
        ["  of mass", { fill: soft }],
      ],
      X,
      650,
      { size: 36, a: mass },
    );
    p.rich(
      [
        ["B", { fill: SAT, weight: 690 }],
        [" is already known", { weight: 640 }],
      ],
      X,
      780,
      { size: 50, a: fit },
    );
    p.text("nothing to fit", X, 830, { size: 36, fill: soft, a: fit });
  }

  // ---------- Eight spheres between 275 and 1,490 km
  const plot = new Chart(p, { x: 250, y: 210, w: 1480, h: 620, xs: [200, 1600], ys: [0.4, 1.9] }),
    small = document.createElement("canvas");
  small.width = small.height = 200;
  function eight(t) {
    const come = smooth(seg(t, K3 + 0.1, K3 + 0.7)),
      show = seg(t, said("k3", "eight") - 0.3, said("k3", "from") + 0.2),
      band = inOut(seg(t, said("k3", "right") - 0.5, said("k3", "cent") + 0.2)),
      far = smooth(seg(t, said("k3", "near") - 0.2, said("k3", "near") + 0.5));
    p.text("How much they fell, compared with what the model says", 250, 160, { size: 42, weight: 640, a: come });
    p.box(plot.x, plot.py(1.3), plot.w * band, plot.py(0.7) - plot.py(1.3), { r: 0, fill: alpha(MODEL, 0.14) });
    p.text("within 30 %", plot.px(1290), plot.py(0.7) - 22, { size: 32, weight: 620, fill: MODEL, align: "center", a: smooth(seg(band, 0.8, 1)) });
    for (const v of [0.5, 1, 1.5]) {
      p.line(
        [
          [plot.x, plot.py(v)],
          [plot.x + plot.w, plot.py(v)],
        ],
        { stroke: v === 1 ? "#8794a3" : line, width: v === 1 ? 2.5 : 1.5, a: come, cap: "butt" },
      );
      p.text(v === 1 ? "exact" : `× ${v}`, plot.x - 18, plot.py(v), {
        size: 26,
        fill: v === 1 ? ink : soft,
        weight: v === 1 ? 640 : 500,
        align: "right",
        base: "middle",
        a: come,
      });
    }
    for (const km of [300, 500, 700, 900, 1100, 1300, 1500])
      p.text(number(km), plot.px(km), plot.y + plot.h + 44, { size: 26, fill: soft, align: "center", a: come });
    p.text("altitude (km)", plot.x + plot.w / 2, plot.y + plot.h + 92, { size: 27, fill: soft, align: "center", a: come });
    // The same sphere, turning, with the size of each one.
    ball.position.set(0, 0, 0);
    ball.scale.setScalar(2.35);
    ball.rotation.y = t * 0.4;
    ball.rotation.x = 0.25;
    const shot = view(room, eye, { width: 360, height: 360 }),
      c = small.getContext("2d");
    c.clearRect(0, 0, 200, 200);
    c.drawImage(shot, 0, 0, 200, 200);
    const at = {
      "ANDE MAA": [-66, 0, "right"],
      "ANDE FCal": [-66, 0, "right"],
      "ANDE Castor": [66, 0, "left"],
      "ANDE Pollux": [66, 0, "left"],
      Larets: [0, 76, "center"],
      Stella: [0, -56, "center"],
      Starlette: [0, -56, "center"],
      Ajisai: [-104, 6, "right"],
    };
    data.spheres.forEach((s, n) => {
      const e = outBack(clamp(show * 9 - n));
      if (e <= 0) return;
      const x = plot.px(s.km),
        y = plot.py(s.ratio),
        r = (s.name === "Ajisai" ? 74 : s.d > 0.4 ? 40 : 32) * e;
      if (s.name === "Ajisai" && far > 0) p.glow(x, y, 170, RED, 0.45 * far);
      ctx.drawImage(small, x - r, y - r, 2 * r, 2 * r);
      const [dx, dy, align] = at[s.name] ?? [0, -56, "center"],
        quiet = s.name.startsWith("ANDE") ? 0 : 1;
      if (quiet)
        p.text(s.name, x + dx, y + dy, {
          size: 28,
          weight: 600,
          fill: s.name === "Ajisai" && far > 0.5 ? RED : ink,
          align,
          a: clamp(e) * come,
          halo: 8,
        });
    });
    const ande = smooth(seg(show, 0.4, 0.7));
    p.text("four ANDE", plot.px(298), plot.py(0.56), { size: 28, weight: 600, align: "center", a: ande });
    p.text("no longer reliable", plot.px(1490) - 104, plot.py(data.spheres.at(-1).ratio) + 46, { size: 28, fill: RED, align: "right", a: far });
  }

  // ---------- The weak spot
  async function weak(t) {
    const come = smooth(seg(t, K4 + 0.1, K4 + 0.8)),
      low = smooth(seg(t, said("k4", "below") - 0.3, said("k4", "below") + 0.4)),
      quiet = smooth(seg(t, said("k4", "quiet") - 0.5, said("k4", "quiet") + 0.2)),
      lose = inOut(seg(t, said("k4", "lose") - 0.4, said("k4", "thirds") + 0.3)),
      fix = inOut(seg(t, said("k4", "corrects") - 0.4, said("k4", "corrects") + 0.7)),
      x = 930,
      w = 760;
    // The Sun calms down, month by month, from 2016 to 2019.
    const at = inOut(seg(t, K4 + 0.2, said("k4", "quiet") + 0.1)) * 44,
      m = Math.min(43, Math.floor(at)),
      f = at >= 44 ? 0 : at - m,
      month = n => `/sun/cycle/${2016 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}.jpg`;
    disc(p, await picture(month(at >= 44 ? 44 : m)), 420, 480, 250, { a: come, next: f > 0 ? await picture(month(m + 1)) : null, blend: f });
    p.text("Below some 600 km", 420, 822, { size: 40, weight: 640, align: "center", a: low });
    p.text("and with a very quiet Sun", 420, 876, { size: 40, weight: 640, fill: "#ffd3a1", align: "center", a: quiet });
    p.text("What the model says", x, 320, { size: 36, weight: 600, a: come });
    p.box(x, 344, w, 104, { r: 12, stroke: SUN, width: 3, fill: alpha(SUN, 0.08), a: come });
    p.box(x, 344, w * lerp(1, 0.66, fix), 104, { r: 12, fill: SUN, a: come });
    p.text("What satellites really lose", x, 560, { size: 36, weight: 600, a: Math.min(1, lose * 3) });
    p.box(x, 584, Math.max(12, w * 0.66 * lose), 104, { r: 12, fill: ink, a: Math.min(1, lose * 3) });
    p.text("about two thirds", x + w * 0.66 + 26, 648, { size: 34, weight: 600, fill: soft, a: smooth(seg(lose, 0.8, 1)) });
    p.line(
      [
        [x + w * 0.66, 470],
        [x + w * 0.66, 566],
      ],
      { stroke: MODEL, width: 3, dash: [3, 9], a: fix },
    );
    p.text("This website corrects for it", x, 800, { size: 44, weight: 640, fill: MODEL, a: fix });
  }
  return cut([
    [0, trap],
    [K2, scale],
    [K3, eight],
    [K4, weak],
  ]);
}
