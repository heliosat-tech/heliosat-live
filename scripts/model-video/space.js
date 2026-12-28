// The three-dimensional pieces: the Earth with its day, its night and its clouds, the satellite, the orbits and the spheres.
// Everything is drawn with three.js on a canvas of its own, which the scenes then place in the frame.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { W, H, hash } from "./engine.js";

export { THREE };
export const EARTH_KM = 6378.137;
const loader = new THREE.TextureLoader(),
  textures = new Map();
/** Loads a picture once. `colour` for those that are looked at, not measured. */
export function texture(url, { colour = true, wrap = true } = {}) {
  if (!textures.has(url))
    textures.set(
      url,
      new Promise((done, fail) =>
        loader.load(
          url,
          t => {
            if (colour) t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = 8;
            if (wrap) t.wrapS = THREE.RepeatWrapping;
            done(t);
          },
          undefined,
          () => fail(new Error("missing " + url)),
        ),
      ),
    );
  return textures.get(url);
}

let renderer = null;
/** One renderer for everything: each view is drawn and copied at once. */
export function view(scene, camera, { width = W, height = H, clear = true } = {}) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
  }
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
  if (camera.isPerspectiveCamera && Math.abs(camera.aspect - width / height) > 1e-4) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  renderer.autoClear = clear;
  renderer.render(scene, camera);
  return renderer.domElement;
}

/** What the metal of the satellite reflects: a blue Earth below, a dark sky above and a bright Sun. */
export function reflections(scene, { ground = [0.3, 0.37, 0.47], sun = [1, 0.5, 0.6], strength = 1 } = {}) {
  if (!renderer) view(new THREE.Scene(), new THREE.PerspectiveCamera(), { width: 64, height: 36 });
  const room = new THREE.Scene();
  room.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(10, 64, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { uGround: { value: new THREE.Vector3(...ground) }, uSun: { value: new THREE.Vector3(...sun).normalize() } },
        vertexShader:
          "varying vec3 vAt; void main(){ vAt = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader:
          "uniform vec3 uGround, uSun; varying vec3 vAt; void main(){ vec3 d = normalize(vAt); float low = smoothstep(.05, -.45, d.y); vec3 c = mix(vec3(.012, .016, .026), uGround, low) + uGround * 1.6 * exp(-pow((d.y + .30) * 9., 2.)); float s = max(dot(d, uSun), 0.); c += vec3(1., .93, .82) * (pow(s, 900.) * 60. + pow(s, 40.) * 1.1); gl_FragColor = vec4(c, 1.); }",
      }),
    ),
  );
  const maker = new THREE.PMREMGenerator(renderer),
    made = maker.fromScene(room, 0.01);
  scene.environment = made.texture;
  scene.environmentIntensity = strength;
  maker.dispose();
}
/** The local axes over a point of the Earth: x is the way it flies, y is up and z is to the right of the flight. */
export function over(lat, lon, heading) {
  const [f, l, h] = [lat, lon, heading].map(v => (v * Math.PI) / 180),
    up = new THREE.Vector3(Math.cos(f) * Math.cos(l), Math.sin(f), -Math.cos(f) * Math.sin(l)),
    east = new THREE.Vector3(-Math.sin(l), 0, -Math.cos(l)),
    north = new THREE.Vector3(-Math.sin(f) * Math.cos(l), Math.cos(f), Math.sin(f) * Math.sin(l));
  const ahead = north.multiplyScalar(Math.cos(h)).addScaledVector(east, Math.sin(h)),
    side = new THREE.Vector3().crossVectors(ahead, up);
  return { up, ahead, side, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ahead, up, side)) };
}
/** From the axes of the satellite, or of any orbit in the usual inertial axes, to those of three.js. */
export const fromInertial = ([x, y, z]) => new THREE.Vector3(x, z, -y);

