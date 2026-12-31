// The door of the private tab. The server checks the password against a salted hash, kept in its settings, and gives a signed cookie
// that no page can read. Every request for something private shows that cookie. What there is behind the door is not in this
// repository: it lives in the folder private/, which Git ignores.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";

/** What one guess costs to whoever tries many: 32 MB of memory and about a tenth of a second. */
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 }, SIZE = 32;
const stretched = (password: string, salt: Buffer) => new Promise<Buffer>((yes, no) => scrypt(password.normalize("NFKC"), salt, SIZE, COST, (error, key) => error ? no(error) : yes(key)));

/** What the settings keep instead of the password. */
export async function hashOf(password: string) {
  const salt = randomBytes(16);
  return `scrypt.${salt.toString("base64url")}.${(await stretched(password, salt)).toString("base64url")}`;
}
export async function matches(password: string, hash: string) {
  const [kind, salt, key] = hash.split("."), kept = Buffer.from(key ?? "", "base64url");
  if (kind !== "scrypt" || !salt || kept.length !== SIZE) return false;
  return timingSafeEqual(await stretched(password, Buffer.from(salt, "base64url")), kept);
}

export type Door = { hash: string; key: string };
export const privateFile = (name: string) => path.join(process.env.PRIVATE_PAGE_FOLDER ?? path.join(process.cwd(), "private", "study"), name);
/** Without a password in the settings, or with nothing to show, there is no door and the site has no such tab. */
export function privateDoor(): Door | null {
  const hash = process.env.PRIVATE_PAGE_HASH, key = process.env.PRIVATE_PAGE_KEY;
  return hash && key && key.length >= 32 && existsSync(privateFile("content.json")) ? { hash, key } : null;
}

export const COOKIE = "heliosat-private", HOURS = 12;
// The hash is part of what is signed, so a new password throws out whoever came in with the old one.
const seal = (until: string, { hash, key }: Door) => createHmac("sha256", key).update(`${until} ${hash}`).digest();
/** The value of the cookie: until when it is good, and the proof that this server wrote it. */
export function passFor(door: Door, now = Date.now()) {
  const until = String(now + HOURS * 3_600_000);
  return `${until}.${seal(until, door).toString("base64url")}`;
}
export function isGood(pass: string | undefined, door: Door, now = Date.now()) {
  const [, until, proof] = /^(\d{13})\.([\w-]{43})$/.exec(pass ?? "") ?? [];
  return until !== undefined && Number(until) > now && timingSafeEqual(Buffer.from(proof, "base64url"), seal(until, door));
}

/** For everything behind the door. Nobody but the browser of whoever came in should keep a copy, and not for long. */
export const GUARDED = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
export const refuse = (status: number, error: string, more: object = {}) => Response.json({ error, ...more }, { status, headers: GUARDED });
/** The answer for whoever has not come in, or null for whoever has. */
export function refusal(request: NextRequest) {
  const door = privateDoor();
  if (!door) return refuse(404, "There is nothing here.");
  return isGood(request.cookies.get(COOKIE)?.value, door) ? null : refuse(401, "This is private.");
}

const FREE = 5, FIRST = 30_000, LONGEST = 15 * 60_000, FORGET = 24 * 3_600_000;
const tries = new Map<string, { count: number; last: number; until: number }>();
/** Counts one try and answers 0, or the seconds left to wait. After five wrong ones, each new one doubles the wait. It counts before the
 *  password is checked, so sending many at once does not help either. */
export function tryDoor(who: string, now = Date.now()) {
  for (const [key, { last }] of tries) if (now - last > FORGET) tries.delete(key);
  const { count, until } = tries.get(who) ?? { count: 0, until: 0 };
  if (until > now) return Math.ceil((until - now) / 1000);
  tries.set(who, { count: count + 1, last: now, until: count + 1 < FREE ? 0 : now + Math.min(LONGEST, FIRST * 2 ** (count + 1 - FREE)) });
  return 0;
}
export const forgetTries = (who: string) => { tries.delete(who); };
