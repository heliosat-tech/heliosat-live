// 9. And a solar storm?: the real pictures of May 2024, how little it cost, and how far it moved Hubble.
import { W, H, ink, soft, SUN, SAT, clamp, lerp, seg, smooth, inOut, outBack, pulse, number, Chart } from "../engine.js";
import { flight } from "../flight.js";
import { cutter, craftIcon, disc } from "../parts.js";

export async function make({ p, ctx, cue, said, data, picture, chapter }) {
  const cut = cutter(ctx),
    O2 = cue("o2") - 0.4,
    O3 = cue("o3") - 0.4,
    { shot, draw } = await flight({ p, ctx }),
    hubble = data.storm.satellites["Hubble Space Telescope"],
    days = hubble.daily.filter(d => d[0] > 2.5 && d[0] < 18.5).map(d => ({ day: Math.round(d[0]), m: d[1] })),
    chart = new Chart(p, { x: 960, y: 330, w: 800, h: 480, xs: [2.4, 18.6], ys: [0, 140] });
  const FROM = chapter.start + 0.2,
    TO = said("o1", "hubble") + 0.8,
    STEPS = 240,
    TURNING = new Set(["0508_1730", "0508_2000", "0508_2230"]);
  /** Five days of real pictures, half an hour from one to the next. Three of them were taken while the spacecraft was turning, and the one before takes their place. */
  async function film(t) {
    const come = smooth(seg(t, chapter.start + 0.1, chapter.start + 0.9)),
      at = clamp((t - FROM) / (TO - FROM)) * (STEPS - 1),
      name = k => {
        const day = 8 + Math.floor(k / 48),
          half = k % 48;
        const own = `05${String(day).padStart(2, "0")}_${String(Math.floor(half / 2)).padStart(2, "0")}${half % 2 ? "30" : "00"}`;
        return TURNING.has(own) ? name(k - 1) : own;
      },
      k = Math.floor(at),
      f = at - k,
      x = 470,
      y = 480,
      r = 318;
    disc(p, await picture(`/sun/storm/${name(k)}.jpg`), x, y, r, {
      a: come,
      next: k + 1 < STEPS ? await picture(`/sun/storm/${name(k + 1)}.jpg`) : null,
      blend: f,
    });
    const now = 8 + at / 48;
    p.text(`${Math.floor(now)} May 2024`, x, 908, { size: 44, weight: 660, align: "center", a: come });
    p.text(`${String(Math.floor((now % 1) * 24)).padStart(2, "0")}:00 · real pictures, NASA/SDO`, x, 952, {
      size: 26,
      fill: soft,
      align: "center",
      a: come,
    });
    const show = smooth(seg(t, said("o1", "satellites") - 0.6, said("o1", "satellites") + 0.1)),
      week = smooth(seg(t, said("o1", "week") - 0.4, said("o1", "week") + 0.3)),
      hot = smooth(seg(t, said("o1", "lost") - 0.5, said("o1", "lost") + 0.2)),
      sum = inOut(seg(t, said("o1", "three", 1) - 0.4, said("o1", "nine") + 0.2));
    const big = pulse(t, said("o1", "may") - 0.25, said("o1", "satellites") - 0.35, 0.4, 0.4);
    p.text("May 2024", 960, 470, { size: 120, weight: 710, a: big });
    p.words("The strongest solar storm in two decades", 966, 560, 760, {
      size: 48,
      weight: 600,
      fill: "#d5dbe2",
      a: big,
      t: seg(t, said("o1", "strongest") - 0.2, said("o1", "strongest") + 1.1),
    });
    p.text("Hubble", chart.x, 220, { size: 54, weight: 660, a: show });
    p.text("metres lost each day", chart.x + p.width("Hubble", 54, 660) + 22, 220, { size: 30, fill: soft, a: show });
    chart.gridY([0, 50, 100], String, { a: show });
    for (const d of days)
      if (d.day % 2 === 0) p.text(d.day, chart.px(d.day), chart.y + chart.h + 42, { size: 26, fill: soft, align: "center", a: show });
    p.text("May 2024", chart.x + chart.w / 2, chart.y + chart.h + 88, { size: 26, fill: soft, align: "center", a: show });
    const grow = seg(t, said("o1", "satellites") - 0.3, said("o1", "faster") + 0.2);
    days.forEach((d, n) => {
      const e = outBack(clamp(grow * 1.6 - (n / days.length) * 0.6)),
        four = d.day >= 10 && d.day <= 13,
        h = (chart.y + chart.h - chart.py(d.m)) * Math.max(0, e);
      if (h > 1)
        p.box(chart.px(d.day) - 18, chart.y + chart.h - h, 36, h, { r: 5, fill: four ? SUN : "#8794a3", a: show * lerp(1, four ? 1 : 0.5, hot) });
    });
    p.line(
      [
        [chart.x, chart.py(hubble.before)],
        [chart.x + chart.w * week, chart.py(hubble.before)],
      ],
      { stroke: ink, width: 2.5, dash: [4, 9], a: week },
    );
    p.text(`the week before: ${Math.round(hubble.before)}`, chart.x + 8, chart.py(hubble.before) - 16, { size: 26, weight: 560, a: week, halo: 10 });
    const l = chart.px(9.55),
      r2 = chart.px(13.45),
      top = chart.y - 6;
    p.line(
      [
        [l, top + 18],
        [l, top],
        [r2, top],
        [r2, top + 18],
      ],
      { stroke: SUN, width: 3.5, a: hot },
    );
    p.rich(
      [
        [number(Math.round(309 * sum)), { weight: 700 }],
        [" m in four days", { size: 34, weight: 560, fill: "#d5dbe2" }],
      ],
      (l + r2) / 2 - 80,
      top - 18,
      { size: 64, align: "left", a: hot },
    );
  }

  // ---------- How much of the year it took
  function little(t) {
    const come = smooth(seg(t, O2 + 0.1, O2 + 0.8)),
      nine = smooth(seg(t, said("o2", "nine") - 0.3, said("o2", "nine") + 0.3)),
      part = smooth(seg(t, said("o2", "less") - 0.3, said("o2", "less") + 0.4)),
      x0 = 1060,
      y0 = 190,
      s = 59,
      gap = 8;
    p.text("Sentinel-3B, May 2024", 180, 330, { size: 36, fill: soft, a: come });
    p.rich(
      [
        ["9", { size: 190, weight: 710, fill: SUN }],
        [" metres", { size: 64, weight: 620 }],
      ],
      180,
      520,
      { a: nine },
    );
    p.text("is what the storm took", 184, 584, { size: 36, fill: soft, a: nine });
    p.rich(
      [
        ["Less than ", {}],
        ["1 %", { fill: SUN, weight: 700 }],
      ],
      180,
      740,
      { size: 62, weight: 640, a: part },
    );
    p.text("of what it spent that year", 184, 792, { size: 36, fill: soft, a: part });
    for (let n = 0; n < 100; n++) {
      const e = smooth(seg(t, O2 + 0.4 + n * 0.012, O2 + 0.8 + n * 0.012)),
        x = x0 + (n % 10) * (s + gap),
        y = y0 + Math.floor(n / 10) * (s + gap);
      p.box(x, y, s, s, { r: 8, fill: "#28323d", a: e });
      if (n === 0) {
        const g = 0.5 + 0.5 * Math.sin(t * 4);
        p.glow(x + s / 2, y + s / 2, 120, SUN, part * (0.35 + 0.2 * g));
        p.clip(x, y, s * 0.83, s, () =>
          p.box(x, y, s, s, { r: 8, fill: SUN, a: smooth(seg(t, said("o2", "storm") - 0.2, said("o2", "storm") + 0.4)) }),
        );
      }
    }
    p.text("all the propellant of 2024, in a hundred parts", x0 + 5 * (s + gap) - 4, y0 + 10 * (s + gap) + 44, {
      size: 28,
      fill: soft,
      align: "center",
      a: come,
    });
  }

  // ---------- Where it is
  function moved(t) {
    const come = smooth(seg(t, O3 + 0.1, O3 + 0.8)),
      sink = smooth(seg(t, said("o3", "lower") - 0.3, said("o3", "lower") + 0.7)),
      ahead = inOut(seg(t, said("o3", "faster") - 0.3, said("o3", "ahead") + 0.1)),
      day = Math.min(4, 1 + Math.floor(ahead * 3.999));
    shot({
      lat: 30,
      lon: -28 + t * 0.14,
      heading: 74,
      at: [0, 0.6, 16],
      to: [0, -1.9, 0],
      fov: 42,
      sun: [0.5, 0.62, 0.7],
      power: 1,
      ground: 0.8,
      km: 514,
    });
    draw.world();
    ctx.save();
    ctx.fillStyle = "rgba(9,11,14,.18)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    // Two orbits, which are arcs around the centre of the Earth, far below the frame.
    const R = 4200,
      cx = 960,
      cy = 4590,
      on = (a, dr) => [cx + Math.sin(a) * (R - dr), cy - Math.cos(a) * (R - dr)],
      arc = dr => Array.from({ length: 90 }, (_, k) => on(lerp(-0.27, 0.27, k / 89), dr)),
      drop = 74 * sink,
      a0 = -0.075,
      a1 = lerp(a0, 0.105, ahead);
    p.line(arc(0), { stroke: soft, width: 3, dash: [4, 13], a: come * 0.9 });
    p.line(arc(drop), { stroke: SAT, width: 4, a: come * sink });
    const g = on(a0, 0),
      h = on(a1, drop);
    p.group({ a: come * lerp(0, 0.6, sink) }, () => craftIcon(p, g[0], g[1], 1.5, { tilt: a0, body: "#8794a3", wing: "#5a6470" }));
    p.glow(h[0], h[1], 120, SAT, 0.4 * come);
    craftIcon(p, h[0], h[1], 1.7, { tilt: a1, a: come });
    p.text("expected", g[0], g[1] - 62, { size: 34, weight: 600, fill: "#d5dbe2", align: "center", a: come * sink, halo: 12 });
    p.text("Hubble", h[0], h[1] + 92, { size: 38, weight: 660, align: "center", a: come, halo: 12 });
    const e = smooth(seg(ahead, 0.15, 0.4)),
      gy = g[1] - 150;
    p.group({ a: e }, () => {
      p.line(
        [
          [g[0], gy + 26],
          [g[0], gy - 26],
        ],
        { width: 3 },
      );
      p.line(
        [
          [h[0], gy + 26],
          [h[0], gy - 26],
        ],
        { width: 3 },
      );
      p.arrow((g[0] + h[0]) / 2, gy, g[0] + 8, gy, { width: 3.5, head: 16 });
      p.arrow((g[0] + h[0]) / 2, gy, h[0] - 8, gy, { width: 3.5, head: 16 });
    });
    p.rich(
      [
        [`${Math.round(30 * ahead)} km`, { weight: 700, size: 92 }],
        [" ahead", { size: 44, weight: 600, fill: "#d5dbe2" }],
      ],
      960,
      176,
      { align: "center", a: e },
    );
    p.text(`after ${["one day", "two days", "three days", "four days"][day - 1]}`, 960, 90, { size: 32, fill: soft, align: "center", a: e });
    p.text("Not to scale: Hubble was only about a hundred metres lower", 960, 690, {
      size: 27,
      fill: "#c5ced8",
      align: "center",
      a: smooth(seg(sink, 0.6, 1)),
      halo: 10,
    });
  }
  return cut([
    [0, film],
    [O2, little],
    [O3, moved],
  ]);
}
