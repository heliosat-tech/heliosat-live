"use client";

import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Bell, ChevronDown, LoaderCircle, Lock, Plus, Satellite } from "lucide-react";
import { EXAMPLES, type FleetItem } from "@/lib/fleet";
import { latestKpOf } from "@/lib/space-weather-words";
import { useFleet } from "@/lib/use-fleet";
import { useLiveForecast } from "@/lib/use-live-forecast";
import { useStormNotifications } from "@/lib/use-storm-notifications";
import { useOrbits } from "@/lib/use-satellites";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import type { NoaaAlertsResponse } from "@/services/noaaAlertsService";
import type { KpPoint, NoaaOutlookDay, ObservedStormScales } from "@/services/noaaStormScalesService";
import { buildLiveEnv, evaluateWatchAlerts, formatEnvValue, formatThreshold, type ActiveWatchAlert } from "@/services/watchAlertService";
import { buildOrbitSourceStatus, classifyL1SourceStatus, type SourceStatus } from "../layout/sourceStatus";
import { TopStatusBar } from "../layout/TopStatusBar";
import { FollowButton } from "./FollowButton";
import { MissionLink } from "./MissionLink";
import { Overview } from "./Overview";
import { SatelliteSearch } from "./SatelliteSearch";

const Loading = () => <p className="mc-panel mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Loading…</p>;
const DragForecast = dynamic(() => import("../drag-forecast"), { loading: Loading });
const Fleet = dynamic(() => import("./Fleet").then(module => module.Fleet), { loading: Loading });
const SpaceWeather = dynamic(() => import("./SpaceWeather").then(module => module.SpaceWeather), { loading: Loading });
const OrbitHistory = dynamic(() => import("./OrbitHistory").then(module => module.OrbitHistory), { loading: Loading });
const PrivatePage = dynamic(() => import("./PrivatePage").then(module => module.PrivatePage), { loading: Loading });

type Props = { sources: SourceStatus[]; observed: ObservedStormScales | null; outlook: NoaaOutlookDay[]; kp: KpPoint[]; l1: L1ForecastPanelData; alerts: NoaaAlertsResponse; hasPrivate: boolean };
/** Name of each view, and a shorter one for phones, where the private one only has its lock. */
const VIEWS = { overview: ["Overview", "Overview"], satellites: ["My satellites", "Satellites"], forecast: ["Drag forecast", "Forecast"], weather: ["Space weather", "Weather"], analysis: ["Orbit history", "History"], private: ["Private", ""] } as const;
type View = keyof typeof VIEWS;

