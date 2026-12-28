// 5. One number per satellite: X, which is calculated at 48 points of each day, and B, which comes out of the satellite's own fall.
import {
  W,
  H,
  ink,
  soft,
  faint,
  back,
  SUN,
  AIR,
  SAT,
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
  mixColour,
  number,
  Chart,
} from "../engine.js";
import { THREE, view, earth, air, stars, satellite, lights, reflections, onScreen, fromInertial } from "../space.js";
import { cutter, craftIcon, disc } from "../parts.js";

export async function make({ p, ctx, cue, ends, said, data, picture, chapter }) {
  const cut = cutter(ctx),
    M2 = cue("m2") - 0.4,
    M4 = cue("m4") - 0.4,
    M5 = cue("m5") - 0.4,
    M8 = cue("m8") - 0.4;
  const root = (x, y, s, a, colour = ink) =>
    p.group({ a, x, y, s: s / 152 }, () => {
      p.line(
        [
          [-165, -46],
          [-143, -58],
          [-107, 14],
          [-73, -136],
          [153, -136],
        ],
        { stroke: colour, width: 8 },
      );
      p.text("μ a", 43, -6, { size: 131, weight: 600, align: "center", fill: colour });
    });

  // ---------- The equation, split in two
  function split(t) {
    const k = inOut(seg(t, said("m1", "splits") - 0.2, said("m1", "two") + 0.7)),
      come = smooth(seg(t, chapter.start + 0.2, chapter.start + 0.9)),
      one = smooth(seg(t, said("m1", "everything") - 0.3, said("m1", "everything") + 0.4)),
      x = smooth(seg(t, said("m1", "x") - 0.25, said("m1", "x") + 0.3)),
      calc = smooth(seg(t, said("m1", "calculate") - 0.3, said("m1", "calculate") + 0.3)),
      two = smooth(seg(t, said("m1", "satellite") - 0.4, said("m1", "satellite") + 0.3)),
      single = smooth(seg(t, said("m1", "single") - 0.3, said("m1", "single") + 0.3));
    const s = lerp(140, 104, k),
      y = lerp(500, 372, k),
      L = 520,
      R = 1400;
    // Two halves, with a colour each.
    p.box(150, 190, 740, 660, { r: 30, fill: alpha(SUN, 0.05), stroke: alpha(SUN, 0.38), width: 2, a: k * lerp(0.35, 1, one) });
    p.box(1030, 190, 740, 660, { r: 30, fill: alpha(SAT, 0.06), stroke: alpha(SAT, 0.4), width: 2, a: k * lerp(0.35, 1, two) });
    p.text("metres lost a day  =", lerp(690, 960, k * 0), y - 6, { size: 58, weight: 600, align: "right", a: come * (1 - seg(k, 0, 0.35)) });
    const gone = 1 - x;
    p.text("ρ", lerp(800, L - 170, k), y, { size: s, weight: 640, fill: AIR, align: "center", a: come * gone });
    p.text("·", lerp(890, L - 90, k), y, { size: s, weight: 640, align: "center", a: come * gone });
    p.text("B", lerp(985, R, k), lerp(y, 480, k), { size: lerp(s, 230, k), weight: 680, fill: SAT, align: "center", a: come });
    p.text("·", 1080, y, { size: s, weight: 640, align: "center", a: come * (1 - seg(k, 0, 0.3)) });
    root(lerp(1270, L + 95, k), y, s, come * gone);
    p.group({ a: x, s: lerp(1.25, 1, out(x)), ox: L, oy: 400 }, () => p.text("X", L, 480, { size: 230, weight: 690, fill: SUN, align: "center" }));
    p.text("the Sun and the orbit", L, 600, { size: 46, weight: 600, align: "center", a: one * k });
    p.text("we can calculate it, day by day", L, 660, { size: 34, fill: soft, align: "center", a: calc });
    p.text("the satellite", R, 600, { size: 46, weight: 600, align: "center", a: two * k });
    p.text("one single number", R, 660, { size: 34, fill: soft, align: "center", a: single });
    p.text("×", 960, 540, { size: 110, weight: 600, align: "center", a: Math.min(x, two) });
    // What each half looks at: a Sun with an orbit, and a satellite.
    p.group({ a: one * k, x: L, y: 762 }, c => {
      p.glow(-170, 0, 90, SUN, 0.8);
      p.dot(-170, 0, 30, { fill: SUN });
      p.dot(90, 0, 26, { fill: "#4c86b8" });
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(90, 0, 96, 40, -0.35, 0, 7);
      c.stroke();
      const u = t * 1.3,
        q = [
          90 + 96 * Math.cos(u) * Math.cos(-0.35) - 40 * Math.sin(u) * Math.sin(-0.35),
          96 * Math.cos(u) * Math.sin(-0.35) + 40 * Math.sin(u) * Math.cos(-0.35),
        ];
      p.dot(...q, 8, { fill: "#fff" });
      for (let n = 0; n < 3; n++) {
        const f = (t * 0.6 + n / 3) % 1;
        p.line(
          [
            [-120 + f * 100, -14 + n * 14],
            [-104 + f * 100, -14 + n * 14],
          ],
          { stroke: SUN, width: 4, a: Math.sin(f * Math.PI) },
        );
      }
    });
    craftIcon(p, R, 762, 2.1, { a: two * k });
  }

  // ---------- 48 points of a day
  const world = new THREE.Scene(),
    globe = await earth({ day: "/assets/day.jpg", night: "/assets/night.jpg", clouds: "/assets/clouds.jpg", detail: 0.35, haze: 0.8 }),
    halo = air({ top: 1.022, power: 3, strength: 1.1 }),
    eye = new THREE.PerspectiveCamera(30, W / H, 0.01, 200);
  world.add(stars(2400), globe, halo);
  const day = data.points["2024"],
    n48 = day.density.length,
    top = Math.max(...day.density),
    low = Math.min(...day.density),
    mean = day.density.reduce((a, b) => a + b) / n48,
    laps = 1440 / 100.93,
    SHOW = 1.36; // the orbit is drawn a little higher than it is
  const cosN = Math.cos(day.node),
    sinN = Math.sin(day.node),
    cosI = Math.cos(day.inclination),
    sinI = Math.sin(day.inclination),
    onOrbit = u =>
      fromInertial([
        cosN * Math.cos(u) - sinN * Math.sin(u) * cosI,
        sinN * Math.cos(u) + cosN * Math.sin(u) * cosI,
        Math.sin(u) * sinI,
      ]).multiplyScalar(SHOW);
  const order = day.u.map((u, k) => ({ u: ((u % 6.28319) + 6.28319) % 6.28319, k })).sort((a, b) => a.u - b.u),
    rank = [];
  order.forEach((o, n) => {
    rank[o.k] = n;
  });
  const heat = v => {
      const f = (v - low) / (top - low);
      return f < 0.5 ? mixColour("#24466b", "#5aa2e6", f * 2) : mixColour("#5aa2e6", "#e6f4ff", f * 2 - 1);
    },
    behind = v => {
      const from = eye.position,
        d = v.clone().sub(from),
        s = -from.dot(d) / d.lengthSq();
      return s > 0 && s < 1 && from.clone().addScaledVector(d, s).length() < 0.998;
    };
  const normal = new THREE.Vector3().crossVectors(onOrbit(0), onOrbit(1.5)).normalize(),
    sunDir = fromInertial(day.sun).normalize(),
    side = normal.clone().multiplyScalar(normal.dot(sunDir) > 0 ? 1 : -1);
  const SAMPLE = said("m2", "place") - 0.3,
    SAMPLED = said("m2", "hour") + 0.5,
    WONDER = said("m2", "each") - 0.2,
    BOX = said("m9", "atmosphere") - 0.4,
    ASK = said("m9", "give") - 0.2,
    ANSWER = said("m9", "answers") - 0.3,
    LIT = said("m9", "density") - 0.5,
    UNROLL = said("m3", "same") - 0.5,
    MEAN = said("m3", "average") - 0.25,
    EACH = said("m3", "repeat") - 0.4;
  const series = data.s3a.days,
    X0 = series[0][0],
    X1 = series.at(-1)[0],
    DAY0 = Date.UTC(1970, 0, 1),
    long = new Chart(p, { x: 210, y: 270, w: 1540, h: 560, xs: [X0, X1], ys: [0, 500] }),
    DATE = (Date.UTC(2024, 10, 23) - DAY0) / 864e5,
    spot = [long.px(DATE), long.py(day.x)];
  /** The Earth and the orbit, seen almost from the side of the plane, so that it looks open. */
  function aim(t) {
    const from = side
      .clone()
      .multiplyScalar(0.7)
      .addScaledVector(new THREE.Vector3(0, 1, 0), 0.14)
      .addScaledVector(sunDir, 0.52)
      .normalize()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.13 - 0.26 * seg(t, M2, UNROLL));
    eye.position.copy(from).multiplyScalar(6.5);
    eye.lookAt(0, 0, 0);
    eye.setViewOffset(W, H, 385, 0, W, H);
    eye.updateMatrixWorld();
  }
  // The point that asks first: the one closest to the panel when the narrator says "a place".
  aim(said("m9", "place"));
  const first = day.u
    .map((u, n) => ({ n, v: onOrbit(u) }))
    .filter(({ v }) => !behind(v))
    .reduce((a, b) => (onScreen(b.v, eye).x > onScreen(a.v, eye).x ? b : a)).n;
  // ---------- The atmosphere model: what it is made of, what it needs and what it gives
  const MX = 1440, // the middle of the panel
    MY = 466;
  const rocket = (x, y, a) =>
      p.group({ a, x, y, r: 0.35 }, c => {
        c.fillStyle = SUN;
        c.beginPath();
        c.moveTo(-8, 26);
        c.quadraticCurveTo(0, 60, 8, 26);
        c.fill();
        c.fillStyle = "#5b86c9";
        c.beginPath();
        c.moveTo(-12, 2);
        c.lineTo(-25, 28);
        c.lineTo(25, 28);
        c.lineTo(12, 2);
        c.fill();
        c.fillStyle = "#dfe6ee";
        c.beginPath();
        c.moveTo(0, -46);
        c.quadraticCurveTo(17, -22, 13, 26);
        c.lineTo(-13, 26);
        c.quadraticCurveTo(-17, -22, 0, -46);
        c.fill();
        p.dot(0, -10, 6, { fill: "#24466b" });
      }),
    dish = (x, y, a) =>
      p.group({ a, x, y }, c => {
        p.shape(
          [
            [-6, 4],
            [6, 4],
            [20, 38],
            [-20, 38],
          ],
          { fill: "#7d8996" },
        );
        c.rotate(-0.7);
        c.fillStyle = "#dfe6ee";
        c.beginPath();
        c.arc(-14, 0, 34, -1.15, 1.15);
        c.fill();
        c.fillStyle = "#24466b";
        c.beginPath();
        c.ellipse(0, 0, 8, 31, 0, 0, 7);
        c.fill();
        p.line(
          [
            [2, 0],
            [26, 0],
          ],
          { stroke: "#dfe6ee", width: 3 },
        );
        p.dot(28, 0, 5, { fill: SUN });
      });
  /** The panel, and the point of the orbit that asks and gets its answer. */
  function model(t, from) {
    const show = pulse(t, BOX, UNROLL + 0.2, 0.5, 0.5);
    if (show <= 0) return;
    const e = (word, before = 0.3) => smooth(seg(t, said("m9", word) - before, said("m9", word) - before + 0.5)),
      named = smooth(seg(t, said("m9", "model") + 0.2, said("m9", "model") + 0.7)),
      made = pulse(t, said("m9", "sums") - 0.1, ASK + 0.2, 0.5, 0.4),
      gives = smooth(seg(t, ANSWER, ANSWER + 0.6));
    p.group({ a: show }, () => {
      p.box(MX - 260, MY, 520, 132, { r: 20, fill: "#12161b", stroke: AIR, width: 2.5 });
      p.text("an atmosphere model", MX, MY + 78, { size: 38, weight: 600, fill: "#d5dbe2", align: "center", a: 1 - named });
      p.text("NRLMSIS 2.0", MX, MY + 66, { size: 50, weight: 680, align: "center", a: named });
      p.text("US Naval Research Laboratory", MX, MY + 106, { size: 27, fill: soft, align: "center", a: e("naval", 0.6) });
      // What it was made from.
      p.group({ a: made }, () => {
        p.text("Decades of measurements", MX, 214, { size: 36, weight: 620, align: "center", a: e("decades") });
        [
          ["rockets", "rockets", rocket],
          ["radars", "radars", dish],
          ["satellites", "satellites", (x, y, a) => craftIcon(p, x, y, 0.82, { a, tilt: -0.3 })],
        ].forEach(([word, name, icon], n) => {
          const on = e(word, 0.4),
            x = MX + (n - 1) * 180;
          icon(x, 300, on);
          p.text(name, x, 384, { size: 27, fill: "#d5dbe2", align: "center", a: on });
          for (let q = 0; q < 4; q++) {
            const f = (t * 0.55 + q / 4 + n * 0.13) % 1;
            p.dot(lerp(x, MX + (n - 1) * 120, f), lerp(402, MY - 4, f), 4, { fill: AIR, a: on * Math.sin(f * Math.PI) });
          }
        });
      });
      // What it is asked, and what it answers.
      const asked = smooth(seg(t, ASK + 0.3, ASK + 0.8));
      [
        ["Where it is", "#d5dbe2", e("place")],
        ["Day and hour", "#d5dbe2", e("time")],
        ["How active the Sun was", SUN, e("active", 0.4)],
        ["How strong the magnetic storms were", soft, smooth(seg(t, said("m9", "active") + 0.4, said("m9", "active") + 0.9))],
      ].forEach(([name, fill, a], n) => p.text(name, MX, 222 + n * 50, { size: n < 3 ? 35 : 30, fill, align: "center", a: a * asked }));
      p.arrow(MX, 398, MX, MY - 16, { stroke: soft, width: 4, a: asked * e("place") });
      p.group({ a: gives }, () => {
        p.arrow(MX, MY + 148, MX, MY + 198, { stroke: soft, width: 4 });
        p.text("How dense the air usually is there", MX, MY + 252, { size: 37, weight: 620, fill: AIR, align: "center" });
        const g = ctx.createLinearGradient(MX - 190, 0, MX + 190, 0);
        g.addColorStop(0, "#24466b");
        g.addColorStop(0.5, "#5aa2e6");
        g.addColorStop(1, "#e6f4ff");
        p.box(MX - 190, MY + 286, 380, 16, { r: 8, fill: g });
        p.text("less", MX - 190, MY + 338, { size: 25, fill: soft });
        p.text("more", MX + 190, MY + 338, { size: 25, fill: soft, align: "right" });
      });
      // One point asks and gets its answer. The rest follow.
      const link = pulse(t, said("m9", "place") - 0.3, LIT + 1.6, 0.4, 0.6),
        to = [MX - 268, MY + 66],
        at = f => [lerp(from.x, to[0], f), lerp(from.y, to[1], f)];
      p.dot(from.x, from.y, 21, { stroke: ink, width: 3, fill: null, a: link });
      p.line([at(0.09), at(1)], { stroke: ink, width: 2.5, dash: [3, 9], a: link * 0.7 });
      const go = seg(t, said("m9", "place"), said("m9", "active") + 0.5),
        back = 1 - inOut(seg(t, ANSWER, ANSWER + 0.7));
      if (go > 0 && go < 1) p.dot(...at(lerp(0.09, 1, (go * 3) % 1)), 7, { fill: ink });
      if (back > 0 && back < 1) {
        p.glow(...at(back), 34, "#8cc6ff", 0.9);
        p.dot(...at(back), 8, { fill: heat(day.density[first]) });
      }
    });
  }
  function points(t) {
    const un = inOut(seg(t, UNROLL, UNROLL + 1.7)),
      leave = inOut(seg(t, EACH, EACH + 1.1));
    if (leave >= 1) return daily(t, 1);
    aim(t);
    globe.userData.sun.copy(sunDir);
    halo.userData.uniforms.uSun.value.copy(sunDir);
    globe.rotation.y = -0.4 + 0.02 * (t - M2);
    ctx.save();
    ctx.globalAlpha = 1 - un;
    if (un < 1) ctx.drawImage(view(world, eye), 0, 0);
    ctx.restore();
    const ring = Array.from({ length: 181 }, (_, n) => {
      const v = onOrbit((n / 180) * 2 * Math.PI);
      return [onScreen(v, eye), behind(v)];
    });
    for (let n = 1; n < ring.length; n++)
      p.line(
        [
          [ring[n - 1][0].x, ring[n - 1][0].y],
          [ring[n][0].x, ring[n][0].y],
        ],
        { stroke: "#9aa7b5", width: 2.5, a: (1 - un) * (ring[n][1] ? 0.1 : 0.55), cap: "butt" },
      );
    const went = inOut(seg(t, SAMPLE, SAMPLED)) * 48,
      lit = seg(t, LIT, ends("m9") + 0.7) * 60,
      wonder = lerp(-6, 54, seg(t, WONDER, ends("m2") + 0.1)),
      bx = 210,
      bw = 1500 / n48,
      by = 830,
      bh = 440,
      scale = v => (v / top) * bh;
    // When it is over, this day shrinks to what it is in the next chart: one day of all of them.
    const one = leave ** 0.8;
    ctx.save();
    if (leave > 0) {
      ctx.translate(lerp(960, spot[0], one), lerp(600, spot[1], one));
      ctx.scale(lerp(1, 0.012, one), lerp(1, 0.012, one));
      ctx.translate(-960, -600);
    }
    // The points: first on the orbit, and then side by side, in the order in which the satellite meets them along a lap.
    day.u.forEach((u, n) => {
      const born = outBack(clamp((went - n) * 1.2));
      if (born <= 0) return;
      const v = onOrbit(u),
        at = onScreen(v, eye),
        hid = behind(v),
        on = n === first ? smooth(seg(t, ANSWER + 0.6, ANSWER + 1)) : clamp((lit - n) / 6),
        colour = heat(day.density[n]),
        own = clamp(un * 1.5 - (rank[n] / n48) * 0.5),
        e = own * own * (3 - 2 * own),
        tx = bx + (rank[n] + 0.5) * bw,
        r = lerp(lerp(8, 7 + (11 * day.density[n]) / top, on) * (1 + 0.8 * Math.exp(-(((n - wonder) / 3) ** 2))), 9, e) * born,
        x = lerp(at.x, tx, e),
        y = lerp(at.y, by - scale(day.density[n]), e);
      if (e > 0) p.box(x - bw * 0.36, y, bw * 0.72, (by - y) * e, { r: 4, fill: colour, a: e });
      if (e < 1) {
        if (on > 0.5 && !hid) p.glow(x, y, r * 3.2, "#8cc6ff", (0.5 * (1 - e) * day.density[n]) / top);
        p.dot(x, y, r, {
          fill: mixColour(ink, colour, on),
          stroke: back,
          width: 2,
          a: (hid ? lerp(0.22, 1, e) : 1) * (1 - smooth(seg(e, 0.75, 1))),
        });
      }
    });
    // The satellite and the clock of the day.
    const u = day.u[0] + (went / 48) * laps * 2 * Math.PI,
      v = onOrbit(u),
      sp = onScreen(v, eye),
      a = pulse(t, SAMPLE - 0.4, WONDER + 0.9, 0.5) * (1 - un);
    if (!behind(v)) {
      p.glow(sp.x, sp.y, 40, SAT, a);
      craftIcon(p, sp.x, sp.y, 0.8, { a });
    }
    const minutes = Math.round(went * 30),
      x = 1230;
    p.group({ a }, () => {
      p.text("One day", x, 330, { size: 36, fill: soft });
      p.text(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`, x, 440, { size: 120, weight: 680 });
      p.text(`${Math.min(48, Math.floor(went))} points`, x, 510, { size: 40, weight: 600, fill: SAT });
    });
    p.group({ a: pulse(t, said("m2", "how") - 0.4, BOX + 0.2, 0.5) }, () => {
      p.text("How dense is the air", x, 420, { size: 58, weight: 660 });
      p.text("at each of them?", x, 492, { size: 58, weight: 660 });
    });
    model(t, onScreen(onOrbit(day.u[first]), eye));
    // The 48 of them, side by side.
    const flat = smooth(seg(un, 0.75, 1)) * (1 - smooth(clamp(leave * 1.6)));
    if (flat > 0) {
      p.line(
        [
          [bx, by],
          [bx + 1500, by],
        ],
        { stroke: "#5a6470", width: 2, a: flat },
      );
      p.text("Along one lap: how dense the air is at each point", bx, 250, { size: 40, weight: 620, a: flat });
      p.text("Sentinel-3A, 23 November 2024", bx, 298, { size: 28, fill: soft, a: flat });
      const more = pulse(t, said("m3", "densest") - 0.2, MEAN + 0.2, 0.5),
        hi = order.findIndex(o => day.density[o.k] === top),
        lo = order.findIndex(o => day.density[o.k] === low),
        hx = bx + (hi + 0.5) * bw,
        lx = bx + (lo + 0.5) * bw;
      p.group({ a: more * flat }, () => {
        p.line(
          [
            [lx, by - scale(low) - 14],
            [lx, by - bh],
          ],
          { stroke: ink, width: 2.5, dash: [3, 9] },
        );
        p.line(
          [
            [Math.min(lx, hx) - 10, by - bh],
            [Math.max(lx, hx) + 10, by - bh],
          ],
          { stroke: ink, width: 2.5, dash: [3, 9] },
        );
        p.arrow(lx, by - scale(low) - 14, lx, by - bh + 4, { stroke: ink, width: 4, head: 18 });
        p.text(`× ${Math.round(top / low)}`, lx + (lx < hx ? 26 : -26), by - (scale(low) + bh) / 2, {
          size: 72,
          weight: 690,
          align: lx < hx ? "left" : "right",
          halo: 14,
        });
      });
      const m = smooth(seg(t, MEAN, MEAN + 0.8)),
        my = by - scale(mean);
      p.line(
        [
          [bx, my],
          [bx + 1500 * m, my],
        ],
        { stroke: SUN, width: 6, a: flat * m },
      );
      p.text("average", bx + 1516, my + 10, { size: 30, weight: 620, fill: SUN, a: flat * m });
      const xs = smooth(seg(t, said("m3", "x") - 0.2, said("m3", "x") + 0.4));
      p.rich(
        [
          ["X = ", { fill: SUN, weight: 690 }],
          [number(day.x), { weight: 690 }],
          [" m that day,", { size: 44, weight: 560, fill: soft }],
          [" for a satellite with B = 1", { size: 44, weight: 560, fill: SAT }],
        ],
        bx,
        930,
        { size: 74, a: flat * xs },
      );
    }
    ctx.restore();
    if (leave > 0) daily(t, smooth(clamp(leave * 1.7 - 0.7)));
  }
  /** And the same for every day. */
  function daily(t, a) {
    const part = inOut(seg(t, EACH + 0.4, ends("m3") + 0.3));
    long.gridY([0, 100, 200, 300, 400, 500], String, { a });
    for (let y = 2017; y <= 2025; y++)
      p.text(y, long.px((Date.UTC(y, 6, 1) - DAY0) / 864e5), long.y + long.h + 42, { size: 26, fill: soft, align: "center", a });
    p.rich(
      [
        ["X", { fill: SUN, weight: 690 }],
        ["  of every day, for Sentinel-3A", { weight: 620 }],
      ],
      210,
      210,
      { size: 44, a },
    );
    p.text("metres a day, with B = 1", 1750, 210, { size: 28, fill: soft, align: "right", a });
    const pts = series.map(d => [d[0], Math.min(500, d[2])]);
    long.area(pts, SUN, { a: 0.22 * a, part });
    const tip = p.line(long.at(pts), { stroke: SUN, width: 2.6, a, part });
    if (tip && part < 1) {
      p.glow(...tip, 40, SUN, a);
      p.dot(...tip, 7, { fill: "#fff", a });
    }
    const own = smooth(seg(t, EACH + 0.75, EACH + 1.1));
    p.glow(...spot, 50, SUN, own * 0.9);
    p.dot(...spot, 9, { fill: "#fff", stroke: back, width: 2, a: own });
    const flag = long.py(352);
    p.line(
      [
        [spot[0], spot[1] - 16],
        [spot[0], flag + 14],
      ],
      { stroke: ink, width: 2.5, dash: [3, 8], a: own * 0.8 },
    );
    p.text("that day", spot[0] + 2, flag, { size: 28, weight: 620, a: own, halo: 10 });
  }

  // ---------- Why not from the blueprints
  const front = new THREE.Scene(),
    craft = satellite(),
    sun = lights([0.9, 0.55, 0.45], { ground: 0.7 }),
    lens = new THREE.PerspectiveCamera(24, W / H, 0.1, 200);
  front.add(craft, sun);
  reflections(front, { sun: [0.9, 0.5, 0.5], strength: 0.9 });
  const wave = new Chart(p, { x: 1262, y: 330, w: 500, h: 300, xs: [0, 1], ys: [0, 14] }),
    area = u => 3 + 9 * Math.abs(Math.sin(u * 2 * Math.PI));
  function blueprint(t) {
    const come = smooth(seg(t, M4 + 0.1, M4 + 0.8)),
      go = said("m4", "panel") - 0.4,
      u = Math.max(0, (t - go) * 0.17),
      now = area(u),
      num = smooth(seg(t, said("m4", "area") - 0.3, said("m4", "area") + 0.4)),
      coef = smooth(seg(t, said("m4", "drag") - 0.3, said("m4", "drag") + 0.4)),
      z = 0.5 + 0.06 * Math.sin(t * 0.3);
    lens.position.set(19 * Math.cos(z * 0.5), 1.6, 19 * Math.sin(z * 0.5) + 2.4);
    lens.lookAt(0, -0.05, 2.35);
    lens.setViewOffset(W, H, 425, 10, W, H);
    lens.updateMatrixWorld();
    craft.userData.wing.rotation.z = u * 2 * Math.PI;
    ctx.save();
    ctx.globalAlpha = come;
    for (let n = 0; n < 90; n++) {
      const q = hash(n + 0.3) * 6.283,
        f = (hash(n + 0.6) + t * 0.42) % 1,
        r = lerp(720, 60, f * f),
        x = 560 + Math.cos(q) * r,
        y = 500 + Math.sin(q) * r * 0.7;
      p.dot(x, y, 1.5 + 2 * (1 - f), { fill: AIR, a: 0.5 * Math.sin(f * Math.PI) });
    }
    ctx.drawImage(view(front, lens), 0, 0);
    ctx.restore();
    p.text("Area that meets the air", wave.x, 250, { size: 36, weight: 620, a: num });
    wave.gridY([3, 12], v => `${v} m²`, { a: num, size: 28 });
    const pts = Array.from({ length: 121 }, (_, n) => [n / 120, area(n / 120)]),
      f = u >= 1 ? 1 : u;
    wave.area(pts, SAT, { a: 0.2 * num, part: f });
    p.line(wave.at(pts), { stroke: SAT, width: 5, a: num, part: f });
    const at = u % 1;
    p.glow(wave.px(at), wave.py(now), 44, SAT, num);
    p.dot(wave.px(at), wave.py(now), 9, { fill: "#fff", a: num });
    p.text("one lap", wave.x + wave.w / 2, wave.y + wave.h + 44, { size: 28, fill: soft, align: "center", a: num });
    p.arrow(wave.x + wave.w / 2 + 70, wave.y + wave.h + 35, wave.x + wave.w, wave.y + wave.h + 35, { stroke: faint, width: 2.5, head: 12, a: num });
    p.arrow(wave.x + wave.w / 2 - 70, wave.y + wave.h + 35, wave.x, wave.y + wave.h + 35, { stroke: faint, width: 2.5, head: 12, a: num });
    p.rich(
      [
        ["C", { size: 74, weight: 640 }],
        ["D", { size: 40, weight: 640, dy: 10 }],
        ["  =  ", { size: 60 }],
        ["2.2", { size: 74, weight: 680 }],
        ["  more or less", { size: 38, fill: soft }],
      ],
      wave.x,
      860,
      { a: coef },
    );
    p.text("drag coefficient", wave.x, 910, { size: 30, fill: soft, a: coef });
  }

  // ---------- Asking the satellite: metres lost, divided by X
  const rows = [
    { y: 330, year: "2019", sun: "2019-09", fall: 0.24, digits: 2, x: 13.5, xd: 1, b: 0.018, id: "m6", words: ["zero", "x", "b"] },
    { y: 660, year: "2024", sun: "2024-08", fall: 2.88, digits: 2, x: 132, xd: 0, b: 0.022, id: "m7", words: ["two", "x", "b"] },
  ];
  async function divide(t) {
    const up = inOut(seg(t, cue("m6") - 0.7, cue("m6") + 0.2)),
      a = smooth(seg(t, said("m5", "metres") - 0.3, said("m5", "metres") + 0.3)),
      d = smooth(seg(t, said("m5", "divide") - 0.3, said("m5", "divide") + 0.3)),
      first = smooth(seg(t, M5 + 0.3, M5 + 0.9)),
      y = lerp(520, 150, up),
      s = lerp(1, 0.56, up);
    p.group({ x: lerp(850, W / 2, up), y, s }, () => {
      p.text("B", -420, 34, { size: 170, weight: 690, fill: SAT, align: "center", a: first });
      p.text("=", -270, 24, { size: 120, align: "center", a: first });
      p.text("metres it really lost", 130, -34, { size: 74, weight: 640, align: "center", a: lerp(first * 0.12, 1, a) });
      p.line(
        [
          [-190, 0],
          [450, 0],
        ],
        { width: 6, a: lerp(first * 0.12, 1, d) },
      );
      p.text("X", 130, 104, { size: 110, weight: 690, fill: SUN, align: "center", a: lerp(first * 0.12, 1, d) });
      const near = 1 - smooth(clamp(up * 2.5)),
        run = inOut(seg(t, said("m5", "metres") - 0.2, said("m5", "divide")));
      p.group({ a: a * near }, () => {
        p.line(
          [
            [540, -112],
            [700, -26],
          ],
          { stroke: ink, width: 6 },
        );
        craftIcon(p, lerp(546, 676, run), lerp(-132, -62, run), 0.72, { tilt: 0.49 });
        p.text("measured", 740, -48, { size: 40, weight: 620 });
      });
      p.group({ a: d * near }, () => {
        const n = 16;
        for (let q = 0; q < n; q++) {
          const v = day.density[order[q * 3].k] / top,
            g = out(clamp(seg(t, said("m5", "divide") - 0.2, said("m5", "divide") + 0.8) * 1.6 - (q / n) * 0.6));
          p.box(540 + q * 10, 112 - 84 * v * g, 8, 84 * v * g, { r: 2, fill: heat(day.density[order[q * 3].k]) });
        }
        p.text("calculated", 740, 92, { size: 40, weight: 620, fill: SUN });
      });
    });
    for (const r of rows) {
      const on = smooth(seg(t, cue(r.id) - 0.1, cue(r.id) + 0.6));
      if (on <= 0) continue;
      const e = w => smooth(seg(t, w - 0.2, w + 0.35)),
        f = e(said(r.id, r.words[0])),
        x = e(said(r.id, "x")),
        b = e(said(r.id, "b")),
        xn = r.id === "m7" ? e(said("m7", "hundred")) : e(said("m6", "thirteen")),
        bn = r.id === "m7" ? e(said("m7", "zero")) : e(said("m6", "zero", 1)),
        Y = r.y + 60;
      disc(p, await picture(`/sun/cycle/${r.sun}.jpg`), 280, Y, 104, { a: on });
      p.text(r.year, 280, Y + 166, { size: 40, weight: 660, align: "center", a: on });
      p.text(number(r.fall * out(f), r.digits), 700, Y + 16, { size: 120, weight: 690, align: "center", a: f });
      p.text("metres a day", 700, Y + 72, { size: 30, fill: soft, align: "center", a: f });
      p.text("÷", 960, Y + 6, { size: 90, weight: 500, fill: soft, align: "center", a: x });
      p.text(number(r.x * lerp(0.3, 1, out(xn)), r.xd), 1200, Y + 16, { size: 120, weight: 690, fill: SUN, align: "center", a: xn });
      p.text("X", 1200, Y + 76, { size: 34, weight: 660, fill: SUN, align: "center", a: x });
      p.text("=", 1420, Y + 6, { size: 90, weight: 500, fill: soft, align: "center", a: b });
      p.text(number(r.b, 3), 1640, Y + 16, { size: 120, weight: 690, fill: SAT, align: "center", a: bn });
      p.text("B", 1640, Y + 76, { size: 34, weight: 660, fill: SAT, align: "center", a: b });
    }
    const times = pulse(t, said("m7", "twelve") - 0.2, M8 + 0.4, 0.4);
    p.group({ a: times }, () => {
      p.arrow(520, rows[0].y + 110, 520, rows[1].y + 6, { stroke: ink, width: 4, head: 18 });
      p.text("× 12", 498, 560, { size: 44, weight: 680, align: "right" });
    });
  }

  // ---------- The fall changes, B does not
  const years = data.s3a.years,
    base = years.find(y => y.anio === 2019),
    rel = new Chart(p, { x: 210, y: 300, w: 1130, h: 540, xs: [2016.7, 2025.3], ys: [0, 13] });
  function heart(t) {
    const come = smooth(seg(t, M8 + 0.1, M8 + 0.7)),
      fall = inOut(seg(t, cue("m8") - 0.1, said("m8", "twelve") + 0.5)),
      b = inOut(seg(t, said("m8", "b") - 0.3, said("m8", "fifth") + 0.4)),
      heartOn = smooth(seg(t, said("m8", "heart") - 0.4, said("m8", "heart") + 0.3));
    p.text("Sentinel-3A, compared with 2019", 210, 210, { size: 44, weight: 640, a: come });
    p.text("how many times its value of that year", 210, 256, { size: 28, fill: soft, a: come });
    rel.gridY([0, 1, 4, 8, 12], v => (v ? `× ${v}` : "0"), { a: come, size: 26 });
    for (const y of years) p.text(y.anio, rel.px(y.anio), rel.y + rel.h + 42, { size: 26, fill: soft, align: "center", a: come });
    const f = years.map(y => [y.anio, y.medida_m_dia / base.medida_m_dia]),
      g = years.map(y => [y.anio, y.B_anio / base.B_anio]);
    p.line(rel.at(f), { stroke: ink, width: 6, a: come, part: fall });
    p.line(rel.at(g), { stroke: SAT, width: 8, a: come, part: b });
    f.forEach((q, n) => {
      if (n <= fall * 8 + 0.01) p.dot(rel.px(q[0]), rel.py(q[1]), 9, { fill: ink, stroke: back, width: 3 });
    });
    g.forEach((q, n) => {
      if (n <= b * 8 + 0.01 && b > 0) p.dot(rel.px(q[0]), rel.py(q[1]), 9, { fill: SAT, stroke: back, width: 3 });
    });
    const x = 1430;
    p.text("The fall", x, 380, { size: 38, fill: soft, a: smooth(seg(fall, 0.6, 1)) });
    p.text("× 12", x, 480, { size: 110, weight: 700, a: smooth(seg(fall, 0.6, 1)) });
    p.text("B", x, 640, { size: 44, weight: 680, fill: SAT, a: smooth(seg(b, 0.4, 0.9)) });
    p.text("× 1.2", x, 740, { size: 110, weight: 700, fill: SAT, a: smooth(seg(b, 0.4, 0.9)) });
    p.rich(
      [
        ["One number per satellite", { fill: SAT, weight: 660 }],
        [" that hardly changes when the Sun does", { fill: "#d5dbe2" }],
      ],
      W / 2 - 60,
      950,
      { size: 40, weight: 560, align: "center", a: heartOn },
    );
  }
  return cut([
    [0, split],
    [M2, points],
    [M4, blueprint],
    [M5, divide],
    [M8, heart],
  ]);
}
