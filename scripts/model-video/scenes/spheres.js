// 7. A scale and a known weight: why the model needs another test, the spheres that give it, and the weak spot that they and others show.
import {
  W,
  H,
  ink,
  soft,
  line,
  SUN,
  AIR,
  SAT,
  MODEL,
  RED,
  clamp,
  lerp,
  seg,
  smooth,
  inOut,
  out,
  outBack,
  pulse,
  hash,
  alpha,
  number,
  Chart,
} from "../engine.js";
import { THREE, view, mirrorBall, lights, reflections } from "../space.js";
import { cutter, craftIcon, disc } from "../parts.js";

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
    p.group({ a: come, x: 96, y: plot.y + plot.h / 2, r: -Math.PI / 2 }, () =>
      p.text("real fall ÷ the model's", 0, 0, { size: 28, fill: soft, align: "center" }),
    );
    p.text("↑  fell more than the model says", plot.x + 14, plot.y + 34, { size: 27, fill: soft, a: come });
    p.text("↓  fell less", plot.x + 14, plot.y + plot.h - 4, { size: 27, fill: soft, a: come });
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

  // ---------- The weak spot: too much air in the model when the Sun is very quiet
  const PANELS = [
      { x: 850, name: "In the model", fall: 3 },
      { x: 1370, name: "In reality", fall: 2 },
    ],
    WIDE = 420,
    TOP = 262,
    TALL = 560,
    level = m => TOP + 100 + m * 131,
    // One in three is only in the model. Without them, both have the same air.
    grains = Array.from({ length: 54 }, (_, k) => ({ x: hash(k + 0.21), y: hash(k * 1.7 + 0.43), v: 0.7 + 0.6 * hash(k + 0.87), extra: k % 3 === 1 }));
  // Real pictures of months in which the Sun was waking up, each one with a higher F10.7 than the one before.
  const waking = data.f107
      .filter(([y]) => y > 2019.8 && y < 2022.2)
      .reduce((list, m) => (!list.length || m[1] > list.at(-1)[1] + 3 ? [...list, m] : list), []),
    file = y => `/sun/cycle/${Math.floor(y)}-${String(Math.floor((y % 1) * 12) + 1).padStart(2, "0")}.jpg`,
    curve = data.quiet.curve,
    /** What part of the model's air the site takes away for an F10.7. */
    away = f => {
      const k = clamp(curve.findIndex(([v]) => v > f) - 1, 0, curve.length - 2),
        [[f0, a0], [f1, a1]] = [curve[k], curve[k + 1]];
      return f >= curve.at(-1)[0] ? 0 : 1 - Math.exp(lerp(Math.log(a0), Math.log(a1), clamp((f - f0) / (f1 - f0))));
    },
    fix = new Chart(p, { x: 940, y: 330, w: 820, h: 430, xs: [68, 110], ys: [0, 42] });
  async function weak(t) {
    const at = (word, nth = 0, line = "k4") => said(line, word, nth),
      e = (from, long = 0.6) => smooth(seg(t, from, from + long)),
      come = e(K4 + 0.1, 0.7),
      SAME = cue("k5") - 0.35,
      AIR3 = at("when", 0, "k5") - 0.6,
      WAKE = at("as", 0, "k5") - 0.5;
    // The Sun calms down, month by month, from 2016 to 2019. At the end it wakes up again.
    const calm = inOut(seg(t, K4 + 0.2, at("quiet") + 0.1)) * 44,
      month = n => `/sun/cycle/${2016 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}.jpg`,
      up = inOut(seg(t, WAKE + 0.4, at("needed", 0, "k5") + 0.2)),
      flux = lerp(waking[0][1], waking.at(-1)[1], up),
      w = clamp(waking.findLastIndex(m => m[1] <= flux), 0, waking.length - 2),
      m = Math.min(43, Math.floor(calm)),
      still = calm >= 44,
      blend = t < WAKE ? (still ? 0 : calm - m) : clamp((flux - waking[w][1]) / (waking[w + 1][1] - waking[w][1]));
    const awake = e(WAKE - 0.2, 0.8);
    const sun = [420, 450, 236];
    if (awake < 1)
      disc(p, await picture(month(still ? 44 : m)), ...sun, { a: come, next: !still && blend > 0 ? await picture(month(m + 1)) : null, blend: still ? 0 : blend });
    if (awake > 0) disc(p, await picture(file(waking[w][0])), ...sun, { a: awake, next: blend > 0 ? await picture(file(waking[w + 1][0])) : null, blend, halo: awake === 1 });
    const quiet = e(at("quiet") - 0.4) * (1 - e(WAKE + 1.6)),
      low = e(at("below") - 0.3);
    p.text("A very quiet Sun", 420, 780, { size: 44, weight: 650, fill: "#ffd3a1", align: "center", a: quiet });
    p.text("The Sun wakes up", 420, 780, { size: 44, weight: 650, fill: "#ffd3a1", align: "center", a: e(WAKE + 2) });
    p.text("orbits below some 600 km", 420, 832, { size: 32, fill: "#d5dbe2", align: "center", a: low });

    // The same fall in the air of the model and in the real one.
    const panels = Math.max(1 - e(SAME, 0.35), e(AIR3 + 0.1, 0.5)) * (1 - e(WAKE, 0.35)),
      much = e(at("much") - 0.3),
      told = inOut(seg(t, at("lose") - 0.3, at("three") + 0.5)),
      real = inOut(seg(t, at("really") - 0.2, at("two") + 0.4)),
      gone = seg(t, at("takes", 0, "k5") - 0.2, at("third", 0, "k5") + 0.2),
      less = inOut(seg(t, at("away", 0, "k5"), at("air", 1, "k5") + 0.1));
    p.group({ a: panels * come }, () => {
      PANELS.forEach(({ x, name, fall }, n) => {
        const mine = n === 0,
          depth = mine ? lerp(3, 2, less) * told : 2 * real,
          mid = x + WIDE / 2;
        p.text(name, mid, 222, { size: 38, weight: 640, align: "center" });
        p.box(x, TOP, WIDE, TALL, { r: 18, fill: "rgba(71,150,224,.07)", stroke: "#2c3a4a", width: 2 });
        p.clip(x + 4, TOP + 4, WIDE - 8, TALL - 8, () =>
          (mine ? grains : grains.filter(g => !g.extra)).forEach((g, k) => {
            const own = mine && g.extra ? clamp(gone * 1.9 - (k / 54) * 0.9) : 0,
              gx = x - 30 + (((g.x * (WIDE + 60) - t * 46 * g.v) % (WIDE + 60)) + WIDE + 60) % (WIDE + 60),
              gy = TOP + 14 + g.y * (TALL - 28) - 90 * own * own,
              a = come * (mine && g.extra ? Math.max(0.35, much) : 1) * (1 - smooth(clamp(own * 1.6 - 0.6)));
            p.line(
              [
                [gx + 6, gy],
                [gx + 26, gy],
              ],
              { stroke: own > 0 ? RED : AIR, width: 2, a: a * 0.4 },
            );
            p.dot(gx, gy, 5, { fill: own > 0 ? RED : "#7fb9ee", a });
          }),
        );
        for (let v = 0; v < 4; v++)
          p.line(
            [
              [x + 22, level(v)],
              [x + WIDE - 22, level(v)],
            ],
            { stroke: ink, width: 2, dash: [2, 9], a: low * (v ? 0.32 : 0.75) },
          );
        const on = mine ? told : real;
        if (depth > 0.12) p.arrow(mid, level(0), mid, level(depth) - 24, { stroke: ink, width: 6, head: 22 });
        craftIcon(p, mid, level(depth), 1.3, { a: low });
        p.rich(
          [
            [`${mine && less > 0.02 ? number(lerp(3, 2, less), less < 0.98 ? 1 : 0) : fall} m`, { weight: 700, size: 60, fill: mine && less > 0.5 ? MODEL : ink }],
            [" lost", { size: 36, fill: soft }],
          ],
          mid,
          892,
          { align: "center", a: smooth(clamp(on * 3 - 2)) },
        );
      });
      for (let v = 0; v < 4; v++)
        p.text(v ? `−${v} m` : "0 m", (PANELS[0].x + WIDE + PANELS[1].x) / 2, level(v) + 9, { size: 27, fill: soft, align: "center", a: low });
      p.text("too much air", PANELS[0].x + WIDE / 2, TOP + 42, { size: 32, weight: 640, fill: "#a9d3fb", align: "center", halo: 12, a: much * (1 - e(SAME, 0.4)) });
      p.text("a third of the air, taken away", PANELS[0].x + WIDE / 2, TOP + 42, { size: 30, weight: 640, fill: RED, align: "center", halo: 12, a: e(at("third", 0, "k5") - 0.3) });
    });

    // The same in the eight orbits.
    const eight = pulse(t, SAME + 0.35, AIR3 + 0.1, 0.5, 0.35);
    if (eight > 0)
      p.group({ a: eight }, () => {
        const x0 = 850,
          wide = 940 / 8,
          top = 330,
          deep = 400,
          grow = seg(t, at("same", 0, "k5") - 0.2, at("orbits", 0, "k5") + 0.7);
        p.text("Eight orbits, all with a very quiet Sun", 1320, 222, { size: 38, weight: 640, align: "center" });
        p.line(
          [
            [x0, top],
            [x0 + 940, top],
          ],
          { stroke: "#8794a3", width: 2.5 },
        );
        p.line(
          [
            [x0, top + deep],
            [x0 + 940, top + deep],
          ],
          { stroke: AIR, width: 3, dash: [12, 10] },
        );
        p.text("what the model says they lose", x0 + 470, top + deep + 42, { size: 29, weight: 600, fill: "#8cc6ff", align: "center" });
        data.quiet.orbits.forEach(([name, ratio], n) => {
          const g = inOut(clamp(grow * 2 - (n / 8) * 1)),
            x = x0 + (n + 0.5) * wide,
            y = top + deep * ratio * g;
          p.text(name, x, top - 22 - (n % 2 ? 32 : 0), { size: 23, weight: 560, fill: "#d5dbe2", align: "center" });
          if (g > 0.08) p.arrow(x, top, x, y - 17, { stroke: ink, width: 5, head: 18 });
          craftIcon(p, x, y, 0.82, { a: clamp(g * 5) });
        });
        p.text("They all lose about two thirds of that.", 1320, 850, { size: 36, weight: 620, align: "center", a: e(at("checked", 0, "k5") - 0.2) });
        p.text("The mistake is in the air, not in the satellites.", 1320, 902, { size: 36, weight: 620, fill: MODEL, align: "center", a: e(at("mistake", 0, "k5") - 0.3) });
      });

    // How much is taken away as the Sun wakes up: the curve that the site uses.
    const chart = e(WAKE + 0.35, 0.6);
    if (chart > 0)
      p.group({ a: chart }, () => {
        const px = fix.px(flux),
          part = away(flux),
          py = fix.py(part * 100),
          list = Array.from({ length: 85 }, (_, n) => [68 + n / 2, 100 * away(68 + n / 2)]);
        p.text("Air that this website takes away from the model", 1320, 222, { size: 38, weight: 640, align: "center" });
        fix.gridY([0, 10, 20, 30, 40], v => `${v} %`, { size: 26 });
        fix.ticksX([70, 80, 90, 100, 110], String, { size: 26 });
        p.text("F10.7, the activity of the Sun (sfu)", fix.x + fix.w / 2, fix.y + fix.h + 88, { size: 28, fill: soft, align: "center" });
        p.line(fix.at(list), { stroke: RED, width: 3, a: 0.35 });
        p.clip(fix.x, fix.y, px - fix.x, fix.h + 4, () => {
          fix.area(list, RED, { a: 0.35 });
          p.line(fix.at(list), { stroke: RED, width: 6 });
        });
        p.glow(px, py, 46, RED, 0.8);
        p.dot(px, py, 10, { fill: "#fff" });
        p.text(part > 0.004 ? `−${Math.round(part * 100)} %` : "0 %", Math.min(px + 26, 1680), py - 26, { size: 58, weight: 700, halo: 12 });
        p.text("Active Sun: nothing to correct", 1320, 908, { size: 40, weight: 650, fill: MODEL, align: "center", a: e(at("needed", 0, "k5") - 0.1) });
      });
    p.text(`F10.7  ${Math.round(t < WAKE ? 70 : flux)}`, 420, 884, { size: 32, weight: 600, fill: SUN, align: "center", a: e(at("quiet") - 0.1) });
  }
  return cut([
    [0, trap],
    [K2, scale],
    [K3, eight],
    [K4, weak],
  ]);
}
