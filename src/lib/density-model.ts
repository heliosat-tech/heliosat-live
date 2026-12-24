import createNrlmsise, { type NrlmsiseModule } from "./density-model.generated.js";
import type { DensityGrid, DensityInputs } from "./density-types";

export const DENSITY_ALTITUDES = [250, 300, 400, 500, 600, 700, 800];
let modelPromise: Promise<NrlmsiseModule> | undefined;
export function getDensityModel(): Promise<NrlmsiseModule> {
  modelPromise ??= createNrlmsise();
  return modelPromise;
}

export async function computeDensityGrid(validAt: number, inputs: DensityInputs): Promise<DensityGrid> {
  const model = await getDensityModel();
  const date = new Date(validAt);
  const dayOfYear = Math.floor((validAt - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;
  const seconds = date.getUTCHours() * 3600 + date.getUTCMinutes() * 60 + date.getUTCSeconds();
  const latitudes = Array.from({ length: 19 }, (_, i) => -90 + i * 10);
  const longitudes = Array.from({ length: 37 }, (_, i) => -180 + i * 10);
  const logDensity: number[] = [];
  const ap = inputs.ap_history;
  for (const altitude of DENSITY_ALTITUDES) {
    for (const latitude of latitudes) {
      for (const longitude of longitudes) {
        // +/-180 is the same meridian; longitude is undefined at either pole.
        const modelLongitude = Math.abs(latitude) === 90 ? 0 : longitude === 180 ? -180 : longitude;
        const localTime = ((seconds / 3600 + modelLongitude / 15) % 24 + 24) % 24;
        const density = model._heliosat_density(dayOfYear, seconds, altitude, latitude, modelLongitude,
          localTime, inputs.f107a_sfu, inputs.f107_sfu,
          ap[0], ap[1], ap[2], ap[3], ap[4], ap[5], ap[6], 1);
        if (!Number.isFinite(density) || density <= 0) throw new Error("The atmosphere model returned an invalid density.");
        logDensity.push(Math.round(Math.log10(density) * 100_000) / 100_000);
      }
    }
  }
  return { latitudes, longitudes, altitudes_km: [...DENSITY_ALTITUDES], log10_density_kg_m3: logDensity };
}
