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
  if (!snapshot || !layer) return <p role="status" className="mc-caption">
    {snapshot === undefined ? "Calculating neutral density…" : "Density unavailable. Check GFZ input coverage or retry later."}
  </p>;
  const local = craft && craft.latitude != null && craft.longitude != null && craft.altitudeKm != null
    ? sampleLogDensity(layer.grid, craft.latitude, craft.longitude, craft.altitudeKm) : null;
  const gradient = densityPalette.map(color => `rgb(${color.join(",")})`).join(",");
  return <section className="mc-density">
    <label>Neutral density
      <select aria-label="Density layer altitude" value={layer.altitude} onChange={event => setAltitude(Number(event.target.value))}>
        {layer.grid.altitudes_km.map(h => <option key={h} value={h}>{h} km</option>)}
      </select>
    </label>
    <div>{scientificDensity(layer.domain[0])}<i style={{ background: `linear-gradient(to right,${gradient})` }}/>{scientificDensity(layer.domain[1])} kg/m³</div>
    <span>NRLMSISE-00 estimate · {snapshot.valid_at.slice(0,16).replace("T"," ")} UTC{snapshot.status === "stale" && " · Stale inputs"}</span>
    {craft && <span>{craft.satelliteName} · {local == null ? "Outside layer or position unavailable" :
      `${scientificDensity(local)} kg/m³ at ${craft.altitudeKm!.toFixed(1)} km`}</span>}
    <details><summary>Inputs and limitations</summary>
      <p>Colour represents log density at the selected altitude. The satellite reading uses its own altitude. Drag forecast uses a separate NRLMSIS 2.0 model.</p>
      <p>{snapshot.warnings.join(" ")}</p><p>{snapshot.attribution}</p>
    </details>
  </section>;
}
