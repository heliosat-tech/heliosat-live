"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, LoaderCircle, Undo2 } from "lucide-react";
import { History, Rich } from "@/components/drag-forecast-results";
import { createSun, fitSatellite, isoOf, pastOf } from "@/lib/drag-forecast";
import { withCurrent } from "@/lib/current-orbit";
import { altitudeFromRevolutions } from "@/lib/drag-model";
import { kinAt, kindOf } from "@/lib/drag-source";
import { fullDay } from "@/lib/drag-words";
import type { FleetItem } from "@/lib/fleet";
import { getHistory, getSolar, loadModel, type DragFiles } from "@/lib/mission-data";
import type { EventKind, HistoryPayload } from "@/lib/orbit-history";
import { isLow, publicName } from "@/lib/satellite-summary";
import { doing, eventWords, noManoeuvres } from "@/lib/satellite-words";
import type { SolarOutlook } from "@/lib/solar-outlook";
import { notInCatalogue, useSummaries, type useOrbits } from "@/lib/use-satellites";
import { DAY_MS } from "../chart-kit";
import { EventList } from "./EventList";
import { MissionLink } from "./MissionLink";
import { eventsOf, laneOf, LANES, RecordChart, type RecordEvent } from "./charts";

const RANGES = [[90, "90 days"], [365, "1 year"], [1096, "3 years"], [Infinity, "Everything"]] as const;
const PAGE = 12;

