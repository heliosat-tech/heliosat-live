import { readFile } from "node:fs/promises";
import type { NextRequest } from "next/server";
import { GUARDED, privateFile, refusal } from "@/lib/private-gate";

/** The texts of the private tab. They do not travel with the rest of the site, where anybody could read them in its code. */
export async function GET(request: NextRequest) {
  return refusal(request) ?? new Response(await readFile(privateFile("content.json")), { headers: { ...GUARDED, "Content-Type": "application/json" } });
}
