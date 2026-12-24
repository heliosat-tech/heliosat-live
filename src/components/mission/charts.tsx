"use client";

import { useMemo, useState, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { Area, Bar, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { axis, cursor, dateAxis, DAY_MS, grid, margin, Plot, scale, text, tight, Tip } from "@/components/chart-kit";
import { altitudeFromRevolutions } from "@/lib/drag-model";
import { fullDay, height, metres, tidy } from "@/lib/drag-words";
import type { EventKind, HistoryPayload } from "@/lib/orbit-history";
import type { SatelliteSummary } from "@/lib/satellite-summary";
import { eventWords } from "@/lib/satellite-words";
import type { SolarOutlook } from "@/lib/solar-outlook";
import { clockOf, isAhead, levelOf, stormName, type WindPoint, type WindRow } from "@/lib/space-weather-words";
import type { KpPoint } from "@/services/noaaStormScalesService";

/* ---------- One satellite ---------- */

/** The altitude of two years at a glance. Changes of a few hundred metres stay flat, as they should. */
export function Sparkline({ track, label }: { track: SatelliteSummary["track"]; label: string }) {
  if (track.length < 2) return null;
  const heights = track.map(([, km]) => km), low = Math.min(...heights), high = Math.max(...heights), half = Math.max(2.5, (high - low) / 2), from = track[0][0], to = track[track.length - 1][0];
  const at = ([day, km]: [number, number]) => `${(3 + 90 * (day - from) / Math.max(1, to - from)).toFixed(1)} ${(14 - 11 * (km - (low + high) / 2) / half).toFixed(1)}`;
  return <svg className="mc-spark" viewBox="0 0 96 28" role="img" aria-label={label}><path d={`M${track.map(at).join("L")}`}/><circle r="2.4" transform={`translate(${at(track[track.length - 1])})`}/></svg>;
}

type LossRow = { day: number; line: number; range: [number, number] };
/** Altitude lost from today if nothing pushes it up. */
export function LossChart({ days, reentry, size = 210 }: { days: [day: number, drop: number, low: number, high: number][]; /** Days left when it re-enters before the last one. */ reentry: number | null; size?: number }) {
  const first = days[0][0], end = days[days.length - 1], close = reentry === null ? end[0] + 1 : first + reentry, unit = end[3] >= 2000 ? 1000 : 1;
  const data: LossRow[] = [{ day: first, line: 0, range: [0, 0] }, ...days.map(([day, drop, low, high]): LossRow => ({ day: Math.min(day + 1, close), line: -drop / unit, range: [-high / unit, -low / unit] }))];
  return <><p className="df-axis">Altitude change without boosts ({unit === 1 ? "m" : "km"})</p>
    <Plot size={size} label={`Altitude change over the next ${days.length} days, reaching about minus ${metres(end[1])}`}><ComposedChart data={data} margin={margin}>{grid}{dateAxis(first, close)}
      <YAxis {...axis} {...scale(-end[3] / unit, 0)} width={46} tickFormatter={value => tidy(value, 4)}/>
      <Tooltip cursor={cursor} content={<Tip<LossRow> title={row => fullDay(row.day)} rows={row => row.day === first ? [{ label: "Today", value: "0 m" }] : [{ label: "Change since today", value: `−${metres(-row.line * unit)}` }, { label: "Two out of three cases", value: `−${metres(-row.range[1] * unit)} to −${metres(-row.range[0] * unit)}` }]}/>}/>
      <Area dataKey="range" stroke="none" fill="var(--df-main)" fillOpacity={.16} isAnimationActive={false} activeDot={false}/>
      <Line dataKey="line" stroke="var(--df-main)" strokeWidth={2} dot={false} isAnimationActive={false}/>
    </ComposedChart></Plot></>;
}

type TrackRow = { day: number; km: number | null };
function AltitudePlot({ data, size, label, digits }: { data: TrackRow[]; size: number; label: string; digits: number }) {
  const heights = data.flatMap(row => row.km ?? []), low = Math.min(...heights), high = Math.max(...heights), middle = (low + high) / 2, half = Math.max(2.5, (high - low) / 2), last = data[data.length - 1];
  return <Plot size={size} label={label}><ComposedChart data={data} margin={margin}>{grid}{dateAxis(data[0].day, last.day)}
    <YAxis {...axis} {...scale(middle - half, middle + half, 4)} width={46} tickFormatter={value => tidy(value, 5)}/>
    <Tooltip cursor={cursor} content={<Tip<TrackRow> title={row => fullDay(row.day)} rows={row => row.km === null ? [] : [{ label: "Mean altitude", value: `${row.km.toFixed(digits)} km` }]}/>}/>
    <Line dataKey="km" stroke="var(--df-ink)" strokeWidth={1.75} dot={false} activeDot={{ r: 3.5, fill: "var(--df-ink)", stroke: "var(--card)", strokeWidth: 1.5 }} isAnimationActive={false}/>
    {last.km !== null && <ReferenceDot x={last.day} y={last.km} r={3.5} fill="var(--df-ink)" stroke="var(--card)" strokeWidth={1.5}/>}
  </ComposedChart></Plot>;
}
/** Two years of altitude, out of the summary. */
export function TrackChart({ track, size = 170 }: { track: SatelliteSummary["track"]; size?: number }) {
  if (track.length < 3) return null;
  return <><p className="df-axis">Mean altitude (km)</p>
    <AltitudePlot size={size} digits={1} data={track.map(([day, km]) => ({ day, km }))} label={`Mean altitude since ${fullDay(track[0][0])}, now ${height(track[track.length - 1][1])}`}/></>;
}

/* ---------- The whole record, with its manoeuvres ---------- */

export type RecordEvent = { kind: EventKind; start: number; end: number; da: number | null; di: number | null };
/** Manoeuvres and other events of a record, in days and without the odd single sets. */
export const eventsOf = (history: HistoryPayload): RecordEvent[] => history.events.filter(event => event.kind !== "outlier" && !event.unsure)
  .map(({ kind, start, end, da, di }) => ({ kind, start: Math.floor(start / DAY_MS), end: Math.floor(end / DAY_MS), da: da ?? null, di: di ?? null }));

export const LANES = [
  { id: "raised", label: "Raised", kinds: ["raise", "raising"] }, { id: "lowered", label: "Lowered", kinds: ["lower", "descent"] }, { id: "pair", label: "Moved and came back", kinds: ["pair"] },
  { id: "tilted", label: "Tilted", kinds: ["plane"] }, { id: "decay", label: "Fell faster than usual", kinds: ["decay"] },
] as const satisfies readonly { id: string; label: string; kinds: readonly EventKind[] }[];
export const laneOf = (kind: EventKind) => LANES.find(lane => (lane.kinds as readonly EventKind[]).includes(kind));
const times = (n: number) => n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;

function Lane({ label, events, from, to }: { label: string; events: RecordEvent[]; from: number; to: number }) {
  const [near, setNear] = useState<RecordEvent | null>(null), place = (day: number) => 1000 * (day - from) / (to - from);
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect(), x = 1000 * (event.clientX - box.left) / box.width, reach = 12_000 / box.width;
    const away = (item: RecordEvent) => Math.max(place(item.start) - x, x - place(item.end), 0), closest = events.reduce((best, item) => away(item) < away(best) ? item : best, events[0]);
    setNear(away(closest) <= reach ? closest : null);
  };
  const words = near && eventWords(near);
  return <><p className="df-axis">{label} {times(events.length)}</p>
    <div className="mc-lane" onPointerMove={follow} onPointerLeave={() => setNear(null)}>
      <svg viewBox="0 0 1000 12" preserveAspectRatio="none" aria-hidden="true">{events.map((event, k) => {
        const a = Math.max(0, place(event.start)), b = Math.min(1000, place(event.end)), on = event === near;
        return event.end - event.start > 3 ? <rect key={k} x={a} y={2} width={Math.max(1.5, b - a)} height={8} className={on ? "is-on" : ""}/> : <line key={k} x1={(a + b) / 2} x2={(a + b) / 2} y1={1} y2={11} className={on ? "is-on" : ""}/>;
      })}</svg>
      {near && words && <div className={`chart-tooltip ${place(near.start) > 600 ? "is-left" : ""}`} style={{ left: `${Math.max(0, Math.min(1000, place((near.start + near.end) / 2))) / 10}%` }}><strong>{words.title}</strong><span>{words.when}</span></div>}
    </div></>;
}
/** Every public orbit of the last `days`, and under it each manoeuvre on its date. */
export function RecordChart({ history, events, days }: { history: HistoryPayload; events: RecordEvent[]; days: number }) {
  const { t, n } = history.sets, to = t[t.length - 1] / DAY_MS, from = Math.max(t[0] / DAY_MS, to - days);
  const data = useMemo(() => {
    const inside = t.flatMap((time, k) => time / DAY_MS >= from ? [k] : []), step = Math.max(1, Math.floor(inside.length / 1500));
    return inside.flatMap((k, position): TrackRow[] => {
      if (position % step && position !== inside.length - 1) return [];
      // The same mean altitude as in the rest of the page.
      const row = { day: t[k] / DAY_MS, km: altitudeFromRevolutions(n[k]) };
      // A line across a gap would claim that we know what happened in between.
      return position && t[k] - t[k - 1] > 6 * DAY_MS ? [{ day: t[k - 1] / DAY_MS + 0.01, km: null }, row] : [row];
    });
  }, [t, n, from]);
  const seen = events.filter(event => event.end >= from);
  return <><p className="df-axis">Mean altitude (km)</p>
    {data.length > 1 ? <AltitudePlot data={data} size={250} digits={2} label={`Mean altitude from ${fullDay(from)} to ${fullDay(to)}`}/> : <p className="df-hint">There is a single public orbit so far, at {height(altitudeFromRevolutions(n[n.length - 1]))}.</p>}
    {LANES.map(({ id, label, kinds }) => { const list = seen.filter(event => (kinds as readonly EventKind[]).includes(event.kind)); return list.length > 0 && <Lane key={id} label={label} events={list} from={from} to={to}/>; })}</>;
}

/* ---------- Space weather ---------- */

/** NOAA's levels from 0 to 5, with the present one lit. */
export function Levels({ level, letter, children }: { level: number | null; letter: string; children?: ReactNode }) {
  return <span className="mc-levels" role="img" aria-label={level === null ? "No data" : `Level ${level} of 5`}><b>{level === null ? "—" : `${letter}${level}`}</b>{[1, 2, 3, 4, 5].map(step => <i key={step} data-level={level !== null && step <= level ? level : 0}/>)}{children}</span>;
}

/** Kp comes in thirds and 5− (4.67) already counts as a storm, so the line goes just under it. */
const BLOCK_MS = 3 * 3_600_000, STORM_KP = 4.5;
const weekday = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric" });
/** Kp of every three hours: the last week and what NOAA expects next. */
export function KpChart({ points, now }: { points: KpPoint[]; now: number }) {
  const [near, setNear] = useState<number | null>(null), days = new Map<string, number>(), next = points.findIndex(point => point.ms > now), split = next < 0 ? null : 100 * next / points.length;
  for (const { ms } of points) days.set(weekday(ms), (days.get(weekday(ms)) ?? 0) + 1);
  const follow = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); setNear(Math.max(0, Math.min(points.length - 1, Math.floor(points.length * (event.clientX - box.left) / box.width)))); };
  const point = near === null ? null : points[near];
  return <div className="mc-kp">
    <p className="df-axis">Kp index, one bar every three hours</p>
    <div className="mc-kp-plot" role="img" aria-label={`Kp index of the last week, at most ${Math.max(0, ...points.filter(p => !isAhead(p, now)).map(p => p.kp)).toFixed(1)}, and forecast for the next three days, at most ${Math.max(0, ...points.filter(p => isAhead(p, now)).map(p => p.kp)).toFixed(1)}`}>
      {[3, 6, 9].map(kp => <span key={kp} className="mc-kp-line" style={{ bottom: `${kp / 9 * 100}%` }}><em>{kp}</em></span>)}
      <span className="mc-kp-line is-storm" style={{ bottom: `${STORM_KP / 9 * 100}%` }}><small>Storm</small></span>
      <div className="mc-kp-bars" onPointerMove={follow} onPointerLeave={() => setNear(null)}>
        {split !== null && <u style={{ left: `${split}%` }}/>}
        {points.map((bar, k) => <i key={bar.ms} style={{ height: `${Math.max(1.5, bar.kp / 9 * 100)}%` }} data-level={levelOf(bar.kp)} data-kind={isAhead(bar, now) ? "predicted" : bar.kind} className={k === near ? "is-on" : ""}/>)}
        {point && near !== null && <div className={`chart-tooltip ${near > points.length * 0.6 ? "is-left" : ""}`} style={{ left: `${100 * (near + 0.5) / points.length}%` }}><strong>{weekday(point.ms)}, {clockOf(point.ms)}–{clockOf(point.ms + BLOCK_MS)} UTC</strong>
          <span>Kp {point.kp.toFixed(1)}, {stormName(levelOf(point.kp))}</span><span>{isAhead(point, now) ? "Forecast by NOAA" : point.kind === "estimated" ? "First estimate" : "Measured"}</span></div>}
      </div>
    </div>
    <div className="mc-kp-days" aria-hidden="true">{[...days].map(([label, blocks]) => <span key={label} style={{ flex: blocks }}>{blocks > 4 && <>{label.split(" ")[0]}<small> {label.split(" ")[1]}</small></>}</span>)}</div>
    <div className="df-legend"><span className="df-key"><i data-kind="past"/>Measured</span><span className="df-key"><i data-kind="next"/>Forecast by NOAA</span><span className="df-key"><i data-kind="storm"/>Storm, from Kp 5 up</span></div>
  </div>;
}

