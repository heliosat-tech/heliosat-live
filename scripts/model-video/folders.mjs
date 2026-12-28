// Where the page finds its pieces.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
/** `work` holds what is made or downloaded: assets, sun, data.json and timeline.json. */
export const folders = work => ({
  src: here,
  assets: join(work, "assets"),
  sun: join(work, "sun"),
  work,
  three: process.env.THREE_FOLDER ?? join(here, "../../node_modules/three"),
});
