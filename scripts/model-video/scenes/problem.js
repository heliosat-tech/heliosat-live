// 1. A little air, every day: the satellite, the air that it meets, the orbit that sinks and the propellant that runs out.
import { W, H, ink, soft, faint, back, SUN, SAT, RED, clamp, lerp, seg, smooth, inOut, out, pulse, hash, number } from "../engine.js";
import { THREE, view, earth, air, stars, onScreen, fromInertial } from "../space.js";
import { brand } from "../parts.js";
import { flight } from "../flight.js";

export async function make({ p, ctx, cue, said, times }) {
  const { shot, flare, stream, craft, fire, ball, draw, lens } = await flight({ p, ctx });
  // The whole Earth, for the orbit that sinks.
  const far = new THREE.Scene(),
    globe = await earth({ day: "/assets/day.jpg", night: "/assets/night.jpg", clouds: "/assets/clouds.jpg", detail: 0.35 }),
    halo = air({ top: 1.022, power: 3, strength: 1.1 });
  far.add(stars(2600), globe, halo);
  const wide = new THREE.PerspectiveCamera(30, W / H, 0.01, 200);

  const P1 = 0,
    P2 = cue("p2") - 0.35,
    P3 = cue("p3") - 0.35,
    P4 = cue("p4") - 0.3,
    P5 = cue("p5") - 0.35,
    CARD = times.card.start - 0.5;

  /** Sunrise, from behind the satellite. */
  function sunrise(t) {
    const e = seg(t, 0, P2 + 1),
      climb = (lerp(-28.9, -22.5, smooth(e)) * Math.PI) / 180,
      lit = smooth(seg((climb * 180) / Math.PI, -28, -25.6)),
      k = inOut(seg(t, 0, P2 + 2));
    const s = shot({
      lat: 39 + t * 0.12,
      lon: 1 + t * 0.2,
      heading: 58,
      at: [lerp(-15, -11.2, k), lerp(3.1, 2.5, k), lerp(8.6, 7, k)],
      to: [lerp(6, 3.6, k), lerp(-2, -1.35, k), lerp(-1.2, -0.7, k)],
      fov: 42,
      sun: [Math.cos(climb), Math.sin(climb), -0.14],
      power: 0.06 + 1.1 * lit,
      ground: 0.2 + 0.35 * lit,
      tint: "#a8998f",
      dawn: 0.35 + 0.65 * smooth(seg((climb * 180) / Math.PI, -29, -27)),
    });
    craft.userData.wing.rotation.z = -0.9;
    draw.world();
    flare(s.sun, lit * 0.9, 0.9);
    draw.near();
    const at = onScreen(new THREE.Vector3(0, -1.6, 0), lens),
      a = pulse(t, said("p1", "hundred") - 0.1, P2 - 0.1, 0.6),
      down = out(seg(t, said("p1", "hundred") - 0.1, said("p1", "ground")));
    if (a > 0) {
      p.line(
        [
          [at.x, at.y + 26],
          [at.x, H - 40],
        ],
        { stroke: ink, width: 2.5, dash: [3, 11], a: a * 0.75, part: down },
      );
      p.text("800 km", at.x + 30, 800, { size: 64, weight: 640, a: a * down });
      p.text("above the ground", at.x + 32, 844, { size: 28, fill: soft, a: a * down });
    }
  }
  /** The air that it meets, from the side. */
  function meeting(t) {
    const k = inOut(seg(t, P2, P3 + 0.6));
    shot({
      lat: 41 + t * 0.12,
      lon: 6 + t * 0.2,
      heading: 60,
      at: [lerp(5.2, 8.6, k), lerp(2.0, 1.5, k), lerp(16.5, 14, k)],
      to: [lerp(2.6, 3.9, k), -1.3, 0],
      fov: 40,
      sun: [0.55, 0.62, 0.66],
      power: 1,
      ground: 0.8,
    });
    craft.userData.wing.rotation.z = -0.55;
    draw.world();
    const a = smooth(seg(t, said("p2", "there") - 0.5, said("p2", "air")));
    stream(t, { front: false, a });
    draw.near();
    stream(t, { front: true, a });
    const v = seg(t, said("p2", "crosses") - 0.1, said("p2", "seven") + 0.4),
      b = pulse(t, said("p2", "crosses") - 0.2, P3, 0.5, 0.3);
    if (b > 0) {
      const x = 1210,
        y = 330;
      p.text(number(7.5 * out(v), 1), x + p.width("7.5", 150, 660), y, { size: 150, weight: 660, align: "right", a: b, halo: 14 });
      p.text("km/s", x + 8 + p.width("7.5", 150, 660), y, { size: 54, weight: 560, fill: soft, a: b });
      p.text("Barcelona to Paris in under two minutes", x + 6, y + 58, {
        size: 30,
        fill: soft,
        a: b * smooth(seg(t, said("p2", "seven"), said("p2", "seven") + 0.7)),
      });
    }
  }
  /** The orbit that sinks. */
  const ring = (() => {
    const inc = (98.6 * Math.PI) / 180,
      node = 0.75;
    return (u, r) =>
      fromInertial([
        Math.cos(node) * Math.cos(u) - Math.sin(node) * Math.sin(u) * Math.cos(inc),
        Math.sin(node) * Math.cos(u) + Math.cos(node) * Math.sin(u) * Math.cos(inc),
        Math.sin(u) * Math.sin(inc),
      ]).multiplyScalar(r);
  })();
  const behind = v => {
    const from = wide.position,
      d = v.clone().sub(from),
      s = -from.dot(d) / d.lengthSq();
    return s > 0 && s < 1 && from.clone().addScaledVector(d, s).length() < 1;
  };
  function sinking(t) {
    const k = seg(t, P3 - 0.2, P4 + 0.5),
      turn = 0.25 + 0.14 * k;
    wide.position.set(Math.cos(turn) * 5.75, 1.35, Math.sin(turn) * 5.75);
    wide.lookAt(0, 0.02, 0);
    wide.setViewOffset(W, H, -210, 0, W, H);
    wide.updateMatrixWorld();
    const s = new THREE.Vector3(0.62, 0.28, 0.72).normalize();
    globe.userData.sun.copy(s);
    halo.userData.uniforms.uSun.value.copy(s);
    globe.rotation.y = 0.1;
    ctx.drawImage(view(far, wide), 0, 0);
    const laps = 7.2,
      fall = out(seg(t, P3 + 0.1, P4 + 0.6)) * laps,
      radius = u => 1.42 - 0.25 * (u / laps) ** 1.25,
      points = [];
    for (let u = 0; u <= fall; u += 0.012) points.push([u, ring(u * 2 * Math.PI, radius(u))]);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    for (let k2 = 1; k2 < points.length; k2++) {
      const [u, v] = points[k2],
        a = onScreen(points[k2 - 1][1], wide),
        b = onScreen(v, wide),
        old = fall - u;
      ctx.globalAlpha = (behind(v) ? 0.07 : 1) * (old < 0.8 ? lerp(1, 0.34, old / 0.8) : 0.34 * Math.max(0.35, 1 - (old - 0.8) / 7));
      ctx.strokeStyle = SAT;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
    const v = points.at(-1)?.[1];
    if (v && !behind(v)) {
      const at = onScreen(v, wide);
      p.glow(at.x, at.y, 46, SAT, 0.9);
      p.dot(at.x, at.y, 7, { fill: "#fff" });
    }
    const a = smooth(seg(t, P3 + 0.4, P3 + 1));
    p.words("Day after day,\na little lower", 150, 470, 660, { size: 58, weight: 640, t: seg(t, P3 + 0.3, P3 + 1.6), leading: 1.16 });
    p.text("Fall exaggerated so that it can be seen", 152, 640, { size: 25, fill: faint, a });
  }
  /** Climbing back, until the tank is empty. */
  function climbing(t) {
    const go = P4 + 0.25,
      dry = said("p4", "runs"),
      over2 = said("p4", "mission"),
      k = seg(t, P4, P5 + 0.5),
      burns = [0, 1, 2].map(n => go + 0.15 + (n * (dry - go - 0.1)) / 3),
      len = 0.62;
    const power = clamp(
        burns.reduce((v, b) => v + smooth(seg(t, b, b + 0.12)) * (1 - smooth(seg(t, b + len, b + len + 0.25))), 0) +
          (t > dry ? pulse(t, dry, dry + 0.55, 0.05, 0.5) * 0.45 * (hash(Math.floor(t * 30)) > 0.45 ? 1 : 0.15) : 0),
      ),
      end = smooth(seg(t, over2 - 0.2, over2 + 0.7));
    const shake = power * 0.012;
    shot({
      lat: 47,
      lon: 12 + t * 0.2,
      heading: 60,
      at: [lerp(-8.8, -7.4, k) + (hash(t * 30) - 0.5) * shake, 3.0 + (hash(t * 30 + 0.5) - 0.5) * shake, lerp(12.2, 13.4, k)],
      to: [-3.6, -0.75, 0],
      fov: 40,
      sun: [0.3, 0.6, 0.8],
      power: 1 - 0.62 * end,
      ground: 0.8 - 0.55 * end,
    });
    craft.userData.wing.rotation.z = -0.8;
    ball.userData.uniforms.uDim.value = 1 - 0.55 * end;
    draw.world();
    ball.userData.uniforms.uDim.value = 1;
    fire.visible = power > 0.01;
    fire.userData.uniforms.uTime.value = t;
    fire.userData.uniforms.uPower.value = power * 1.5;
    draw.near();
    fire.visible = false;
    if (power > 0.02)
      for (const [y, z] of [
        [-0.34, 0.42],
        [0.36, 0.42],
      ]) {
        const at = onScreen(new THREE.Vector3(-2.1, y, z), lens);
        p.glow(at.x, at.y, 150, "#7fb2ff", 0.32 * power);
      }
    // Altitude, which draws a saw, and the tank, which goes down with every climb.
    const a = pulse(t, P4 + 0.15, P5 + 0.1, 0.5, 0.35),
      x = 150,
      y = 210,
      w = 640,
      h = 190,
      from = go - 0.55,
      to = over2 + 1.1,
      corners = [
        [from, 0.86],
        ...burns.flatMap(b => [
          [b, 0.5],
          [b + len, 0.86],
        ]),
        [to, 0.02],
      ],
      xy = ([when, level]) => [x + ((when - from) / (to - from)) * w, y + h * (1 - level)];
    const drawn = corners.filter(([when]) => when <= t),
      next = corners[drawn.length];
    if (next && drawn.length) {
      const last = drawn.at(-1),
        f = (t - last[0]) / (next[0] - last[0]);
      drawn.push([t, lerp(last[1], next[1], f)]);
    }
    let tank = 1 - burns.reduce((sum, b) => sum + 0.325 * seg(t, b, b + len), 0);
    tank = Math.max(t > dry + 0.4 ? 0 : 0.03, tank);
    p.group({ a }, () => {
      p.text("Altitude", x, y - 26, { size: 26, fill: soft });
      p.line(
        [
          [x, y + h + 20],
          [x + w, y + h + 20],
        ],
        { stroke: "#5a6470", width: 1.5 },
      );
      const pts = drawn.map(xy),
        last = xy(corners.at(-2));
      p.line(pts, { stroke: SAT, width: 5 });
      if (t > corners.at(-2)[0] && t > dry) p.line([last, pts.at(-1)], { stroke: RED, width: 5, a: smooth(seg(t, dry, dry + 0.4)) });
      if (pts.length) p.dot(...pts.at(-1), 8, { fill: "#fff" });
      const ty = 560,
        tw = 640;
      p.text("Propellant", x, ty - 24, { size: 26, fill: soft });
      p.box(x, ty, tw, 46, { r: 23, fill: "rgba(9,11,14,.55)", stroke: "#5a6470" });
      const low = tank < 0.26;
      if (tank > 0.001) p.box(x + 5, ty + 5, Math.max(36, (tw - 10) * tank), 36, { r: 18, fill: low ? RED : SUN });
      p.text(tank < 0.001 ? "Empty" : `${Math.round(tank * 100)} %`, x + tw - 22, ty + 33, {
        size: 26,
        weight: 640,
        align: "right",
        fill: tank > 0.86 ? back : tank < 0.001 ? RED : ink,
      });
    });
  }
  /** The two questions of the work. */
  function asking(t) {
    const k = seg(t, P5, CARD + 0.6),
      at = [lerp(-14, -19, k), lerp(2.2, 3.2, k), lerp(-8, -10.5, k)],
      s = shot({
        lat: 52,
        lon: 20 + t * 0.12,
        heading: 75,
        at,
        to: [3.2, -2.6, lerp(-3.6, -4.6, k)],
        fov: 40,
        sun: [-at[0], 0.75 - at[1] * lerp(1, 0.9, k), 0.4 - at[2]],
        power: 1,
        ground: 0.5,
      });
    craft.userData.wing.rotation.z = -0.2;
    draw.world();
    flare(s.sun, 0.75, 0.75);
    draw.near();
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 1250, 0);
    g.addColorStop(0, "rgba(9,11,14,.86)");
    g.addColorStop(1, "rgba(9,11,14,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    p.words("How much propellant\nwill it need?", 150, 400, 1100, {
      size: 76,
      weight: 660,
      leading: 1.14,
      t: seg(t, cue("p5") + 0.1, cue("p5") + 1.5),
    });
    p.words("Can we work it out\nwith nothing but public data?", 150, 640, 1000, {
      size: 44,
      weight: 520,
      fill: "#ffd3a1",
      leading: 1.25,
      t: seg(t, said("p5", "can") - 0.1, said("p5", "can") + 1.5),
    });
  }
  function card(t) {
    const k = seg(t, CARD, times.card.end + 0.6),
      e = out(seg(t, CARD + 0.3, CARD + 1.7)),
      climb = (lerp(-27.6, -25.9, k) * Math.PI) / 180;
    const s = shot({
      lat: 44,
      lon: 18,
      heading: 80,
      at: [-10, 0, 0],
      to: [0, lerp(-3.1, -3.35, k), 0],
      fov: 46,
      sun: [Math.cos(climb), Math.sin(climb), 0.0],
      power: 1,
      ground: 0.5,
      dawn: 1,
    });
    draw.world();
    flare(s.sun, 0.55 + 0.4 * k, 1.15);
    brand(p, W / 2, 218, 1.25, { a: e });
    p.group({ a: e, s: lerp(0.965, 1, e), ox: W / 2, oy: 400 }, () =>
      p.text("The cost of staying in orbit", W / 2, 408, { size: 124, weight: 680, align: "center" }),
    );
    p.text("The model behind this page, from the Sun to the tank", W / 2, 482, {
      size: 38,
      weight: 480,
      fill: "#d5dbe2",
      align: "center",
      a: smooth(seg(t, CARD + 1, CARD + 2)),
    });
  }

  const shots = [
      [P1, sunrise],
      [P2, meeting],
      [P3, sinking],
      [P4, climbing],
      [P5, asking],
      [CARD, card],
    ],
    CROSS = 0.45;
  return t => {
    const n = shots.findLastIndex(([from]) => t >= from),
      into = n > 0 ? smooth(seg(t, shots[n][0], shots[n][0] + CROSS)) : 1;
    if (into < 1) {
      shots[n - 1][1](t);
      const c = ctx.canvas,
        keep = copy(c);
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, W, H);
      shots[n][1](t);
      ctx.save();
      ctx.globalAlpha = 1 - into;
      ctx.drawImage(keep, 0, 0);
      ctx.restore();
    } else shots[Math.max(0, n)][1](t);
    const dark = 1 - smooth(seg(t, 0.2, 2));
    if (dark > 0) {
      ctx.save();
      ctx.globalAlpha = dark;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  };
}
let spare = null;
function copy(canvas) {
  spare ??= Object.assign(document.createElement("canvas"), { width: W, height: H });
  spare.getContext("2d").drawImage(canvas, 0, 0);
  return spare;
}
