// 10. So, can we predict it?: the whole chain, what it cannot know, and the credits.
import { W, H, ink, soft, back, SUN, AIR, SAT, MODEL, clamp, lerp, seg, smooth, inOut, out, pulse, hash, alpha, Chart } from "../engine.js";
import { flight } from "../flight.js";
import { brand, cutter, craftIcon, disc } from "../parts.js";

export async function make({ p, ctx, cue, said, times, data, picture, chapter }) {
  const cut = cutter(ctx),
    A2 = cue("a2") - 0.4,
    A3 = cue("a3") - 0.4,
    END = times.credits.start,
    { shot, flare, draw, craft } = await flight({ p, ctx });

  // ---------- The chain
  async function chain(t) {
    const xs = [250, 605, 960, 1315, 1670],
      y = 430,
      at = [said("a1", "public") - 0.4, said("a1", "public") + 0.1, said("a1", "fast") - 0.3, said("a1", "costs") - 0.2, said("a1", "stay") - 0.1],
      on = at.map(v => smooth(seg(t, v, v + 0.6))),
      come = smooth(seg(t, chapter.start + 0.2, chapter.start + 1)),
      one = smooth(seg(t, said("a1", "one") - 0.3, said("a1", "one") + 0.3)),
      err = smooth(seg(t, said("a1", "typical") - 0.3, said("a1", "typical") + 0.3)),
      yes =
        smooth(seg(t, said("a1", "yes") - 0.15, said("a1", "yes") + 0.25)) *
        (1 - smooth(seg(t, said("a1", "public") - 0.7, said("a1", "public") - 0.3)));
    const gone = 1 - smooth(seg(t, said("a1", "public") - 0.7, said("a1", "public") - 0.3)),
      up = inOut(seg(t, said("a1", "yes") - 0.35, said("a1", "yes") + 0.25));
    p.words("So, can we predict it?", W / 2, lerp(560, 330, up), 1500, {
      size: 96,
      weight: 680,
      align: "center",
      a: gone * lerp(1, 0.5, up),
      t: seg(t, cue("a1") - 0.45, cue("a1") + 1.45),
    });
    p.group({ a: yes, s: lerp(1.25, 1, out(yes)), ox: W / 2, oy: 560 }, () => p.text("Yes", W / 2, 640, { size: 260, weight: 710, align: "center" }));
    const all = come * (1 - yes) * smooth(seg(t, said("a1", "yes") + 0.4, said("a1", "public")));
    if (all <= 0) return;
    // Light that runs from one link to the next.
    for (let n = 0; n < 4; n++) {
      const a = Math.min(on[n], on[n + 1]);
      p.line(
        [
          [xs[n] + 118, y],
          [xs[n + 1] - 118, y],
        ],
        { stroke: "#2a313a", width: 6, a: all },
      );
      p.line(
        [
          [xs[n] + 118, y],
          [xs[n + 1] - 118, y],
        ],
        { stroke: SUN, width: 6, a: all * a, part: a },
      );
      if (a > 0.9)
        for (let k = 0; k < 2; k++) {
          const f = (t * 0.55 + k / 2 + n * 0.21) % 1,
            x = lerp(xs[n] + 118, xs[n + 1] - 118, f);
          p.glow(x, y, 26, "#ffe2bb", Math.sin(f * Math.PI));
        }
    }
    const ring = (n, colour) => {
        p.dot(xs[n], y, 104, { fill: "#12161b", stroke: "#2a313a", width: 4, a: all });
        p.dot(xs[n], y, 104, { fill: null, stroke: colour, width: 5, a: all * on[n] });
        p.glow(xs[n], y, 210, colour, 0.16 * on[n] * all);
      },
      name = (n, a, b) => {
        p.text(a, xs[n], y + 168, { size: 38, weight: 650, align: "center", a: all * lerp(0.3, 1, on[n]) });
        p.text(b, xs[n], y + 210, { size: 27, fill: soft, align: "center", a: all * on[n] });
      },
      dim = n => all * lerp(0.25, 1, on[n]);
    ring(0, SUN);
    disc(p, await picture("/sun/cycle/2024-08.jpg"), xs[0], y, 66, { a: dim(0), halo: false });
    name(0, "Sun", "F10.7 and storms");
    ring(1, AIR);
    for (let k = 0; k < 46; k++) {
      const h = -Math.log(hash(k + 0.2)) * 38,
        x = (hash(k + 0.6) - 0.5) * 150,
        yy = 74 - h;
      if (Math.hypot(x, yy) < 92) p.dot(xs[1] + x + 3 * Math.sin(t * 2 + k), y + yy + 3 * Math.cos(t * 1.7 + k), 4.2, { fill: AIR, a: dim(1) });
    }
    name(1, "Air", "48 points a day");
    ring(2, SAT);
    const f = (t * 0.28) % 1;
    p.line(
      [
        [xs[2] - 66, y - 44],
        [xs[2] + 66, y + 44],
      ],
      { stroke: SAT, width: 7, a: dim(2) },
    );
    craftIcon(p, lerp(xs[2] - 58, xs[2] + 52, f), lerp(y - 58, y + 14, f), 0.72, { tilt: 0.58, a: dim(2) * Math.sin(f * Math.PI) });
    name(2, "Fall", "metres a day");
    ring(3, ink);
    p.text("Δv", xs[3], y + 28, { size: 82, weight: 690, align: "center", a: dim(3) });
    name(3, "Climb back", "delta-v");
    ring(4, SUN);
    p.box(xs[4] - 38, y - 58, 76, 120, { r: 16, stroke: "#8794a3", width: 5, a: dim(4) });
    p.box(xs[4] - 12, y - 74, 24, 13, { r: 3, fill: "#8794a3", a: dim(4) });
    const level = 40 + 14 * Math.sin(t * 0.9);
    p.box(xs[4] - 29, y + 53 - level - 20, 58, level + 20, { r: 9, fill: SUN, a: dim(4) });
    name(4, "Propellant", "kilograms");
    p.group({ a: one * all }, () => {
      p.arrow(xs[2], 262, xs[2], y - 118, { stroke: SAT, width: 4, head: 16 });
      p.rich(
        [
          ["B", { fill: SAT, weight: 700 }],
          [", one number per satellite", { weight: 600 }],
        ],
        xs[2],
        232,
        { size: 38, align: "center" },
      );
    });
    p.group({ a: err }, () => {
      p.rich([["± 15 %", { size: 110, weight: 710, fill: MODEL }]], W / 2, 830, { align: "center" });
      p.text("typical error", W / 2, 884, { size: 36, fill: soft, align: "center" });
    });
  }

  // ---------- What nobody knows: how the six cycles before this one went on from the same point
  const sun = data.f107,
    value = at => {
      const k = sun.findIndex(([y]) => y >= at);
      return k < 1 ? null : lerp(sun[k - 1][1], sun[k][1], (at - sun[k - 1][0]) / (sun[k][0] - sun[k - 1][0]));
    },
    year = text => {
      const [y, m] = text.split("-").map(Number);
      return y + (m - 0.5) / 12;
    },
    starts = data.cost.cycles.map(c => year(c[1])),
    NOW = sun.at(-1)[0],
    phase = NOW - starts.at(-1),
    smoothAt = at => {
      let s = 0,
        n = 0;
      for (let d = -6; d <= 6; d++) {
        const v = value(at + d / 12);
        if (v !== null) {
          s += v;
          n++;
        }
      }
      return n ? s / n : null;
    };
  const paths = starts
      .slice(0, -1)
      .map(s => Array.from({ length: 73 }, (_, k) => [NOW + k / 12, smoothAt(s + phase + k / 12)]).filter(q => q[1] !== null))
      .filter(q => q.length > 60),
    plot = new Chart(p, { x: 190, y: 300, w: 1540, h: 520, xs: [2014, 2032.9], ys: [50, 270] }),
    past = sun.filter(d => d[0] >= 2014);
  function ahead(t) {
    const come = smooth(seg(t, A2 + 0.1, A2 + 0.7)),
      go = inOut(seg(t, A2 + 0.7, said("a2", "matter") + 0.7)),
      band = smooth(seg(t, said("a2", "range") - 0.9, said("a2", "range")));
    p.text("What will the Sun do next?", 190, 200, { size: 58, weight: 670, a: come });
    p.text("activity of the Sun: F10.7, in solar flux units (sfu)", 192, 248, { size: 30, fill: soft, a: come });
    plot.gridY([100, 150, 200, 250], String, { a: come });
    for (let y = 2015; y <= 2030; y += 5) p.text(y, plot.px(y), plot.y + plot.h + 44, { size: 26, fill: soft, align: "center", a: come });
    plot.area(past, SUN, { a: 0.18 * come });
    p.line(plot.at(past), { stroke: ink, width: 4.5, a: come });
    const x = plot.px(NOW),
      now = past.at(-1)[1];
    p.line(
      [
        [x, plot.y],
        [x, plot.y + plot.h],
      ],
      { stroke: soft, width: 2, dash: [3, 9], a: come },
    );
    p.text("today", x, plot.y - 16, { size: 28, weight: 620, align: "center", a: come });
    const eased = paths.map(q => q.map(([a, v], k) => [a, lerp(now, v, smooth(clamp(k / 14)))]));
    if (go > 0) {
      const n = Math.max(2, Math.ceil(73 * go)),
        hi = [],
        lo = [];
      for (let k = 0; k < n; k++) {
        const v = eased.map(q => q[k]?.[1]).filter(z => z !== undefined);
        hi.push([plot.px(NOW + k / 12), plot.py(Math.max(...v))]);
        lo.push([plot.px(NOW + k / 12), plot.py(Math.min(...v))]);
      }
      p.shape([...hi, ...lo.reverse()], { fill: alpha(SUN, 0.22), a: lerp(0.45, 1, band) });
      for (const q of eased) p.line(plot.at(q), { stroke: SUN, width: 3, part: go, a: 0.75 });
    }
    p.dot(x, plot.py(now), 9, { fill: "#fff", a: come });
    p.text("what the last six cycles did from here on", x + 26, plot.y + 138, { size: 27, fill: soft, a: smooth(seg(go, 0.6, 1)) });
    p.text("a range, not a single line", x + 26, plot.y + 96, { size: 38, weight: 650, fill: "#ffd3a1", a: band });
  }

  // ---------- The satellite, towards the Sun, and the credits
  function farewell(t) {
    const k = seg(t, A3, chapter.end),
      climb = (lerp(-19, -26.6, smooth(k)) * Math.PI) / 180,
      s = shot({
        lat: 42,
        lon: 6 + t * 0.12,
        heading: 66,
        at: [lerp(-12, -24, inOut(k)), lerp(2.6, 4.2, k), lerp(6.4, 10.5, k)],
        to: [5, lerp(-2.0, -3.0, k), lerp(-3.4, -5.4, k)],
        fov: 42,
        sun: [Math.cos(climb), Math.sin(climb), -0.3],
        power: lerp(1.1, 0.75, k),
        ground: lerp(0.55, 0.32, k),
        tint: "#a8998f",
        dawn: 1,
      }),
      roll = smooth(seg(t, END - 0.45, END + 0.45));
    craft.userData.wing.rotation.z = -0.75;
    draw.world();
    flare(s.sun, 0.85, 0.95);
    draw.near();
    const say = pulse(t, said("a3", "choose") - 0.2, END - 0.1, 0.5, 0.4);
    p.words("What is the Sun\ntaking from it\ntoday?", 150, 330, 1000, {
      size: 78,
      weight: 670,
      leading: 1.16,
      a: say,
      t: seg(t, said("a3", "choose") - 0.1, said("a3", "choose") + 1.6),
    });
    if (roll <= 0) return;
    ctx.save();
    ctx.globalAlpha = roll * 0.8;
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    brand(p, W / 2, 196, 1.35, { a: roll });
    p.text("The cost of staying in orbit", W / 2, 292, { size: 58, weight: 660, align: "center", a: roll });
    const list = [
      ["Orbits", "US Space Force, through SatChecker"],
      ["Manoeuvre logs", "International DORIS Service"],
      ["Activity of the Sun, F10.7 and Ap", "GFZ Potsdam"],
      ["Atmosphere", "NRLMSIS 2.0, US Naval Research Laboratory"],
      ["Pictures of the Sun", "NASA/SDO and the AIA, EVE and HMI science teams"],
      ["Maps of the Earth", "NASA Blue Marble and Black Marble"],
    ];
    list.forEach(([a, b], n) => {
      const e = smooth(seg(t, END + 0.3 + n * 0.14, END + 0.9 + n * 0.14)),
        y = 420 + n * 58;
      p.text(a, W / 2 - 26, y, { size: 30, fill: soft, align: "right", a: e });
      p.text(b, W / 2 + 26, y, { size: 30, weight: 600, a: e });
    });
    p.text("Satellite drawn after Sentinel-3A. The voice is synthetic, and the music was made for this video.", W / 2, 842, {
      size: 27,
      fill: soft,
      align: "center",
      a: smooth(seg(t, END + 1.4, END + 2)),
    });
    const dark = smooth(seg(t, chapter.end - 1.5, chapter.end - 0.15));
    if (dark > 0) {
      ctx.save();
      ctx.globalAlpha = dark;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }
  return cut([
    [0, chain],
    [A2, ahead],
    [A3, farewell],
  ]);
}
