"use client";

import { useEffect, type ComponentProps } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { ChevronDown, Plus, Satellite, ArrowUpRight } from "lucide-react";
import { TopStatusBar } from "../layout/TopStatusBar";
import { buildCelestrakSourceStatus, classifyL1SourceStatus, type SourceStatus } from "../layout/sourceStatus";
import { getSatelliteKey, useSatelliteConfig } from "@/contexts/SatelliteConfigContext";
import { useSatelliteSelection } from "@/contexts/SatelliteSelectionContext";
import { SatelliteConfigModal } from "../globe/SatelliteConfigModal";
import { SatelliteOperatorReport } from "../panels/SatelliteOperatorReport";
import { SatelliteWatchlistPanel } from "../panels/SatelliteWatchlistPanel";
import { DataReadinessPanel } from "../panels/DataReadinessPanel";
import { ModelThresholdsPanel } from "../panels/ModelThresholdsPanel";
import { MissionHeadlineBar } from "../panels/MissionHeadlineBar";
import { GeomagneticStormForecastPanel } from "../panels/GeomagneticStormForecastPanel";
import { AlertsPanel } from "../panels/AlertsPanel";
import { ArrivalHeatmapPanel, useLiveL1ForecastData } from "../panels/L1ForecastPanel";
import type { ObservedStormScales } from "@/services/noaaStormScalesService";
import { catalogNumber } from "@/lib/orbit-history";
import { MissionLink } from "./MissionLink";
import { OrbitPanel } from "./OrbitPanel";
import { WeatherSummary } from "./WeatherSummary";
import { OrbitInsights } from "./OrbitInsights";

const Globe = dynamic(() => import("../globe/VisualizationSwitcher").then(m => m.VisualizationSwitcher), { ssr: false });
const DragForecast = dynamic(() => import("../drag-forecast"), { loading: () => <p role="status">Loading forecast…</p> });

type Forecast = ComponentProps<typeof GeomagneticStormForecastPanel>;
type Props = Pick<ComponentProps<typeof Globe>, "noaaMagData" | "noaaPlasmaData" | "noaaEphemerisData"> & {
  sources: SourceStatus[];
  observed: ObservedStormScales | null;
  l1: Forecast["data"];
  study: Forecast["study"];
  noaaAlertsData: ComponentProps<typeof AlertsPanel>["noaaAlertsData"];
};

const views = {
  overview: "Overview", satellites: "My satellites", forecast: "Drag forecast",
  weather: "Space weather", analysis: "Analysis",
};
type View = keyof typeof views;

const compactViews: Record<View, string> = {
  overview: "Overview", satellites: "Fleet", forecast: "Forecast", weather: "Weather", analysis: "Analysis",
};

