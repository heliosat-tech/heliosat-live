// Builds the two pictures of the Sun that go with a calm day and with the storm of May 2024 in the Space weather view:
// public/sun/calm.webp and public/sun/may-2024.webp. They are like the live one, taken by the SDO satellite in the same
// ultraviolet light. Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.
//
//   node scripts/sun-pictures.mjs
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const folder = new URL("../public/sun/", import.meta.url).pathname, archive = "https://sdo.gsfc.nasa.gov/assets/img/browse/";
await mkdir(folder, { recursive: true });
for (const [name, path] of [["calm.webp", "2019/12/05/20191205_001041_1024_0193.jpg"], ["may-2024.webp", "2024/05/11/20240511_001805_1024_0193.jpg"]]) {
  const answer = await fetch(archive + path, { signal: AbortSignal.timeout(60_000) });
  if (!answer.ok) throw new Error(`NASA answered ${answer.status} for ${path}`);
  // The date that NASA writes in the bottom left corner stays out of sight, because the view only shows the right half.
  const info = await sharp(Buffer.from(await answer.arrayBuffer())).resize(640).webp({ quality: 74 }).toFile(folder + name);
  console.log(`${name}: ${info.width} by ${info.height}, ${(info.size / 1024).toFixed(1)} KB`);
}