type SunRow = { day: number; seen: number | null; next: number | null; ap: number | null; apNext: number | null };
/** Solar flux and geomagnetic activity: the last two months and NOAA's forecast. */
export function SunChart({ solar }: { solar: SolarOutlook }) {
  const { observed, forecast } = solar, rows = new Map<number, SunRow>(), row = (day: number) => { const found = rows.get(day) ?? { day, seen: null, next: null, ap: null, apNext: null }; rows.set(day, found); return found; };
  const from = observed ? Date.parse(observed.start) / DAY_MS : 0, last = observed ? from + observed.f107.length - 1 : 0;
  observed?.f107.forEach((value, k) => { if (from + k > last - 60) Object.assign(row(from + k), { seen: value, ap: observed.ap[k] }); });
  const start = forecast ? Date.parse(forecast.start) / DAY_MS : 0;
  forecast?.f107.forEach((value, k) => { const day = row(start + k); day.next = value; if (day.ap === null) day.apNext = forecast.ap[k]; });
  const data = [...rows.values()].sort((a, b) => a.day - b.day), join = data.findLast(item => item.seen !== null);
  if (data.length < 2) return null;
  if (join && join.next === null) join.next = join.seen;
  const first = data[0].day, end = data[data.length - 1].day, flux = data.flatMap(item => [item.seen ?? [], item.next ?? []].flat()), aps = data.flatMap(item => item.ap ?? item.apNext ?? []);
  const sync = { data, syncId: "mc-sun", syncMethod: "value" as const }, today = join ? <ReferenceLine x={join.day + 0.5} stroke="var(--muted-foreground)" strokeDasharray="4 4"/> : null;
  return <>
    <div className="df-legend"><span className="df-key"><i data-kind="ink"/>Measured</span><span className="df-key"><i/>Forecast by NOAA</span></div>
    <p className="df-axis">Solar flux F10.7 (sfu)</p>
    <Plot size={170} label="Solar flux F10.7 of the last two months and forecast for the next 45 days"><ComposedChart {...sync} margin={margin}>{grid}{dateAxis(first - 0.5, end + 0.5, 7)}
      <YAxis {...axis} {...scale(Math.min(...flux), Math.max(...flux), 3)} width={46}/>{today}
      <Tooltip cursor={cursor} content={<Tip<SunRow> title={item => fullDay(item.day)} rows={item => [{ label: item.seen !== null ? "F10.7" : "F10.7, forecast", value: `${Math.round(item.seen ?? item.next ?? NaN)} sfu` }]}/>}/>
      <Line dataKey="next" stroke="var(--df-main)" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false}/>
      <Line dataKey="seen" stroke="var(--df-ink)" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false}/>
    </ComposedChart></Plot>
    <p className="df-axis">Geomagnetic activity, daily Ap</p>
    <Plot size={110} label="Daily Ap index of the last two months and forecast for the next 45 days"><ComposedChart {...sync} margin={tight} barGap={0}>{grid}<XAxis hide type="number" dataKey="day" domain={[first - 0.5, end + 0.5]}/>
      <YAxis {...axis} {...scale(0, Math.max(20, ...aps), 2)} width={46}/>{today}
      <Tooltip cursor={cursor} content={<Tip<SunRow> title={item => fullDay(item.day)} rows={item => [{ label: item.ap !== null ? "Ap" : "Ap, forecast", value: String(Math.round(item.ap ?? item.apNext ?? NaN)) }]}/>}/>
      <Bar dataKey="ap" stackId="ap" fill="var(--df-ink)" fillOpacity={.75} radius={[1.5, 1.5, 0, 0]} isAnimationActive={false}/>
      <Bar dataKey="apNext" stackId="ap" fill="var(--df-main)" radius={[1.5, 1.5, 0, 0]} isAnimationActive={false}/>
    </ComposedChart></Plot></>;
}

