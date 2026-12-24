"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, LoaderCircle, Undo2, ZoomOut } from "lucide-react";
import { History, Rich } from "@/components/drag-forecast-results";
import { createSun, fitSatellite, isoOf, pastOf, type Sun } from "@/lib/drag-forecast";
import { withCurrent } from "@/lib/current-orbit";
import { altitudeFromRevolutions } from "@/lib/drag-model";
import { kinAt, kindOf } from "@/lib/drag-source";
import { datesBetween, fullDay, height } from "@/lib/drag-words";
import type { FleetItem } from "@/lib/fleet";
import { getHistory, getSolar, loadModel, loadStorms, type DragFiles } from "@/lib/mission-data";
import type { HistoryPayload } from "@/lib/orbit-history";
import { eventsOf, isInside, laneOf, LANES, stormsOf, trackOf, within, type LaneId, type PlacedEvent, type Span, type StormFile } from "@/lib/orbit-record";
import { isLow, publicName } from "@/lib/satellite-summary";
import { doing, eventWords, noManoeuvres } from "@/lib/satellite-words";
import type { SolarOutlook } from "@/lib/solar-outlook";
import { useMedia } from "@/lib/use-media";
import { notInCatalogue, useSummaries, type useOrbits } from "@/lib/use-satellites";
import { EventPicker } from "./EventList";
import { MissionLink } from "./MissionLink";
import { RecordChart, RecordStrip } from "./RecordChart";

