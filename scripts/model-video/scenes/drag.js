// 3. From air to propellant: what the fall depends on, the ballistic coefficient, the equation and the price of a metre.
import { W, H, ink, soft, faint, SUN, AIR, SAT, RED, clamp, lerp, seg, smooth, inOut, out, pulse, hash, alpha, number } from "../engine.js";
import { THREE, view, satellite, mirrorBall, lights, reflections, onScreen } from "../space.js";
import { cutter } from "../parts.js";
import { flight } from "../flight.js";

export async function make({ p, ctx, cue, ends, said, chapter }) {
  const { shot, stream, craft, fire, draw, lens } = await flight({ p, ctx }),
    cut = cutter(ctx);
  const D2 = cue("d2") - 0.4,
    D3 = cue("d3") - 0.4,
    D4 = cue("d4") - 0.45;

  // ---------- Three things
  const FRONT = [
    [1.78, 0.9, 0.78],
    [1.78, 0.9, -0.78],
    [1.78, -0.9, -0.78],
    [1.78, -0.9, 0.78],
  ];
  function three(t) {
    const k = seg(t, chapter.start, D2 + 0.5),
      dense = smooth(seg(t, said("d1", "dense") - 0.7, said("d1", "dense") + 0.3)),
      fast = smooth(seg(t, said("d1", "fast") - 0.4, said("d1", "fast") + 0.4)),
      easy = smooth(seg(t, said("d1", "easily") - 0.3, said("d1", "easily") + 0.5));
    shot({
      lat: 36,
      lon: -8 + t * 0.1,
      heading: 70,
      at: [lerp(9.5, 11.5, k), 2.1, lerp(12.8, 11.2, k)],
      to: [0.4, -1.5, 0],
      fov: 40,
      sun: [0.75, 0.62, 0.5],
      power: 1,
      ground: 0.7,
    });
    craft.userData.wing.rotation.z = -0.5;
    draw.world();
    const flow = { speed: 24, trail: lerp(0.03, 0.085, fast), a: 1, share: lerp(0.22, 1, dense) };
    stream(t, { front: false, ...flow });
    draw.near();
    if (easy > 0) {
      const c = FRONT.map(v => onScreen(new THREE.Vector3(...v), lens)).map(v => [v.x, v.y]);
      p.shape(c, { fill: alpha(SAT, 0.55), stroke: "#e6d4ff", width: 3, a: easy * (0.75 + 0.25 * Math.sin(t * 5)) });
    }
    stream(t, { front: true, ...flow });
    const g = ctx.createLinearGradient(0, 640, 0, H);
    g.addColorStop(0, "rgba(9,11,14,0)");
    g.addColorStop(0.45, "rgba(9,11,14,.5)");
    g.addColorStop(1, "rgba(9,11,14,.62)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 640, W, H - 640);
    [
      ["ρ", "Density of the air", AIR, dense],
      ["v", "Speed of the satellite", ink, fast],
      ["B", "How easily it is slowed down", SAT, easy],
    ].forEach(([sign, name, colour, on], n) => {
      const x = 330 + n * 630;
      p.group({ a: on, y: (1 - on) * 26 }, () => {
        if (n < 2 || t < D2) p.text(sign, x, 880, { size: 118, weight: 640, fill: colour, align: "center" });
        p.text(name, x, 942, { size: 32, fill: "#d5dbe2", align: "center" });
      });
    });
  }

  // ---------- The ballistic coefficient
  const pair = new THREE.Scene(),
    big = satellite(),
    second = big.userData.wing.clone(),
    small = mirrorBall("#b9a06a", 60, 0.13),
    sun = lights([0.4, 0.8, 0.9], { ground: 0.6 });
  second.rotation.y = Math.PI;
  second.position.z = -0.75;
  big.add(second);
  small.scale.setScalar(0.82);
  pair.add(big, small, sun);
  reflections(pair, { sun: [0.4, 0.8, 0.9], strength: 0.9 });
  const eye = new THREE.PerspectiveCamera(21, W / H, 1, 100);
  eye.position.set(0, 0, 34);
  eye.updateMatrixWorld();
  /** B = C_D · A / m, centred: how wide each piece is and where it starts. */
  const formula = s => {
      const w = {
          B: p.width("B", s, 680),
          eq: p.width("  =  ", s, 500),
          C: p.width("C", s * 0.8, 640),
          D: p.width("D", s * 0.42, 640),
          dot: p.width("  ·  ", s * 0.8, 640),
          A: p.width("A", s * 0.8, 640),
        },
        top = w.C + w.D + w.dot + w.A,
        x0 = W / 2 - (w.B + w.eq + top) / 2;
      return { w, top, x0, fx: x0 + w.B + w.eq };
    },
    ARRIVE = D2 + 1.2;
  /** The B of the scene before, which flies to its place in the formula. */
  function carry(t) {
    if (t < D2 || t >= ARRIVE) return;
    const k = inOut(seg(t, D2 + 0.12, ARRIVE)),
      { w, x0 } = formula(150),
      x = lerp(1590, x0 + w.B / 2, k),
      y = lerp(880, 500, k);
    p.glow(x, y - 44, 210, SAT, 0.34 * Math.sin(k * Math.PI));
    p.text("B", x, y, { size: lerp(118, 150, k), weight: Math.round(lerp(640, 680, k)), fill: SAT, align: "center" });
  }
  function coefficient(t) {
    const show = said("d2", "large") - 0.5,
      up = inOut(seg(t, show - 0.3, show + 0.6)),
      y = lerp(500, 236, up),
      size = lerp(150, 92, up),
      e = id => smooth(seg(t, id - 0.15, id + 0.45)),
      area = e(said("d2", "area")),
      coef = e(said("d2", "drag")),
      mass = e(said("d2", "mass")),
      b = e(said("d2", "ballistic"));
    // B = C_D · A / m. What has not been said yet is there too, but faint, so that nothing moves.
    const s = size,
      ghost = 0.13,
      on = v => b * lerp(ghost, 1, v),
      { w, top, x0, fx } = formula(s),
      high = y - s * 0.36;
    p.text("B", x0, y, { size: s, weight: 680, fill: SAT, a: t >= ARRIVE ? 1 : 0 });
    p.text("=", x0 + w.B + w.eq / 2, y, { size: s, align: "center", a: on(area) });
    p.text("C", fx, high, { size: s * 0.8, weight: 640, a: on(coef) });
    p.text("D", fx + w.C, high + s * 0.12, { size: s * 0.42, weight: 640, a: on(coef) });
    p.text("·", fx + w.C + w.D + w.dot / 2, high, { size: s * 0.8, weight: 640, align: "center", a: on(coef) });
    p.text("A", fx + top - w.A, high, { size: s * 0.8, weight: 640, a: on(area) });
    p.line(
      [
        [fx - 6, y - s * 0.12],
        [fx + top + 6, y - s * 0.12],
      ],
      { width: (4.5 * s) / 150 + 1, a: on(mass) },
    );
    p.text("m", fx + top / 2, y + s * 0.62, { size: s * 0.8, weight: 640, align: "center", a: on(mass) });
    const words = 1 - smooth(seg(t, show - 0.3, show + 0.2));
    p.text("ballistic coefficient", x0 - 46, y - 24, { size: 36, fill: SAT, align: "right", a: b * words });
    p.text("drag coefficient", fx + 50, y - 206, { size: 34, fill: soft, align: "center", a: coef * words });
    p.line(
      [
        [fx + 50, y - 188],
        [fx + 50, y - 158],
      ],
      { stroke: faint, width: 2, a: coef * words },
    );
    p.text("area that meets the air", fx + top + 40, y - 92, { size: 34, fill: soft, a: area * words });
    p.text("mass", fx + top + 40, y + 78, { size: 34, fill: soft, a: mass * words });
    if (up <= 0) return;
    // The two of them, in the same air, starting from the same height.
    const go = seg(t, said("d2", "large") + 0.2, ends("d2") + 0.1),
      fall1 = 2.5 * smooth(go) ** 1.05,
      fall2 = 0.43 * smooth(go),
      start = 0.35;
    big.position.set(-5.4, start - fall1, 0);
    big.rotation.set(0.1, 0.62, 0);
    big.userData.wing.rotation.z = second.rotation.z = -1.15;
    small.position.set(5.4, start - fall2, 0);
    small.rotation.y = t * 0.25;
    ctx.save();
    ctx.globalAlpha = up;
    for (let n = 0; n < 130; n++) {
      const yy = 400 + hash(n + 0.2) * 560,
        v = 520 + 240 * hash(n + 0.7),
        xx = W + 100 - ((hash(n + 0.4) * (W + 260) + t * v) % (W + 260));
      p.line(
        [
          [xx, yy],
          [xx + 54, yy],
        ],
        { stroke: AIR, width: 2, a: 0.3 },
      );
      p.dot(xx, yy, 2.4, { fill: "#cfe5ff", a: 0.7 });
    }
    ctx.drawImage(view(pair, eye), 0, 0);
    ctx.restore();
    const level = onScreen(new THREE.Vector3(0, start, 0), eye).y,
      per = level - onScreen(new THREE.Vector3(0, start + 1, 0), eye).y;
    for (const [cx, fall, name, value] of [
      [W / 2 - 495, fall1, "Large and light", "high B"],
      [W / 2 + 495, fall2, "Small and heavy", "low B"],
    ]) {
      const left = cx - 400;
      p.line(
        [
          [left - 20, level],
          [left + 60, level],
        ],
        { stroke: soft, width: 3, a: up },
      );
      if (fall * per > 14) p.arrow(left + 20, level + 6, left + 20, level + fall * per, { stroke: RED, width: 6, head: 20, a: up });
      p.text(name, cx, 902, { size: 38, weight: 640, align: "center", a: up, halo: 12 });
      p.text(value, cx, 942, { size: 30, fill: SAT, align: "center", a: up, halo: 10 });
    }
  }

  // ---------- The equation
  function equation(t) {
    const s = 152,
      y = 470,
      apart = smooth(seg(t, said("d3", "orbit") - 0.3, said("d3", "orbit") + 0.4)),
      ghost = v => Math.max(1 - apart, lerp(0.1, 1, v)),
      enter = n => out(seg(t, D3 + 0.3 + n * 0.1, D3 + 1 + n * 0.1)),
      piece = (n, on, draw) => p.group({ a: enter(n) * ghost(on), y: (1 - enter(n)) * 54 }, draw),
      whole = pulse(t, said("d3", "central") - 0.4, said("d3", "orbit") + 0.3, 0.6),
      e = (word, nth = 0) => smooth(seg(t, said("d3", word, nth) - 0.2, said("d3", word, nth) + 0.45)),
      rate = e("sinks"),
      rho = e("density"),
      b = e("b"),
      orbit = e("factor");
    // Orbits that sink slowly, behind.
    ctx.save();
    for (let n = 0; n < 9; n++) {
      const r = 700 + n * 95 - ((t * 9) % 95);
      ctx.globalAlpha = 0.5 * Math.min(1, n / 2 + (((t * 9) % 95) / 95) * -0.5 + 0.5) * (1 - n / 9);
      ctx.strokeStyle = "#1d2630";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W / 2, 1420, r, Math.PI * 1.02, Math.PI * 1.98);
      ctx.stroke();
    }
    ctx.restore();
    const gap = 40,
      parts = [
        ["frac", 170],
        ["=", p.width("=", s, 500)],
        ["−", p.width("−", s, 500)],
        ["ρ", p.width("ρ", s, 640)],
        ["·", p.width("·", s, 640)],
        ["B", p.width("B", s, 680)],
        ["·", p.width("·", s, 640)],
        ["root", 330],
      ],
      all = parts.reduce((sum, [, w]) => sum + w + gap, -gap);
    let x = W / 2 - all / 2;
    const at = parts.map(([, w]) => {
      const mid = x + w / 2;
      x += w + gap;
      return mid;
    });
    p.glow(W / 2, y - 40, 760, "#7f9fd0", 0.2 * whole);
    p.text("The central equation of this work", W / 2, 226, { size: 42, weight: 600, fill: "#d5dbe2", align: "center", a: whole });
    piece(0, rate, () => {
      p.text("da", at[0], y - 62, { size: s * 0.74, weight: 600, align: "center" });
      p.line(
        [
          [at[0] - 82, y - 42],
          [at[0] + 82, y - 42],
        ],
        { width: 7 },
      );
      p.text("dt", at[0], y + 76, { size: s * 0.74, weight: 600, align: "center" });
      p.text("=", at[1], y, { size: s, align: "center" });
      p.text("−", at[2] + 12, y, { size: s, align: "center" });
    });
    piece(2, rho, () => p.text("ρ", at[3], y, { size: s, weight: 640, fill: AIR, align: "center" }));
    piece(3, b, () => p.text("·", at[4], y, { size: s, weight: 640, align: "center" }));
    piece(4, b, () => p.text("B", at[5], y, { size: s, weight: 680, fill: SAT, align: "center" }));
    piece(5, orbit, () => p.text("·", at[6], y, { size: s, weight: 640, align: "center" }));
    piece(6, orbit, () => {
      const rx = at[7] - 165;
      p.line(
        [
          [rx, y - 46],
          [rx + 22, y - 58],
          [rx + 58, y + 14],
          [rx + 92, y - 136],
          [rx + 318, y - 136],
        ],
        { width: 8 },
      );
      p.text("μ a", rx + 208, y - 6, { size: s * 0.86, weight: 600, align: "center" });
    });
    for (const [n, a, colour, first, then] of [
      [0, rate, ink, "how fast", "the orbit sinks"],
      [3, rho, AIR, "density", "of the air"],
      [5, b, SAT, "the", "satellite"],
      [7, orbit, soft, "the", "orbit"],
    ]) {
      p.line(
        [
          [at[n], y + 120],
          [at[n], y + 172],
        ],
        { stroke: colour, width: 3, a: a * 0.8 },
      );
      p.text(first, at[n], y + 222, { size: 36, weight: 560, fill: "#d5dbe2", align: "center", a });
      p.text(then, at[n], y + 266, { size: 36, weight: 560, fill: "#d5dbe2", align: "center", a });
    }
    p.text("a: size of the orbit    μ: the Earth's gravity", W / 2, 880, { size: 26, fill: faint, align: "center", a: orbit });
  }

  // ---------- The price of a metre
  const first = said("d4", "each") - 0.1,
    steps = [first, first + 1.45, first + 2.75, first + 3.9, first + 4.9],
    rush = said("d4", "empties") - 0.9;
  const climbed = t => steps.reduce((sum, b) => sum + inOut(seg(t, b, b + 0.75)), 0) + (t > rush ? ((t - rush) * 2.6) ** 2.2 : 0);
  function price(t) {
    const up = climbed(t),
      dv = up * 0.52,
      power = clamp(
        steps.reduce((v, b) => v + smooth(seg(t, b, b + 0.12)) * (1 - smooth(seg(t, b + 0.5, b + 0.8))), 0) + smooth(seg(t, rush, rush + 0.2)),
      ),
      shake = power * 0.02;
    shot({
      lat: 45,
      lon: -4 + t * 0.12,
      heading: 72,
      at: [-6 + (hash(t * 30) - 0.5) * shake, 2.3 + (hash(t * 30 + 0.5) - 0.5) * shake, 14.6],
      to: [3.9, -0.6, 0],
      fov: 40,
      sun: [0.35, 0.6, 0.8],
      power: 1,
      ground: 0.75,
    });
    craft.userData.wing.rotation.z = -0.7;
    draw.world();
    // The lines of the metres go down as the satellite climbs. The gap between them is to scale with the satellite, whose body is three and a half metres long.
    const base = 402,
      gap = 94,
      come = smooth(seg(t, D4 + 0.4, D4 + 1.1));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 130, W, 620);
    ctx.clip();
    for (let m = Math.floor(up) - 3; m <= up + 3; m++) {
      if (m < 0) continue;
      const y = base + (up - m) * gap,
        a = come * clamp(1.15 - Math.abs(y - base) / 330);
      p.line(
        [
          [96, y],
          [1010, y],
        ],
        { stroke: m === Math.round(up) ? ink : soft, width: 2, dash: [2, 10], a: a * 0.65 },
      );
      p.text(m ? `+${number(m)} m` : "0 m", 1034, y, {
        size: 30,
        weight: m === Math.round(up) ? 660 : 500,
        fill: m === Math.round(up) ? ink : soft,
        base: "middle",
        a,
      });
    }
    ctx.restore();
    fire.visible = power > 0.01;
    fire.userData.uniforms.uTime.value = t;
    fire.userData.uniforms.uPower.value = power * 1.4;
    draw.near();
    fire.visible = false;
    const x = 1300,
      one = pulse(t, said("d4", "metre") - 0.2, said("d4", "engineers") - 0.1, 0.5),
      delta = smooth(seg(t, said("d4", "delta") - 0.3, said("d4", "delta") + 0.4));
    p.group({ a: one }, () => {
      p.text("1 metre up", x, 300, { size: 54, weight: 640 });
      p.text("costs about", x, 356, { size: 32, fill: soft });
      p.text("0.5 mm/s", x, 440, { size: 84, weight: 680, fill: SUN });
      p.text("of extra speed, at 800 km", x, 492, { size: 30, fill: soft });
    });
    p.group({ a: delta }, () => {
      p.text("Δv", x, 330, { size: 150, weight: 680, fill: SUN });
      p.text("delta-v: the extra speed", x + 4, 392, { size: 32, fill: soft });
      p.text(`${number(dv, dv < 10 ? 1 : 0)} mm/s`, x, 494, { size: 60, weight: 640 });
    });
    const tank = clamp(1 - up / 88),
      a = smooth(seg(t, said("d4", "empties") - 1.1, said("d4", "empties") - 0.5));
    p.group({ a }, () => {
      p.text("Propellant", x, 610, { size: 28, fill: soft });
      p.box(x, 632, 460, 52, { r: 26, fill: "rgba(9,11,14,.55)", stroke: "#5a6470" });
      if (tank > 0.01) p.box(x + 5, 637, Math.max(42, 450 * tank), 42, { r: 21, fill: tank < 0.25 ? RED : SUN });
    });
  }
  const run = cut([
    [0, three],
    [D2, coefficient],
    [D3, equation],
    [D4, price],
  ]);
  return async t => {
    await run(t);
    carry(t);
  };
}
