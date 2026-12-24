"use client";

import { memo, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { dateMarks, scale } from "@/components/chart-kit";
import type { Sun } from "@/lib/drag-forecast";
import { datesBetween, fullDay, metres, monthYear } from "@/lib/drag-words";
import { closest, eventsAt, fluxIn, heightsIn, isInside, laneOf, LANES, lineIn, namedStorms, withEnd, within, type LaneId, type PlacedEvent, type Span, type Storm, type Track } from "@/lib/orbit-record";
import { eventWords } from "@/lib/satellite-words";
import { sentence, stormName, sunWord } from "@/lib/space-weather-words";
import { useWidth } from "@/lib/use-width";

/** Room for the figures of the axes, as in the rest of the charts. */
const LEFT = 46, RIGHT = 12;
const round = (value: number) => Math.round(value * 10) / 10;
const pathOf = (points: readonly (readonly [number, number] | null)[], x: (day: number) => number, y: (value: number) => number) => {
  let pen = "M", path = "";
  for (const point of points) { if (!point) { pen = "M"; continue; } path += `${pen}${round(x(point[0]))} ${round(y(point[1]))}`; pen = "L"; }
  return path;
};
const kpText = (kp: number) => `Kp\u00a0${kp.toFixed(1)}`;

/* ---------- What it did ---------- */

/** Up when it went up and down when it went down. Next to each other there is only room for a thin stroke. */
const GLYPHS: Record<LaneId, [wide: string, thin: string]> = {
  raised: ["M0 0V-10.5M-3.6-6.9L0-10.5L3.6-6.9", "M0 0V-10"], lowered: ["M0 0V10.5M-3.6 6.9L0 10.5L3.6 6.9", "M0 0V10"],
  pair: ["M0-10.5V10.5M-3.6-6.9L0-10.5L3.6-6.9M-3.6 6.9L0 10.5L3.6 6.9", "M0-10V10"], tilted: ["M-3.6 0a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0", "M-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0"],
  decay: ["M-5 2H5V7H-5Z", "M-1 2H1V7H-1Z"],
};
/** What each mark means, next to the name of its row. */
const Key = ({ lanes, top }: { lanes: readonly Lane[]; top: number }) => <div className="mc-record-key" style={{ top }} aria-hidden="true"><b>What it did</b>
  {lanes.map(({ id, label }) => <span key={id}><svg data-lane={id} viewBox={`-6 ${{ raised: -11.75, lowered: -1.25, pair: -7, tilted: -6.5, decay: -2 }[id]} 12 ${id === "pair" ? 14 : 13}`} width="12" height={id === "pair" ? 14 : 13}><path d={id === "pair" ? "M0-6V6M-3-3L0-6L3-3M-3 3L0 6L3 3" : GLYPHS[id][0]}/></svg>{label}</span>)}
</div>;
/** Days that a change has to last to be drawn as a bar and not as a single mark. */
const LONG_DAYS = 3;

const Marks = memo(function Marks({ events, span: [from, to], plot, y, lit }: { events: readonly PlacedEvent[]; span: Span; plot: number; y: number; lit: PlacedEvent | null }) {
  const x = (day: number) => LEFT + (day - from) / (to - from) * plot, thin = plot / Math.max(1, events.length) < 11;
  return <g className="mc-record-marks" transform={`translate(0 ${y})`}>
    <line className="is-base" x1={LEFT} x2={LEFT + plot} y1={0} y2={0}/>
    {/* The rings go last, because they hide the line under them. */}
    {[...events].sort((a, b) => Number(a.kind === "plane") - Number(b.kind === "plane")).map((event, k) => {
      const lane = laneOf(event.kind)?.id, on = event === lit, a = x(Math.max(from, event.from)), b = x(Math.min(to, event.to));
      return !lane ? null : lane === "decay" || event.to - event.from > LONG_DAYS && lane !== "tilted" && lane !== "pair"
        ? <rect key={k} data-lane={lane} className={on ? "is-on" : ""} x={round(a)} width={Math.max(3, round(b - a))} y={lane === "raised" ? -8 : 2} height={6}/>
        : <path key={k} data-lane={lane} className={on ? "is-on" : ""} transform={`translate(${round((a + b) / 2)} 0)`} d={GLYPHS[lane][thin && !on ? 1 : 0]}/>;
    })}
  </g>;
});

/* ---------- The chart ---------- */

/** Rows from top to bottom, with the room that each one needs above it. They keep their place while the Sun loads, so that nothing jumps. */
function layout(narrow: boolean, /** Lines that the names of its marks take. */ keys: number, storm: boolean, flux: boolean) {
  const sizes = { altitude: [24, narrow ? 190 : 260], lane: keys ? [16 + 18 * keys, 28] : null, storm: storm ? [36, 26] : null, flux: flux ? [36, narrow ? 76 : 92] : null };
  const rows = { altitude: { top: 0, bottom: 0 }, lane: null as Row | null, storm: null as Row | null, flux: null as Row | null, bottom: 0 };
  for (const key of ["altitude", "lane", "storm", "flux"] as const) {
    const size = sizes[key];
    if (size) { const top = rows.bottom + size[0]; rows.bottom = top + size[1]; rows[key] = { top, bottom: rows.bottom }; }
  }
  return rows;
}
type Row = { top: number; bottom: number }; type Lane = typeof LANES[number];
/** Lines that the names of the marks take, with each one a little wider than it is, so that they never land on the marks. */
function keyLines(lanes: readonly Lane[], width: number) {
  let lines = 1, used = 80;
  for (const { label } of lanes) { const own = 32 + 6.5 * label.length; if (used + own - 15 > width) { lines++; used = 0; } used += own; }
  return lines;
}

type Props = {
  name: string; track: Track; /** From the first to the last public orbit. */ whole: Span; span: Span;
  /** Null goes back to the whole record. */
  onSpan: (span: Span | null) => void;
  /** The ones of the stretch on screen, and the kinds that there are in the whole record. */
  events: readonly PlacedEvent[]; lanes: readonly Lane[];
  /** Whether the Sun and the manoeuvres have a place here. Up high there is no drag, and nothing is looked for. */
  low: boolean;
  /** Undefined while they load, and null when they could not be read. */
  sun: Sun | null | undefined; storms: readonly Storm[] | null | undefined;
  /** The event that somebody chose, and the one that they are pointing at in the list. */
  picked: PlacedEvent | null; near: PlacedEvent | null; onPick: (event: PlacedEvent | null) => void;
};
/** Altitude, manoeuvres, strong solar storms and solar activity on the same dates. Dragging across it looks closer at a stretch. */
export function RecordChart({ name, track, whole, span, onSpan, events, lanes, low, sun, storms, picked, near, onPick }: Props) {
  const [box, width] = useWidth(), clip = useId(), narrow = width > 0 && width < 560, plot = Math.max(1, width - LEFT - RIGHT), [from, to] = span;
  const [pointer, setPointer] = useState<{ day: number; y: number } | null>(null), [brush, setBrush] = useState<Span | null>(null), start = useRef<number | null>(null);
  const x = (day: number) => LEFT + (day - from) / (to - from) * plot, reach = 8 * (to - from) / plot;

  const keys = low ? keyLines(lanes, width) : 0, rows = useMemo(() => layout(narrow, keys, low && storms !== null, low && sun !== null), [narrow, keys, low, storms, sun]);

  const heights = useMemo(() => {
    const { low: least, high: most, began } = heightsIn(track, [from, to]), { domain, ticks } = scale(least, most, narrow ? 3 : 4, [1, 2, 5, 10]), step = ticks[1] - ticks[0];
    return { domain, ticks, began, digits: step >= 0.999 ? 0 : step >= 0.0999 ? 1 : 2, tall: domain[1] - domain[0] };
  }, [track, from, to, narrow]);
  const heightAt = (km: number) => rows.altitude.bottom - (km - heights.domain[0]) / heights.tall * (rows.altitude.bottom - rows.altitude.top);
  const line = useMemo(() => {
    const { top, bottom } = rows.altitude, { domain, tall } = heights;
    return width ? pathOf(lineIn(track, [from, to], plot), day => LEFT + (day - from) / (to - from) * plot, km => bottom - (km - domain[0]) / tall * (bottom - top)) : "";
  }, [track, from, to, width, plot, rows, heights]);

  const flux = useMemo(() => {
    if (!sun || !rows.flux) return null;
    const { daily, read, points } = fluxIn(sun, [from, to], plot / 2), { top, bottom } = rows.flux;
    // Always from the same floor, so that a quiet Sun looks quiet on any dates.
    const most = Math.max(200, 50 * Math.ceil(Math.max(...points.map(([, value]) => value)) / 50)), step = narrow || most > 250 ? 100 : 50, ticks = Array.from({ length: Math.floor((most - 50) / step) + 1 }, (_, k) => 50 + k * step);
    const y = (value: number) => bottom - (value - 50) / (most - 50) * (bottom - top);
    return { daily, read, ticks, y, path: pathOf(points, day => LEFT + (day - from) / (to - from) * plot, y) };
  }, [sun, from, to, plot, rows, narrow]);
  const seen = useMemo(() => (storms ?? []).filter(storm => storm.end + 1 >= from && storm.start <= to), [storms, from, to]);
  const names = useMemo(() => namedStorms(seen, 74 * (to - from) / plot, narrow ? 2 : 6), [seen, from, to, plot, narrow]);
  const dates = dateMarks(from, to, Math.max(3, Math.min(12, Math.floor(plot / 96))));

  /* What is under the pointer. */
  const k = pointer && closest(track, pointer.day), moment = k === null ? null : track.day[k], gone = pointer !== null && Math.abs(moment! - pointer.day) > Math.max(3, reach), day = pointer && (gone ? pointer.day : moment!);
  const here = pointer ? eventsAt(events, pointer.day, reach).slice(0, 3) : [], storm = pointer && seen.filter(item => item.start - reach / 2 <= pointer.day && item.end + 1 + reach / 2 >= pointer.day).sort((a, b) => b.kp - a.kp)[0];
  const lit = near ?? here[0] ?? picked, shown = near ?? picked;

  const locate = (event: PointerEvent) => { const { left, top } = box.current!.getBoundingClientRect(); return { day: Math.max(from, Math.min(to, from + (event.clientX - left - LEFT) / plot * (to - from))), y: event.clientY - top }; };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button) return;
    const place = locate(event);
    setPointer(place);
    // A finger reads the chart, because dragging it also scrolls the page. What it read stays when it is lifted.
    if (event.pointerType !== "touch") { start.current = place.day; event.currentTarget.setPointerCapture(event.pointerId); }
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const place = locate(event), first = start.current;
    setPointer(place);
    if (first !== null && (brush || Math.abs(place.day - first) * plot / (to - from) > 6)) setBrush([Math.min(first, place.day), Math.max(first, place.day)]);
  };
  const release = () => {
    start.current = null;
    if (brush) { onSpan(within(brush, whole)); setBrush(null); setPointer(null); return; }
    onPick(here[0] && here[0] !== picked ? here[0] : null);
  };
  const cancel = () => { start.current = null; setBrush(null); setPointer(null); };
  const type = (event: KeyboardEvent) => {
    const jump = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key], go = (next: number) => setPointer({ day: Math.max(from, Math.min(to, next)), y: rows.altitude.top });
    if (jump) go((day ?? to) + jump * Math.max(1, (to - from) / 200)); else if (event.key === "Home") go(from); else if (event.key === "End") go(to); else if (event.key === "Enter" && here[0]) onPick(here[0]);
    else if (event.key === "Escape" && (pointer || brush)) cancel(); else return;
    event.preventDefault();
  };

  const facts = day === null ? [] : [
    { label: "Mean altitude", value: gone ? "No public orbit" : `${track.km[k!].toFixed(2)}\u00a0km` },
    ...(flux ? [{ label: flux.daily ? "F10.7" : "F10.7, 81-day average", value: `${Math.round(flux.read(day))}, ${sunWord(flux.read(day)).toLowerCase()}` }] : []),
  ];
  const things = day === null ? [] : [...here.map(event => { const { title, when } = eventWords(event); return { title, when: when === fullDay(Math.floor(day)) ? null : when }; }),
    ...(storm ? [{ title: `${sentence(stormName(storm.level))} (G${storm.level}), ${kpText(storm.kp)}`, when: datesBetween(fullDay(storm.start), fullDay(storm.end)) }] : [])];
  const end = track.day.length - 1, side = (place: number) => place > LEFT + plot * 0.62;
  const label = (y: number, text: string, more?: string) => <text className="is-label" x={0} y={y}>{text}{more && !narrow && <tspan className="is-more"> {more}</tspan>}</text>;
  return <div ref={box} className="mc-record-chart" data-brushing={brush ? "" : undefined} role="slider" tabIndex={0} aria-label={`Moment of the orbit of ${name}`} aria-valuemin={from} aria-valuemax={to} aria-valuenow={day ?? to}
    aria-valuetext={day === null ? `From ${fullDay(from)} to ${fullDay(to)}` : [fullDay(day), ...facts.map(fact => `${fact.label}: ${fact.value}`), ...things.map(thing => thing.title)].join(". ")}
    onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={cancel} onPointerLeave={event => { if (start.current === null && event.pointerType !== "touch") setPointer(null); }} onDoubleClick={() => onSpan(null)} onKeyDown={type} onBlur={cancel}
    style={{ height: rows.bottom + 26 }}>
    {width > 0 && <svg width={width} height={rows.bottom + 26} aria-hidden="true">
      <clipPath id={clip}><rect x={LEFT} y={rows.altitude.top - 2} width={plot + 5} height={rows.altitude.bottom - rows.altitude.top + 4}/></clipPath>
      {dates.ticks.map(tick => <line key={tick} className="is-grid" x1={x(tick)} x2={x(tick)} y1={rows.altitude.top} y2={rows.bottom}/>)}
      {dates.ticks.map(tick => { const place = x(tick), edge = place < LEFT + 24 ? "start" : place > width - 24 ? "end" : "middle"; return <text key={tick} className="is-tick" x={place} y={rows.bottom + 18} textAnchor={edge}>{dates.text(tick)}</text>; })}

      {label(12, "Mean altitude (km)", heights.tall < 0.999 ? `on a scale that is only ${metres(heights.tall * 1000)} tall` : undefined)}
      {heights.ticks.map(tick => <g key={tick}><line className="is-grid" x1={LEFT} x2={LEFT + plot} y1={heightAt(tick)} y2={heightAt(tick)}/>
        <text className="is-tick" x={LEFT - 8} y={heightAt(tick) + 4} textAnchor="end">{tick.toLocaleString("en-GB", { minimumFractionDigits: heights.digits, maximumFractionDigits: heights.digits })}</text></g>)}
      {shown && isInside(shown, span) && <Shown event={shown} x={x} top={rows.altitude.top} bottom={rows.lane ? rows.lane.top + 14 : rows.altitude.bottom} left={side(x(shown.from))}/>}
      <g clipPath={`url(#${clip})`}><path className="is-altitude" d={line}/></g>
      {track.day[end] <= to && <circle className="is-end" cx={x(track.day[end])} cy={heightAt(track.km[end])} r={3.5}/>}
      {heights.began !== null && <text className="is-note" x={x(heights.began.until) + 9} y={heights.began.km > heights.domain[1] ? rows.altitude.top + 15 : rows.altitude.bottom - 9}>It came from {heights.began.km.toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km, {heights.began.km > heights.domain[1] ? "above" : "below"} this scale</text>}

      {rows.lane && <Marks events={events} span={span} plot={plot} y={rows.lane.top + 14} lit={lit}/>}

      {rows.storm && <>{label(rows.storm.top - 19, "Strong solar storms", "from G3 to G5, the taller the stronger")}
        <line className="is-base" x1={LEFT} x2={LEFT + plot} y1={rows.storm.bottom} y2={rows.storm.bottom}/>
        {seen.map(item => { const a = Math.max(LEFT, x(item.start)), b = Math.min(LEFT + plot, x(item.end + 1)), wide = Math.max(2.5, b - a), tall = [0, 0, 0, 11, 18, 26][item.level]; return <rect key={item.start} data-level={item.level} className={item === storm ? "is-on" : ""} x={round((a + b - wide) / 2)} width={round(wide)} y={rows.storm!.bottom - tall} height={tall} rx={1}/>; })}
        {names.map(item => { const place = (Math.max(LEFT, x(item.start)) + Math.min(LEFT + plot, x(item.end + 1))) / 2, edge = place < LEFT + 30 ? "start" : place > width - 34 ? "end" : "middle"; return <text key={item.start} className="is-tick" x={place} y={rows.storm!.bottom - [0, 0, 0, 11, 18, 26][item.level] - 5} textAnchor={edge}>{to - from > 400 ? monthYear(item.start) : fullDay(item.start)}</text>; })}
        {storms && !seen.length && <text className="is-tick" x={LEFT + 8} y={rows.storm.bottom - 8}>None on these dates</text>}</>}

      {rows.flux && <>{label(rows.flux.top - 11, "Solar activity, F10.7", `about 70 when the Sun is quiet, over 200 when it is very active${flux && !flux.daily ? ", average of 81 days" : ""}`)}
        {flux?.ticks.map(tick => <g key={tick}><line className="is-grid" x1={LEFT} x2={LEFT + plot} y1={flux.y(tick)} y2={flux.y(tick)}/><text className="is-tick" x={LEFT - 8} y={flux.y(tick) + 4} textAnchor="end">{tick}</text></g>)}
        {flux && <path className="is-flux" d={flux.path}/>}</>}

      {day !== null && !brush && <g className="is-reading"><line x1={x(day)} x2={x(day)} y1={rows.altitude.top} y2={rows.bottom}/>
        {!gone && track.km[k!] <= heights.domain[1] && track.km[k!] >= heights.domain[0] && <circle cx={x(day)} cy={heightAt(track.km[k!])} r={4}/>}
        {flux && <circle data-kind="flux" cx={x(day)} cy={flux.y(flux.read(day))} r={4}/>}</g>}
      {brush && <rect className="is-brush" x={x(brush[0])} width={x(brush[1]) - x(brush[0])} y={rows.altitude.top} height={rows.bottom - rows.altitude.top}/>}
    </svg>}
    {width > 0 && rows.lane && <Key lanes={lanes} top={rows.altitude.bottom + 13}/>}
    {day !== null && <div className={`chart-tooltip${side(x(day)) ? " is-left" : ""}`} style={{ left: x(day), top: Math.max(0, Math.min(rows.bottom - 90, pointer!.y - 20)) }}>
      {brush ? <><strong>{datesBetween(fullDay(brush[0]), fullDay(brush[1]))}</strong><p>Let go to look closer</p></>
        : <><strong>{fullDay(day)}</strong>{facts.map(fact => <div key={fact.label}><span>{fact.label}</span><span>{fact.value}</span></div>)}{things.map(({ title, when }, k) => <p key={k}>{title}{when && <small>{when}</small>}</p>)}</>}
    </div>}
  </div>;
}

