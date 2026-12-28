// 6. Years it had never seen: five years behind a curtain, what the model says about them, and what really happened.
import { ink, soft, line, back, SUN, SAT, MODEL, clamp, lerp, seg, smooth, inOut, outBack, pulse, hash, alpha, Chart } from "../engine.js";
import { cutter } from "../parts.js";

export async function make({ p, ctx, cue, ends, said, data, chapter }) {
  const cut = cutter(ctx),
    H4 = cue("h4") - 0.45,
    months = data.s3a.months.filter(m => m[0] >= 2017 && m[0] < 2026),
    chart = new Chart(p, { x: 200, y: 260, w: 1550, h: 560, xs: [2017, 2026], ys: [0, 4.2] }),
    real = months.map(m => [m[0], m[1]]),
    told = months.map(m => [m[0], m[2]]);
  const HIDE = said("h1", "hide") - 0.55,
    OPEN = said("h3", "uncover") - 0.1,
    x0 = chart.px(2021);
  function curtain(t) {
    const come = smooth(seg(t, chapter.start + 0.1, chapter.start + 0.8)),
      first = inOut(seg(t, chapter.start + 0.3, chapter.start + 3)),
      down = inOut(seg(t, HIDE, HIDE + 1.1)),
      lift = inOut(seg(t, OPEN, OPEN + 1.5)),
      four = smooth(seg(t, said("h2", "four") - 0.4, said("h2", "four") + 0.3)),
      quiet = pulse(t, said("h2", "quiet") - 0.3, said("h2", "ask") + 0.4, 0.4),
      says = inOut(seg(t, said("h2", "ask") - 0.1, ends("h2") + 0.35)),
      errors = said("h3", "over") - 0.2;
    p.text("Sentinel-3A", 200, 190, { size: 54, weight: 660, a: come });
    p.text("metres lost a day, month by month", 200 + p.width("Sentinel-3A", 54, 660) + 24, 190, { size: 32, fill: soft, a: come });
    chart.gridY([0, 1, 2, 3, 4], String, { a: come });
    for (let y = 2017; y < 2026; y++) p.text(y, chart.px(y + 0.5), chart.y + chart.h + 44, { size: 26, fill: soft, align: "center", a: come });
    p.line(chart.at(real), { stroke: ink, width: 4.5, a: come, part: first });
    // The curtain, with its folds, over the five years to predict.
    const w = chart.x + chart.w - x0 + 26,
      top = chart.y - 26,
      h = (chart.h + 28) * down,
      open = lift * w;
    if (down > 0 && lift < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, top, w, h);
      ctx.clip();
      const folds = 26,
        each = (w - open) / folds;
      for (let n = 0; n < folds; n++) {
        const x = x0 + open + n * each,
          g = ctx.createLinearGradient(x, 0, x + each, 0);
        g.addColorStop(0, "#161c23");
        g.addColorStop(0.45, "#232c36");
        g.addColorStop(1, "#12171d");
        ctx.fillStyle = g;
        ctx.fillRect(x, top + 3 * Math.sin(n * 1.3 + t * 1.6), each + 1, h);
      }
      ctx.restore();
      p.line(
        [
          [x0 + open - 6, top],
          [x0 + w + 8, top],
        ],
        { stroke: "#5a6470", width: 7, a: down },
      );
      p.text("hidden", x0 + open + (w - open) / 2, chart.y + 84, {
        size: 54,
        weight: 640,
        fill: "#8794a3",
        align: "center",
        a: smooth(seg(down, 0.7, 1)) * (1 - smooth(seg(lift, 0, 0.35))),
      });
    }
    // Where B comes from.
    if (four > 0) {
      const a = four * (1 - smooth(seg(t, OPEN + 0.6, OPEN + 1.4))),
        y = chart.py(0.62);
      p.line(
        [
          [chart.px(2017) + 8, y + 20],
          [chart.px(2017) + 8, y],
          [chart.px(2021) - 12, y],
          [chart.px(2021) - 12, y + 20],
        ],
        { stroke: SAT, width: 4, a, part: four },
      );
      p.rich([["B = 0.0186", { fill: SAT, weight: 680 }]], (chart.px(2017) + chart.px(2021)) / 2, y - 76, { size: 48, align: "center", a });
      p.text("from these four years only", (chart.px(2017) + chart.px(2021)) / 2, y - 32, { size: 28, fill: soft, align: "center", a });
      p.text("quiet Sun", (chart.px(2017) + chart.px(2021)) / 2, y - 140, { size: 34, weight: 600, fill: SUN, align: "center", a: a * quiet });
    }
    const tip = p.line(chart.at(told), { stroke: MODEL, width: 5, part: says, a: smooth(seg(says, 0, 0.05)) });
    if (tip && says < 1) {
      p.glow(...tip, 44, MODEL, 0.9);
      p.dot(...tip, 8, { fill: "#fff" });
    }
    const key = smooth(seg(says, 0.1, 0.3));
    p.line(
      [
        [1130, 179],
        [1180, 179],
      ],
      { stroke: MODEL, width: 6, a: key },
    );
    p.text("the model", 1196, 190, { size: 32, weight: 600, a: key });
    const now = smooth(seg(lift, 0.4, 0.9));
    p.line(
      [
        [1400, 179],
        [1450, 179],
      ],
      { stroke: ink, width: 6, a: now },
    );
    p.text("what really happened", 1466, 190, { size: 32, weight: 600, a: now });
    // How far it was, year by year.
    data.s3a.years
      .filter(y => y.anio > 2020)
      .forEach((y, n) => {
        const e = outBack(seg(t, errors + n * 0.32, errors + n * 0.32 + 0.45));
        if (e > 0)
          p.group({ a: clamp(e), s: lerp(0.8, 1, e), ox: chart.px(y.anio + 0.5), oy: 930 }, () => {
            p.box(chart.px(y.anio + 0.5) - 72, 890, 144, 58, { r: 29, fill: "#12161b", stroke: MODEL, width: 2 });
            p.text(`−${Math.round(Math.abs(y.error_caida) * 100)} %`, chart.px(y.anio + 0.5), 930, { size: 32, weight: 660, align: "center" });
          });
      });
    p.text("over the whole year", chart.px(2021) - 24, 929, { size: 28, fill: soft, align: "right", a: smooth(seg(t, errors, errors + 0.5)) });
  }

  // ---------- Twelve satellites, 69 years
  const names = [...new Set(data.test.map(d => d[0]))],
    strip = new Chart(p, { x: 430, y: 160, w: 700, h: 682, xs: [-0.5, 0.5], ys: [0, 1] }),
    rows = data.test.map(([name, year, m, q], k) => ({ row: names.indexOf(name), off: q / m - 1, k, year }));
  function twelve(t) {
    const come = smooth(seg(t, H4 + 0.1, H4 + 0.7)),
      show = seg(t, said("h4", "twelve") - 0.3, said("h4", "years") + 0.4),
      typical = inOut(seg(t, said("h4", "typical") - 0.2, said("h4", "twelve", 1) + 0.3)),
      guess = smooth(seg(t, said("h4", "simplest") - 0.4, said("h4", "simplest") + 0.1)),
      repeat = smooth(seg(t, said("h4", "repeat") - 0.5, said("h4", "repeat") + 0.1)),
      last = inOut(seg(t, said("h4", "typically") - 0.1, said("h4", "twenty-seven") + 0.3));
    const gap = strip.h / names.length;
    for (const v of [-0.5, -0.25, 0, 0.25, 0.5]) {
      p.line(
        [
          [strip.px(v), strip.y],
          [strip.px(v), strip.y + strip.h],
        ],
        { stroke: v ? line : "#8794a3", width: v ? 1.5 : 2.5, a: come, cap: "butt" },
      );
      p.text(v ? `${v > 0 ? "+" : "−"}${Math.abs(v * 100)} %` : "exact", strip.px(v), strip.y + strip.h + 40, {
        size: 24,
        fill: v ? soft : ink,
        weight: v ? 500 : 640,
        align: "center",
        a: come,
      });
    }
    names.forEach((name, n) =>
      p.text(name, strip.x - 28, strip.y + (n + 0.5) * gap, {
        size: 26,
        weight: name === "Sentinel-3A" ? 660 : 500,
        fill: name === "Sentinel-3A" ? ink : soft,
        align: "right",
        base: "middle",
        a: come,
      }),
    );
    p.box(strip.px(-0.12), strip.y, strip.px(0.12) - strip.px(-0.12), strip.h, { r: 0, fill: alpha(MODEL, 0.13), a: typical });
    rows.forEach(({ row, off, k }) => {
      const e = outBack(clamp((show * 75 - k) / 6));
      if (e > 0)
        p.dot(strip.px(clamp(off, -0.49, 0.49)), strip.y + (row + 0.5) * gap + (hash(k) - 0.5) * 12, 9 * e, {
          fill: MODEL,
          stroke: back,
          width: 2,
          a: 0.95,
        });
    });
    p.text("Prediction, compared with what happened", strip.x + strip.w / 2, strip.y + strip.h + 88, {
      size: 27,
      fill: soft,
      align: "center",
      a: come,
    });
    const x = 1270,
      k = 17;
    p.rich(
      [
        ["69", { size: 92, weight: 700 }],
        ["  hidden years", { fill: soft }],
      ],
      x,
      270,
      { size: 38, a: smooth(seg(show, 0.3, 0.8)) },
    );
    p.text("Typical error", x, 400, { size: 36, weight: 620, a: Math.min(1, typical * 3) });
    const bar = (y, v, colour, e) => {
      if (e <= 0) return;
      p.box(x, y, Math.max(8, v * k * e), 76, { r: 8, fill: colour });
      p.text(`${Math.round(v * e)} %`, x + v * k * e + 20, y + 56, { size: 56, weight: 690 });
    };
    p.text("our model", x, 456, { size: 30, fill: soft, a: Math.min(1, typical * 3) });
    bar(476, 12, MODEL, typical);
    p.text("compared with the simplest guess:", x, 626, { size: 30, fill: soft, a: guess });
    p.text("“the same as the year before”", x, 670, { size: 34, weight: 600, a: repeat });
    bar(692, 27, "#8794a3", last);
  }
  return cut([
    [0, curtain],
    [H4, twelve],
  ]);
}
