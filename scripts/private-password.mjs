// Sets the password of the private tab: `node scripts/private-password.mjs`, and it asks for it.
// It writes two lines in .env.local, which Git ignores: a salted hash of the password, and the key that signs the cookies. The password
// itself is not kept anywhere. Restart the server afterwards. Whoever had come in with the old one has to come in again.
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hashOf } from "../src/lib/private-gate.ts";

const settings = fileURLToPath(new URL("../.env.local", import.meta.url)),
  NOTE = "# The private tab: hash of its password and key of its cookies. `node scripts/private-password.mjs` changes them.",
  { stdin, stdout } = process;
/** One line, from the keyboard without showing it or from another program. */
async function typed() {
  if (stdin.isTTY) {
    stdout.write("New password (it is not shown while you type): ");
    stdin.setRawMode(true);
  }
  let text = "";
  for await (const chunk of stdin)
    for (const key of chunk.toString()) {
      if (key === "\r" || key === "\n") return text;
      if (key === "\x03") process.exit(1); // Ctrl+C
      text = key === "\x7f" ? text.slice(0, -1) : text + key;
    }
  return text;
}
const password = await typed();
if (stdin.isTTY) {
  stdin.setRawMode(false);
  stdout.write("\n");
}
if (password.length < 10) {
  console.log("It needs at least ten characters. Nothing has changed.");
  process.exit(1);
}
const others = (await readFile(settings, "utf8").catch(() => "")).split("\n").filter(line => line !== NOTE && !/^PRIVATE_PAGE_(HASH|KEY)=/.test(line));
await writeFile(settings, `${others.join("\n").trimEnd()}\n\n${NOTE}\nPRIVATE_PAGE_HASH=${await hashOf(password)}\nPRIVATE_PAGE_KEY=${randomBytes(32).toString("base64url")}\n`);
console.log("Done. Restart the server for it to take effect.");