/** The event that somebody chose, on its date and with its name. */
function Shown({ event, x, top, bottom, left }: { event: PlacedEvent; x: (day: number) => number; top: number; bottom: number; left: boolean }) {
  const { title, when } = eventWords(event), a = x(event.from), b = x(event.to), long = event.to - event.from > LONG_DAYS, middle = (a + b) / 2, place = left ? (long ? a : middle) - 7 : (long ? b : middle) + 7;
  return <g className="mc-record-shown">{long ? <rect x={a} width={Math.max(1.5, b - a)} y={top} height={bottom - top}/> : <line x1={middle} x2={middle} y1={top} y2={bottom}/>}
    <text x={place} y={top + 14} textAnchor={left ? "end" : "start"}>{title}</text><text className="is-more" x={place} y={top + 29} textAnchor={left ? "end" : "start"}>{when}</text></g>;
}

/* ---------- The whole record in small ---------- */

type Drag = { kind: "new" | "move" | 0 | 1; day: number; span: Span };
/** Shows which stretch is on screen. Its ends can be dragged, also with a finger, or moved with the arrow keys. */
export function RecordStrip({ track, whole, span, onSpan }: Pick<Props, "track" | "whole" | "span"> & { onSpan: (span: Span) => void }) {
  const box = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), [first, last] = whole, size = last - first, part = (day: number) => 100 * (day - first) / size, everything = span[1] - span[0] > size - 0.5;
  const line = useMemo(() => { const { low, high } = heightsIn(track, [first, last]); return pathOf(lineIn(track, [first, last], 700), day => 1000 * (day - first) / (last - first), km => 27 - 22 * Math.max(-0.1, Math.min(1.1, (km - low) / (high - low)))); }, [track, first, last]);
  const dayAt = (event: PointerEvent) => { const { left, width } = box.current!.getBoundingClientRect(); return first + Math.max(0, Math.min(1, (event.clientX - left) / width)) * size; };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button) return;
    const day = dayAt(event), end = (event.target as Element).closest<HTMLElement>("[data-end]")?.dataset.end;
    // Away from the ends, the stretch moves with the pointer. When it is the whole record, dragging marks a new one.
    const around = everything || day >= span[0] && day <= span[1] ? span : within([day - (span[1] - span[0]) / 2, day + (span[1] - span[0]) / 2], whole);
    drag.current = { kind: end ? Number(end) as 0 | 1 : everything ? "new" : "move", day, span: around };
    if (around !== span) onSpan(around);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const now = drag.current;
    if (!now) return;
    const day = dayAt(event);
    if (now.kind === "new") { if (Math.abs(day - now.day) > size / 100) onSpan(within([Math.min(day, now.day), Math.max(day, now.day)], whole)); }
    else onSpan(now.kind === "move" ? within([now.span[0] + day - now.day, now.span[1] + day - now.day], whole) : withEnd(now.span, now.kind, day, whole));
  };
  const keys = (end: 0 | 1) => (event: KeyboardEvent) => {
    const jump = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
    if (jump) onSpan(withEnd(span, end, span[end] + jump * size / 200, whole)); else if (event.key === "Home") onSpan(withEnd(span, end, first, whole)); else if (event.key === "End") onSpan(withEnd(span, end, last, whole)); else return;
    event.preventDefault();
  };
  return <div ref={box} className="mc-record-strip" data-whole={everything ? "" : undefined} onPointerDown={press} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
    <svg viewBox="0 0 1000 32" preserveAspectRatio="none" aria-hidden="true"><path d={line}/></svg>
    <i style={{ left: 0, width: `${part(span[0])}%` }}/><i style={{ right: 0, width: `${100 - part(span[1])}%` }}/>
    <div style={{ left: `${part(span[0])}%`, right: `${100 - part(span[1])}%` }}/>
    {([0, 1] as const).map(end => <span key={end} data-end={end} role="slider" tabIndex={0} aria-label={end ? "End of the dates on the chart" : "Start of the dates on the chart"} aria-valuemin={first} aria-valuemax={last} aria-valuenow={span[end]} aria-valuetext={fullDay(span[end])}
      style={{ left: `${part(span[end])}%` }} onKeyDown={keys(end)}/>)}
  </div>;
}