/** Every public orbit of a satellite and what it has done with its engine. Mount it with the satellite as its key. */
export function OrbitHistory({ satellite: { id, name: given }, orbits }: { satellite: FleetItem; orbits: ReturnType<typeof useOrbits> }) {
  const [archive, setArchive] = useState<HistoryPayload | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const [files, setFiles] = useState<DragFiles | null>(null), [live, setLive] = useState<SolarOutlook | null>(null);
  useEffect(() => {
    let gone = false;
    getHistory(id).then(value => { if (!gone) { setArchive(value); setFailed(false); } }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [id, attempt]);
  useEffect(() => {
    let gone = false;
    // Without the model there is still a record to look at.
    loadModel().then(value => { if (!gone) setFiles(value); }, () => {});
    void getSolar().then(value => { if (!gone) setLive(value); });
    return () => { gone = true; };
  }, []);
  const summary = useSummaries([id]).get(id)?.value ?? null, orbit = orbits.get(id), present = orbit?.value, missing = notInCatalogue(orbit);
  const history = useMemo(() => archive && withCurrent(archive, present), [archive, present]);
  const name = !/^NORAD \d+$/.test(given) ? given : summary?.name ?? (history && publicName(history.name)) ?? given;
  const low = !history || isLow(altitudeFromRevolutions(history.sets.n.at(-1)!), history.sets.e.at(-1)!), events = useMemo(() => history && low ? eventsOf(history).reverse() : [], [history, low]);

  if (!history) return failed ? <section className="mc-panel mc-trouble" role="alert">
      <h2>{missing ? `There is no public orbit for NORAD ${id}` : `We could not read the past orbits of ${name}`}</h2>
      <p>{missing ? "Check the number, because satellites that came down long ago and some military ones are not in the public catalogue." : "The public archive did not answer. This usually passes in a few minutes, and its drag forecast works in the meantime."}</p>
      <div className="mc-actions"><button type="button" className="mc-button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}><Undo2 size={14}/>Try again</button>
        {!missing && <MissionLink className="mc-button" href={`?view=forecast&sat=${id}`}>Drag forecast</MissionLink>}</div></section>
    : <p className="mc-panel mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Reading every public orbit of {name}. The first time it can take up to a minute.</p>;
  return <>
    <Record name={name} history={history} events={events} lead={summary && doing(summary)}/>
    {/* Up high there is no drag to speak of, so the Sun explains nothing about its altitude. */}
    {files && low && <Drag id={id} name={name} history={history} files={files} live={live}/>}
    <Manoeuvres id={id} name={name} events={events} low={low}/>
    <Method/>
  </>;
}

function Record({ name, history, events, lead }: { name: string; history: HistoryPayload; events: RecordEvent[]; lead: string | null }) {
  const { t } = history.sets, today = t[t.length - 1] / DAY_MS, span = (t[t.length - 1] - t[0]) / DAY_MS, ranges = RANGES.filter(([days]) => days === Infinity || days < span), [days, setDays] = useState<number>(ranges.some(([value]) => value === 365) ? 365 : Infinity);
  return <section className="mc-panel"><div className="mc-row"><h2>How has the orbit of {name} changed?</h2>
      {ranges.length > 1 && <div className="df-switch is-small" role="group" aria-label="How far back">{ranges.map(([value, label]) => <button key={label} type="button" aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}</div>}</div>
    {lead && <p className="mc-lead"><Rich>{lead}</Rich></p>}
    <RecordChart history={history} events={events} days={days}/>
    <p className="mc-hint">{t.length.toLocaleString("en-GB")} public orbits since {fullDay(t[0] / DAY_MS)}.{events.some(event => laneOf(event.kind) && event.end >= today - days) && " Each mark under the chart is something that it did, on its date. Raising it makes up for drag most of the time."}</p>
  </section>;
}

/** What drag has done to it, next to the activity of the Sun. */
function Drag({ id, name, history, files, live }: { id: number; name: string; history: HistoryPayload; files: DragFiles; live: SolarOutlook | null }) {
  const { sun, fit, past } = useMemo(() => {
    const sun = createSun(files.solar, live, files.now), kind = kindOf(files.usual, id, name), fit = fitSatellite(files.table, sun, history, [], history.events, kind && kinAt(kind, altitudeFromRevolutions(history.sets.n.at(-1)!)));
    return { sun, fit, past: pastOf(sun, history, fit.months) };
  }, [history, files, live, id, name]);
  return <History past={past} fit={fit} name={name} id={id} sun={sun} link={false}/>;
}

const csvOf = (events: readonly RecordEvent[]) => ["what,start_utc,end_utc,altitude_change_m,inclination_change_deg", ...events.map(event => [`"${eventWords(event).title.replaceAll("\u00a0", " ")}"`, isoOf(event.start), isoOf(event.end), event.da === null ? "" : Math.round(event.da * 1000), event.di === null ? "" : event.di.toFixed(4)].join(","))].join("\n");
/** The list, with a filter for each kind of manoeuvre that it has made. */
function Manoeuvres({ id, name, events: all, low }: { id: number; name: string; events: RecordEvent[]; low: boolean }) {
  const [events, gaps] = useMemo(() => [all.filter(event => event.kind !== "gap"), all.filter(event => event.kind === "gap")], [all]);
  const [kind, setKind] = useState<string | null>(null), [many, setMany] = useState(PAGE), lanes = LANES.flatMap(lane => { const count = events.filter(event => (lane.kinds as readonly EventKind[]).includes(event.kind)).length; return count ? [{ ...lane, count }] : []; });
  const list = kind === null ? events : events.filter(event => laneOf(event.kind)?.id === kind), pick = (next: string | null) => { setKind(next); setMany(PAGE); };
  const download = () => {
    const href = URL.createObjectURL(new Blob([csvOf(list)], { type: "text/csv" })), link = document.createElement("a");
    link.href = href; link.download = `heliosat-manoeuvres-${id}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  return <section className="mc-panel"><div className="mc-row"><h2>What has it done, one by one?</h2>{list.length > 0 && <button type="button" className="mc-button" onClick={download}><ArrowDownToLine size={14}/>Download CSV</button>}</div>
    {events.length === 0 ? <p className="mc-hint">{noManoeuvres(low, name)}</p> : <>
      {lanes.length > 1 && <div className="df-chips" role="group" aria-label="Kind">{[{ id: null, label: "All", count: events.length }, ...lanes].map(lane => <button key={lane.label} type="button" aria-pressed={kind === lane.id} onClick={() => pick(lane.id)}>{lane.label} <small>{lane.count.toLocaleString("en-GB")}</small></button>)}</div>}
      <EventList events={list.slice(0, many)}/>
      {list.length > many && <button type="button" className="df-link" onClick={() => setMany(many + 48)}>Show {Math.min(48, list.length - many)} more</button>}</>}
    {gaps.length > 0 && <p className="mc-hint">The public record has {gaps.length === 1 ? "a gap" : `${gaps.length} gaps`} of several days, {gaps.length === 1 ? "from" : "the latest from"} {eventWords(gaps[0]).when}. We cannot see what it did then.</p>}
  </section>;
}

function Method() {
  return <details className="mc-panel mc-method"><summary>How do we know, and what can be missing?</summary>
    <p>We compare each public orbit with the ones before and after it. Drag brings a satellite down little by little, so a sudden step in its altitude or in the tilt of its orbit means that its engine was running.</p>
    <p>Drag is not the same every day, so we leave out any change that it could explain, and those that only show in a single odd orbit.</p>
    <p>We checked this on 20 satellites whose operators publish every manoeuvre. Of the changes of altitude that we list, 87% were real manoeuvres. We only find a bit less than half of the ones that they made, because the smallest are lost in the noise of the public orbits.</p>
    <p>The orbit shows what a satellite did, not why. Still, there are clues. Raising it usually wins back what drag took. When it moves and comes back within days, it was probably getting out of the way of something. Tilting the orbit keeps its inclination against the pull of the Sun and the Moon, and has nothing to do with drag.</p>
    <p>Orbits come from Space-Track through SatChecker, of the International Astronomical Union, and from CelesTrak.</p>
  </details>;
}
