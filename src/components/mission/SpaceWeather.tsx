"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bell, BellOff, BellRing, LoaderCircle } from "lucide-react";
import { Rich } from "@/components/drag-forecast-results";
import { metres } from "@/lib/drag-words";
import { EXAMPLES, type FleetItem } from "@/lib/fleet";
import { getSolar } from "@/lib/mission-data";
import type { SolarOutlook } from "@/lib/solar-outlook";
import { dayName, nextHour, sentence, situation, stormName, sunLead, windRows } from "@/lib/space-weather-words";
import type { StormNotifications } from "@/lib/use-storm-notifications";
import { useSummaries } from "@/lib/use-satellites";
import type { G3StudySummary } from "@/services/geomagneticStormStudySummaryService";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import type { NoaaAlertsResponse } from "@/services/noaaAlertsService";
import type { KpPoint, NoaaOutlookDay, ObservedStormScales } from "@/services/noaaStormScalesService";
import { Bulletins } from "./Bulletins";
import { MissionLink } from "./MissionLink";
import { PastWind } from "./PastWind";
import { Seen } from "./Seen";
import { KpChart, Levels, SunChart, WindChart } from "./charts";

type Props = {
  live: L1ForecastPanelData; observed: ObservedStormScales | null; outlook: NoaaOutlookDay[]; kp: KpPoint[]; alerts: NoaaAlertsResponse; study: G3StudySummary | null;
  notifications: StormNotifications; fleet: FleetItem[];
};
/** Whether there is a storm, what comes next and what it does to satellites. */
export function SpaceWeather({ live, observed, outlook, kp, alerts, study, notifications, fleet }: Props) {
  const now = live.generatedAtMs, state = situation(observed, kp, now), next = nextHour(live), wind = useMemo(() => windRows(live), [live]), [back, setBack] = useState(false);
  return <>
    <section className="mc-panel mc-headline">
      <div><h2>{state.title}</h2><p className="mc-say"><Rich>{state.text}</Rich></p></div>
      <dl className="mc-scales">
        <Scale letter="G" level={observed?.g.level ?? null} title="Geomagnetic storm">It heats the upper air, so drag goes up.</Scale>
        <Scale letter="S" level={observed?.s.level ?? null} title="Particles from the Sun">They can upset electronics and wear out solar panels.</Scale>
        <Scale letter="R" level={observed?.r.level ?? null} title="Radio blackout">A solar flare that cuts radio links on the day side.</Scale>
      </dl>
    </section>
    <div className="mc-grid is-even">
      <section className="mc-panel"><h2>What comes in the next hour?</h2><h3 data-tone={next.tone}>{next.title}</h3><p className="mc-say"><Rich>{next.text}</Rich></p><Notify {...notifications}/></section>
      <section className="mc-panel"><h2>And in the next days?</h2>
        {outlook.length ? <><div className="df-scroll"><table className="df-table is-centred"><thead><tr><th scope="col">Day</th><th scope="col">Geomagnetic storm</th><th scope="col">Chance of radio blackouts</th><th scope="col">Chance of particles</th></tr></thead>
          <tbody>{outlook.map(day => <tr key={day.dateUtc}><th scope="row">{dayName(day.dateUtc, now)}</th><td>{sentence(stormName(day.g.level))}{day.g.level > 0 && <small>G{day.g.level}</small>}</td><td>{percent(day.rMinorProbPct)}</td><td>{percent(day.sProbPct)}</td></tr>)}</tbody></table></div>
          <p className="mc-hint">Forecast by NOAA. The storm is the strongest that it expects at some point of the day.</p></> : <p className="mc-hint">NOAA’s forecast is not available right now.</p>}</section>
    </div>
    <section className="mc-panel"><h2>How disturbed is the magnetic field of the Earth?</h2>
      <p className="mc-lead">The Kp index sums it up from 0 to 9 every three hours. From 5 up it counts as a storm. Then the upper air heats up and swells, and satellites in low orbit meet more drag for a day or two.</p>
      {kp.length > 1 ? <KpChart points={kp} now={now}/> : <p className="mc-hint">NOAA’s index is not available right now.</p>}</section>
    <Seen className="mc-seen"><Storm fleet={fleet}/></Seen>
    <div className="mc-grid is-even">
      <Seen className="mc-panel mc-seen"><Sun/></Seen>
      <section className="mc-panel"><h2>What is the solar wind bringing?</h2>
        <p className="mc-lead">The solar wind carries a magnetic field. When it points south, below zero, it opens the way to storms, and a fast wind makes them stronger. What is to the right of “Now” has already been measured and is on its way.</p>
        <WindChart rows={wind} now={now} field="bz"/><WindChart rows={wind} now={now} field="speed"/></section>
    </div>
    <Bulletins data={alerts} now={now}/>
    <details className="mc-panel mc-method"><summary>How does the forecast of the next hour work, and how far to trust it?</summary>
      <p>Satellites at L1, 1.5 million km towards the Sun, measure the solar wind before it gets here. From its speed we work out when it arrives, and from its speed and its magnetic field, averaged over 30 minutes, how much it will disturb the Earth. We only announce a storm when it would be strong (G3, about Kp 7) for at least 10 minutes, and when the readings are recent and cover at least 80% of that hour.</p>
      <p>Storms this strong are rare. From January 2024 to April 2026, around the peak of the solar cycle, there was about one a month. They tend to come together, with quiet weeks in between.</p>
      {study && <p>We have also tested another model on {study.observedEvents} past storms. It saw {study.recallPct.toFixed(0)}% of them coming, and {study.falseAlarmRatioPct.toFixed(0)}% of its warnings were false alarms. That one is not behind the forecast of this page.</p>}
      <p>The readings come from {live.sourceLabel ?? "NOAA"} and now cover {live.geomagneticForecast.coveragePct.toFixed(0)}% of the next hour. {live.warnings.join(" ")}</p>
    </details>
    <details className="mc-panel mc-method" onToggle={event => { if (event.currentTarget.open) setBack(true); }}><summary>What did the solar wind look like over the last day, month or year?</summary>
      {back && <PastWind/>}</details>
  </>;
}
const percent = (value: number | null) => value === null ? "—" : `${value}%`;