/** Every public orbit of a satellite and what it has done with its engine. Mount it with the satellite as its key. */
export function OrbitHistory({ satellite: { id, name: given }, orbits }: { satellite: FleetItem; orbits: ReturnType<typeof useOrbits> }) {
  const [archive, setArchive] = useState<HistoryPayload | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  // Undefined while they are on their way, and null when they cannot be read. Without them there is still a record to look at.
  const [files, setFiles] = useState<DragFiles | null>(), [live, setLive] = useState<SolarOutlook | null>(null), [strong, setStrong] = useState<StormFile | null>();
  useEffect(() => {
    let gone = false;
    getHistory(id).then(value => { if (!gone) { setArchive(value); setFailed(false); } }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [id, attempt]);
  useEffect(() => {
    let gone = false;
    const keep = <T,>(set: (value: T | null) => void) => [(value: T) => { if (!gone) set(value); }, () => { if (!gone) set(null); }] as const;
    loadModel().then(...keep<DragFiles>(setFiles)); loadStorms().then(...keep<StormFile>(setStrong)); void getSolar().then(value => { if (!gone) setLive(value); });
    return () => { gone = true; };
  }, []);
  const summary = useSummaries([id]).get(id)?.value ?? null, orbit = orbits.get(id), present = orbit?.value, missing = notInCatalogue(orbit);
  const history = useMemo(() => archive && withCurrent(archive, present), [archive, present]);
  const name = !/^NORAD \d+$/.test(given) ? given : summary?.name ?? (history && publicName(history.name)) ?? given;
  const low = !history || isLow(altitudeFromRevolutions(history.sets.n.at(-1)!), history.sets.e.at(-1)!), events = useMemo(() => archive && low ? eventsOf(archive).reverse() : [], [archive, low]);
  const sun = useMemo(() => files && createSun(files.solar, live, files.now), [files, live]), storms = useMemo(() => strong && stormsOf(strong, live?.storms), [strong, live]);

  if (!history) return failed ? <section className="mc-panel mc-trouble" role="alert">
      <h2>{missing ? `There is no public orbit for NORAD ${id}` : `We could not read the past orbits of ${name}`}</h2>
      <p>{missing ? "Check the number, because satellites that came down long ago and some military ones are not in the public catalogue." : "The public archive did not answer. This usually passes in a few minutes, and its drag forecast works in the meantime."}</p>
      <div className="mc-actions"><button type="button" className="mc-button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}><Undo2 size={14}/>Try again</button>
        {!missing && <MissionLink className="mc-button" href={`?view=forecast&sat=${id}`}>Drag forecast</MissionLink>}</div></section>
    : <p className="mc-panel mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Reading every public orbit of {name}. The first time it can take up to a minute.</p>;
  return <>
    <Record id={id} name={name} history={history} all={events} low={low} lead={summary && doing(summary)} sun={sun} storms={storms}/>
    {/* Up high there is no drag to speak of, so the Sun explains nothing about its altitude. */}
    {files && sun && low && <Drag id={id} name={name} history={history} files={files} sun={sun}/>}
    <Method/>
  </>;
}

const RANGES = [[90, "90 days"], [365, "1 year"], [1096, "3 years"], [Infinity, "Everything"]] as const;
/** How much there is on each side of a manoeuvre that somebody wants to see closer. */
const AROUND_DAYS = 45;
type RecordProps = { id: number; name: string; history: HistoryPayload; /** The latest first. */ all: PlacedEvent[]; low: boolean; lead: string | null; sun: Sun | null | undefined; storms: ReturnType<typeof stormsOf> | null | undefined };
/** The chart of the record and, next to it, what the satellite did on the dates that it shows. */
function Record({ id, name, history, all, low, lead, sun, storms }: RecordProps) {
  const track = useMemo(() => trackOf(history), [history]), first = track.day[0], last = track.day[track.day.length - 1], whole: Span = [first, last];
  // Either so many days up to the present or any other dates.
  const [view, setView] = useState<number | Span>(Infinity);
  const [picked, setPicked] = useState<PlacedEvent | null>(null), [near, setNear] = useState<PlacedEvent | null>(null), touch = useMedia("(pointer: coarse)");
  const span = useMemo((): Span => typeof view === "number" ? within([Math.max(first, last - view), last], [first, last]) : view, [view, first, last]), [from, to] = span, zoomed = view !== Infinity;
  const events = useMemo(() => all.filter(event => event.kind !== "gap" && isInside(event, span)), [all, span]), gaps = useMemo(() => all.filter(event => event.kind === "gap" && isInside(event, span)), [all, span]);
  const ranges = RANGES.filter(([days]) => days === Infinity || days < last - first), lanes = LANES.filter(lane => all.some(event => laneOf(event.kind) === lane)), done = all.some(event => event.kind !== "gap");
  const show = (next: number | Span | null) => { setNear(null); setView(next ?? Infinity); };
  const closer = useCallback((event: PlacedEvent) => { setNear(null); setView(within([event.from - AROUND_DAYS, event.to + AROUND_DAYS], [first, last])); }, [first, last]);
  return <div className={`mc-record${done ? " has-list" : ""}`}>
    <section className="mc-panel"><div className="mc-row"><h2>How has the orbit of {/ (Station|Telescope)$/.test(name) && "the "}{name} changed?</h2>
        {ranges.length > 1 && <div className="df-switch is-small" role="group" aria-label="How far back">{ranges.map(([days, label]) => <button key={label} type="button" aria-pressed={view === days} onClick={() => show(days)}>{label}</button>)}</div>}</div>
      {lead && <p className="mc-lead"><Rich>{lead}</Rich></p>}
      {track.day.length < 2 ? <p className="df-hint">There is a single public orbit so far, at {height(track.km[0])}.</p> : <>
        <div className="mc-record-when"><b>{datesBetween(fullDay(from), fullDay(to))}</b>{zoomed && <button type="button" className="df-link" onClick={() => show(null)}><ZoomOut size={14}/>See everything</button>}
          <span>{touch ? "Move the ends of the strip below to look closer" : "Drag across the chart to look closer"}</span></div>
        <RecordChart name={name} track={track} whole={whole} span={span} onSpan={show} events={events} lanes={lanes} low={low} sun={sun} storms={storms} picked={picked} near={near} onPick={setPicked}/>
        {last - first > 40 && <RecordStrip track={track} whole={whole} span={span} onSpan={show}/>}
        <p className="mc-hint">{low && "Where the line comes down little by little, that is drag. Where it jumps up, its engine has raised it. Drag takes more when the Sun is active, and for a day or two after a strong storm. "}
          The chart has {track.day.length.toLocaleString("en-GB")} public orbits since {fullDay(first)}.{!done && ` ${noManoeuvres(low, name)}`}</p></>}
    </section>
    {done && <Manoeuvres id={id} events={events} gaps={gaps} zoomed={zoomed} picked={picked} onPick={setPicked} onNear={setNear} onCloser={picked && to - from <= 2 * AROUND_DAYS + picked.to - picked.from + 1 ? null : closer}/>}
  </div>;
}

const csvOf = (events: readonly PlacedEvent[]) => ["what,start_utc,end_utc,altitude_change_m,inclination_change_deg", ...events.map(event => [`"${eventWords(event).title.replaceAll("\u00a0", " ")}"`, isoOf(event.start), isoOf(event.end), event.da === null ? "" : Math.round(event.da * 1000), event.di === null ? "" : event.di.toFixed(4)].join(","))].join("\n");
const PAGE = 12;
/** The list, with a filter for each kind of manoeuvre that it has made. */
function Manoeuvres({ id, events, gaps, zoomed, picked, onPick, onNear, onCloser }: { id: number; events: PlacedEvent[]; gaps: PlacedEvent[]; zoomed: boolean } & Pick<Parameters<typeof EventPicker>[0], "picked" | "onPick" | "onNear" | "onCloser">) {
  const [wanted, setWanted] = useState<LaneId | null>(null), [many, setMany] = useState(PAGE), beside = useMedia("(min-width: 1200px)"), box = useRef<HTMLDivElement>(null);
  const lanes = LANES.flatMap(lane => { const count = events.filter(event => laneOf(event.kind) === lane).length; return count ? [{ ...lane, count }] : []; });
  // A kind that is not on these dates filters nothing.
  const list = useMemo(() => { const some = events.filter(event => laneOf(event.kind)?.id === wanted); return some.length ? some : events; }, [events, wanted]), kind = list === events ? null : wanted;
  const shown = useMemo(() => beside ? list : list.slice(0, Math.max(many, list.findIndex(event => event === picked) + 1)), [beside, list, many, picked]);
  // One that was chosen on the chart comes into sight, but the page stays where it is.
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>("li.is-on"), view = box.current;
    if (!row || !view || view.scrollHeight <= view.clientHeight) return;
    const top = row.offsetTop - view.offsetTop;
    if (top < view.scrollTop || top + row.offsetHeight > view.scrollTop + view.clientHeight) view.scrollTop = top - (view.clientHeight - row.offsetHeight) / 2;
  }, [picked, shown]);
  const download = () => {
    const href = URL.createObjectURL(new Blob([csvOf(list)], { type: "text/csv" })), link = document.createElement("a");
    link.href = href; link.download = `heliosat-manoeuvres-${id}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  return <section className="mc-panel mc-record-list"><div className="mc-row"><h2>What has it done?</h2>{list.length > 0 && <button type="button" className="mc-button" title="Download as CSV" onClick={download}><ArrowDownToLine size={14}/>CSV</button>}</div>
    {events.length === 0 ? <p className="mc-hint">We have not seen it do anything on these dates.</p> : <>
      {lanes.length > 1 && <div className="df-chips" role="group" aria-label="Kind">{[{ id: null, label: "All", count: events.length }, ...lanes].map(lane => <button key={lane.label} type="button" aria-pressed={kind === lane.id} onClick={() => { setWanted(lane.id); setMany(PAGE); }}>{lane.label} <small>{lane.count.toLocaleString("en-GB")}</small></button>)}</div>}
      <div ref={box} className="mc-record-scroll" onPointerLeave={() => onNear(null)}><EventPicker events={shown} picked={picked} onPick={onPick} onNear={onNear} onCloser={onCloser}/></div>
      {list.length > shown.length && <button type="button" className="df-link" onClick={() => setMany(many + 48)}>Show {Math.min(48, list.length - shown.length)} more</button>}</>}
    {gaps.length > 0 && <p className="mc-hint">{zoomed ? "On these dates the" : "The"} public record has {gaps.length === 1 ? "a gap" : `${gaps.length} gaps`} of several days, {gaps.length === 1 ? "from" : "the latest from"} {eventWords(gaps[0]).when}. We cannot see what it did then.</p>}
  </section>;
}

/** What drag has done to it, next to the activity of the Sun. */
function Drag({ id, name, history, files, sun }: { id: number; name: string; history: HistoryPayload; files: DragFiles; sun: Sun }) {
  const { fit, past } = useMemo(() => {
    const kind = kindOf(files.usual, id, name), fit = fitSatellite(files.table, sun, history, [], history.events, kind && kinAt(kind, altitudeFromRevolutions(history.sets.n.at(-1)!)));
    return { fit, past: pastOf(sun, history, fit.months) };
  }, [history, files, sun, id, name]);
  return <History past={past} fit={fit} name={name} id={id} sun={sun} link={false}/>;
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
