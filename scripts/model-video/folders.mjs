// Where the page finds its pieces.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
/** `work` holds what is made or downloaded: assets, sun, data.json and timeline.json. The page is the one of this folder, or that
 *  of the folder that FILM names, which can use what is here as `../model-video/…`. */
export const folders = work => ({
  src: process.env.FILM ? resolve(process.env.FILM) : here,
  "model-video": here,
  assets: join(work, "assets"),
  sun: join(work, "sun"),
  work,
  three: process.env.THREE_FOLDER ?? join(here, "../../node_modules/three"),
});
