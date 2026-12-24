import { ArrowUpRight, Radio, TriangleAlert } from "lucide-react";
import type { L1ForecastPanelData, L1ForecastSeriesPoint } from "@/services/l1ForecastPanelService";
import type { ObservedStormScales } from "@/services/noaaStormScalesService";
import { MissionLink } from "./MissionLink";

function Trend({ points, field }: { points: L1ForecastSeriesPoint[]; field: "speed" | "bz" | "density" }) {
  const values = points.map(p => p[field]).filter((v): v is number => v !== null);
  const first = points[0]?.t, last = points.at(-1)?.t;
  if (!last || first >= last || values.length < 2) return null;
  const min = Math.min(...values), span = Math.max(...values) - min;
  const d = points.map((p, i) => {
    const value = p[field], previous = points[i-1];
    if (value === null) return "";
    const command = !previous || previous[field] === null || p.t - previous.t > 5*60_000 ? "M" : "L";
    return `${command}${100*(p.t-first)/(last-first)} ${span ? 26-23*(value-min)/span : 14}`;
  }).join("");
  return <svg viewBox="0 0 100 30" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/></svg>;
}

export function WeatherSummary({ data, observed }: { data: L1ForecastPanelData; observed: ObservedStormScales | null }) {
  const { latest, geomagneticForecast: forecast } = data;
  const ready = data.freshness === "fresh" && forecast.coveragePct >= 80;
  const event = forecast.severeEvent;
  const rows = [
    ["speed", "Solar wind", "km/s", 0], ["bz", "Magnetic Bz", "nT", 1], ["density", "Proton density", "cm⁻³", 1],
  ] as const;
  return <section className="mc-panel mc-weather">
    <div className="mc-row"><h2>Space weather</h2><MissionLink href="?view=weather" aria-label="View space weather"><ArrowUpRight size={19}/></MissionLink></div>
    <div className="mc-scale">
      <strong>{observed?.g.code ?? "—"}</strong>
      <div>{!observed ? "No observation" : observed.g.level ? observed.g.label + " storm" : "No geomagnetic storm"}
        <p>Planetary Kp {observed?.latestKp?.toFixed(1) ?? "—"} · NOAA</p>
      </div>
    </div>
    <dl>{rows.map(([key, title, unit, digits]) => <div key={key}>
      <dt>{title}</dt><dd><Trend field={key} points={data.series.detected}/>
        <span>{latest[key]?.toFixed(digits) ?? "—"} <small>{unit}</small></span></dd></div>)}</dl>
    <p className="mc-caption">L1 · {latest.sampleTimeUtc ? latest.sampleTimeUtc.slice(11, 16) + " UTC" : "No sample"} · {data.freshness === "fresh" ? "Recent readings" : data.freshness}</p>
    <MissionLink className={ready && !event ? "mc-signal" : "mc-signal warn"} href="?view=weather">
      {ready && !event ? <Radio size={16}/> : <TriangleAlert size={16}/>}
      {!ready ? "G3+ forecast paused" : event ? `${event.peak.code} expected in ~${event.etaMinutes} min` : "No sustained G3+ signal"}
    </MissionLink>
  </section>;
}
