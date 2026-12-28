// The satellite with the Earth below, as several chapters film it: the shot, the light of the Sun, the thrusters and the air.
import { W, H, SUN, AIR, clamp, hash } from "./engine.js";
import { THREE, EARTH_KM, view, earth, air, stars, satellite, flame, lights, reflections, over, onScreen } from "./space.js";

let made = null;
/** Only one, for every chapter. */
export const flight = kit => (made ??= build(kit));
async function build({ p, ctx }) {
  // The Earth seen from 800 km, and the satellite in metres, each with its own camera: both look the same way.
  const world = new THREE.Scene(),
    ball = await earth({
      day: "/assets/day-europe.jpg",
      night: "/assets/night-europe.jpg",
      clouds: "/assets/clouds.jpg",
      area: [-50, -5, 70, 80],
      detail: 1,
      segments: 512,
      haze: 0.42,
      warm: 1,
    }),
    glow = air({ top: 1.035, power: 3.4, strength: 1.25 }),
    sky = stars(3200);
  world.add(sky, ball, glow);
  const eye = new THREE.PerspectiveCamera(40, W / H, 0.002, 200);
  const near = new THREE.Scene(),
    craft = satellite(),
    fire = flame(),
    light = lights([1, 0.2, 0.3]);
  near.add(craft, fire, light);
  fire.visible = false;
  reflections(near, { strength: 0.9 });
  const lens = new THREE.PerspectiveCamera(40, W / H, 0.05, 400);

  /** Both views from the same place. `at` is where the camera is, in metres from the satellite, and `to` where it looks. */
  function shot({ lat, lon, heading, at, to = [0, 0, 0], fov = 40, sun, power = 1, ground = 0.5, km = 800, roll = 0, tint = "#6fa0e6", dawn = 0 }) {
    const place = over(lat, lon, heading);
    lens.position.set(...at);
    lens.up.set(Math.sin(roll), Math.cos(roll), 0);
    lens.lookAt(...to);
    lens.fov = eye.fov = fov;
    lens.updateProjectionMatrix();
    eye.updateProjectionMatrix();
    lens.updateMatrixWorld();
    eye.quaternion.copy(place.turn).multiply(lens.quaternion);
    eye.position.copy(place.up).multiplyScalar(1 + km / EARTH_KM);
    eye.updateMatrixWorld();
    sky.position.copy(eye.position);
    const s = new THREE.Vector3(...sun).normalize(),
      real = s.clone().applyQuaternion(place.turn);
    ball.userData.sun.copy(real);
    glow.userData.uniforms.uSun.value.copy(real);
    light.userData.sun.position.copy(s).multiplyScalar(50);
    light.userData.sun.intensity = 3.6 * power;
    light.userData.ground.intensity = ground;
    light.userData.ground.groundColor.set(tint);
    glow.userData.uniforms.uBack.value = dawn;
    near.environmentIntensity = 0.12 + 0.75 * power;
    return {
      sun: onScreen(eye.position.clone().addScaledVector(real, 50), eye),
      ahead: new THREE.Vector3(0, 0, -1).applyQuaternion(lens.quaternion).dot(s),
    };
  }
  /** The Sun as the camera sees it, with its halo. */
  function flare(at, a, size = 1) {
    if (a <= 0) return;
    p.glow(at.x, at.y, 760 * size, "#ff9d4d", 0.42 * a);
    p.glow(at.x, at.y, 300 * size, "#ffd9a0", 0.8 * a);
    p.glow(at.x, at.y, 70 * size, "#ffffff", a);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(at.x, at.y);
    ctx.scale(1, 0.012);
    ctx.translate(-at.x, -at.y);
    p.glow(at.x, at.y, 900 * size, "#ffcf98", 0.7 * a);
    ctx.restore();
  }

  // The air: always the same molecules, which arrive from the front. Those that meet the satellite bounce off it.
  const molecules = Array.from({ length: 620 }, (_, k) => ({
    x: hash(k + 0.11) * 60,
    y: (hash(k + 0.23) - 0.5) * 17,
    z: (hash(k + 0.37) - 0.5) * 24,
    v: 0.92 + 0.16 * hash(k + 0.51),
    k,
  }));
  const body = m => Math.abs(m.y) < 0.95 && Math.abs(m.z) < 0.78,
    point = new THREE.Vector3();
  function stream(t, { front, speed = 26, a = 1, trail = 0.05, share = 1 }) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const m of molecules) {
      if (m.z > 0 !== front || hash(m.k + 0.93) > share) continue;
      let x = 30 - ((m.x + t * speed * m.v) % 60),
        y = m.y,
        z = m.z,
        hit = body(m) && x < 1.8;
      if (hit) {
        const gone = 1.8 - x;
        if (gone > 9) continue;
        const turn = hash(m.k + 0.7) * 6.283;
        x = 1.8 + gone * 0.22 * (0.4 + hash(m.k + 0.8));
        y += Math.sin(turn) * gone * 0.55;
        z += Math.cos(turn) * gone * 0.55;
      }
      const here = onScreen(point.set(x, y, z), lens);
      if (!here.front || here.x < -80 || here.x > W + 80 || here.y < -40 || here.y > H + 40) continue;
      const before = hit ? here : onScreen(point.set(x + speed * trail, y, z), lens),
        far = point.set(x, y, z).distanceTo(lens.position),
        b = a * clamp(1.35 - far / 34, 0.1, 1) * Math.min(1, (30 - Math.abs(x)) / 6),
        size = clamp(26 / far, 0.8, 3.4);
      if (hit) {
        const c = 1 - (1.8 - (30 - ((m.x + t * speed * m.v) % 60))) / 9;
        p.dot(here.x, here.y, size * 1.5, { fill: SUN, a: b * c });
        continue;
      }
      ctx.globalAlpha = b * 0.55;
      ctx.strokeStyle = AIR;
      ctx.lineWidth = size * 0.8;
      ctx.beginPath();
      ctx.moveTo(before.x, before.y);
      ctx.lineTo(here.x, here.y);
      ctx.stroke();
      ctx.globalAlpha = b;
      ctx.fillStyle = "#cfe5ff";
      ctx.beginPath();
      ctx.arc(here.x, here.y, size, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  const draw = { world: () => ctx.drawImage(view(world, eye), 0, 0), near: () => ctx.drawImage(view(near, lens), 0, 0) };
  return { shot, flare, stream, craft, fire, ball, draw, lens, eye, near, light };
}
