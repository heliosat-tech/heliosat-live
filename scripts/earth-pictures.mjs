// Builds the two small pictures of the Earth that the Space weather view uses: public/earth/globe.webp, with the Sun on its
// left, and public/earth/horizon.webp, its edge as seen from low orbit. They come from the maps that Overview already uses, and
// weigh a hundredth of what those do.
//
//   node scripts/earth-pictures.mjs
import sharp from "sharp";

const RAD = Math.PI / 180, folder = new URL("../public/earth/", import.meta.url).pathname;
const map = async name => { const { data, info } = await sharp(folder + name).flatten({ background: "#000" }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, ...info }; };
const [day, night, clouds] = await Promise.all(["earth-blue-marble.jpg", "earth-night.jpg", "clouds.png"].map(map));

/** Colour of a map between its four closest points. */
function read({ data, width, height, channels }, lat, lon, channel) {
  const x = ((lon / (2 * Math.PI) + 0.5) % 1 + 1) % 1 * width - 0.5, y = Math.max(0, Math.min(height - 1.001, (0.5 - lat / Math.PI) * height - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0;
  const at = (i, j) => data[(j * width + (i + width) % width) * channels + Math.min(channel, channels - 1)];
  return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
}

/** An orthographic view. `radius` and the centre of the Earth are in pixels, and `light` points to the Sun (right, up, towards us). */
async function picture(name, { width, height, radius, cx, cy, lat, lon, light, quality }) {
  const FINE = 3, out = Buffer.alloc(width * height * 4), size = Math.hypot(...light), [lx, ly, lz] = light.map(value => value / size), sin = Math.sin(lat * RAD), cos = Math.cos(lat * RAD);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const sum = [0, 0, 0, 0];
    for (let a = 0; a < FINE * FINE; a++) {
      const x = (i + (a % FINE + 0.5) / FINE - cx) / radius, y = (cy - j - (Math.floor(a / FINE) + 0.5) / FINE) / radius, r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2), phi = Math.asin(Math.max(-1, Math.min(1, y * cos + z * sin))), theta = lon * RAD + Math.atan2(x, z * cos - y * sin);
      const lit = x * lx + y * ly + z * lz, blend = Math.max(0, Math.min(1, (lit + 0.08) / 0.3)), shine = blend * (0.35 + 0.75 * Math.max(0, lit)), cloud = Math.min(1, read(clouds, phi, theta, 0) / 255) * 0.75, rim = (1 - z) ** 3;
      [0, 1, 2].forEach(c => { const ground = read(day, phi, theta, c) * [1, 1.02, 1.12][c]; sum[c] += Math.min(255, (ground + (255 - ground) * cloud) * shine + read(night, phi, theta, c) * (1 - blend) * 0.9 + [60, 130, 220][c] * rim * (0.12 + 0.88 * blend)); });
      sum[3]++;
    }
    const at = (j * width + i) * 4;
    if (sum[3]) { for (const c of [0, 1, 2]) out[at + c] = sum[c] / sum[3]; out[at + 3] = 255 * sum[3] / (FINE * FINE); }
  }
  const info = await sharp(out, { raw: { width, height, channels: 4 } }).webp({ quality, alphaQuality: 90 }).toFile(folder + name);
  console.log(`${name}: ${width} by ${height}, ${(info.size / 1024).toFixed(1)} KB`);
}

await picture("globe.webp", { width: 200, height: 200, radius: 98, cx: 100, cy: 100, lat: 14, lon: 12, light: [-0.92, 0.12, 0.38], quality: 84 });
await picture("horizon.webp", { width: 1000, height: 170, radius: 1250, cx: 500, cy: 1256, lat: -26, lon: 2, light: [-0.35, 0.86, 0.36], quality: 76 });