// ---------- The Earth
const earthVertex = /* glsl */ `varying vec2 vUv; varying vec3 vNormal, vPlace; void main(){ vUv = uv; vNormal = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.); vPlace = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`;
const noise = /* glsl */ `
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float v = 0., a = .5; for (int k = 0; k < 5; k++) { v += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return v; }`;
/** `area` is the piece of the world that the map covers, as [west, south, east, north] in degrees. */
export async function earth({ day, night, clouds, area = [-180, -90, 180, 90], detail = 0, segments = 256, haze = 1, warm = 0.3 }) {
  const whole = area[2] - area[0] >= 360,
    [d, n, c] = await Promise.all([
      texture(day, { wrap: whole }),
      night && texture(night, { wrap: whole }),
      clouds && texture(clouds, { colour: false }),
    ]);
  const group = new THREE.Group(),
    sun = new THREE.Vector3(1, 0, 0);
  const uniforms = {
    uDay: { value: d },
    uNight: { value: n },
    uClouds: { value: c },
    uSun: { value: sun },
    uShift: { value: 0 },
    uDetail: { value: detail },
    uAmbient: { value: 0.015 },
    uLights: { value: n ? 1 : 0 },
    uCloud: { value: c ? 1 : 0 },
    uDim: { value: 1 },
    uArea: { value: new THREE.Vector4((area[0] + 180) / 360, (area[1] + 90) / 180, (area[2] + 180) / 360, (area[3] + 90) / 180) },
    uGlow: { value: 1.5 },
    uHaze: { value: haze },
    uWarm: { value: warm },
  };
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(1, segments, segments / 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: earthVertex,
      fragmentShader: /* glsl */ `
    uniform sampler2D uDay, uNight, uClouds; uniform vec3 uSun; uniform vec4 uArea; uniform float uShift, uDetail, uAmbient, uLights, uCloud, uDim, uGlow, uHaze, uWarm; varying vec2 vUv; varying vec3 vNormal, vPlace; ${noise}
    void main(){
      vec3 N = normalize(vNormal), V = normalize(cameraPosition - vPlace); float lit = dot(N, uSun);
      vec2 at = (vUv - uArea.xy) / (uArea.zw - uArea.xy); vec3 ground = texture2D(uDay, at).rgb;
      float sea = smoothstep(.02, .10, ground.b - ground.r * .92) * (1. - smoothstep(.22, .5, ground.r));
      ground = pow(ground, vec3(.92)) * vec3(1.02, 1.03, 1.1);
      float cloud = 0.; if (uCloud > .5) { cloud = texture2D(uClouds, vUv + vec2(uShift, 0.)).r; if (uDetail > 0.) { vec3 q = N * 210.; float f = fbm(q) * .6 + fbm(q * 3.7) * .4; cloud += (f - .5) * .55 * uDetail * smoothstep(.12, .5, cloud) * (1.25 - cloud); } cloud = pow(smoothstep(.16, 1.02, cloud), 1.25); }
      float day = smoothstep(-.08, .22, lit), warm = smoothstep(-.12, .02, lit) * (1. - smoothstep(.02, .28, lit));
      vec3 H2 = normalize(V + uSun); float shine = pow(max(dot(N, H2), 0.), 90.) * sea * (1. - cloud) * .55 + pow(max(dot(N, H2), 0.), 14.) * sea * (1. - cloud) * .06;
      vec3 col = mix(ground, vec3(.96, .97, 1.), cloud * .9) * (uAmbient + day * (.18 + .95 * max(lit, 0.))) + vec3(1., .93, .8) * shine * day;
      col += vec3(1., .42, .16) * warm * (.10 + .22 * cloud) * day * uWarm;
      if (uLights > .5) { vec3 l = texture2D(uNight, at).rgb; col += pow(l, vec3(1.5)) * vec3(1.35, 1.05, .72) * uGlow * (1. - day) * (1. - cloud * .75); }
      float rim = pow(1. - max(dot(N, V), 0.), 3.2); col += vec3(.24, .5, .98) * rim * (.05 + .85 * day) * uHaze;
      gl_FragColor = vec4(pow(col * uDim, vec3(1. / 2.2)), 1.);
    }`,
    }),
  );
  group.add(ball);
  group.userData = { uniforms, sun };
  return group;
}
/** The glow of the air: brighter where the Sun shines, and as tall and as strong as the scene says. */
export function air({ top = 1.03, colour = [0.33, 0.6, 1], power = 3.2, strength = 1, sun = new THREE.Vector3(1, 0, 0), night = 0.06 } = {}) {
  const uniforms = {
    uSun: { value: sun },
    uTop: { value: top },
    uColour: { value: new THREE.Vector3(...colour) },
    uPower: { value: power },
    uStrength: { value: strength },
    uNight: { value: night },
    uBack: { value: 0 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 192, 96),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `uniform float uTop; varying vec3 vPlace; void main(){ vec4 p = modelMatrix * vec4(position * uTop, 1.); vPlace = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: /* glsl */ `uniform vec3 uSun, uColour; uniform float uTop, uPower, uStrength, uNight, uBack; varying vec3 vPlace;
      void main(){ vec3 V = normalize(vPlace - cameraPosition); float along = -dot(cameraPosition, V); vec3 near = cameraPosition + V * along; float h = (length(near) - 1.) / (uTop - 1.);
        float density = h < 0. ? 1. : pow(max(1. - h, 0.), uPower), ahead = max(dot(V, uSun), 0.); float lit = dot(normalize(near), uSun), day = uNight + (1. - uNight) * smoothstep(-.25, .35, lit);
        vec3 col = uColour + vec3(.75, .18, -.25) * smoothstep(-.2, 0., lit) * (1. - smoothstep(0., .22, lit)) * .55; float near2 = pow(ahead, 18.) * uBack, wide2 = pow(ahead, 5.) * uBack; col = mix(col, vec3(1.15, .50, .14), near2 * smoothstep(.55, .0, h) * .85); col = mix(col, vec3(.26, .50, 1.05), wide2 * smoothstep(.10, .6, h) * .6); day = max(day, .10 * uBack + wide2 * .55 + near2 * .5); float a = density * day * uStrength; gl_FragColor = vec4(max(col, 0.) * a, a); }`,
    }),
  );
  mesh.userData = { uniforms };
  mesh.renderOrder = 2;
  return mesh;
}
/** Stars, the same ones always. */
export function stars(count = 2600, radius = 60) {
  const place = new Float32Array(count * 3),
    shade = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) {
    const z = hash(k) * 2 - 1,
      a = hash(k + 0.5) * Math.PI * 2,
      r = Math.sqrt(1 - z * z),
      b = 0.12 + 0.88 * hash(k + 0.25) ** 7;
    place.set([r * Math.cos(a) * radius, z * radius, r * Math.sin(a) * radius], k * 3);
    const tint = hash(k + 0.75);
    shade.set([b * (0.9 + 0.1 * tint), b * 0.95, b * (1.05 - 0.12 * tint)], k * 3);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.BufferAttribute(place, 3));
  shape.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  return new THREE.Points(
    shape,
    new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }),
  );
}

// ---------- The satellite, after the published sizes of Sentinel-3A. In metres: x is the way it flies, y is up and z is the side of the panel.
function cells(w, h, across, down) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = "#0a1230";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < across; i++)
    for (let j = 0; j < down; j++) {
      const v = hash(i * 31 + j);
      g.fillStyle = `rgb(${20 + v * 12},${34 + v * 20},${92 + v * 34})`;
      g.fillRect((i * w) / across + 2, (j * h) / down + 2, w / across - 4, h / down - 4);
      g.fillStyle = "rgba(200,215,255,.16)";
      g.fillRect((i * w) / across + (w / across) * 0.33, (j * h) / down + 2, 1.5, h / down - 4);
      g.fillRect((i * w) / across + (w / across) * 0.66, (j * h) / down + 2, 1.5, h / down - 4);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Crumpled foil: small flat facets, each one tilted its own way, so that each reflects something else. */
function facets(across = 22, tilt = 0.17, size = 512) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"),
    image = g.createImageData(size, size),
    cell = size / across,
    seed = (i, j, n) => hash((((i % across) + across) % across) * 57.3 + (((j % across) + across) % across) * 13.7 + n);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = Math.floor(x / cell),
        j = Math.floor(y / cell);
      let best = 1e9,
        second = 1e9,
        tx = 0,
        ty = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const px = (i + a + seed(i + a, j + b, 0.1)) * cell,
            py = (j + b + seed(i + a, j + b, 0.4)) * cell,
            d = Math.abs(x - px) * 0.8 + Math.abs(y - py);
          if (d < best) {
            second = best;
            best = d;
            tx = seed(i + a, j + b, 0.7) - 0.5;
            ty = seed(i + a, j + b, 0.9) - 0.5;
          } else if (d < second) second = d;
        }
      const edge = Math.max(0, 1 - (second - best) / 3) * 0.5,
        nx = tx * 2 * tilt + edge * (hash(x * 0.13 + y) - 0.5),
        ny = ty * 2 * tilt + edge * (hash(y * 0.17 + x) - 0.5),
        nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny)),
        k = (y * size + x) * 4;
      image.data[k] = (nx * 0.5 + 0.5) * 255;
      image.data[k + 1] = (ny * 0.5 + 0.5) * 255;
      image.data[k + 2] = (nz * 0.5 + 0.5) * 255;
      image.data[k + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** Texture coordinates in metres, so that nothing is stretched on the long faces. */
function evenly(shape, size) {
  const at = shape.attributes.position,
    n = shape.attributes.normal,
    uv = shape.attributes.uv;
  for (let k = 0; k < at.count; k++) {
    const a = [n.getX(k), n.getY(k), n.getZ(k)].map(Math.abs),
      [x, y, z] = [at.getX(k), at.getY(k), at.getZ(k)];
    if (a[0] > a[1] && a[0] > a[2]) uv.setXY(k, z / size, y / size);
    else if (a[1] > a[2]) uv.setXY(k, x / size, z / size);
    else uv.setXY(k, x / size, y / size);
  }
  return shape;
}
export function satellite() {
  const group = new THREE.Group(),
    wing = new THREE.Group(),
    creases = facets(),
    gold = "#d99a4e",
    dark = "#3a3e47",
    white = "#cfd4dc";
  const std = (color, rough, metal, extra) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  add(
    group,
    evenly(new RoundedBoxGeometry(3.5, 1.75, 1.5, 3, 0.06), 1.75),
    std(gold, 0.36, 0.62, { normalMap: creases, normalScale: new THREE.Vector2(1, 1) }),
  );
  add(group, new RoundedBoxGeometry(2.1, 0.34, 1.28, 2, 0.04), std(dark, 0.6, 0.35), 0.3, -1.02, 0); // instruments that look down
  add(group, new RoundedBoxGeometry(3.3, 0.05, 1.36, 2, 0.02), std(white, 0.55, 0.1), 0, 0.9, 0); // radiator that looks up
  for (const [x, r, l] of [
    [0.95, 0.24, 0.34],
    [0.32, 0.17, 0.3],
    [-0.2, 0.17, 0.3],
  ])
    add(group, new THREE.CylinderGeometry(r, r * 1.12, l, 40), std(dark, 0.35, 0.6), x, -1.3, 0.3);
  const dish = add(
    group,
    new THREE.SphereGeometry(0.72, 48, 24, 0, Math.PI * 2, 0, 0.92),
    new THREE.MeshStandardMaterial({ color: "#e4e7ec", roughness: 0.5, metalness: 0.05, side: THREE.DoubleSide }),
    -1.05,
    -1.02,
    0,
  );
  dish.rotation.x = 0;
  dish.scale.y = 0.55;
  add(group, new THREE.CylinderGeometry(0.02, 0.02, 0.6, 12), std(white, 0.4, 0.4), -1.05, -1.12, 0);
  for (const [x, z] of [
    [1.3, 0.5],
    [1.3, -0.5],
    [-1.4, 0.45],
  ]) {
    add(group, new THREE.CylinderGeometry(0.05, 0.05, 0.24, 16), std(white, 0.4, 0.4), x, 1.04, z);
    add(group, new THREE.SphereGeometry(0.075, 20, 12), std(white, 0.5, 0.1), x, 1.18, z);
  }
  const thrusters = [
    [-0.34, 0.42],
    [-0.34, -0.42],
    [0.36, 0.42],
    [0.36, -0.42],
  ].map(([y, z]) => {
    const n = add(
      group,
      new THREE.CylinderGeometry(0.05, 0.12, 0.2, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: "#8d9198", roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide }),
      -1.83,
      y,
      z,
    );
    n.rotation.z = -Math.PI / 2;
    return n;
  });
  // The wing: three panels on an arm, which turn to follow the Sun.
  add(wing, new THREE.CylinderGeometry(0.045, 0.045, 1.3, 16), std(white, 0.4, 0.5), 0, 0, 0.65).rotation.x = Math.PI / 2;
  const front = cells(512, 512, 8, 8),
    face = new THREE.MeshStandardMaterial({ map: front, roughness: 0.22, metalness: 0.45, emissive: "#0c1c4a", emissiveIntensity: 0.35 }),
    rear = new THREE.MeshStandardMaterial({ color: "#2a2d33", roughness: 0.75, metalness: 0.2 }),
    rim = new THREE.MeshStandardMaterial({ color: "#aab1bb", roughness: 0.4, metalness: 0.6 });
  for (let k = 0; k < 3; k++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.05, 1.26), [rim, rim, face, rear, rim, rim]);
    m.position.set(0, 0, 1.3 + 0.65 + k * 1.31);
    wing.add(m);
  }
  wing.position.set(-0.2, 0.25, 0.75);
  group.add(wing);
  group.userData = { wing, thrusters };
  return group;
}
/** The flame of the thrusters, from 0 to 1, with a flicker that only depends on the time. */
export function flame() {
  const uniforms = { uTime: { value: 0 }, uPower: { value: 1 } };
  const group = new THREE.Group(),
    material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: /* glsl */ `uniform float uTime, uPower; varying vec2 vUv; ${noise} void main(){ float x = vUv.x, y = abs(vUv.y - .5) * 2.; float wide = .10 + .62 * x; float body = exp(-pow(y / wide, 2.) * 3.) * pow(1. - x, 1.7); float f = .72 + .5 * vn(vec3(x * 7. - uTime * 26., y * 3., uTime * 6.)); float a = body * f * uPower; vec3 col = mix(vec3(.45, .68, 1.), vec3(1., .96, .9), exp(-x * 7.) * exp(-y * y * 6.)); gl_FragColor = vec4(col * a, a); }`,
    });
  for (const [y, z] of [
    [-0.34, 0.42],
    [-0.34, -0.42],
    [0.36, 0.42],
    [0.36, -0.42],
  ])
    for (const turn of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.5), material);
      m.position.set(-1.92 - 2.2, y, z);
      m.rotation.order = "XYZ";
      m.rotation.set(turn, 0, Math.PI);
      group.add(m);
    }
  group.userData = { uniforms };
  return group;
}
/** Light of the Sun, a bit from the Earth below and very little from the rest. */
export function lights(direction = [1, 0.6, 0.6], { sun = 3.4, earth: ground = 0.75, rest = 0.16 } = {}) {
  const group = new THREE.Group(),
    s = new THREE.DirectionalLight("#fff3df", sun);
  s.position.set(...direction);
  const e = new THREE.HemisphereLight("#0a0d14", "#6fa0e6", ground);
  group.add(s, e, new THREE.AmbientLight("#8fa3c0", rest));
  group.userData = { sun: s, ground: e };
  return group;
}
/** A sphere like the ones that lasers measure: brass covered with small mirrors. */
export function mirrorBall(colour = "#b9a06a", spots = 60, size = 0.13) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.32, metalness: 0.85 })));
  const ring = new THREE.MeshStandardMaterial({ color: "#2a2620", roughness: 0.5, metalness: 0.6 }),
    glass = new THREE.MeshStandardMaterial({ color: "#9fc3ee", roughness: 0.05, metalness: 0.9, emissive: "#24476e", emissiveIntensity: 0.6 });
  for (let k = 0; k < spots; k++) {
    const z = 1 - (2 * (k + 0.5)) / spots,
      a = k * 2.399963,
      r = Math.sqrt(1 - z * z),
      n = new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a));
    for (const [m, s, h] of [
      [ring, size, 1.0],
      [glass, size * 0.74, 1.006],
    ]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(s, 28), m);
      d.position.copy(n).multiplyScalar(h);
      d.lookAt(n.clone().multiplyScalar(2));
      group.add(d);
    }
  }
  return group;
}
/** Where a point of the scene falls in the frame. `front` says whether it is in front of the camera. */
export function onScreen(point, camera, width = W, height = H) {
  const v = point.clone().project(camera);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, front: v.z < 1 };
}
/** Whether the Earth, of radius 1 at the centre, hides a point from the camera. */
export function hidden(point, camera) {
  const from = camera.position,
    d = point.clone().sub(from),
    t = clampT(-from.dot(d) / d.lengthSq());
  return t < 0.999 && from.clone().addScaledVector(d, t).length() < 0.999;
}
const clampT = v => Math.min(1, Math.max(0, v));
