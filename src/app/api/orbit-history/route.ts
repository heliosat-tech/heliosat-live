import { after } from "next/server";
import { getOrbitHistory, HistoryError, parseHistoryId } from "@/lib/orbit-history-service";

export const maxDuration = 60;
const headers = { "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const id = parseHistoryId(new URL(request.url).searchParams.get("id"));
  if (id === null) return Response.json({ error: "Give a catalog number (NORAD ID) as ?id=." }, { status: 400, headers: { ...headers, "Cache-Control": "no-store" } });
  try {
    // after() keeps a download running if the client leaves, so
    // it still lands in the cache instead of being cancelled halfway.
    const history = await getOrbitHistory(id, { keepAlive: work => after(work) });
    return Response.json(history, { headers: { ...headers, "Cache-Control": history.stale ? "no-store" : "public, max-age=1800, s-maxage=21600, stale-while-revalidate=604800" } });
  } catch (error) {
    const status = error instanceof HistoryError ? error.status : 500;
    const message = error instanceof HistoryError ? error.message : "The history could not be prepared.";
    return Response.json({ error: message }, { status, headers: { ...headers, "Cache-Control": "no-store" } });
  }
}
