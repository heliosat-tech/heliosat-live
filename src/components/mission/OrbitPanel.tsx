import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Satellite } from "lucide-react";
import { orbitalPeriodMinutes, propagateSatelliteFromTle } from "@/services/satellitePropagationService";
import { getSubsolarPoint } from "@/services/solarPositionService";
import type { SatelliteTLE } from "@/services/celestrakService";
import { parseTle } from "@/lib/orbit-history";
import { MissionLink } from "./MissionLink";

const rad = Math.PI / 180;
const size = 800;
const radius = 320;
type Focus = { lat: number; lon: number };

async function texture(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

// Orthographic projection with real day/night illumination. The map only needs
// repainting when the camera recentres. The track is a separate vector layer.
function paintEarth(canvas: HTMLCanvasElement, { lat, lon }: Focus, time: number,
  [day, night]: Uint8ClampedArray[]) {
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  const sun = getSubsolarPoint(new Date(time));
  const sinSun = Math.sin(sun.latitudeDeg * rad), cosSun = Math.cos(sun.latitudeDeg * rad);
  const sin = Math.sin(lat), cos = Math.cos(lat);
  for (let j = 0; j < size; j++) {
    const y = (size / 2 - j) / radius;
    for (let i = 0; i < size; i++) {
      const x = (i - size / 2) / radius;
      const r2 = x*x + y*y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2);
      const phi = Math.asin(Math.min(1, Math.max(-1, y*cos + z*sin)));
      const theta = lon + Math.atan2(x, z*cos - y*sin);
      const u = Math.floor((theta / (2 * Math.PI) + 1.5) * 2048) % 2048;
      const v = Math.min(1023, Math.floor((.5 - phi / Math.PI) * 1024));
      const from = (v * 2048 + u) * 4, to = (j * size + i) * 4;
      const light = sinSun*Math.sin(phi) + cosSun*Math.cos(phi)*Math.cos(theta - sun.longitudeDeg*rad);
      const blend = Math.min(1, Math.max(0, (light + .14) / .28));
      const diffuse = .23 + blend * (.46 + .38 * Math.max(0, light));
      const rim = (1-z) ** 4;
      const clouds = .3 * day[from] + .6 * day[from+1] + .1 * day[from+2];
      image.data[to] = (.57 * day[from] + .27 * clouds) * diffuse + night[from]*(1-blend) + 58*rim;
      image.data[to+1] = (.70 * day[from+1] + .27 * clouds) * diffuse + night[from+1]*(1-blend) + 128*rim + 6;
      image.data[to+2] = (.85 * day[from+2] + .24 * clouds) * diffuse + night[from+2]*(1-blend) + 194*rim + 12;
      image.data[to+3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function projectedPath(tle: SatelliteTLE, epoch: number, focus: Focus, period: number) {
  const sin = Math.sin(focus.lat), cos = Math.cos(focus.lat);
  const points = Array.from({ length: 181 }, (_, k) => {
    const state = propagateSatelliteFromTle(tle, new Date(epoch + (k-90)*period*60_000/180));
    if (state.latitude == null || state.longitude == null || state.altitudeKm == null) return null;
    const lat = state.latitude*rad, lon = state.longitude*rad - focus.lon;
    const r = radius * (1 + state.altitudeKm / 6371);
    const x = Math.cos(lat)*Math.sin(lon), f = Math.cos(lat)*Math.cos(lon);
    const y = Math.sin(lat)*cos - f*sin, z = Math.sin(lat)*sin + f*cos;
    if (z < 0 && (x*x+y*y)*r*r < radius*radius) return null;
    return [size/2 + r*x, size/2 - r*y];
  });
  const path = (rows: typeof points) => rows.map((p, k) =>
    p ? (rows[k-1] ? "L" : "M") + p.map(n => n.toFixed(2)).join(" ") : "").join("");
  return { before: path(points.slice(0, 91)), after: path(points.slice(90)), marker: points[90] };
}

function Planet({ tle, time, period }: { tle?: SatelliteTLE; time: number; period: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [images, setImages] = useState<Uint8ClampedArray[]>();
  const cameraTime = Math.floor(time / 60_000) * 60_000;
  const focus = useMemo(() => {
    const p = tle && cameraTime ? propagateSatelliteFromTle(tle, new Date(cameraTime)) : null;
    return { lat: ((p?.latitude ?? 34) - 6)*rad, lon: ((p?.longitude ?? 15) + 16)*rad };
  }, [tle, cameraTime]);
  useEffect(() => {
    let cancelled = false;
    void Promise.all(["earth-blue-marble.jpg", "earth-night.jpg"].map(name => texture("/earth/" + name)))
      .then(data => { if (!cancelled) setImages(data); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (images && ref.current && cameraTime) paintEarth(ref.current, focus, cameraTime, images);
  }, [images, focus, cameraTime]);
  const track = useMemo(() => tle && time && period ? projectedPath(tle, time, focus, period) : null, [tle, time, focus, period]);

  return <div className="mc-planet" aria-hidden="true">
    <canvas ref={ref} width={size} height={size}/>
    {track?.marker && <svg viewBox="0 0 800 800">
      <g fill="none" stroke="var(--sun)" strokeWidth="2.1">
        <path d={track.before} strokeDasharray="6 6" />
        <path d={track.after} />
      </g>
      <g transform={`translate(${track.marker.join(" ")})`}>
        <circle r="24" fill="#ffb66330"/>
        <circle r="16" stroke="#ffba64" fill="#332110a6"/>
        <circle r="7" stroke="white" fill="#ffab46" strokeWidth="2"/>
      </g>
    </svg>}
  </div>;
}

const metric = (n: number | null | undefined, digits: number, unit: string) =>
  n == null || !Number.isFinite(n) ? "—" : <>{n.toFixed(digits)}<small>{unit}</small></>;

export function OrbitPanel({ tle, name, reference, loading, id, planner }: {
  tle?: SatelliteTLE; name: string; reference: boolean; loading: boolean; id: number | null; planner: string;
}) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const first = setTimeout(() => setTime(Date.now()), 0);
    const interval = setInterval(() => { if (!document.hidden) setTime(Date.now()); }, 10_000);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, []);
  const epoch = tle ? parseTle(tle.line1, tle.line2)?.t : null;
  const age = epoch && time ? (time - epoch) / 86_400_000 : Infinity;
  const usable = age >= -1 && age <= 7 ? tle : undefined;
  const period = usable ? orbitalPeriodMinutes(usable) : null;
  const point = usable ? propagateSatelliteFromTle(usable, new Date(time)) : null;
  return <section className="mc-orbit mc-panel">
    <Planet tle={usable} time={time} period={period}/>
    <div className="mc-orbit-info">
      <div className="mc-tag"><Satellite size={16}/> {reference ? "Reference satellite" : "Tracked satellite"}</div>
      <h2>{name}</h2>
      <p className="mc-caption">NORAD {id ?? "—"} <span>·</span> {!time || (loading && !tle) ? "Loading orbit…" : !point?.positionAvailable
        ? "Current orbit unavailable" : age > 2 ? `TLE ${Math.floor(age)} days old` : "SGP4 estimate"}</p>
      <dl>
        <div><dt>Altitude</dt><dd>{metric(point?.altitudeKm, 1, "km")}</dd></div>
        <div><dt>Velocity</dt><dd>{metric(point?.velocityKmS, 2, "km/s")}</dd></div>
        <div><dt>Inclination</dt><dd>{metric(point?.inclinationDeg, 2, "°")}</dd></div>
        <div><dt>Orbit period</dt><dd>{metric(period, 1, "min")}</dd></div>
      </dl>
      <MissionLink href={planner} className="mc-button">Open drag forecast <ArrowRight size={16}/></MissionLink>
    </div>
  </section>;
}
