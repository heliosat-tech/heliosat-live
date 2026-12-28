// The times of the video, from the narration that voice.py prepared: node timeline.mjs spoken.json > timeline.json
import { readFileSync } from "node:fs";
import { chapters } from "./script.mjs";
import { layout } from "./layout.mjs";
console.log(JSON.stringify(layout(chapters, JSON.parse(readFileSync(process.argv[2], "utf8")))));
