// 8. The price of staying up: 72 years of real Sun, what each altitude costs, and how much depends on when you launch.
import { W, ink, soft, line, SUN, SAT, MODEL, clamp, lerp, seg, smooth, inOut, out, outBack, pulse, number, Chart } from "../engine.js";
import { cutter, craftIcon, disc } from "../parts.js";

export async function make({ p, ctx, cue, ends, said, data, picture }) {
  const cut = cutter(ctx),
    C2 = cue("c2") - 0.4,
    C3 = cue("c3") - 0.4,
    C4 = cue("c4") - 0.4,
    sun = data.f107.filter(d => d[0] < 2026),
    cost = data.cost;

  // ---------- 72 years in one flight
  const long = new Chart(p, { x: 150, y: 420, w: 1620, h: 420, xs: [1954, 2026], ys: [55, 290] });
  function flying(t) {
    const come = smooth(seg(t, said("c1", "we") - 0.1, said("c1", "we") + 0.6)),
      go = inOut(seg(t, said("c1", "fly") - 0.5, ends("c1") + 0.2)),
      at = lerp(1954, 2026, go),
      pts = long.at(sun),
      k = Math.min(sun.length - 1, Math.round(go * (sun.length - 1)));
    p.words("So what does it cost to stay up?", W / 2, 540, 1700, {
      size: 96,
      weight: 680,
      align: "center",
      a: 1 - smooth(seg(t, said("c1", "we") - 0.4, said("c1", "we"))),
      t: seg(t, cue("c1") - 0.45, cue("c1") + 1.6),
    });
    long.gridY([100, 200], String, { a: come });
    long.area(sun, SUN, { a: 0.1 * come });
    p.line(pts, { stroke: "#5f5140", width: 3, a: come });
    if (go > 0) {
      p.clip(long.x, 300, long.px(at) - long.x, 600, () => long.area(sun, SUN, { a: 0.4 }));
      p.line(pts, { stroke: SUN, width: 5, part: go });
    }
    for (let y = 1960; y <= 2020; y += 10) p.text(y, long.px(y), long.y + long.h + 46, { size: 28, fill: soft, align: "center", a: come });
    p.text("The real Sun of every day", 150, 200, { size: 54, weight: 660, a: come });
    p.text("activity of the Sun: F10.7, in solar flux units (sfu)", 152, 248, { size: 30, fill: soft, a: come });
    const year = Math.min(2025, Math.floor(at));
    p.text(year, 1770, 236, { size: 120, weight: 700, align: "right", a: come * smooth(seg(t, said("c1", "fly") - 0.7, said("c1", "fly") - 0.2)) });
    const x = long.px(at),
      y = 356 + 7 * Math.sin(t * 2.2);
    p.glow(x, y, 90, SAT, 0.35 * come);
    craftIcon(p, x, y, 1.35, { a: come });
    p.text("a satellite like Sentinel-3A", x + 96, y + 12, {
      size: 36,
      weight: 600,
      a: pulse(t, said("c1", "satellite") - 0.3, said("c1", "fly") - 0.1, 0.4),
    });
    p.line(
      [
        [x, y + 42],
        [x, pts[k][1] - 12],
      ],
      { stroke: ink, width: 2, dash: [2, 9], a: come * 0.6 * smooth(go * 8) },
    );
  }

  // ---------- Altitude first
  const levels = [800, 700, 600, 500, 400];
  function altitudes(t) {
    const come = smooth(seg(t, C2 + 0.1, C2 + 0.8)),
      eight = inOut(seg(t, said("c2", "eight") - 0.2, said("c2", "quarter") + 0.4)),
      four = inOut(seg(t, said("c2", "four") - 0.1, said("c2", "forty") + 0.4)),
      rest = seg(t, said("c2", "takes", 1) - 0.4, said("c2", "forty") + 0.4),
      times = smooth(seg(t, said("c2", "about") - 0.1, said("c2", "eighty") + 0.2)),
      k = 1120 / 46;
    // The Earth at the bottom, and a line for each altitude.
    ctx.save();
    ctx.globalAlpha = come;
    const g = ctx.createRadialGradient(430, 5180, 4150, 430, 5180, 4330);
    g.addColorStop(0, "#1d4b74");
    g.addColorStop(0.28, "#2f79b5");
    g.addColorStop(0.36, "rgba(111,180,245,.35)");
    g.addColorStop(1, "rgba(111,180,245,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 800, W, 280);
    ctx.restore();
    p.text("Speed to give back each year, to stay at the same height", 150, 180, { size: 42, weight: 640, a: come });
    levels.forEach((km, n) => {
      const y = 280 + n * 128,
        mean = cost.at[km].mean,
        e = km === 800 ? eight : km === 400 ? four : inOut(clamp(rest * 1.6 - (3 - n) * 0.2)),
        own = km === 800 ? smooth(seg(eight, 0, 0.2)) : km === 400 ? smooth(seg(four, 0, 0.2)) : 0.55 * smooth(seg(e, 0, 0.3));
      p.text(`${km} km`, 300, y + 12, {
        size: 40,
        weight: km === 800 || km === 400 ? 660 : 500,
        fill: km === 800 || km === 400 ? ink : soft,
        align: "right",
        a: come,
      });
      craftIcon(p, 396, y, 0.9, { a: come * (km === 800 || km === 400 ? 1 : 0.45) });
      const w = Math.max(5, mean * k * e);
      if (own > 0) {
        p.box(490, y - 34, w, 68, { r: Math.min(9, w / 2), fill: SUN, a: own });
        p.rich(
          [
            [number(mean, mean < 1 ? 2 : mean < 10 ? 1 : 0), { weight: 690, size: km === 800 || km === 400 ? 54 : 38 }],
            [" m/s", { fill: soft, size: 28 }],
          ],
          Math.min(490 + w + 20, 1625),
          y + 16,
          { size: 40, a: own },
        );
      }
    });
    p.group({ a: times, s: lerp(1.2, 1, out(times)), ox: 1420, oy: 480 }, () => {
      p.text("× 180", 1420, 500, { size: 150, weight: 710, align: "center" });
      p.text("from 800 to 400 km", 1420, 552, { size: 32, fill: soft, align: "center" });
    });
  }

  // ---------- And then when you launch
  const runs = cost.at[400].missions,
    starts = cost.years.slice(0, runs.length),
    least = runs.indexOf(Math.min(...runs)),
    most = runs.indexOf(Math.max(...runs)),
    bars = new Chart(p, { x: 200, y: 250, w: 1020, h: 560, xs: [1953.5, 2019.5], ys: [0, 680] });
  function launches(t) {
    const come = smooth(seg(t, C3 + 0.1, C3 + 0.7)),
      grow = seg(t, said("c3", "seven") - 0.4, said("c3", "between") + 0.2),
      lo = smooth(seg(t, said("c3", "between") - 0.1, said("c3", "five") + 0.1)),
      hi = smooth(seg(t, said("c3", "six") - 0.2, said("c3", "thirty-one") + 0.3)),
      mass = smooth(seg(t, said("c3", "worst") - 0.3, said("c3", "worst") + 0.3)),
      fill = inOut(seg(t, said("c3", "worst") + 0.1, said("c3", "quarter") + 0.6)),
      dim = Math.max(lo, hi),
      w = bars.w / runs.length;
    p.text("Seven years at 400 km", 200, 180, { size: 48, weight: 660, a: come });
    p.text("metres per second, by year of launch", 200 + p.width("Seven years at 400 km", 48, 660) + 24, 180, { size: 28, fill: soft, a: come });
    bars.gridY([0, 200, 400, 600], String, { a: come });
    for (const y of [1960, 1970, 1980, 1990, 2000, 2010])
      p.text(y, bars.px(y), bars.y + bars.h + 42, { size: 26, fill: soft, align: "center", a: come });
    runs.forEach((v, n) => {
      const e = outBack(clamp(grow * 1.5 - (n / runs.length) * 0.5)),
        key = n === least ? lo : n === most ? hi : 0;
      if (e <= 0) return;
      const h = (bars.y + bars.h - bars.py(v)) * Math.max(0, e);
      p.box(bars.x + n * w + 2, bars.y + bars.h - h, w - 4, h, { r: 3, fill: SUN, a: come * (key > 0 ? 1 : lerp(0.85, 0.34, dim)) });
    });
    const tag = (n, a, x, y, align) => {
        p.rich(
          [
            [number(Math.round(runs[n])), { weight: 700, size: 62 }],
            [" m/s", { size: 28, fill: soft }],
          ],
          x,
          y,
          { size: 60, align, a },
        );
        p.text(`launched in ${starts[n]}`, x, y + 38, { size: 26, fill: soft, align, a });
      },
      mid = n => bars.x + (n + 0.5) * w;
    tag(most, hi, mid(most) + 62, 266, "left");
    tag(least, lo, mid(least) + 30, bars.py(505), "center");
    p.line(
      [
        [mid(least), bars.py(430)],
        [mid(least), bars.py(runs[least]) - 10],
      ],
      { stroke: ink, width: 2.5, dash: [3, 9], a: lo * 0.8 },
    );
    // The satellite as a tank: how much of its mass is propellant.
    p.group({ a: mass }, () => {
      const x = 1400,
        y = 330,
        W2 = 330,
        H2 = 400;
      p.text("In the worst case", x + W2 / 2, 250, { size: 36, weight: 620, align: "center" });
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, W2, H2, 34);
      ctx.clip();
      ctx.fillStyle = "#161c23";
      ctx.fillRect(x, y, W2, H2);
      const h = H2 * 0.254 * fill,
        top = y + H2 - h;
      ctx.fillStyle = SUN;
      ctx.beginPath();
      ctx.moveTo(x, y + H2);
      for (let q = 0; q <= W2; q += 6) ctx.lineTo(x + q, top + 5 * Math.sin(q * 0.035 + t * 3) * Math.min(1, fill * 4));
      ctx.lineTo(x + W2, y + H2);
      ctx.fill();
      ctx.restore();
      p.box(x, y, W2, H2, { r: 34, stroke: "#8794a3", width: 5 });
      p.box(x - 92, y + 90, 78, 200, { r: 6, fill: "#2f4a78" });
      p.box(x + W2 + 14, y + 90, 78, 200, { r: 6, fill: "#2f4a78" });
      p.text(`${Math.round(317 * fill)} kg`, x + W2 / 2, y + 210, { size: 72, weight: 700, align: "center" });
      p.text("of propellant", x + W2 / 2, y + 252, { size: 30, fill: soft, align: "center" });
      p.text("out of 1,250 kg", x + W2 / 2, y + H2 + 54, { size: 32, fill: soft, align: "center" });
    });
  }

  // ---------- The Sun matters more than the error
  async function range(t) {
    const a = inOut(seg(t, said("c4", "range") - 0.3, said("c4", "wider") + 0.4)),
      b = inOut(seg(t, said("c4", "error") - 0.4, said("c4", "model") + 0.3)),
      x = v => 250 + (v / 700) * 1420,
      mid = 284,
      y1 = 400,
      y2 = 600,
      come = smooth(seg(t, C4 + 0.1, C4 + 0.7));
    for (const v of [0, 200, 400, 600]) {
      p.line(
        [
          [x(v), 330],
          [x(v), 690],
        ],
        { stroke: line, width: 1.5, a: come, cap: "butt" },
      );
      p.text(v, x(v), 730, { size: 26, fill: soft, align: "center", a: come });
    }
    p.text("m/s in seven years, at 400 km", x(350), 776, { size: 28, fill: soft, align: "center", a: come });
    const bar = (y, lo, hi, e, colour, name) => {
      if (e <= 0) return;
      const l = lerp(mid, lo, e),
        h = lerp(mid, hi, e);
      p.box(x(l), y, x(h) - x(l), 74, { r: 37, fill: colour, a: Math.min(1, e * 4) });
      p.text(name, x(0), y - 50, { size: 38, weight: 640, a: Math.min(1, e * 4) });
    };
    bar(y1, 105, 631, a, SUN, "Which Sun it meets");
    const suns = smooth(seg(a, 0.75, 1));
    disc(p, await picture("/sun/cycle/2019-09.jpg"), x(105) - 12, y1 + 37, 62, { a: suns });
    disc(p, await picture("/sun/cycle/2024-08.jpg"), x(631) + 12, y1 + 37, 62, { a: suns });
    bar(y2, mid * 0.85, mid * 1.15, b, MODEL, "The error of the model");
    p.words("Nobody can know in advance which Sun a mission will meet", W / 2, 900, 1500, {
      size: 44,
      weight: 620,
      fill: "#ffd3a1",
      align: "center",
      t: seg(t, said("c4", "nobody") - 0.2, said("c4", "nobody") + 1.8),
    });
  }
  return cut([
    [0, flying],
    [C2, altitudes],
    [C3, launches],
    [C4, range],
  ]);
}
