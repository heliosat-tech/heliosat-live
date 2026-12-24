/** The latest picture of the Sun in ultraviolet, at the wavelength that shows the holes in its corona. NASA's SDO comes
 * first and, when it fails or stops, NOAA's GOES takes over. Only these two addresses are ever asked for. */
const SOURCES = [
  { by: "SDO", url: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0193.jpg" },
  { by: "GOES", url: "https://services.swpc.noaa.gov/images/animations/suvi/primary/195/latest.png" },
] as const;
const OLD_MS = 24 * 3_600_000, TIMEOUT_MS = 10_000, MAX_BYTES = 4_000_000;

export type SunPicture = { at: number; by: (typeof SOURCES)[number]["by"]; response: Response };
/** Null when none of them has a picture of the last day. */
export async function getSunPicture({ method = "GET", fetcher = fetch, now = Date.now() }: { method?: "GET" | "HEAD"; fetcher?: typeof fetch; now?: number } = {}): Promise<SunPicture | null> {
  for (const { by, url } of SOURCES) {
    const response = await fetcher(url, { method, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
    if (!response) continue;
    const at = Date.parse(response.headers.get("last-modified") ?? ""), size = Number(response.headers.get("content-length") ?? 0);
    if (response.ok && now - at < OLD_MS && size <= MAX_BYTES && /^image\/(jpeg|png)/.test(response.headers.get("content-type") ?? "")) return { at, by, response };
    await response.body?.cancel().catch(() => undefined);
  }
  return null;
}
