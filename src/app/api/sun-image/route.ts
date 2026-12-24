import { getSunPicture } from "@/lib/sun-picture";

export const maxDuration = 30;

/** The latest picture of the Sun, from our own address so that the browsers of the visitors do not have to ask NASA. */
export async function GET() {
  const picture = await getSunPicture();
  if (!picture) return Response.json({ error: "There is no recent picture of the Sun." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return new Response(await picture.response.arrayBuffer(), { headers: {
    "Content-Type": picture.response.headers.get("content-type")!, "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=900, s-maxage=900, stale-while-revalidate=3600",
  } });
}
