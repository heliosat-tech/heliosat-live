export type DensityVolume = {
  latitudes: number[];
  longitudes: number[];
  altitudes_km: number[];
  log10_density_kg_m3: number[];
};

function interval(values: number[], target: number): [number, number, number] {
  if (target <= values[0]) return [0, 0, 0];
  const end = values.length - 1;
  if (target >= values[end]) return [end, end, 0];
  let lo = 0, hi = end;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (values[mid] <= target) lo = mid; else hi = mid; }
  return [lo, hi, (target - values[lo]) / (values[hi] - values[lo])];
}

/** Trilinear interpolation of log density; never extrapolate above/below the model volume. */
export function sampleLogDensity(grid: DensityVolume | null | undefined, latitude: number, longitude: number, altitude: number): number | null {
  if (!grid || !Number.isFinite(latitude + longitude + altitude) || latitude < -90 || latitude > 90 || altitude < grid.altitudes_km[0] || altitude > grid.altitudes_km.at(-1)!) return null;
  const lon = ((longitude + 180) % 360 + 360) % 360 - 180;
  const [a0, a1, ta] = interval(grid.altitudes_km, altitude);
  const [y0, y1, ty] = interval(grid.latitudes, latitude);
  const [x0, x1, tx] = interval(grid.longitudes, lon);
  const at = (a: number, y: number, x: number) => grid.log10_density_kg_m3[(a * grid.latitudes.length + y) * grid.longitudes.length + x];
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const level = (a: number) => lerp(lerp(at(a, y0, x0), at(a, y0, x1), tx), lerp(at(a, y1, x0), at(a, y1, x1), tx), ty);
  const value = lerp(level(a0), level(a1), ta);
  return Number.isFinite(value) ? value : null;
}

export const densityPalette = [[38, 49, 130], [36, 115, 170], [49, 192, 179], [199, 227, 125], [251, 179, 77], [232, 94, 74]] as const;
export function densityColor(value: number, min: number, max: number): [number, number, number] {
  const position = Math.max(0, Math.min(1, (value - min) / Math.max(.01, max - min))) * (densityPalette.length - 1);
  const index = Math.min(densityPalette.length - 2, Math.floor(position)), t = position - index;
  return densityPalette[index].map((v, component) => Math.round(v + (densityPalette[index + 1][component] - v) * t)) as [number, number, number];
}

export function densityDomain(grid: DensityVolume | null | undefined, altitude: number): [number, number] {
  if (!grid) return [-14, -10];
  const values = grid.latitudes.flatMap(latitude => grid.longitudes.map(longitude => sampleLogDensity(grid, latitude, longitude, altitude))).filter((value): value is number => value !== null);
  if (!values.length) return [-14, -10];
  const min = Math.floor(Math.min(...values) * 2) / 2, max = Math.ceil(Math.max(...values) * 2) / 2;
  return [min, max > min ? max : min + .5];
}

const RAISED = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/** "2.3·10⁻¹²", from the logarithm. */
export function scientificDensity(log: number | null | undefined): string {
  if (log == null || !Number.isFinite(log)) return "Unavailable";
  const [digits, power] = (10 ** log).toExponential(1).split("e");
  return `${digits}·10${power.replace("+", "").replace("-", "⁻").replace(/\d/g, digit => RAISED[Number(digit)])}`;
}