export function MissionControl({ sources, observed, l1, study, noaaAlertsData, ...instruments }: Props) {
  const { tleData, tleLoading, trackedTles, openModal, toggleTrackedTle } = useSatelliteConfig();
  const { selectedTle, setSelectedTle } = useSatelliteSelection();
  const search = useSearchParams();
  const tab = search.get("view") ?? "";
  const view: View = Object.hasOwn(views, tab) ? tab as View : "overview";
  const live = useLiveL1ForecastData(l1);
  const router = useRouter();

  // Refresh the server-only NOAA observations and alerts without resetting client state.
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [router]);

  const status = sources.map(source => source.id !== "l1-solar-wind" ? source : {
    ...source, lastUpdated: live.latest.sampleTimeUtc, detail: live.sourceLabel,
    status: classifyL1SourceStatus({ sampleTimeUtc: live.latest.sampleTimeUtc, freshness: live.freshness,
      magneticAvailable: live.latest.bz !== null || live.latest.bt !== null,
      plasmaAvailable: live.latest.speed !== null || live.latest.density !== null }),
  });
  const active = trackedTles.find(t => selectedTle && getSatelliteKey(t) === getSatelliteKey(selectedTle)) ?? trackedTles[0];
  // An empty fleet gets a public reference, never a silent write to the user's account.
  const reference = tleData.tles.find(t => catalogNumber(t.line1.slice(2, 7)) === 25544);
  useEffect(() => {
    if (active !== (selectedTle ?? undefined)) setSelectedTle(active ?? null);
  }, [active, selectedTle, setSelectedTle]);
  const target = active ?? reference;
  const id = target ? catalogNumber(target.line1.slice(2, 7)) : 25544;
  const name = target?.name ?? "ISS (ZARYA)";
  const planner = id ? `?view=forecast&sat=${id}` : "?view=forecast";
  const instrumentsWithKp = { ...instruments, kp: live.latest.kp };
  const showFleet = view === "overview" || view === "satellites" || view === "analysis";

  return <div className="mc">
    <TopStatusBar sources={[...status, buildCelestrakSourceStatus(tleData, tleLoading)]}>
      <MissionLink className="mc-brand" href="/" aria-label="HelioSat home">
        <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
          <g transform="rotate(-32 20 20)" fill="currentColor">
            <path d="M5 17a15.3 15.3 0 0 1 30 0H5Zm0 6h30a15.3 15.3 0 0 1-30 0Z"/>
            <path d="M0 19h40l-5 2H0z"/>
          </g>
        </svg>HelioSat
      </MissionLink>
      <nav aria-label="Mission views">{Object.entries(views).map(([key, label]) =>
        <MissionLink key={key} href={key === "overview" ? "/" : key === "forecast" && active && view !== "forecast" ? planner : `?view=${key}`}
          aria-label={label} aria-current={key === view ? "page" : undefined}>
          <span>{label}</span><span>{compactViews[key as View]}</span>
        </MissionLink>)}</nav>
    </TopStatusBar>
    <SatelliteConfigModal />
    <main id="mission" tabIndex={-1}>
      <div className="mc-title">
        <h1>{view === "overview" ? "Mission overview" : view === "analysis" ? "Orbit analysis" : views[view]}</h1>
        {showFleet && <div className="mc-actions">
          {trackedTles.length > 0 && <label className="mc-select"><Satellite size={16}/>
            <select aria-label="Active satellite" value={getSatelliteKey(active)} onChange={event => {
              const next = trackedTles.find(t => getSatelliteKey(t) === event.target.value);
              if (next) setSelectedTle(next);
            }}>{trackedTles.map(t => <option key={getSatelliteKey(t)} value={getSatelliteKey(t)}>{t.name}</option>)}</select><ChevronDown size={14}/></label>}
          <button type="button" className="mc-add" onClick={openModal}><Plus size={17}/>Track satellite</button>
        </div>}
        {view === "forecast" && <span className="mc-note">Research estimates · Drag only</span>}
      </div>
      {view === "overview" && <div className="mc-grid">
        <OrbitPanel tle={target} name={name} id={id} reference={!active} loading={tleLoading} planner={planner}/>
        <WeatherSummary data={live} observed={observed}/>
      </div>}
      {(view === "analysis" || view === "overview") && <OrbitInsights key={id} id={id} name={name} analysis={view === "analysis"} planner={planner}/>}
      {view === "forecast" && <DragForecast key={search.toString()}/>}
      {view === "satellites" && <>
        {!active && <div className="mc-intro"><div><h2>Start your watchlist</h2>
          <p>Choose satellites to see their orbits and set instrument thresholds.</p></div>
          {reference && <button className="mc-button" onClick={() => { toggleTrackedTle(reference); setSelectedTle(reference); }}>Track the ISS <Plus size={16}/></button>}
        </div>}
        {active && <div className="mc-intro"><h2>{name} · NORAD {id}</h2><MissionLink href={planner}>Open drag forecast <ArrowUpRight size={16}/></MissionLink></div>}
        <div className="mc-globe mc-panels"><Globe {...instruments}/></div>
        <div className="mc-columns mc-panels">
          <SatelliteWatchlistPanel {...instrumentsWithKp}/>
          <SatelliteOperatorReport {...instrumentsWithKp}/>
        </div>
      </>}
      {/* Keep the opt-in G3 monitor subscribed while the operator explores other views. */}
      <div hidden={view !== "weather"} className="mc-panels mc-conditions">
        {view === "weather" && <MissionHeadlineBar l1={live} observed={observed}/>}
        <div className="mc-weather-grid">
          <GeomagneticStormForecastPanel data={l1} study={study} expanded />
          {view === "weather" && <div className="mc-stack">
            <ArrivalHeatmapPanel data={l1} expanded/>
            <AlertsPanel noaaAlertsData={noaaAlertsData}/>
          </div>}
        </div>
      </div>
      {view === "analysis" && <details className="mc-panel mc-panels mc-diagnostics">
        <summary>Source diagnostics and model thresholds</summary>
        <DataReadinessPanel {...instruments} noaaAlertsData={noaaAlertsData}/>
        <ModelThresholdsPanel/>
      </details>}
    </main>
  </div>;
}
