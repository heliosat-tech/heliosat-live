import { after } from "next/server";
import { HistoryError, parseHistoryId } from "@/lib/orbit-history-service";
import { getSatelliteSummary } from "@/lib/satellite-summary-service";

export const maxDuration = 60;
const headers = { "X-Content-Type-Options": "nosniff" };

/** What one satellite is doing and what drag does to it, in a few kilobytes. */
export async function GET(request: Request) {
  const id = parseHistoryId(new URL(request.url).searchParams.get("id"));
  if (id === null) return Response.json({ error: "Give a catalog number (NORAD ID) as ?id=." }, { status: 400, headers: { ...headers, "Cache-Control": "no-store" } });
  try {
    const summary = await getSatelliteSummary(id, { keepAlive: work => after(work) });
    // The first reader waits for the archive; the following ones get the copy of the network while a new one is prepared.
    return Response.json(summary, { headers: { ...headers, "Cache-Control": summary.partial ? "no-store" : "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (error) {
    const known = error instanceof HistoryError;
    return Response.json({ error: known ? error.message : "The summary could not be prepared." }, { status: known ? error.status : 500, headers: { ...headers, "Cache-Control": "no-store" } });
  }
}
