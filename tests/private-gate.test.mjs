import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { NextRequest } from "next/server.js";
import { GET as content } from "../src/app/api/private/content/route.ts";
import { GET as file } from "../src/app/api/private/file/[name]/route.ts";
import { DELETE as leave, POST as enter } from "../src/app/api/private/session/route.ts";
import { COOKIE, forgetTries, hashOf, HOURS, isGood, passFor, privateDoor, tryDoor } from "../src/lib/private-gate.ts";

const PASSWORD = "only for this test", TEXT = '{"title":"What is behind the door"}', folder = await mkdtemp(join(tmpdir(), "private-tab-")), film = Buffer.from(Uint8Array.from({ length: 700_000 }, (_, k) => k % 251));
for (const [name, data] of Object.entries({ "content.json": TEXT, "film.mp4": film, "film.es.vtt": "WEBVTT\n", "notes.txt": "not for the browser" })) await writeFile(join(folder, name), data);
Object.assign(process.env, { PRIVATE_PAGE_FOLDER: folder, PRIVATE_PAGE_HASH: await hashOf(PASSWORD), PRIVATE_PAGE_KEY: "k".repeat(43) });
after(() => rm(folder, { recursive: true })); beforeEach(() => forgetTries("here"));

const HOST = "localhost:3000", at = (path, headers = {}, more = {}) => new NextRequest(`http://${HOST}/api/private/${path}`, { headers: { host: HOST, ...headers }, ...more });
const knock = (password, headers) => enter(at("session", headers, { method: "POST", body: JSON.stringify({ password }) }));
const get = (name, headers) => file(at(`file/${encodeURIComponent(name)}`, headers), { params: Promise.resolve({ name }) }), inside = () => ({ cookie: `${COOKIE}=${passFor(privateDoor())}` });

test("only the password opens the door, with a cookie that the pages cannot read", async () => {
  for (const wrong of ["", "only for this tesT", `${PASSWORD} `, 7, undefined, "x".repeat(500)]) { const answer = await knock(wrong); assert.ok(answer.status === 401 || answer.status === 400); assert.equal(answer.headers.get("set-cookie"), null); }
  const answer = await knock(PASSWORD, { origin: `http://${HOST}` }), cookie = answer.headers.get("set-cookie"); assert.equal(answer.status, 200); assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=strict/i); assert.match(cookie, /Path=\/api\/private/); assert.doesNotMatch(cookie, /Secure/i);
  const open = await content(at("content", { cookie: cookie.split(";")[0] })); assert.equal(open.status, 200); assert.equal(await open.text(), TEXT); assert.match(open.headers.get("cache-control"), /no-store/);
  const safe = await enter(new NextRequest("https://example.org/api/private/session", { method: "POST", body: JSON.stringify({ password: PASSWORD }) })); assert.match(safe.headers.get("set-cookie"), /Secure/i);
  assert.equal((await knock(PASSWORD, { origin: "https://example.org" })).status, 403); assert.equal((await knock(PASSWORD, { origin: "null" })).status, 403);
  assert.match((await leave(at("session", {}, { method: "DELETE" }))).headers.get("set-cookie"), new RegExp(`^${COOKIE}=;.*Max-Age=0`, "i"));
});

test("without a good cookie there is neither text nor film", async () => {
  const door = privateDoor(), good = passFor(door), [until, proof] = good.split("."), later = `${Number(until) + 1}.${proof}`, forged = `${until}.${proof.startsWith("A") ? "B" : "A"}${proof.slice(1)}`;
  assert.ok(isGood(good, door)); assert.ok(!isGood(good, door, Date.now() + HOURS * 3_600_000 + 1)); assert.ok(!isGood(good, { ...door, hash: "another password" })); assert.ok(!isGood(good, { ...door, key: "x".repeat(43) }));
  for (const cookie of ["", later, forged, `${until}.`, until, "1", "open"]) {
    const headers = cookie ? { cookie: `${COOKIE}=${cookie}` } : {}, text = await content(at("content", headers)), picture = await get("film.mp4", { ...headers, range: "bytes=0-" });
    for (const answer of [text, picture]) { assert.equal(answer.status, 401); assert.doesNotMatch(await answer.text(), /behind/); }
  }
});

test("after five wrong tries one has to wait, and longer each time", async () => {
  for (let k = 0; k < 5; k++) assert.equal((await knock("wrong")).status, 401);
  const answer = await knock(PASSWORD); assert.equal(answer.status, 429); assert.ok((await answer.json()).wait > 25); assert.equal(answer.headers.get("set-cookie"), null); assert.ok(Number(answer.headers.get("retry-after")) <= 30);
  let now = 1_800_000_000_000; const waits = []; for (let k = 0; k < 5; k++) assert.equal(tryDoor("somebody", now), 0);
  for (let k = 0; k < 7; k++) { const wait = tryDoor("somebody", now); waits.push(wait); now += wait * 1000; assert.equal(tryDoor("somebody", now), 0); } assert.deepEqual(waits, [30, 60, 120, 240, 480, 900, 900]);
  assert.equal(tryDoor("somebody else", now), 0);
});

test("the film comes in parts, as players ask for it", async () => {
  const body = async answer => Buffer.from(await answer.arrayBuffer()), whole = await get("film.mp4", inside()); assert.equal(whole.status, 200); assert.equal(whole.headers.get("accept-ranges"), "bytes"); assert.ok((await body(whole)).equals(film));
  for (const [range, from, to] of [["bytes=0-", 0, 699_999], ["bytes=0-1", 0, 1], ["bytes=300000-650000", 300_000, 650_000], ["bytes=-10", 699_990, 699_999], ["bytes=699999-9999999", 699_999, 699_999]]) {
    const part = await get("film.mp4", { ...inside(), range }); assert.equal(part.status, 206); assert.equal(part.headers.get("content-range"), `bytes ${from}-${to}/700000`); assert.equal(part.headers.get("content-length"), String(to - from + 1)); assert.ok((await body(part)).equals(film.subarray(from, to + 1)));
  }
  assert.equal((await get("film.mp4", { ...inside(), range: "bytes=700000-" })).status, 416);
  const left = (await get("film.mp4", inside())).body.getReader(); await left.read(); await left.cancel();
});

test("nothing else of the computer can be asked for", async () => {
  assert.equal((await get("film.es.vtt", inside())).status, 200);
  for (const name of ["content.json", "notes.txt", "other.mp4", "../content.json", "../../.env.local", "/etc/hosts", "..%2Ffilm.mp4", "film.mp4\0", ""]) assert.equal((await get(name, inside())).status, 404, name);
});

test("without a password in the settings, or with nothing to show, there is no door", async () => {
  const kept = { ...process.env };
  for (const change of [{ PRIVATE_PAGE_HASH: "" }, { PRIVATE_PAGE_KEY: "short" }, { PRIVATE_PAGE_FOLDER: join(folder, "nowhere") }]) {
    const cookie = inside(); Object.assign(process.env, change); assert.equal(privateDoor(), null);
    for (const answer of [await knock(PASSWORD), await content(at("content", cookie)), await get("film.mp4", cookie)]) assert.equal(answer.status, 404);
    Object.assign(process.env, kept);
  }
});
