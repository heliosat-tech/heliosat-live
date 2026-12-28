// 4. What satellites really do: the public orbits, the altitude that comes out of a lap, the saw of Sentinel-3A and 144 years of flight.
import {
  W,
  H,
  ink,
  soft,
  faint,
  line,
  back,
  SUN,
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
  number,
  Chart,
} from "../engine.js";
import { THREE, view, earth, air, stars, onScreen, over } from "../space.js";
import { cutter, craftIcon } from "../parts.js";
import { flight } from "../flight.js";

const DAY = Date.UTC(1970, 0, 1),
  days = (y, m, d) => (Date.UTC(y, m - 1, d) - DAY) / 864e5,
  median = v => {
    const s = [...v].sort((a, b) => a - b),
      k = s.length >> 1;
    return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
  };
export async function make({ p, ctx, cue, ends, said, data, chapter }) {
  const cut = cutter(ctx),
    T2 = cue("t2") - 0.4,
    T3 = cue("t3") - 0.4,
    T5 = cue("t5") - 0.4,
    T6 = cue("t6") - 0.4,
    T7 = cue("t7") - 0.35,
    SAW = said("t3", "altitude") - 0.7,
    { shot, draw, craft, lens } = await flight({ p, ctx });

  // ---------- Radars that follow everything that flies
  const world = new THREE.Scene(),
    globe = await earth({ day: "/assets/day.jpg", night: "/assets/night.jpg", clouds: "/assets/clouds.jpg", detail: 0.35, haze: 0.8 }),
    halo = air({ top: 1.022, power: 3, strength: 1.1 }),
    eye = new THREE.PerspectiveCamera(30, W / H, 0.01, 200);
  world.add(stars(2400), globe, halo);
  const flock = Array.from({ length: 760 }, (_, k) => {
    const kind = hash(k + 0.1),
      inc = ((kind < 0.34 ? 98 + 2 * hash(k + 0.2) : kind < 0.72 ? 53 + 0.4 * hash(k + 0.2) : 20 + 72 * hash(k + 0.2)) * Math.PI) / 180,
      node = hash(k + 0.3) * 6.2832;
    return { inc, node, phase: hash(k + 0.4) * 6.2832, r: 1.07 + 0.13 * hash(k + 0.5) ** 1.4, rate: 0.13 * (0.93 + 0.14 * hash(k + 0.6)) };
  });
  const place = (o, t) => {
    const u = o.phase + o.rate * t,
      c = Math.cos(o.node),
      s = Math.sin(o.node),
      x = c * Math.cos(u) - s * Math.sin(u) * Math.cos(o.inc),
      y = s * Math.cos(u) + c * Math.sin(u) * Math.cos(o.inc);
    return new THREE.Vector3(x, Math.sin(u) * Math.sin(o.inc), -y).multiplyScalar(o.r);
  };
  const radars = [
      [30.6, -86.2],
      [41.8, -70.5],
      [48.7, -97.9],
      [64.3, -149.2],
      [39.1, -121.4],
      [76.6, -68.3],
      [54.4, -0.7],
      [-7.9, -14.4],
      [9.4, 167.5],
      [52.7, 174.1],
    ],
    behind = v => {
      const from = eye.position,
        d = v.clone().sub(from),
        s = -from.dot(d) / d.lengthSq();
      return s > 0 && s < 1 && from.clone().addScaledVector(d, s).length() < 0.998;
    };
  const fields = [
    ["Tilt of the orbit", "98.6°"],
    ["Shape", "almost a circle"],
    ["Laps a day", "14.27"],
  ];
  /** One day of public orbit, as a card. `lap` leaves only what the next line needs. */
  function sheet(x, y, date, { a = 1, lap = 0, s = 1 } = {}) {
    p.group({ a, x, y, s }, () => {
      p.box(0, 0, 520, 196, { r: 18, fill: "rgba(18,22,27,.94)", stroke: line });
      p.text("Sentinel-3A", 28, 46, { size: 27, weight: 640, a: lerp(1, 0.5, lap) });
      p.text(date, 492, 46, { size: 25, fill: soft, align: "right", a: lerp(1, 0.5, lap) });
      fields.forEach(([name, value], n) => {
        const on = n === 2 ? 1 : lerp(1, 0.22, lap);
        p.text(name, 28, 92 + n * 36, { size: 25, fill: n === 2 && lap ? ink : soft, a: on });
        p.text(value, 492, 92 + n * 36, { size: 25, weight: 600, fill: n === 2 && lap ? SUN : ink, align: "right", a: on });
      });
    });
  }
  const dates = Array.from({ length: 40 }, (_, k) =>
    new Date(Date.UTC(2024, 4, 28 + k)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  );
  function tracking(t) {
    const k = seg(t, chapter.start, T2 + 0.5),
      turn = 0.95 + 0.25 * k;
    eye.position.set(Math.cos(turn) * 4.35, 2.35, Math.sin(turn) * 4.35);
    eye.lookAt(0, 0, 0);
    eye.setViewOffset(W, H, 330, -14, W, H);
    eye.updateMatrixWorld();
    const s = new THREE.Vector3(0.2, 0.42, 0.95).normalize();
    globe.userData.sun.copy(s);
    halo.userData.uniforms.uSun.value.copy(s);
    globe.rotation.y = 0.02 * (t - chapter.start);
    ctx.drawImage(view(world, eye), 0, 0);
    const seen = flock.map(o => {
      const v = place(o, t);
      return { v, hid: behind(v), at: onScreen(v, eye) };
    });
    for (const { hid, at } of seen) if (!hid) p.dot(at.x, at.y, 2.6, { fill: "#eaf2fb", a: 0.85 });
    // Each radar follows the nearest ones.
    const on = smooth(seg(t, said("t1", "tracks") - 0.7, said("t1", "tracks") + 0.2));
    if (on > 0)
      for (const [lat, lon] of radars) {
        const base = over(lat, lon, 0).up.applyAxisAngle(new THREE.Vector3(0, 1, 0), globe.rotation.y);
        if (behind(base.clone().multiplyScalar(1.001))) continue;
        const foot = onScreen(base, eye),
          near = seen
            .filter(q => !q.hid)
            .map(q => ({ q, d: q.v.distanceTo(base) }))
            .filter(({ d }) => d < 0.42)
            .sort((a, b) => a.d - b.d)
            .slice(0, 5);
        near.forEach(({ q, d }, n) => {
          const beat = 0.35 + 0.65 * Math.max(0, Math.sin(t * 5 + n * 1.9 + lat));
          p.line(
            [
              [foot.x, foot.y],
              [q.at.x, q.at.y],
            ],
            { stroke: MODEL, width: 2, a: on * beat * (1 - d / 0.42) * 1.4 },
          );
          p.dot(q.at.x, q.at.y, 5, { stroke: MODEL, fill: null, a: on * beat });
        });
        p.dot(foot.x, foot.y, 5, { fill: MODEL, a: on });
      }
    p.text("Illustration", 144, 940, { size: 24, fill: faint, a: smooth(clamp(k * 6)) });
    // The orbits that they publish, one a day.
    const from = said("t1", "publishes") - 0.2,
      step = 0.62;
    ctx.save();
    ctx.beginPath();
    ctx.rect(1200, 120, 720, 800);
    ctx.clip();
    for (let n = 0; n < 14; n++) {
      const born = from + n * step;
      if (t < born) break;
      const e = smooth(seg(t, born, born + 0.45)),
        y = 640 + (1 - e - inOutSteps(t, born, step, n)) * 218;
      if (y < -100) continue;
      sheet(1258, y, dates[n], { a: e * clamp((y + 60) / 200) });
    }
    ctx.restore();
  }
  /** How many cards have come after this one, moving smoothly from one place to the next. */
  function inOutSteps(t, born, step, n) {
    let sum = 0;
    for (let k = 1; k < 14 - n; k++) sum += smooth(seg(t, born + k * step, born + k * step + 0.45));
    return sum;
  }

  // ---------- From a lap to an altitude
  const LAP = 2 * Math.PI * Math.sqrt(7180.8 ** 3 / 398600.4418);
  function lap(t) {
    const x = 560,
      y = 520,
      R = 208,
      r1 = 372,
      r2 = 318,
      low = smooth(seg(t, said("t2", "lower") - 0.5, said("t2", "lower") + 0.3)),
      from = T2 + 0.6;
    eye.clearViewOffset();
    eye.position.set(0, 9.74, 0.001);
    eye.up.set(0, 0, -1);
    eye.lookAt(0, 0, 0);
    eye.setViewOffset(W, H, W / 2 - x, H / 2 - y, W, H);
    eye.updateMatrixWorld();
    eye.up.set(0, 1, 0);
    const s = new THREE.Vector3(-0.75, 0.55, 0.2).normalize();
    globe.userData.sun.copy(s);
    halo.userData.uniforms.uSun.value.copy(s);
    globe.rotation.y = t * 0.03;
    ctx.drawImage(view(world, eye), 0, 0);
    const come = smooth(seg(t, T2 + 0.1, T2 + 0.8));
    const spin = (a, r, colour) => {
      p.c.save();
      p.c.globalAlpha *= come;
      p.c.strokeStyle = "#3a4552";
      p.c.lineWidth = 2.5;
      p.c.beginPath();
      p.c.arc(x, y, r, 0, 7);
      p.c.stroke();
      p.c.strokeStyle = colour;
      p.c.lineWidth = 5;
      p.c.lineCap = "round";
      p.c.beginPath();
      p.c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + a);
      p.c.stroke();
      p.c.restore();
      const q = -Math.PI / 2 + a;
      p.glow(x + Math.cos(q) * r, y + Math.sin(q) * r, 34, colour, 0.8 * come);
      p.dot(x + Math.cos(q) * r, y + Math.sin(q) * r, 9, { fill: "#fff", a: come });
    };
    const one = inOut(seg(t, from, said("t2", "lasts") + 0.1)) * 2 * Math.PI,
      again = seg(t, said("t2", "lower") + 0.1, said("t2", "lap", 1) + 0.9);
    p.line(
      [
        [x, y - R - 24],
        [x, y - r1 - 26],
      ],
      { stroke: ink, width: 3, a: come },
    );
    if (low < 0.5) spin(one, r1, SAT);
    else {
      spin(smooth(again) * 2 * Math.PI * 0.9, r1, "#8b939d");
      spin(smooth(again) * 2 * Math.PI, r2, SAT);
    }
    // The clock of the first lap.
    const cx = 1200,
      a = pulse(t, T2 + 0.3, said("t2", "gives") - 0.1, 0.5),
      time = (LAP * one) / (2 * Math.PI);
    p.group({ a: a * (1 - smooth(seg(low, 0, 0.4))) }, () => {
      p.text("One lap", cx, 380, { size: 38, fill: soft });
      p.text(`${Math.floor(time / 60)} min ${String(Math.floor(time % 60)).padStart(2, "0")} s`, cx, 480, { size: 92, weight: 680 });
    });
    p.group({ a: a * smooth(seg(low, 0.5, 1)) }, () => {
      p.text("Lower orbit,", cx, 400, { size: 72, weight: 680 });
      p.text("shorter lap", cx, 482, { size: 72, weight: 680, fill: SAT });
      p.text("Difference exaggerated", cx + 2, 548, { size: 26, fill: faint });
    });
    const g = smooth(seg(t, said("t2", "gives") - 0.1, said("t2", "gives") + 0.6));
    p.group({ a: g }, () => {
      p.text("One metre lower", cx, 330, { size: 40, fill: soft });
      p.text("is a lap 1.3 thousandths", cx, 400, { size: 54, weight: 660 });
      p.text("of a second shorter", cx, 464, { size: 54, weight: 660 });
    });
    const h = smooth(seg(t, said("t2", "altitude") - 0.1, said("t2", "altitude") + 0.5));
    p.group({ a: h }, () => {
      p.text("So the lap gives the altitude", cx, 620, { size: 40, fill: soft });
      p.rich(
        [
          ["802.6", { fill: SUN, weight: 680 }],
          [" km", { weight: 560, size: 50 }],
        ],
        cx,
        708,
        { size: 92 },
      );
      p.text("to within about a metre", cx + 2, 760, {
        size: 32,
        fill: soft,
        a: smooth(seg(t, said("t2", "within") - 0.1, said("t2", "within") + 0.4)),
      });
    });
  }

  // ---------- Who it is
  function portrait(t) {
    const k = seg(t, T3, SAW + 0.5),
      fan = smooth(seg(t, said("t3", "watches") - 0.5, said("t3", "watches") + 0.5)),
      name = smooth(seg(t, T3 + 0.35, T3 + 0.95)),
      sea = smooth(seg(t, said("t3", "watches") - 0.2, said("t3", "watches") + 0.4));
    shot({
      lat: 40,
      lon: -21 + (t - T3) * 0.5,
      heading: 48,
      at: [lerp(9.4, 7.6, k), lerp(4.4, 3.7, k), lerp(11.6, 12.9, k)],
      to: [lerp(3.1, 3.5, k), lerp(-2.0, -1.8, k), lerp(0.4, 0.1, k)],
      fov: 42,
      sun: [0.55, 0.66, 0.6],
      power: 1,
      ground: 0.8,
    });
    craft.userData.wing.rotation.z = -0.62;
    draw.world();
    // The instruments look down: a fan of light with pulses that go down to the sea.
    if (fan > 0) {
      const foot = (d, q) => {
          const v = onScreen(new THREE.Vector3(0.1, -0.95 - d * Math.cos(q), d * Math.sin(q)), lens);
          return [v.x, v.y];
        },
        wideFan = 0.5,
        tip = foot(0, 0),
        l = foot(9, -wideFan),
        r = foot(9, wideFan),
        g = ctx.createLinearGradient(tip[0], tip[1], (l[0] + r[0]) / 2, (l[1] + r[1]) / 2);
      g.addColorStop(0, "rgba(150,216,255,.55)");
      g.addColorStop(0.35, "rgba(150,216,255,.2)");
      g.addColorStop(1, "rgba(150,216,255,0)");
      p.shape([tip, l, r], { fill: g, a: fan });
      for (let n = 0; n < 7; n++) {
        const d = ((t * 4.2 + n * 1.25) % 8.75) + 0.2,
          arc = Array.from({ length: 21 }, (_, m) => foot(d, lerp(-wideFan, wideFan, m / 20)));
        p.line(arc, { stroke: "#c9ecff", width: 3, a: fan * 0.75 * (1 - d / 9) });
      }
    }
    draw.near();
    const x = 1120;
    p.text("Sentinel-3A", x, 300, { size: 104, weight: 690, a: name });
    p.text("watches the oceans for Europe", x + 4, 364, { size: 40, weight: 560, fill: "#d5dbe2", a: sea });
    [
      ["In orbit since", "2016"],
      ["Altitude", "about 800 km"],
      ["Mass", "1,250 kg"],
    ].forEach(([what, value], n) => {
      const e = smooth(seg(t, T3 + 1.5 + n * 0.3, T3 + 2 + n * 0.3));
      p.text(what, x + 4, 452 + n * 50, { size: 30, fill: soft, a: e });
      p.text(value, x + 270, 452 + n * 50, { size: 30, weight: 620, a: e });
    });
  }

  // ---------- The saw of 2024, and one of its teeth
  const Y0 = days(2024, 1, 1),
    Y1 = days(2025, 1, 1),
    all = data.s3a.days.filter(d => d[0] >= Y0 && d[0] < Y1),
    burns = data.s3a.burns.filter(b => b[0] >= Y0 && b[0] < Y1 && b[1] === "raise"),
    piece = all.filter(d => d[3] === 101),
    [b0, b1] = burns.filter(b => b[0] > days(2024, 5, 24) && b[0] < days(2024, 6, 22)).map(b => b[0]);
  const long = piece.at(-1)[0] - piece[0][0],
    span = Math.min(10, long / 3),
    early = piece.filter(d => d[0] < piece[0][0] + span),
    late = piece.filter(d => d[0] > piece.at(-1)[0] - span),
    A = [median(early.map(d => d[0])), median(early.map(d => d[1]))],
    Z = [median(late.map(d => d[0])), median(late.map(d => d[1]))],
    PACE = (A[1] - Z[1]) / (Z[0] - A[0]),
    MID = 2650;
  const T4 = cue("t4") - 0.3,
    Z0 = days(2024, 5, 22),
    Z1 = days(2024, 7, 4),
    STOP = days(2024, 6, 25);
  function saw(t) {
    const z = inOut(seg(t, T4, T4 + 1.7)),
      c = new Chart(p, {
        x: 190,
        y: lerp(270, 210, z),
        w: 1560,
        h: lerp(560, 600, z),
        xs: [lerp(Y0, Z0, z), lerp(Y1, Z1, z)],
        ys: [lerp(2612, 2630, z), lerp(2704, 2690, z)],
      }),
      come = smooth(seg(t, SAW + 0.1, SAW + 0.7)),
      part = inOutSoft(seg(t, said("t3", "draws") - 0.35, ends("t3") + 0.15)),
      head = lerp(Y0, Y1, part);
    p.text("Sentinel-3A", 150, 190, { size: 60, weight: 660, a: come * (1 - z) });
    p.text("2024", 150 + p.width("Sentinel-3A  ", 60, 660), 190, { size: 60, weight: 400, fill: soft, a: come * (1 - z) });
    p.text("Altitude, in metres above and below 802.65 km", 1750, lerp(190, 132, z), { size: 28, fill: soft, align: "right", a: come });
    c.gridY(
      (z > 0.5 ? [2630, 2640, 2650, 2660, 2670, 2680, 2690] : [2630, 2650, 2670, 2690]).filter(v => v >= c.ys[0] && v <= c.ys[1]),
      v => (v === MID ? "0" : `${v > MID ? "+" : "−"}${Math.abs(v - MID)}`),
      { a: come },
    );
    if (z < 0.5)
      for (let m = 0; m < 12; m++) {
        const x = c.px(days(2024, m + 1, 15));
        if (x > c.x && x < c.x + c.w) p.text("JFMAMJJASOND"[m], x, c.y + c.h + 40, { size: 26, fill: soft, align: "center", a: come * (1 - z * 2) });
      }
    else
      for (const [m, d] of [
        [5, 26],
        [6, 1],
        [6, 6],
        [6, 11],
        [6, 16],
        [6, 21],
      ])
        p.text(`${d} ${m === 5 ? "May" : "June"}`, c.px(days(2024, m, d)), c.y + c.h + 40, { size: 26, fill: soft, align: "center", a: z * 2 - 1 });
    p.clip(c.x, c.y - 40, c.w + 2, c.h + 60, () => {
      // What is left out after each manoeuvre.
      const skip = smooth(seg(t, said("t4", "leave") - 0.2, said("t4", "leave") + 0.5));
      if (skip > 0) {
        const x0 = c.px(b0),
          x1 = c.px(piece[0][0] - 0.5);
        ctx.save();
        ctx.globalAlpha = skip;
        ctx.beginPath();
        ctx.rect(x0, c.y, x1 - x0, c.h);
        ctx.clip();
        ctx.fillStyle = "rgba(107,118,131,.16)";
        ctx.fillRect(x0, c.y, x1 - x0, c.h);
        for (let q = -c.h; q < x1 - x0; q += 22)
          p.line(
            [
              [x0 + q, c.y + c.h],
              [x0 + q + c.h, c.y],
            ],
            { stroke: "rgba(169,180,192,.22)", width: 2 },
          );
        ctx.restore();
      }
      for (let k = 1; k < all.length; k++) {
        const [t0, a0] = all[k - 1],
          [t1, a1] = all[k];
        if (t0 > head || (z > 0.6 && t1 > STOP)) break;
        const up = a1 - a0 > 4,
          f = clamp((head - t0) / (t1 - t0)),
          used = all[k][3] === 101 && all[k - 1][3] === 101,
          dim = z * (used || up ? 0 : 0.55);
        p.line(
          [
            [c.px(t0), c.py(a0)],
            [c.px(lerp(t0, t1, f)), c.py(lerp(a0, a1, f))],
          ],
          { stroke: up ? SUN : ink, width: lerp(4, 5, z), a: come * (1 - dim), cap: "round" },
        );
      }
      if (z > 0.3)
        for (const d of all)
          if (d[0] > Z0 - 2 && d[0] < STOP)
            p.dot(c.px(d[0]), c.py(d[1]), 7 * z, { fill: d[3] === 101 ? ink : "#7c8794", stroke: back, width: 2, a: z });
    });
    if (part < 1 && part > 0) {
      const k = Math.max(
          1,
          all.findIndex(d => d[0] >= head),
        ),
        f = clamp((head - all[k - 1][0]) / (all[k][0] - all[k - 1][0])),
        x = c.px(head),
        y = c.py(lerp(all[k - 1][1], all[k][1], f));
      p.glow(x, y, 46, ink, 0.6);
      p.dot(x, y, 8, { fill: "#fff" });
      for (const b of burns) {
        const age = ((head - b[0]) / 366) * 9;
        if (age > 0 && age < 0.7) {
          const yy = c.py(all.find(d => d[0] >= b[0])?.[1] ?? MID);
          p.glow(c.px(b[0]), yy, 80 * (1 - age), SUN, 1 - age / 0.7);
        }
      }
    }
    const down = pulse(t, said("t3", "down") - 0.2, T4 + 0.2, 0.4),
      upp = pulse(t, said("t3", "up") - 0.2, T4 + 0.2, 0.4);
    p.rich([["↓ ", { fill: ink, weight: 700 }], "drag"], 640, 950, { size: 36, weight: 600, a: down });
    p.rich(
      [
        ["↑ ", { fill: SUN, weight: 700 }],
        ["thrusters", { fill: SUN }],
      ],
      840,
      950,
      { size: 36, weight: 600, a: upp },
    );
    if (z < 0.9) return;
    const e = (w, n = 0) => smooth(seg(t, said("t4", w, n) - 0.25, said("t4", w, n) + 0.4)),
      between = e("between"),
      f0 = e("first"),
      l0 = e("last");
    for (const b of [b0, b1]) {
      p.line(
        [
          [c.px(b), c.y - 6],
          [c.px(b), c.y + c.h],
        ],
        { stroke: SUN, width: 3, dash: [10, 9], a: between },
      );
      p.text("manoeuvre", c.px(b), c.y - 22, { size: 27, weight: 560, fill: SUN, align: "center", a: between });
    }
    const bar = (group, [, v], a, name, dx) => {
      const x0 = c.px(group[0][0]) - 16,
        x1 = c.px(group.at(-1)[0]) + 16,
        y = c.py(v);
      group.forEach(d => p.dot(c.px(d[0]), c.py(d[1]), 10, { fill: SAT, stroke: back, width: 2, a }));
      p.line(
        [
          [x0, y],
          [lerp(x0, x1, a), y],
        ],
        { stroke: SAT, width: 7, a },
      );
      p.text(name, (x0 + x1) / 2 + dx, y - 44, { size: 30, weight: 600, fill: SAT, align: "center", a, halo: 12 });
    };
    // The pace: the line through the two, which also counts for the days left out.
    const rate = smooth(seg(t, said("t8", "pace") - 0.4, said("t8", "pace") + 0.3)),
      wide = inOut(seg(t, said("t8", "use") - 0.2, said("t8", "left") + 0.4)),
      slope = v => [c.px(v), c.py(A[1] - PACE * (v - A[0]))];
    p.line([slope(lerp(A[0], b0, wide)), slope(lerp(Z[0], b1, wide))], { stroke: SAT, width: 5, dash: [14, 11], a: rate });
    bar(early, A, f0, "first days", 46);
    bar(late, Z, l0, "last days", 46);
    const drop = smooth(seg(t, said("t4", "last") + 0.5, said("t4", "last") + 1.3)),
      x = c.px(days(2024, 6, 27));
    if (drop > 0) {
      p.line(
        [
          [c.px(early.at(-1)[0]) + 24, c.py(A[1])],
          [x + 30, c.py(A[1])],
        ],
        { stroke: SAT, width: 2.5, dash: [3, 10], a: drop * 0.8 },
      );
      p.line(
        [
          [c.px(late.at(-1)[0]) + 24, c.py(Z[1])],
          [x + 30, c.py(Z[1])],
        ],
        { stroke: SAT, width: 2.5, dash: [3, 10], a: drop * 0.8 },
      );
      p.arrow(x, c.py(A[1]) + 6, x, c.py(Z[1]) - 4, { stroke: SAT, width: 6, head: 22, a: drop, part: drop });
      p.text(`${Math.round(A[1] - Z[1])} m`, x + 28, (c.py(A[1]) + c.py(Z[1])) / 2 + 2, { size: 60, weight: 690, a: drop, halo: 12 });
      p.text(`in ${number(Z[0] - A[0], 1)} days`, x + 30, (c.py(A[1]) + c.py(Z[1])) / 2 + 44, { size: 32, fill: soft, a: drop, halo: 12 });
      p.rich(
        [
          [`${number(PACE, 2)} m`, { weight: 690, size: 60 }],
          [" a day", { weight: 600, size: 38 }],
        ],
        x + 28,
        c.py(Z[1]) + 72,
        { fill: SAT, a: rate },
      );
    }
    p.words("left out,\nuntil the\ndata settle", (c.px(b0) + c.px(piece[0][0] - 0.5)) / 2, c.y + c.h - 150, 400, {
      size: 29,
      weight: 560,
      fill: "#d5dbe2",
      align: "center",
      t: seg(t, said("t4", "leave"), said("t4", "leave") + 1),
      leading: 1.28,
    });
  }
  const inOutSoft = v => (v < 0.12 ? (v * v) / 0.24 : v > 0.88 ? 1 - (1 - v) ** 2 / 0.24 - 0 : lerp(0.06, 0.94, (v - 0.12) / 0.76));

  // ---------- The numbers of 2024
  const tower = (x, y, h, a) => {
    const k = h / 330,
      w = 62 * k,
      c = p.c;
    c.save();
    c.globalAlpha *= a;
    c.strokeStyle = "#7d8996";
    c.lineWidth = 3;
    c.lineJoin = "round";
    const side = v => w * (0.055 + 0.945 * Math.exp(-v * 4.6));
    for (const s of [-1, 1]) {
      c.beginPath();
      for (let v = 0; v <= 0.93; v += 0.03) c.lineTo(x + s * side(v), y - v * h);
      c.lineTo(x, y - h);
      c.stroke();
    }
    for (const v of [0.17, 0.35, 0.84]) {
      c.beginPath();
      c.moveTo(x - side(v) - 3, y - v * h);
      c.lineTo(x + side(v) + 3, y - v * h);
      c.stroke();
    }
    c.beginPath();
    c.arc(x, y, w * 0.62, Math.PI * 1.04, Math.PI * 1.96);
    c.stroke();
    c.restore();
  };
  function numbers(t) {
    const at = w => said("t5", w),
      a = smooth(seg(t, at("lost") - 0.4, at("lost") + 0.2)),
      year = inOut(seg(t, at("one") - 0.5, at("year") + 0.2)),
      get = smooth(seg(t, at("getting") - 0.2, at("getting") + 0.4)),
      log = smooth(seg(t, at("log") - 1.6, at("log") - 1)),
      both = smooth(seg(t, ends("t5") - 0.55, ends("t5") - 0.05));
    // The metres of the year, next to something whose height we know.
    p.text("2024", 150, 210, { size: 44, weight: 640, fill: soft, a: smooth(seg(t, cue("t5") - 0.15, cue("t5") + 0.35)) });
    p.rich(
      [
        [number(2.88 * out(seg(t, at("lost") - 0.2, at("metres") + 0.2)), 2), { weight: 690 }],
        [" m a day", { size: 48, weight: 520, fill: soft }],
      ],
      150,
      330,
      { size: 128, a },
    );
    const y = smooth(seg(t, at("one") - 0.5, at("one")));
    p.rich(
      [
        [number(1055 * year), { weight: 690 }],
        [" m in the whole year", { size: 48, weight: 520, fill: soft }],
      ],
      150,
      480,
      { size: 128, a: y },
    );
    const px = 0.62,
      x = 1500,
      top = 170;
    p.group({ a: y }, () => {
      p.line(
        [
          [x - 150, top],
          [x + 250, top],
        ],
        { stroke: SAT, width: 3 },
      );
      p.arrow(x - 110, top + 4, x - 110, top + 1055 * px * year, { stroke: SAT, width: 7, head: 26 });
      [0, 1, 2].forEach(n => tower(x + 70, top + (n + 1) * 330 * px, 330 * px, smooth(seg(year, 0.2 + n * 0.25, 0.45 + n * 0.25))));
      p.text("three Eiffel Towers", x + 70, top + 990 * px + 44, { size: 28, fill: soft, align: "center", a: smooth(seg(year, 0.8, 1)) });
    });
    // What it costs to climb back, and what the operator wrote down.
    const k = 1.62,
      b = (yy, v, name, colour, on, grow) => {
        p.text(name, 150, yy - 20, { size: 30, fill: soft, a: on });
        p.box(150, yy, Math.max(8, v * k * grow), 58, { r: 8, fill: colour, a: on });
        p.text(number(v * grow), 150 + v * k * grow + 20, yy + 43, { size: 48, weight: 680, a: on });
        return 150 + v * k * grow + 20 + p.width(number(v * grow), 48, 680);
      };
    const e1 = b(640, 548, "Needed to climb back", SUN, get, out(seg(t, at("getting") + 0.2, at("five") + 0.7)));
    p.text("mm/s", e1 + 12, 683, { size: 28, fill: soft, a: get });
    const e2 = b(800, 553, "Written in the operator's log", ink, log, out(seg(t, at("five", 1) - 0.2, at("five", 1) + 0.9)));
    p.text("mm/s", e2 + 12, 843, { size: 28, fill: soft, a: log * smooth(seg(t, at("five", 1) - 0.2, at("five", 1) + 0.4)) });
    p.text("Two separate sources, one per cent apart", 150, 930, { size: 34, weight: 600, fill: MODEL, a: both });
  }

  // ---------- 144 years of flight
  const pairs = [...data.agreement].map((d, k) => ({ d, k: hash(k + 0.31) })).sort((a, b) => a.k - b.k),
    plot = new Chart(p, { x: 330, y: 190, w: 760, h: 640, xs: [7, 1500], ys: [7, 1500], logX: true, logY: true });
  function scatter(t) {
    const come = smooth(seg(t, T6 + 0.1, T6 + 0.7)),
      from = said("t6", "sixteen") - 0.2,
      to = said("t6", "flight") + 0.5,
      agree = smooth(seg(t, said("t6", "hundred", 1) - 0.3, said("t6", "agree") + 0.2)),
      rest = smooth(seg(t, said("t6", "rest") - 0.2, said("t6", "rest") + 0.5)),
      shown = seg(t, from, to) * pairs.length;
    plot.gridY([10, 100, 1000], v => number(v), { a: come });
    for (const v of [10, 100, 1000])
      p.line(
        [
          [plot.px(v), plot.y],
          [plot.px(v), plot.y + plot.h],
        ],
        { stroke: line, width: 1.5, a: come, cap: "butt" },
      );
    plot.ticksX([10, 100, 1000], v => number(v), { a: come });
    p.text("What drag required, from the orbits (mm/s a year)", plot.x + plot.w / 2, plot.y + plot.h + 84, {
      size: 28,
      fill: soft,
      align: "center",
      a: come,
    });
    p.group({ a: come, x: 190, y: plot.y + plot.h / 2, r: -Math.PI / 2 }, () =>
      p.text("What the operator logged", 0, 0, { size: 28, fill: soft, align: "center" }),
    );
    p.line(
      [
        [plot.px(7), plot.py(7)],
        [plot.px(1500), plot.py(1500)],
      ],
      { stroke: ink, width: 2.5, a: come * 0.55, dash: [2, 9] },
    );
    p.group({ a: come, x: plot.px(1180), y: plot.py(1180) - 10, r: -Math.atan2(plot.h, plot.w) }, () =>
      p.text("the same", 0, -6, { size: 24, fill: soft, align: "center" }),
    );
    pairs.forEach(({ d: [, , need, log, good] }, n) => {
      const e = outBack(clamp((shown - n) / 6));
      if (e <= 0 || log < 7) return;
      const x = plot.px(need),
        y = plot.py(log);
      if (good) p.dot(x, y, 9 * e, { fill: agree > 0 ? mix(agree) : "#8c97a4", stroke: back, width: 2 });
      else p.dot(x, y, 8 * e, { stroke: rest > 0.5 ? RED : "#8c97a4", fill: back, width: 3, a: lerp(1, 0.75, agree) });
    });
    const x = 1230;
    p.rich(
      [
        [String(Math.round(16 * out(seg(t, from, from + 0.7)))), { weight: 690, size: 92 }],
        ["  satellites", { fill: soft }],
      ],
      x,
      300,
      { size: 40, a: come },
    );
    p.rich(
      [
        [String(Math.round(144 * seg(t, from, to))), { weight: 690, size: 92 }],
        ["  years of flight", { fill: soft }],
      ],
      x,
      410,
      { size: 40, a: come },
    );
    p.dot(x + 14, 512, 12, { fill: MODEL, a: agree });
    p.rich(
      [
        ["119", { weight: 690, size: 64 }],
        ["  agree", { fill: soft }],
      ],
      x + 46,
      534,
      { size: 40, a: agree },
    );
    p.text("typically to within 10 %", x + 48, 584, {
      size: 32,
      fill: soft,
      a: smooth(seg(t, said("t6", "typically") - 0.2, said("t6", "typically") + 0.4)),
    });
    p.dot(x + 14, 672, 10, { stroke: RED, width: 3, fill: back, a: rest });
    p.rich(
      [
        ["25", { weight: 690, size: 64 }],
        ["  were doing something else", { fill: soft }],
      ],
      x + 46,
      694,
      { size: 40, a: rest },
    );
    p.text("changing orbit, for example", x + 48, 744, {
      size: 32,
      fill: soft,
      a: smooth(seg(t, said("t6", "changing") - 0.4, said("t6", "changing") + 0.2)),
    });
    ["13 of them logged next to nothing, or a net fall,", "and lie outside the chart"].forEach((text, n) =>
      p.text(text, x + 48, 796 + n * 32, { size: 24, fill: faint, a: smooth(seg(t, said("t6", "doing") - 0.4, said("t6", "doing") + 0.2)) }),
    );
  }
  const mix = a => {
    const c = [
      [140, 151, 164],
      [79, 216, 176],
    ];
    return `rgb(${c[0].map((v, k) => Math.round(lerp(v, c[1][k], a))).join(",")})`;
  };

  // ---------- What follows from it
  function follows(t) {
    const a = smooth(seg(t, T7 + 0.2, T7 + 0.8)),
      b = smooth(seg(t, said("t7", "predict", 1) - 0.4, said("t7", "predict", 1) + 0.3)),
      y = 520;
    p.group({ a, x: 480, y: y - 60 }, () => {
      p.line(
        [
          [-170, -110],
          [170, 90],
        ],
        { stroke: SAT, width: 9 },
      );
      craftIcon(p, lerp(-150, 130, inOut(seg(t, T7 + 0.4, ends("t7") + 0.4))), lerp(-138, 26, inOut(seg(t, T7 + 0.4, ends("t7") + 0.4))), 1.25, {
        tilt: 0.42,
      });
    });
    p.text("How fast it sinks", 480, y + 150, { size: 50, weight: 640, align: "center", a });
    p.arrow(800, y - 60, 1120, y - 60, { stroke: ink, width: 7, head: 28, a: b, part: b });
    p.group({ a: b, x: 1440, y: y - 60 }, () => {
      p.box(-88, -120, 176, 220, { r: 34, stroke: "#8794a3", width: 5 });
      const h = lerp(190, 70, inOut(seg(t, said("t7", "predict", 1), ends("t7") + 0.6)));
      p.box(-73, 85 - h, 146, h, { r: 22, fill: SUN });
      p.box(-26, -146, 52, 24, { r: 6, fill: "#8794a3" });
    });
    p.text("What it has to spend", 1440, y + 150, { size: 50, weight: 640, align: "center", a: b });
  }
  return cut([
    [0, tracking],
    [T2, lap],
    [T3, portrait],
    [SAW, saw],
    [T5, numbers],
    [T6, scatter],
    [T7, follows],
  ]);
}
