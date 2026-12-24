import { getSolarOutlook } from "@/lib/solar-outlook-service";

export async function GET() {
  const outlook = await getSolarOutlook();
  const complete = outlook.observed && outlook.forecast && outlook.prediction;
  return Response.json(outlook, { headers: { "X-Content-Type-Options": "nosniff", "Cache-Control": complete ? "public, max-age=900, s-maxage=1800, stale-while-revalidate=21600" : "no-store" } });
}