export function MissionControl({ sources, observed, outlook, kp, l1, alerts, hasPrivate }: Props) {
  const fleet = useFleet(), search = useSearchParams(), router = useRouter(), { items, selected, ready, select } = fleet;
  const views = (Object.keys(VIEWS) as View[]).filter(key => key !== "private" || hasPrivate), view = views.find(key => key === search.get("view")) ?? "overview";
  // Notifications of strong storms have to work in every view, so they live here.
  const live = useLiveForecast(l1), notifications = useStormNotifications(live);

  // The readings that only the server can ask for, without losing what is on screen.
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [router]);

  // Every view looks at the same satellite: the one in the address, the chosen one of the list, or a well-known one as an example.
  const sat = search.get("sat") ?? "", asked = /^[1-9]\d{0,8}$/.test(sat) ? Number(sat) : null, id = asked ?? selected ?? (ready ? EXAMPLES[0].id : null);
  useEffect(() => {
    if (!ready || asked === null) return;
    select(asked);
    // There one chooses from the list itself, and an address with another satellite would bring that one back.
    if (view === "satellites") window.history.replaceState(null, "", "?view=satellites");
  }, [ready, asked, select, view]);
  const orbits = useOrbits(useMemo(() => [...new Set([...items.map(item => item.id), ...(id === null ? [] : [id])])], [items, id]));
  const satellite: FleetItem | null = id === null ? null : [...items, ...EXAMPLES].find(item => item.id === id) ?? { id, name: orbits.get(id)?.value?.name ?? `NORAD ${id}` };
  // One that is not on the list only lives in the address, so the links have to carry it.
  const extra = asked !== null && asked !== selected ? `sat=${asked}` : null;
  const hrefOf = (key: View) => { const query = [key !== "overview" && `view=${key}`, key !== "satellites" && key !== "weather" && key !== "private" && extra].filter(Boolean).join("&"); return query ? `?${query}` : "/"; };
  const listed = items.some(item => item.id === id), example = view === "overview" && !items.length && asked === null;
  const go = (next: number) => { select(next); if (asked !== null) window.history.replaceState(null, "", view === "overview" ? "/" : `?view=${view}`); };

  /** Any other satellite can be looked at without adding it to the list. */
  const look = ({ id: next }: FleetItem) => { if (items.some(item => item.id === next)) go(next); else window.history.pushState(null, "", `?view=${view}&sat=${next}`); };

  const env = buildLiveEnv(live, latestKpOf(observed, kp, live.generatedAtMs)), active = evaluateWatchAlerts(fleet.alerts, items, env);
  const status = [...sources.map(source => source.id !== "l1-solar-wind" ? source : {
    ...source, lastUpdated: live.latest.sampleTimeUtc, detail: live.sourceLabel,
    status: classifyL1SourceStatus({ sampleTimeUtc: live.latest.sampleTimeUtc, freshness: live.freshness,
      magneticAvailable: live.latest.bz !== null || live.latest.bt !== null, plasmaAvailable: live.latest.speed !== null || live.latest.density !== null }),
  }), buildOrbitSourceStatus([...orbits.values()])];

  return <div className="mc">
    <TopStatusBar sources={status}>
      <MissionLink className="mc-brand" href="/" aria-label="HelioSat home">
        <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
          <g transform="rotate(-32 20 20)" fill="currentColor">
            <path d="M5 17a15.3 15.3 0 0 1 30 0H5Zm0 6h30a15.3 15.3 0 0 1-30 0Z"/>
            <path d="M0 19h40l-5 2H0z"/>
          </g>
        </svg>HelioSat
      </MissionLink>
      <nav aria-label="Views">{views.map(key => <MissionLink key={key} href={hrefOf(key)} aria-label={VIEWS[key][0]} aria-current={key === view ? "page" : undefined}>{key === "private" && <Lock size={14} aria-hidden="true"/>}<span>{VIEWS[key][0]}</span><span>{VIEWS[key][1]}</span></MissionLink>)}</nav>
    </TopStatusBar>
    <main id="mission" tabIndex={-1} className={view === "analysis" ? "is-wide" : undefined}>
      {view !== "private" && <div className="mc-title">
        <h1>{VIEWS[view][0]}</h1>
        {(view === "overview" || view === "analysis") && satellite && !example && <div className="mc-actions">
          {items.length > 0 && <label className="mc-select"><Satellite size={16}/><select aria-label="Satellite" value={satellite.id} onChange={event => go(Number(event.target.value))}>
            {!listed && <option value={satellite.id}>{satellite.name}</option>}{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={14}/></label>}
          {!listed && <FollowButton item={satellite}/>}
          {view === "analysis" ? <SatelliteSearch label="Look at another satellite" placeholder="Look at another satellite" onPick={look}/> : listed && <MissionLink className="mc-button" href="?view=satellites"><Plus size={15}/>Add a satellite</MissionLink>}
        </div>}
        {view === "forecast" && <p className="mc-caption">Research estimates that only count drag</p>}
      </div>}
      {active.length > 0 && <Alarm active={active}/>}
      {view === "overview" && (satellite ? <Overview satellite={satellite} example={example} onAdd={item => fleet.add(item)} orbits={orbits} live={live} observed={observed} outlook={outlook} kp={kp}/> : <Loading/>)}
      {view === "satellites" && <Fleet orbits={orbits} live={env} alerts={active}/>}
      {view === "forecast" && <DragForecast/>}
      {view === "weather" && <SpaceWeather live={live} observed={observed} outlook={outlook} kp={kp} alerts={alerts} notifications={notifications} fleet={items} selected={selected}/>}
      {view === "analysis" && (satellite ? <OrbitHistory key={satellite.id} satellite={satellite} orbits={orbits}/> : <Loading/>)}
      {view === "private" && <PrivatePage/>}
    </main>
  </div>;
}

const FEW = 3;
/** Alerts of the satellites that are active right now. */
function Alarm({ active }: { active: ActiveWatchAlert[] }) {
  // The same reading usually crosses the limit of several satellites at once.
  const groups = new Map<string, { text: string; names: Set<string> }>();
  for (const { threshold, currentValue, satelliteName } of active) {
    const text = `${formatThreshold(threshold)}, now ${formatEnvValue(threshold.variable, currentValue)}`, group = groups.get(text) ?? { text, names: new Set<string>() };
    group.names.add(satelliteName); groups.set(text, group);
  }
  const list = [...groups.values()];
  return <section className="mc-alarm" role="status"><Bell size={17} aria-hidden="true"/>
    <ul>{list.slice(0, FEW).map(({ text, names }) => { const all = [...names]; return <li key={text}><b>{text}</b> <span>{all.slice(0, FEW).join(", ")}{all.length > FEW && ` and ${all.length - FEW} more`}</span></li>; })}{list.length > FEW && <li>and {list.length - FEW} more</li>}</ul>
    <MissionLink href="?view=satellites">See the alerts</MissionLink></section>;
}
