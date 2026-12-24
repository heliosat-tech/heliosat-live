import { getDensitySnapshot } from "@/lib/density-service";

export async function GET() {
  const result = await getDensitySnapshot();
  return Response.json(result, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