function Scale({ letter, level, title, children }: { letter: string; level: number | null; title: string; children: ReactNode }) {
  return <div><dt>{title}</dt><dd><Levels letter={letter} level={level}/><small>{children}</small></dd></div>;
}

const NOTIFY = {
  on: { icon: BellRing, button: "Stop telling me", hint: "This browser will tell you when a strong storm (G3 or more) is on its way. It checks every minute while this page is open, in any tab." },
  off: { icon: Bell, button: "Tell me about strong storms", hint: "This browser can tell you when a strong storm (G3 or more) is on its way. It checks every minute while this page is open, in any tab." },
  blocked: { icon: BellOff, button: null, hint: "Notifications are blocked for this page. Allow them in the settings of the browser to hear about strong storms." },
  unsupported: { icon: BellOff, button: null, hint: "This browser cannot show notifications of strong storms." },
};
function Notify({ state, toggle }: StormNotifications) {
  const { icon: Icon, button, hint } = NOTIFY[state];
  return <div className="mc-notify">{button ? <button type="button" className="mc-button" aria-pressed={state === "on"} onClick={() => void toggle()}><Icon size={15}/>{button}</button> : <Icon size={16} aria-hidden="true"/>}<p className="mc-hint">{hint}</p></div>;
}

const MANY = 12;
/** The same storm does very different things to satellites at different heights. */
function Storm({ fleet }: { fleet: FleetItem[] }) {
  const items = fleet.length ? fleet : EXAMPLES, summaries = useSummaries(useMemo(() => items.map(item => item.id), [items]));
  const rows = items.flatMap(({ id, name }) => { const summary = summaries.get(id)?.value; return summary?.storm ? [{ id, name, metres: summary.storm, altitudeKm: summary.altitudeKm }] : []; }).sort((a, b) => b.metres - a.metres);
  const waiting = items.some(({ id }) => summaries.get(id)?.busy ?? true), shown = rows.slice(0, MANY), most = rows[0]?.metres ?? 1;
  return <section className="mc-panel"><h2>What would a big storm do to {fleet.length ? "your satellites" : "a satellite"}?</h2>
    <p className="mc-lead">The storm of 10–13 May 2024 was the strongest in two decades. In four days, one like it would take this much altitude from {fleet.length ? "each of them" : "these well-known satellites"}, on top of what they usually lose. The lower they fly, the more they suffer.</p>
    {rows.length > 0 && <ul className="mc-bars">{shown.map(row => <li key={row.id}><MissionLink href={`?view=forecast&sat=${row.id}`}>{row.name}</MissionLink><small>{Math.round(row.altitudeKm)} km</small><i><u style={{ width: `${Math.max(0.6, 100 * row.metres / most)}%` }}/></i><b>{metres(row.metres)}</b></li>)}</ul>}
    {waiting ? <p className="mc-hint" role="status"><LoaderCircle size={14} className="spinning"/> Reading their orbits…</p> : rows.length === 0 && <p className="mc-hint">None of them flies low enough to notice it.</p>}
    {rows.length > MANY && <p className="mc-hint">The other {rows.length - MANY} lose less than {metres(shown[MANY - 1].metres)}.</p>}
  </section>;
}

function Sun() {
  const [solar, setSolar] = useState<SolarOutlook | null | undefined>();
  useEffect(() => { let gone = false; void getSolar().then(value => { if (!gone) setSolar(value); }); return () => { gone = true; }; }, []);
  return <><h2>How active will the Sun be?</h2>
    {solar === undefined ? <p className="mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Loading NOAA’s forecast…</p> : !solar ? <p className="mc-hint">The solar forecast is not available right now.</p>
      : <><p className="mc-lead"><Rich>{sunLead(solar)}</Rich></p><SunChart solar={solar}/></>}</>;
}