const WIND = {
  bz: { title: "Magnetic field towards the south or the north, Bz (nT)", name: "Bz", unit: "nT", digits: 1 }, speed: { title: "Speed of the wind (km/s)", name: "Speed", unit: "km/s", digits: 0 },
} as const;
type WindField = keyof typeof WIND;
const clockAt = (day: number) => clockOf(Math.round(day * 1440) * 60_000);

/** One reading of the solar wind. The south, which is what brings storms, is shaded. */
function WindPlot({ field, points, x, marks, top = margin.top, title, label }: {
  field: WindField; points: WindPoint[]; x: ReactElement; marks?: ReactNode; top?: number; title: (day: number) => string; label?: (day: number, name: string) => string;
}) {
  const { title: heading, name, unit, digits } = WIND[field], values = points.flatMap(point => point.value ?? []), south = field === "bz";
  if (values.length < 2) return <><p className="df-axis">{heading}</p><p className="df-hint">There are no readings to show.</p></>;
  const low = Math.min(...values), high = Math.max(...values), [from, to] = south ? [Math.min(low, -2), Math.max(high, 2)] : [low, high];
  return <><p className="df-axis">{heading}</p>
    <Plot size={180} label={`${heading}, between ${low.toFixed(digits)} and ${high.toFixed(digits)}`}><ComposedChart data={south ? points.map(point => ({ ...point, south: point.value === null ? null : Math.min(0, point.value) })) : points} margin={{ ...margin, top }}>{grid}{x}
      <YAxis {...axis} {...scale(from, to, 4)} width={46}/>{marks}
      {south && <ReferenceLine y={0} stroke="var(--muted-foreground)"/>}
      <Tooltip cursor={cursor} content={<Tip<WindPoint> title={point => title(point.day)} rows={point => point.value === null ? [] : [{ label: label?.(point.day, name) ?? name, value: `${point.value.toFixed(digits)} ${unit}` }]}/>}/>
      {south && <Area dataKey="south" stroke="none" fill="var(--df-main)" fillOpacity={.22} isAnimationActive={false} activeDot={false}/>}
      <Line dataKey="value" stroke="var(--df-main)" strokeWidth={points.length > 800 ? 1.25 : 1.75} dot={false} activeDot={false} connectNulls={false} isAnimationActive={false}/>
    </ComposedChart></Plot></>;
}

