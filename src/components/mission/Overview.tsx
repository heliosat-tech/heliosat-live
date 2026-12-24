"use client";

import { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import { Rich } from "@/components/drag-forecast-results";
import { metres, speed, speedRange } from "@/lib/drag-words";
import type { FleetItem } from "@/lib/fleet";
import type { SatelliteSummary } from "@/lib/satellite-summary";
import { ahead, fallOf, noManoeuvres } from "@/lib/satellite-words";
import { notInCatalogue, useSummaries, type useOrbits } from "@/lib/use-satellites";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import type { KpPoint, NoaaOutlookDay, ObservedStormScales } from "@/services/noaaStormScalesService";
import { EventList } from "./EventList";
import { MissionLink } from "./MissionLink";
import { OrbitPanel } from "./OrbitPanel";
import { SatelliteSearch } from "./SatelliteSearch";
import { WeatherSummary } from "./WeatherSummary";
import { LossChart, TrackChart } from "./charts";

type Props = {
  satellite: FleetItem; /** There is no satellite on the list yet, so a well-known one shows how it works. */ example: boolean;
  onAdd: (item: FleetItem) => void; orbits: ReturnType<typeof useOrbits>;
  live: L1ForecastPanelData; observed: ObservedStormScales | null; outlook: NoaaOutlookDay[]; kp: KpPoint[];
};
/** What is happening to one satellite, what comes next and what it will cost. */
export function Overview({ satellite, example, onAdd, orbits, ...weather }: Props) {
  const { id } = satellite, entry = useSummaries(useMemo(() => [id], [id])).get(id), orbit = orbits.get(id), missing = notInCatalogue(orbit);
  const summary = entry?.value ?? null, name = /^NORAD \d+$/.test(satellite.name) ? summary?.name ?? orbit?.value?.name ?? satellite.name : satellite.name;
  return <>
    {example && <section className="mc-panel mc-add-box"><div><h2>Follow your own satellites</h2><p>This is the International Space Station, as an example. Add yours to see the same about them.</p></div>
      <SatelliteSearch label="Search the public catalogue" onPick={onAdd}/></section>}
    <div className="mc-grid"><OrbitPanel id={id} name={name} tle={orbit?.value ?? null} missing={missing} entry={entry}/><WeatherSummary {...weather}/></div>
    {/* When its orbit cannot be read, the panel above already says why. */}
    {!(entry?.failed && !summary) && (summary && !summary.outlook ? <Lately id={id} summary={summary}/> : <div className="mc-grid is-even"><Ahead id={id} summary={summary}/><Lately id={id} summary={summary}/></div>)}
  </>;
}

type CardProps = { id: number; summary: SatelliteSummary | null };
const Ghost = () => <div className="mc-ghost" aria-hidden="true"/>;
/** Where the drag of a satellite comes from, in one sentence. */
const SOURCES = {
  measured: "We measured its drag on its own orbit.",
  kin: "Its own drag cannot be told apart from its manoeuvres, so we use the one of other satellites like it.",
  typical: "Its own drag cannot be told apart from its manoeuvres, so we use the one of a usual satellite. In the full forecast you can enter its mass and area instead.",
  size: "Its drag comes from its mass and area.",
};

function Ahead({ id, summary }: CardProps) {
  const fall = summary && fallOf(summary), charted = !!summary?.outlook && summary.outlook.days.length > 2;
  // With a day or two left there is nothing to draw, so the card is as tall as its text.
  return <section className={`mc-panel${summary?.outlook && !charted ? " is-brief" : ""}`}><div className="mc-row"><h2>What will drag do to it?</h2><MissionLink href={`?view=forecast&sat=${id}`}>Full forecast<ArrowUpRight size={15}/></MissionLink></div>
    {!summary?.outlook ? <Ghost/> : <>
      <p className="mc-say"><Rich>{ahead(summary)!}</Rich></p>
      {charted && <LossChart days={summary.outlook.days} reentry={summary.outlook.reentry}/>}
      <dl className="mc-facts">
        {fall && <div><dt>Without boosts it falls</dt><dd>{fall.typical}{fall.range && <small>{fall.range}</small>}</dd></div>}
        {summary.hold && <div><dt>Staying at this altitude costs</dt><dd>{speed(summary.hold.typical)} a year<small>{speedRange(summary.hold)}</small></dd></div>}
        {!!summary.storm && <div><dt>A storm like May 2024 takes</dt><dd>{metres(summary.storm)}<small>in four days</small></dd></div>}
      </dl>
      {summary.drag && <p className="mc-hint">{SOURCES[summary.drag.source]}{charted && " The band is where it falls two out of three times."}</p>}
    </>}
  </section>;
}

function Lately({ id, summary }: CardProps) {
  return <section className="mc-panel"><div className="mc-row"><h2>What has it done lately?</h2><MissionLink href={`?view=analysis&sat=${id}`}>Orbit history<ArrowUpRight size={15}/></MissionLink></div>
    {!summary ? <Ghost/> : <>
      <TrackChart track={summary.track} size={210}/>
      {summary.events.length ? <><p className="df-axis">Latest manoeuvres</p><EventList events={summary.events.slice(0, 4)}/></>
        : <p className="mc-hint">{summary.partial ? "Its past orbits are not available right now." : noManoeuvres(summary.state !== "high")}</p>}
    </>}
  </section>;
}
