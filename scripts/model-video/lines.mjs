// Writes the script as data, for the programs in Python: node lines.mjs > lines.json
import { chapters } from "./script.mjs";
console.log(JSON.stringify(chapters.map(c => ({ ...c, lines: c.lines.map(l => ({ id: l.id, text: l.text, say: l.say ?? l.text, rest: l.rest })) }))));
