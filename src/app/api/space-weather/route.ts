import { getSpaceWeather } from "@/lib/space-weather-service";

export const maxDuration = 30;

/** Solar wind of the last days, NOAA's forecast of the next ones and its reasons, in a few kilobytes. */
export async function GET() {
  const feed = await getSpaceWeather(), complete = feed.wind && feed.expected && feed.reason && feed.picture;
  // What is missing gets another chance soon.
  return Response.json(feed, { headers: { "X-Content-Type-Options": "nosniff", "Cache-Control": complete ? "public, max-age=300, s-maxage=600, stale-while-revalidate=3600" : "public, max-age=60, s-maxage=60" } });
}
