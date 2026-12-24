"use client";

import { useMemo, type ReactElement, type ReactNode } from "react";
import { Area, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { axis, cursor, dateAxis, DAY_MS, grid, margin, Plot, scale, text, Tip } from "@/components/chart-kit";
import { fullDay, height, metres, tidy } from "@/lib/drag-words";
import type { SatelliteSummary } from "@/lib/satellite-summary";
import { clockOf, type WindPoint, type WindRow } from "@/lib/space-weather-words";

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

/** Two years of altitude, out of the summary. */
export function TrackChart({ track, size = 170 }: { track: SatelliteSummary["track"]; size?: number }) {
  if (track.length < 3) return null;
  const data = track.map(([day, km]) => ({ day, km })), heights = track.map(([, km]) => km), low = Math.min(...heights), high = Math.max(...heights), middle = (low + high) / 2, half = Math.max(2.5, (high - low) / 2), last = data[data.length - 1];
  return <><p className="df-axis">Mean altitude (km)</p>
    <Plot size={size} label={`Mean altitude since ${fullDay(data[0].day)}, now ${height(last.km)}`}><ComposedChart data={data} margin={margin}>{grid}{dateAxis(data[0].day, last.day)}
      <YAxis {...axis} {...scale(middle - half, middle + half, 4)} width={46} tickFormatter={value => tidy(value, 5)}/>
      <Tooltip cursor={cursor} content={<Tip<typeof last> title={row => fullDay(row.day)} rows={row => [{ label: "Mean altitude", value: `${row.km.toFixed(1)} km` }]}/>}/>
      <Line dataKey="km" stroke="var(--df-ink)" strokeWidth={1.75} dot={false} activeDot={{ r: 3.5, fill: "var(--df-ink)", stroke: "var(--card)", strokeWidth: 1.5 }} isAnimationActive={false}/>
      <ReferenceDot x={last.day} y={last.km} r={3.5} fill="var(--df-ink)" stroke="var(--card)" strokeWidth={1.5}/>
    </ComposedChart></Plot></>;
}

/* ---------- Space weather ---------- */

/** NOAA's levels from 0 to 5, with the present one lit. */
export function Levels({ level, letter, children }: { level: number | null; letter: string; children?: ReactNode }) {
  return <span className="mc-levels" role="img" aria-label={level === null ? "No data" : `Level ${level} of 5`}><b>{level === null ? "—" : `${letter}${level}`}</b>{[1, 2, 3, 4, 5].map(step => <i key={step} data-level={level !== null && step <= level ? level : 0}/>)}{children}</span>;
}

const WIND = {
  speed: { step: 1, title: "Speed of the solar wind (km/s)", name: "Speed", unit: "km/s", digits: 0 }, bz: { step: 2, title: "Its magnetic field, Bz (nT)", name: "Bz", unit: "nT", digits: 1 },
} as const;
type WindField = keyof typeof WIND;
const clockAt = (day: number) => clockOf(Math.round(day * 1440) * 60_000);

/** One reading of the solar wind. The south, which is what brings storms, is shaded. As in the rest of the page, what has
 * already happened is white and what is still to come is amber. */
function WindPlot({ field, points, now = Infinity, x, marks, top = margin.top, title, label }: {
  field: WindField; points: WindPoint[]; now?: number; x: ReactElement; marks?: ReactNode; top?: number; title: (day: number) => string; label?: (day: number, name: string) => string;
}) {
  const { step, title: heading, name, unit, digits } = WIND[field], values = points.flatMap(point => point.value ?? []), south = field === "bz";
  // With the number of its step in the drawing of the way of a storm.
  const above = <p className="df-axis mc-step-axis"><i>{step}</i>{heading}{south && <span><em data-way="north">↑</em> north, shield closed <em data-way="south">↓</em> south, shield open</span>}</p>;
  if (values.length < 2) return <>{above}<p className="df-hint">There are no readings to show.</p></>;
  const low = Math.min(...values), high = Math.max(...values), [from, to] = south ? [Math.min(low, -2), Math.max(high, 2)] : [low, high];
  const last = points.findLastIndex(point => point.day <= now), below = (value: number | null) => south && value !== null ? Math.min(0, value) : null;
  const data = points.map((point, k) => { const seen = k <= last ? point.value : null, next = k >= last ? point.value : null; return { ...point, seen, next, seenSouth: below(seen), nextSouth: below(next) }; });
  const parts = [{ key: "seen", color: "var(--df-ink)", shade: .17 }, { key: "next", color: "var(--df-main)", shade: .22 }];
  return <>{above}
    <Plot size={180} label={`${heading}, between ${low.toFixed(digits)} and ${high.toFixed(digits)}`}><ComposedChart data={data} margin={{ ...margin, top }}>{grid}{x}
      <YAxis {...axis} {...scale(from, to, 4)} width={46}/>{marks}
      {south && <ReferenceLine y={0} stroke="var(--muted-foreground)"/>}
      <Tooltip cursor={cursor} content={<Tip<WindPoint> title={point => title(point.day)} rows={point => point.value === null ? [] : [{ label: label?.(point.day, name) ?? name, value: `${point.value.toFixed(digits)} ${unit}` }]}/>}/>
      {south && parts.map(({ key, color, shade }) => <Area key={key} dataKey={`${key}South`} stroke="none" fill={color} fillOpacity={shade} isAnimationActive={false} activeDot={false}/>)}
      {parts.map(({ key, color }) => <Line key={key} dataKey={key} stroke={color} strokeWidth={points.length > 800 ? 1.25 : 1.75} dot={false} activeDot={false} connectNulls={false} isAnimationActive={false}/>)}
    </ComposedChart></Plot></>;
}

/** The solar wind as it reaches the Earth. To the right of "Now" is what has already been measured on its way here. */
export function WindChart({ rows, now: nowMs, field }: { rows: WindRow[]; now: number; field: WindField }) {
  const points = useMemo(() => rows.map(row => ({ day: row.t / DAY_MS, value: row[field] })), [rows, field]);
  const from = points[0]?.day ?? 0, to = points[points.length - 1]?.day ?? 0, now = nowMs / DAY_MS;
  const halves = Array.from({ length: Math.max(0, Math.floor(to * 48) - Math.ceil(from * 48) + 1) }, (_, k) => (Math.ceil(from * 48) + k) / 48), ticks = (halves.length > 7 ? halves.filter(tick => Math.round(tick * 48) % 2 === 0) : halves).filter(tick => tick - from > 5 / 1440 && to - tick > 5 / 1440);
  return <WindPlot field={field} points={points} now={now} top={20} title={day => `${clockAt(day)} UTC`} label={(day, name) => day > now ? `${name}, on its way` : name}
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
