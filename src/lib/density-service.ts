import { prepareDensityInputs } from "./density-inputs";
import { computeDensityGrid } from "./density-model";
import type { DensitySnapshot } from "./density-types";

const QUARTER_HOUR = 900_000;
const INPUT_REFRESH = 1_800_000;
type Feed = { solar: unknown; geomagnetic: unknown; fetched_at: number };
let feedMemory: Feed | undefined;
let feedInFlight: Promise<Feed> | undefined;
let snapshotMemory: DensitySnapshot | undefined;
let snapshotInFlight: Promise<DensitySnapshot> | undefined;

function gfzUrl(index: "Fobs" | "ap", days: number, now: number): string {
  const start = new Date(now - days * 86_400_000).toISOString().slice(0, 10);
  const end = new Date(now).toISOString().slice(0, 10);
  return `https://kp.gfz.de/app/json/?${new URLSearchParams({ start: `${start}T00:00:00Z`, end: `${end}T23:59:59Z`, index })}`;
}
function sourceUrls(now: number): DensitySnapshot["source_urls"] {
  return {
    model: "https://ccmc.gsfc.nasa.gov/models/NRLMSIS~00/",
    indices: "https://kp.gfz.de/en/data",
    solar_flux: gfzUrl("Fobs", 84, now),
    geomagnetic: gfzUrl("ap", 4, now),
  };
}
async function getFeed(now: number): Promise<Feed> {
  if (feedMemory && now - feedMemory.fetched_at < INPUT_REFRESH) return feedMemory;
  if (feedInFlight) return feedInFlight;
  feedInFlight = (async () => {
    const stored = feedMemory;
    try {
      const urls = sourceUrls(now);
      const results = await Promise.all([urls.solar_flux, urls.geomagnetic].map(async url => {
        const response = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(`GFZ returned HTTP ${response.status}.`);
        return response.json();
      }));
      // Verify payloads before replacing a usable cache with a malformed upstream response.
      const result = { solar: results[0], geomagnetic: results[1], fetched_at: Date.now() };
      prepareDensityInputs(result.solar, result.geomagnetic, now, result.fetched_at);
      feedMemory = result;
      return result;
    } catch (error) {
      if (stored && now - stored.fetched_at < 6 * 3_600_000) { feedMemory = stored; return stored; }
      throw error;
    }
  })();
  try { return await feedInFlight; } finally { feedInFlight = undefined; }
}

export async function getDensitySnapshot(): Promise<DensitySnapshot> {
  const now = Date.now(), validAt = Math.floor(now / QUARTER_HOUR) * QUARTER_HOUR;
  const validIso = new Date(validAt).toISOString();
  if (snapshotMemory?.valid_at === validIso && snapshotMemory.status !== "unavailable") return snapshotMemory;
  if (snapshotInFlight) return snapshotInFlight;
  snapshotInFlight = (async () => {
    const base = {
      valid_at: validIso, generated_at: new Date(now).toISOString(),
      model: "NRLMSISE-00 · neutral density estimate", model_version: "NRLMSISE-00" as const,
      quantity: "neutral_mass_density" as const, source_urls: sourceUrls(now),
      attribution: "NRLMSISE-00: Picone, Hedin and Drob; C implementation: Dominik Brodowski. GFZ indices: CC BY 4.0; F10.7 originates from Canada.",
    };
    try {
      const feed = await getFeed(now);
      const { inputs, warnings, stale } = prepareDensityInputs(feed.solar, feed.geomagnetic, validAt, feed.fetched_at);
      const grid = await computeDensityGrid(validAt, inputs);
      const result: DensitySnapshot = { ...base, status: stale ? "stale" : "fresh", grid, inputs, warnings };
      snapshotMemory = result;
      return result;
    } catch (error) {
      return { ...base, status: "unavailable", grid: null, inputs: null,
        warnings: [error instanceof Error ? error.message : "Current atmosphere inputs could not be retrieved.", "The density layer is unavailable. No substitute or synthetic density is shown."] };
    }
  })();
  try { return await snapshotInFlight; } finally { snapshotInFlight = undefined; }
}
