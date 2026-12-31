import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, forgetTries, GUARDED, HOURS, matches, passFor, privateDoor, refuse, tryDoor } from "@/lib/private-gate";

/** The address of a visitor is only to be trusted when the host writes it. Anywhere else, everybody shares the same tries. */
const visitor = (request: NextRequest) => (process.env.VERCEL && request.headers.get("x-forwarded-for")?.split(",")[0].trim()) || "here";
function answer(request: NextRequest, pass: string, seconds: number) {
  const response = NextResponse.json({ open: seconds > 0 }, { headers: GUARDED });
  // Safari does not keep a "secure" cookie on http://localhost, so it is only one where there is https.
  response.cookies.set({ name: COOKIE, value: pass, maxAge: seconds, path: "/api/private", httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:" });
  return response;
}

/** Opens the private tab to whoever knows its password. */
export async function POST(request: NextRequest) {
  const door = privateDoor(), origin = request.headers.get("origin");
  if (!door) return refuse(404, "There is nothing here.");
  if (origin !== null && (!URL.canParse(origin) || new URL(origin).host !== request.headers.get("host"))) return refuse(403, "The password has to come from this site.");
  const text = Number(request.headers.get("content-length") ?? 0) > 1000 ? "" : await request.text();
  let password: unknown;
  try { password = JSON.parse(text).password; } catch { /* It is told below. */ }
  if (typeof password !== "string" || !password || password.length > 200) return refuse(400, "Send the password.");
  const wait = tryDoor(visitor(request));
  if (wait) { const refused = refuse(429, "Too many tries.", { wait }); refused.headers.set("Retry-After", String(wait)); return refused; }
  if (!await matches(password, door.hash)) return refuse(401, "That is not the password.");
  forgetTries(visitor(request));
  return answer(request, passFor(door), HOURS * 3600);
}

/** Closes it again in this browser. */
export async function DELETE(request: NextRequest) { return answer(request, "", 0); }