/** The solar wind as it reaches the Earth. To the right of "Now" is what has already been measured on its way here. */
export function WindChart({ rows, now: nowMs, field }: { rows: WindRow[]; now: number; field: WindField }) {
  const points = useMemo(() => rows.map(row => ({ day: row.t / DAY_MS, value: row[field] })), [rows, field]);
  const from = points[0]?.day ?? 0, to = points[points.length - 1]?.day ?? 0, now = nowMs / DAY_MS;
  const halves = Array.from({ length: Math.max(0, Math.floor(to * 48) - Math.ceil(from * 48) + 1) }, (_, k) => (Math.ceil(from * 48) + k) / 48), ticks = halves.length > 7 ? halves.filter(tick => Math.round(tick * 48) % 2 === 0) : halves;
  return <WindPlot field={field} points={points} top={20} title={day => `${clockAt(day)} UTC`} label={(day, name) => day > now ? `${name}, on its way` : name}
    x={<XAxis {...axis} type="number" dataKey="day" domain={[from, to]} ticks={ticks} tickFormatter={clockAt} height={24}/>}
    marks={to > now && <><ReferenceArea x1={now} x2={to} fill="var(--foreground)" fillOpacity={.05} stroke="none" ifOverflow="hidden"/>
      {now > from && <ReferenceLine x={now} stroke="var(--muted-foreground)" strokeDasharray="4 4" label={{ value: "Now", position: "top", ...text }}/>}</>}/>;
}
/** The same readings, from a day to a year back. */
export function PastWindChart({ points, field }: { points: WindPoint[]; field: WindField }) {
  const from = points[0]?.day ?? 0, to = points[points.length - 1]?.day ?? 0, hours = Array.from({ length: Math.max(0, Math.floor(to * 6) - Math.ceil(from * 6) + 1) }, (_, k) => (Math.ceil(from * 6) + k) / 6);
  return <WindPlot field={field} points={points} title={day => `${fullDay(Math.floor(day + 1e-6))}, ${clockAt(day)} UTC`}
    x={to - from > 1.5 ? dateAxis(from, to) : <XAxis {...axis} type="number" dataKey="day" domain={[from, to]} ticks={hours} tickFormatter={clockAt} height={24}/>}/>;
}
