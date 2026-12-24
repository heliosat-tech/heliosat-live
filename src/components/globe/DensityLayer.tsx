import { useEffect, useMemo, useState } from "react";
import { densityDomain, densityPalette, sampleLogDensity, scientificDensity } from "@/lib/earth-density";
import type { DensityGrid, DensitySnapshot } from "@/lib/density-types";
import type { PropagatedSatelliteData } from "@/services/satellitePropagationService";
import { getJson } from "@/lib/mission-data";

export type DensityLayer = { grid: DensityGrid; altitude: number; domain: [number, number] };

export function useDensityLayer(enabled: boolean) {
  const [snapshot, setSnapshot] = useState<DensitySnapshot | null>();
  const [altitude, setAltitude] = useState(400);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const update = () => {
      void getJson<DensitySnapshot>("/api/density").then(result => {
        if (active) setSnapshot(result);
      }).catch(() => { if (active) setSnapshot(null); });
    };
    update();
    const timer = setInterval(update, 15 * 60_000);
    return () => { active = false; clearInterval(timer); };
  }, [enabled]);
  const layer = useMemo(() => enabled && snapshot?.grid ?
    { grid: snapshot.grid, altitude, domain: densityDomain(snapshot.grid, altitude) } : null,
    [enabled, altitude, snapshot]);
  return { layer, snapshot, setAltitude };
}

export function DensityLegend({ layer, snapshot, setAltitude, craft }: ReturnType<typeof useDensityLayer> & { craft?: PropagatedSatelliteData }) {
  if (!snapshot || !layer) return <p role="status" className="mc-density">
    {snapshot === undefined ? "Working out the density of the air…" : "The density of the air is not available right now. It comes back by itself in a few minutes."}
  </p>;
  const local = craft && craft.latitude != null && craft.longitude != null && craft.altitudeKm != null
    ? sampleLogDensity(layer.grid, craft.latitude, craft.longitude, craft.altitudeKm) : null;
  const gradient = densityPalette.map(color => `rgb(${color.join(",")})`).join(",");
  return <section className="mc-density" aria-label="Density of the air">
    <label>Density of the air at
      <select value={layer.altitude} onChange={event => setAltitude(Number(event.target.value))}>
        {layer.grid.altitudes_km.map(h => <option key={h} value={h}>{h} km</option>)}
      </select>
    </label>
    <div>{scientificDensity(layer.domain[0])}<i style={{ background: `linear-gradient(to right,${gradient})` }}/>{scientificDensity(layer.domain[1])} kg/m³</div>
    {craft && local != null && <span>{craft.satelliteName} is in air of {scientificDensity(local)} kg/m³ right now</span>}
    <details><summary>How to read it</summary>
      <p>The more air at that height, the more drag. It is usually densest where it is early afternoon, because the Sun heats the air and it swells.</p>
      <p>Nobody measures the whole atmosphere at once, so this is an estimate of the NRLMSISE-00 model for {snapshot.valid_at.slice(0, 16).replace("T", " ")} UTC{snapshot.status === "stale" && ", with solar and geomagnetic data that are a few hours old"}. It can be well off in some places, above all during storms. The drag forecast uses a newer version of the model, NRLMSIS 2.0.</p>
      <p>{snapshot.attribution}</p>
    </details>
  </section>;
}
