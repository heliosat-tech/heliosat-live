// 2. It starts in the Sun: its light, the air that swells, real pictures of eleven years, and the number that sums it up.
import {
  W,
  H,
  ink,
  soft,
  faint,
  line,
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
import { disc, craftIcon, cutter } from "../parts.js";

export async function make({ p, ctx, cue, ends, said, data, picture, chapter }) {
  // One real picture a month, and the F10.7 of the same months.
  const missing = new Set(["2024-12", "2025-10", "2025-11"]),
    months = [];
  for (let y = 2016; y <= 2026; y++)
    for (let m = 1; m <= 12; m++) {
      const name = `${y}-${String(m).padStart(2, "0")}`;
      if (name <= "2026-11" && !missing.has(name)) months.push({ name, at: y + (m - 0.5) / 12 });
    }
  const curve = data.f107.filter(([y]) => y >= 2016 && y < 2026.95),
    flux = at => {
      const k = curve.findIndex(([y]) => y >= at);
      return k <= 0
        ? curve[k < 0 ? curve.length - 1 : 0][1]
        : lerp(curve[k - 1][1], curve[k][1], (at - curve[k - 1][0]) / (curve[k][0] - curve[k - 1][0]));
    };
  /** The Sun of a date, blending one month into the next. */
  async function sunAt(at, x, y, r, a = 1) {
    let k = months.findLastIndex(m => m.at <= at);
    k = Math.max(0, k);
    const next = Math.min(months.length - 1, k + 1),
      f = next === k ? 0 : smooth(clamp((at - months[k].at) / (months[next].at - months[k].at)));
    disc(p, await picture(`/sun/cycle/${months[k].name}.jpg`), x, y, r, {
      a,
      next: f > 0 ? await picture(`/sun/cycle/${months[next].name}.jpg`) : null,
      blend: f,
    });
  }

  // ---------- The light, and the air that swells
  const S2 = cue("s2") - 0.4,
    S3 = cue("s3") - 0.4,
    S4 = cue("s4") - 0.45,
    dots = Array.from({ length: 2300 }, (_, k) => ({ x: hash(k + 0.13), u: hash(k + 0.31), a: hash(k + 0.57) * 6.283, v: 0.5 + hash(k + 0.71), k }));
  const ground = x => 985 + 0.00006 * (x - 1330) ** 2 * 1.6,
    tall = km => km * 0.86;
  async function swelling(t) {
    const heat = smooth(seg(t, said("s1", "heats"), said("s1", "expands") + 2.2)),
      on = smooth(seg(t, said("s1", "extreme") - 0.6, said("s1", "ultraviolet"))),
      come = out(seg(t, chapter.start, chapter.start + 1.6));
    await sunAt(2024.2 + t * 0.01, lerp(180, 250, come), 560, 372, come);
    // Rays of ultraviolet light on their way to the air.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let n = 0; n < 13; n++) {
      const y0 = 150 + n * 55,
        end = 1010 + 60 * Math.sin(n * 1.7),
        pts = [],
        head = (t * 620 + n * 173) % 900;
      for (let s = 0; s < 150; s += 5) {
        const x = 640 + head - s;
        if (x > 620 && x < end) pts.push([x, y0 + 9 * Math.sin(x * 0.085 + n)]);
      }
      p.line(pts, { stroke: "#d3a6ff", width: 3.2, a: on * 0.75 * clamp((end - 640 - head) / 120 + 0.6) });
    }
    ctx.restore();
    p.text("Extreme ultraviolet light", 818, 108, { size: 28, fill: "#dcc1ff", align: "center", a: on });
    // The air, in a slice of the atmosphere.
    ctx.save();
    ctx.beginPath();
    ctx.rect(1000, 60, 700, 930);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 985, 0, 985 - tall(lerp(330, 760, heat)));
    g.addColorStop(0, "rgba(111,180,245,.55)");
    g.addColorStop(0.3, "rgba(111,180,245,.15)");
    g.addColorStop(1, "rgba(111,180,245,0)");
    ctx.fillStyle = g;
    for (let x = 1000; x < 1700; x += 7) {
      ctx.globalAlpha = come * smooth(clamp((x - 1000) / 90)) * smooth(clamp((1700 - x) / 90));
      ctx.fillRect(x, 60, 7, 940);
    }
    ctx.restore();
    const cold = 62,
      warm = 150;
    ctx.save();
    for (const d of dots) {
      const own = clamp(heat * 1.5 - (1 - Math.min(1, -Math.log(d.u) / 5)) * 0.5),
        km = -Math.log(d.u) * lerp(cold, warm, own) * 1.25,
        x = 1010 + d.x * 680 + 9 * Math.sin(t * d.v * lerp(1, 2.6, own) + d.a),
        y = ground(x) - tall(km) + 7 * Math.cos(t * d.v * lerp(1.1, 2.9, own) + d.a * 2);
      if (y < 70) continue;
      ctx.globalAlpha = come * clamp(0.32 + km / 700, 0, 0.95) * clamp((1700 - x) / 60) * clamp((x - 1000) / 60);
      ctx.fillStyle = mixColour("#8fc4f7", "#ffc58a", own * clamp(km / 420));
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, 7);
      ctx.fill();
    }
    ctx.restore();
    // The ground, the heights and the satellite.
    ctx.save();
    ctx.globalAlpha = come;
    ctx.beginPath();
    ctx.moveTo(960, H);
    for (let x = 960; x <= 1740; x += 10) ctx.lineTo(x, ground(x));
    ctx.lineTo(1740, H);
    ctx.closePath();
    const e = ctx.createLinearGradient(0, 985, 0, 1080);
    e.addColorStop(0, "#3d6f9e");
    e.addColorStop(1, "#10202f");
    ctx.fillStyle = e;
    ctx.fill();
    ctx.restore();
    for (const km of [200, 400, 600, 800, 1000]) {
      p.line(
        [
          [1712, 985 - tall(km)],
          [1728, 985 - tall(km)],
        ],
        { stroke: faint, width: 2, a: come },
      );
      p.text(`${number(km)} km`, 1742, 985 - tall(km), {
        size: 24,
        weight: km === 800 ? 650 : 500,
        fill: km === 800 ? ink : faint,
        base: "middle",
        a: come,
      });
    }
    const sy = 985 - tall(800),
      pass = said("s1", "rises"),
      glow = smooth(seg(t, pass - 0.3, pass + 0.6));
    p.line(
      [
        [1010, sy],
        [1700, sy],
      ],
      { stroke: SAT, width: 2, dash: [2, 9], a: come * 0.6 },
    );
    const sx = 1080 + (((t - chapter.start) * 46) % 560);
    if (glow > 0) p.glow(sx, sy, 130, SUN, 0.35 * glow);
    craftIcon(p, sx, sy, 1.05, { a: come });
    const rise = pulse(t, pass - 1.6, S2 + 0.3, 0.6);
    for (const x of [1130, 1350, 1570])
      p.arrow(x, 985 - tall(330), x, 985 - tall(330 + 330 * heat), { stroke: "#ffd3a1", width: 5, head: 22, a: rise });
    p.text("Not to scale", 1352, 1050, { size: 22, fill: "#a7bfd6", align: "center", a: come });
  }

  // ---------- Eleven years of real pictures
  async function years(t) {
    const from = said("s2", "these") - 0.5,
      at = lerp(2016.05, 2026.85, smooth(seg(t, from - 2.6, ends("s2") + 0.35)) * 0.35 + 0.65 * seg(t, from - 2.6, ends("s2") + 0.35)),
      x = 1040,
      y = 505,
      r = 372,
      come = smooth(seg(t, S2, S2 + 0.7));
    await sunAt(at, x, y, r, come);
    // A ring around it with the years, that fills as they pass.
    const turn = v => -Math.PI / 2 + ((v - 2016) / 11) * Math.PI * 2;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = 5;
    ctx.globalAlpha = come;
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.arc(x, y, 432, 0, 7);
    ctx.stroke();
    ctx.strokeStyle = SUN;
    ctx.beginPath();
    ctx.arc(x, y, 432, turn(2016), turn(at));
    ctx.stroke();
    ctx.restore();
    for (let v = 2016; v < 2027; v++) {
      const c = Math.cos(turn(v)),
        s = Math.sin(turn(v)),
        done = at >= v;
      p.line(
        [
          [x + c * 424, y + s * 424],
          [x + c * 440, y + s * 440],
        ],
        { stroke: done ? SUN : faint, width: 3, a: come },
      );
      p.text(v, x + c * 484, y + s * 474, { size: 24, weight: done ? 600 : 500, fill: done ? ink : faint, align: "center", base: "middle", a: come });
    }
    const head = turn(at);
    p.glow(x + Math.cos(head) * 432, y + Math.sin(head) * 432, 34, SUN, come);
    p.dot(x + Math.cos(head) * 432, y + Math.sin(head) * 432, 8, { fill: "#fff", a: come });
    const quiet = pulse(at, 2018.3, 2021, 0.5),
      busy = smooth(seg(at, 2022.6, 2023.4));
    p.text("Quiet", 1590, 440, { size: 54, weight: 640, a: quiet });
    p.text("few bright regions", 1592, 486, { size: 28, fill: soft, a: quiet });
    p.text("Active", 1590, 440, { size: 54, weight: 640, a: busy });
    p.text("bright regions all over", 1592, 486, { size: 28, fill: soft, a: busy });
    p.text("About 11 years", 142, 440, { size: 54, weight: 640, a: smooth(seg(t, said("s2", "eleven") - 0.3, said("s2", "eleven") + 0.4)) });
    p.text("from one quiet Sun to the next", 144, 486, { size: 28, fill: soft, a: smooth(seg(t, said("s2", "eleven"), said("s2", "eleven") + 0.7)) });
    p.text("Real pictures: NASA/SDO, one a month", 144, 918, { size: 24, fill: faint, a: smooth(seg(t, from, from + 0.6)) });
  }

  // ---------- F10.7
  const chart = new Chart(p, { x: 1010, y: 520, w: 760, h: 360, xs: [2016, 2027], ys: [50, 260] });
  async function radio(t) {
    const quiet = said("s3", "around") - 0.3,
      busy = said("s3", "goes") - 0.2,
      move = inOut(seg(t, busy, busy + 1.6)),
      come = smooth(seg(t, S3, S3 + 0.7)),
      at = t < quiet ? lerp(2026.4, 2019.6, inOut(seg(t, S3 + 0.4, quiet))) : lerp(2019.6, 2024.63, move);
    await sunAt(at, 440, 480, lerp(372, 312, come));
    const wave = smooth(seg(t, said("s3", "strength") - 0.3, said("s3", "strength") + 0.3)),
      top = 330,
      tag = out(seg(t, said("s3", "f") - 0.15, said("s3", "f") + 0.6));
    p.text("F10.7", 1010, 190, { size: 110, weight: 700, a: tag });
    p.text("solar radio signal", 1360, 186, {
      size: 34,
      fill: soft,
      a: tag * smooth(seg(t, said("s3", "strength") - 0.2, said("s3", "strength") + 0.5)),
    });
    // A radio wave that arrives from the Sun, with its length measured from crest to crest.
    const long = 214,
      pts = [];
    for (let x = 800; x <= 1770; x += 6) pts.push([x, top + 44 * Math.sin(((x - t * 190) / long) * 2 * Math.PI)]);
    ctx.save();
    const g = ctx.createLinearGradient(800, 0, 1770, 0);
    g.addColorStop(0, "rgba(255,178,100,0)");
    g.addColorStop(0.2, SUN);
    g.addColorStop(1, SUN);
    p.line(pts, { stroke: g, width: 5, a: wave, part: out(seg(t, said("s3", "strength") - 0.3, said("s3", "signal") + 0.6)) });
    ctx.restore();
    const crest = 800 + ((((0.25 * long + t * 190 - 800) % long) + long) % long) + long * 2,
      ruler = smooth(seg(t, said("s3", "wavelength") - 0.2, said("s3", "wavelength") + 0.3)),
      ry = top - 72;
    p.group({ a: ruler * wave }, () => {
      for (const [from, to] of [
        [crest, crest + long / 2 - 72],
        [crest + long / 2 + 72, crest + long],
      ])
        p.line(
          [
            [from, ry],
            [to, ry],
          ],
          { stroke: ink, width: 3 },
        );
      for (const x of [crest, crest + long])
        p.line(
          [
            [x, ry - 12],
            [x, ry + 24],
          ],
          { stroke: ink, width: 3 },
        );
      p.text("10.7 cm", crest + long / 2, ry + 9, { size: 30, weight: 640, align: "center" });
    });
    // The curve of the same years, with the two levels to remember.
    const show = smooth(seg(t, quiet - 0.5, quiet + 0.4)),
      drawn = inOut(seg(t, quiet - 0.5, quiet + 1.3));
    if (show <= 0) return;
    p.text("F10.7, in solar flux units (sfu)", chart.x - 52, chart.y - 26, { size: 26, fill: soft, a: show });
    chart.gridY([100, 150, 200, 250], String, { a: show });
    chart.ticksX([2016, 2018, 2020, 2022, 2024, 2026], String, { a: show });
    chart.area(curve, SUN, { a: 0.18 * show, part: drawn });
    p.line(chart.at(curve), { stroke: SUN, width: 4, a: show, part: drawn });
    const low = smooth(seg(t, quiet + 0.2, quiet + 0.7)),
      high = smooth(seg(t, busy + 0.5, busy + 1.3)),
      x = chart.px(at),
      y = chart.py(flux(at));
    p.line(
      [
        [chart.x, chart.py(70)],
        [chart.x + chart.w, chart.py(70)],
      ],
      { stroke: ink, width: 2, dash: [4, 9], a: low * 0.7 },
    );
    p.text("70", chart.x + chart.w + 14, chart.py(70), { size: 34, weight: 680, base: "middle", a: low });
    p.line(
      [
        [chart.x, chart.py(200)],
        [chart.x + chart.w, chart.py(200)],
      ],
      { stroke: ink, width: 2, dash: [4, 9], a: high * 0.7 },
    );
    p.text("200", chart.x + chart.w + 14, chart.py(200), { size: 34, weight: 680, base: "middle", a: high });
    p.glow(x, y, 60, SUN, show * 0.9);
    p.dot(x, y, 10, { fill: "#fff", a: show });
    const word = move < 0.5 ? "Quiet Sun" : "Very active Sun";
    p.text(word, 440, 912, { size: 38, weight: 640, align: "center", a: show * Math.abs(move * 2 - 1) });
    p.text(Math.floor(at), 440, 954, { size: 28, fill: soft, align: "center", a: show });
  }

  // ---------- Eleven times more air
  const inside = Array.from({ length: 171 }, (_, k) => [hash(k + 0.17) * 2 - 1, hash(k + 0.41) * 2 - 1, hash(k + 0.77) * 2 - 1]);
  function box(x, y, size, count, t, a, colour) {
    const turn = 0.55 + 0.12 * Math.sin(t * 0.25),
      tilt = 0.36,
      project = ([u, v, w]) => {
        const X = u * Math.cos(turn) + w * Math.sin(turn),
          Z = -u * Math.sin(turn) + w * Math.cos(turn),
          Y = v * Math.cos(tilt) - Z * Math.sin(tilt),
          D = v * Math.sin(tilt) + Z * Math.cos(tilt),
          f = 5.2 / (5.2 - D);
        return [x + X * size * f, y - Y * size * f, D];
      };
    const corner = [
        [-1, -1, -1],
        [1, -1, -1],
        [1, 1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
        [1, -1, 1],
        [1, 1, 1],
        [-1, 1, 1],
      ].map(project),
      edges = [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ];
    p.shape(
      [4, 5, 6, 7].map(k => corner[k]),
      { fill: alpha(colour, 0.05), a },
    );
    for (const [i, j] of edges)
      p.line([corner[i], corner[j]], { stroke: "#8794a3", width: 2.5, a: a * (corner[i][2] + corner[j][2] > 0 ? 0.9 : 0.35) });
    inside
      .slice(0, Math.ceil(count))
      .map((q, k) => [...project(q.map((v, n) => 0.93 * Math.sin(Math.asin(v) + 0.22 * Math.sin(t * (0.7 + hash(k + n * 0.3)) + k * 2.1 + n)))), k])
      .sort((m, n) => m[2] - n[2])
      .forEach(([X, Y, D, k]) => {
        const pop = clamp(count - k),
          s = (5.4 + D * 1.7) * outBack(clamp(pop * 1.5));
        p.dot(X, Y, Math.max(0, s), { fill: mixColour("#4d7ea8", colour, (D + 1.4) / 2.6), a });
      });
  }
  function eleven(t) {
    const come = smooth(seg(t, S4, S4 + 0.7)),
      k = inOut(seg(t, said("s4", "hundred") - 0.1, said("s4", "times") + 0.35)),
      flux2 = lerp(70, 190, k),
      times = Math.exp(k * Math.log(11.36)),
      y = 520;
    box(560, y, 178, 15, t, come, AIR);
    box(1360, y, 178, 15 * times, t + 3, come * smooth(seg(t, S4 + 0.3, S4 + 1)), mixColour(AIR, "#ffc58a", smooth(clamp(k * 1.6))));
    p.text("Quiet Sun", 560, 208, { size: 40, weight: 640, align: "center", a: come });
    p.rich(
      [
        ["F10.7  ", { fill: soft }],
        ["70", { weight: 700, fill: SUN }],
      ],
      560,
      254,
      { size: 32, align: "center", a: come },
    );
    const right = come * smooth(seg(t, S4 + 0.3, S4 + 1));
    p.text(k > 0.5 ? "Active Sun" : "Quiet Sun", 1360, 208, {
      size: 40,
      weight: 640,
      align: "center",
      a: right * Math.max(0.0, Math.abs(k * 2 - 1)),
    });
    p.rich(
      [
        ["F10.7  ", { fill: soft }],
        [String(Math.round(flux2)), { weight: 700, fill: SUN }],
      ],
      1360,
      254,
      { size: 32, align: "center", a: right },
    );
    p.group({ a: right, s: 1 + 0.1 * pulse(t, said("s4", "eleven") - 0.1, said("s4", "eleven") + 0.9, 0.2, 0.7), ox: W / 2, oy: y }, () =>
      p.text(`× ${times < 9.95 ? times.toFixed(1) : Math.round(times)}`, W / 2, y + 40, { size: 118, weight: 720, align: "center" }),
    );
    p.text("The same box of air, at 800 km", W / 2, 890, { size: 34, fill: soft, align: "center", a: come });
  }

  return cutter(ctx)([
    [0, swelling],
    [S2, years],
    [S3, radio],
    [S4, eleven],
  ]);
}
