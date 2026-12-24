"use client";

import { useMemo, useState } from "react";
import { ChevronDown, LoaderCircle } from "lucide-react";
import { Rich } from "@/components/drag-forecast-results";
import { flyerOf, typicalFlyer } from "@/lib/drag-ahead";
import { repeated } from "@/lib/drag-ahead-words";
import { figureOf, RANGES, type Range } from "@/lib/drag-tracks";
import { height } from "@/lib/drag-words";
import { EXAMPLES, type FleetItem } from "@/lib/fleet";
import type { SatelliteSummary } from "@/lib/satellite-summary";
import type { SpaceWeatherFeed } from "@/lib/space-weather-feed";
import { useMedia } from "@/lib/use-media";
import { useSummaries } from "@/lib/use-satellites";
import type { Drag } from "@/lib/use-space-weather";
import type { KpPoint } from "@/services/noaaStormScalesService";
import { Tracks } from "./Tracks";

const HEIGHTS = [400, 500, 600, 800], USUAL_KM = 500, DAY_MS = 86_400_000;
type Weather = { feed: SpaceWeatherFeed | null | undefined; kp: KpPoint[]; /** Of the storm that there is now. */ level: number | null; now: number };
type Props = Weather & { drag: Drag | null; failed: boolean; fleet: FleetItem[]; selected: number | null };
/** From the Sun to drag, over the days of a storm, the weeks of a solar rotation and the years of a cycle. */
export function DragAhead({ drag, failed, fleet, selected, ...weather }: Props) {
  const [range, setRange] = useState<Range>("days"), [choice, setChoice] = useState<string | null>(null);
  const satellites = fleet.length ? fleet : EXAMPLES, wanted = choice ?? (fleet.length ? `sat-${selected ?? fleet[0].id}` : `alt-${USUAL_KM}`), number = Number(wanted.slice(4)), item = wanted.startsWith("sat") ? satellites.find(({ id }) => id === number) ?? null : null;
  const entry = useSummaries(useMemo(() => item ? [item.id] : [], [item])).get(item?.id ?? 0);
  return <section className="mc-panel mc-ahead">
    <div className="mc-row"><h2>How much drag is there, and what comes next?</h2>
      <div className="mc-actions">
        <label className="mc-select is-plain"><select aria-label="Drag on" value={wanted} onChange={event => setChoice(event.target.value)}>
          <optgroup label={fleet.length ? "My satellites" : "Well-known satellites"}>{satellites.map(({ id, name }) => <option key={id} value={`sat-${id}`}>{name}</option>)}</optgroup>
          <optgroup label="A typical satellite">{HEIGHTS.map(km => <option key={km} value={`alt-${km}`}>Typical satellite at {km} km</option>)}</optgroup></select><ChevronDown size={14}/></label>
        <div className="df-switch is-small" role="group" aria-label="How far to look">{(Object.keys(RANGES) as Range[]).map(key => <button key={key} type="button" aria-pressed={key === range} onClick={() => setRange(key)}>{RANGES[key]}</button>)}</div>
      </div></div>
    {drag ? <Chart {...weather} drag={drag} range={range} name={item?.name ?? null} summary={item && entry?.value || null} unread={!!entry && entry.failed && !entry.busy} usualKm={item ? USUAL_KM : number}/>
      : failed ? <p className="mc-hint">The model of the upper air could not be loaded. Reload the page to try again.</p> : <p className="mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Loading…</p>}
  </section>;
}

type ChartProps = Weather & {
  drag: Drag; range: Range; /** The satellite that one asked for, if any. */ name: string | null; summary: SatelliteSummary | null; /** Its orbits could not be read. */ unread: boolean;
  /** Altitude of the typical satellite, which also stands in for one that we cannot work out. */ usualKm: number;
};
function Chart({ drag, range, name, summary, unread, usualKm, feed, kp, level, now }: ChartProps) {
  const narrow = useMedia("(max-width: 640px)"), own = useMemo(() => summary && flyerOf(summary), [summary]);
  const figure = useMemo(() => {
    const flyer = own ?? typicalFlyer(usualKm, drag.typical);
    return figureOf(range, { model: drag, flyer, who: { name: own ? name! : "a typical satellite", altitude: height(flyer.altitudeKm), typical: !own }, feed, kp, level, now: now / DAY_MS, narrow });
  }, [drag, range, name, own, usualKm, feed, kp, level, now, narrow]);
  const missing = repeated(range, drag.sun.official, kp.length > 0);
  return <>
    <p className="mc-lead"><Rich>{figure.lead}</Rich></p>
    {name && !own && <p className="mc-stand-in" role="status">{standIn(name, summary?.state, unread)}</p>}
    {missing && <p className="mc-stand-in" role="status">{missing}</p>}
    <Tracks key={range} label="Moment of the chart" figure={figure}/>
    <div className="df-legend"><span className="df-key"><i data-kind="ink"/>So far</span>{range === "years" ? <><span className="df-key"><i/>Middle of the last six cycles</span><span className="df-key"><i data-kind="band"/>From the calmest to the most active of them</span></>
      : <><span className="df-key"><i/><i data-kind="next"/>Forecast</span><span className="df-key"><i data-kind="calm"/>Drag without storms</span><span className="df-key"><i data-kind="storm"/>Storm</span></>}</div>
    <p className="mc-hint">Drag is worked out for the altitude it has today, so what changes is only the Sun.</p>
  </>;
}
/** Why the chart cannot be about the satellite that one asked for. */
function standIn(name: string, state: SatelliteSummary["state"] | undefined, unread: boolean): string {
  const usual = `a typical satellite at ${height(USUAL_KM)}`;
  return unread ? `The past orbits of ${name} could not be read, so this is ${usual}.` : !state ? `We are reading the past orbits of ${name}. In the meantime, this is ${usual}.`
    : state === "gone" ? `${name} is no longer in orbit, so this is ${usual}.` : state === "reentering" ? `${name} is about to re-enter the atmosphere, so this is ${usual}.` : `${name} flies too high for drag to matter, so this is ${usual}.`;
}
