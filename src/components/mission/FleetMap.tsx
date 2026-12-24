"use client";

import { Component, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Layers, RotateCw } from "lucide-react";
import { DensityLegend, useDensityLayer } from "@/components/globe/DensityLayer";
import { GlobeUnavailable, GlobeView, type GlobeRotation } from "@/components/globe/GlobeView";
import type { SatelliteTLE } from "@/services/celestrakService";
import { orbitalPeriodMinutes, propagateSatelliteFromTle, stillLocates } from "@/services/satellitePropagationService";

const EARTH_RADIUS_KM = 6371, STEPS = 128;
/** Positions change every second. A whole orbit hardly changes in minutes. */
const TICK_MS = 1_000, PATH_MS = 5 * 60_000;
/** Drawing more orbits than these at once hides the Earth. */
const MANY_PATHS = 12;

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <GlobeUnavailable message="The globe stopped working. Reload the page to see it again."/> : this.props.children; }
}

/** The satellites over the Earth, moving in real time. */
export default function FleetMap({ satellites, selected, onSelect }: { satellites: { id: number; name: string; tle: SatelliteTLE }[]; selected: number | null; onSelect: (id: number) => void }) {
  const [time, setTime] = useState(() => Date.now()), [layered, setLayered] = useState(false), [rotation, setRotation] = useState<GlobeRotation>("free"), density = useDensityLayer(layered);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) setTime(Date.now()); }, TICK_MS);
    return () => clearInterval(timer);
  }, []);
  // The list is new on every render of the page. What counts is whose orbits it has.
  const key = satellites.map(({ id, tle }) => `${id} ${tle.line1}`).join(), all = useMemo(() => satellites, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = Math.round(time / PATH_MS) * PATH_MS, list = useMemo(() => all.filter(({ tle }) => stillLocates(tle, new Date(start))), [all, start]);
  const lost = all.filter(item => !list.includes(item)).map(({ name }) => name);
  const positions = useMemo(() => list.map(({ id, name, tle }) => ({ id, name, state: propagateSatelliteFromTle(tle, new Date(time)) })), [list, time]);
  // Half an orbit behind it and half ahead. The Earth turns meanwhile, so the ends do not meet.
  const paths = useMemo(() => list.filter(({ id }) => id === selected || list.length <= MANY_PATHS).map(({ id, tle }) => {
    const period = (orbitalPeriodMinutes(tle) ?? 95) * 60_000;
    return { isSelected: id === selected, coords: Array.from({ length: STEPS + 1 }, (_, k) => propagateSatelliteFromTle(tle, new Date(start + (k / STEPS - 0.5) * period)))
      .flatMap((state): [number, number, number][] => state.latitude === null || state.longitude === null || state.altitudeKm === null ? [] : [[state.latitude, state.longitude, Math.max(0.02, state.altitudeKm / EARTH_RADIUS_KM)]]) };
  }).filter(path => path.coords.length > 1), [list, selected, start]);
  return <>
    <div className="mc-map-tools">
      <button type="button" className="mc-button" aria-pressed={layered} onClick={() => setLayered(!layered)}><Layers size={15}/>Air density</button>
      <label className="mc-select"><RotateCw size={15}/><select aria-label="How the globe turns" value={rotation} onChange={event => setRotation(event.target.value as GlobeRotation)}>
        <option value="free">Turns freely</option><option value="tilted">Turns on its axis</option><option value="vertical">Day and night side by side</option></select><ChevronDown size={14}/></label>
    </div>
    {layered && <DensityLegend {...density} craft={positions.find(({ id }) => id === selected)?.state}/>}
    <div className="mc-world"><Boundary><GlobeView positions={positions} orbitPaths={paths} selected={selected} onSelect={onSelect} density={density.layer} rotation={rotation}/></Boundary></div>
    {lost.length > 0 && <p className="mc-hint">{new Intl.ListFormat("en-GB").format(lost)} {lost.length === 1 ? "is" : "are"} not on the globe, because {lost.length === 1 ? "its last public orbit is" : "their last public orbits are"} too old or too uncertain to tell where {lost.length === 1 ? "it is" : "they are"} now.</p>}
  </>;
}
