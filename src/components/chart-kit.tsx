"use client";

/** Pieces that every chart shares, so that they all look and behave alike. */
import type { ReactElement } from "react";
import { CartesianGrid, ResponsiveContainer, XAxis } from "recharts";
import { monthYear, shortDay } from "@/lib/drag-words";

export const DAY_MS = 86_400_000;

export type TipRow = { label: string; value: string };
export function Tip<T>({ active, payload, title, rows }: { active?: boolean; payload?: readonly { payload?: T }[]; title: (row: T) => string; rows: (row: T) => TipRow[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return <div className="chart-tooltip"><strong>{title(row)}</strong>{rows(row).map(item => <div key={item.label}><span>{item.label}</span><span>{item.value}</span></div>)}</div>;
}
export function Plot({ label, size, children }: { label: string; size: number; children: ReactElement }) {
  return <div className="df-plot" style={{ height: size }} role="img" aria-label={label}><ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: size }}>{children}</ResponsiveContainer></div>;
}

export const axis = { tick: { fontSize: 11, fill: "var(--muted-foreground)" }, tickLine: false, axisLine: false, interval: 0 } as const;
export const grid = <CartesianGrid vertical={false} stroke="var(--border)" syncWithTicks/>;
/** With vertical lines too, to compare panels that share the time axis. */
export const fullGrid = <CartesianGrid stroke="var(--border)" syncWithTicks/>;
export const cursor = { stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" };
export const margin = { top: 10, right: 12, bottom: 0, left: 0 }, tight = { ...margin, top: 7, bottom: 7 };
export const text = { fontSize: 11, fill: "var(--foreground)" };
/** Labels that can land on a line carry an edge of the background colour. */
export const halo = { ...text, stroke: "var(--card)", strokeWidth: 4, paintOrder: "stroke" };

/** Round tick values, about `count` steps between both ends. */
export function niceStep(span: number, count: number) {
  const raw = Math.max(span, 1e-9) / count, power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(factor => factor * power).find(step => step >= raw * 0.999)!;
}
export function scale(low: number, high: number, count = 4) {
  const step = niceStep(high - low, count), from = Math.floor(low / step + 1e-6), to = Math.max(from + 1, Math.ceil(high / step - 1e-6));
  return { domain: [from * step, to * step] as [number, number], ticks: Array.from({ length: to - from + 1 }, (_, k) => Number(((from + k) * step).toPrecision(10))) };
}

/** First of January of each year inside the range, thinned to at most eight. */
function yearTicks(from: number, to: number) {
  const first = new Date(from * DAY_MS).getUTCFullYear() + 1, last = new Date(to * DAY_MS).getUTCFullYear(), count = last - first + 1;
  if (count < 2) return Array.from({ length: 5 }, (_, k) => from + (to - from) * k / 4);
  const step = [1, 2, 5, 10, 20, 25].find(s => count / s <= 8) ?? 50;
  return Array.from({ length: count }, (_, k) => first + k).filter(year => year % step === 0).map(year => Date.UTC(year, 0, 1) / DAY_MS);
}
export const yearOf = (day: number) => new Date(day * DAY_MS).getUTCFullYear();
/** Panels stacked over others keep the ticks for the grid and leave the labels to the last one. */
export const timeAxis = (from: number, to: number, labels = true) => {
  const ticks = yearTicks(from, to), years = ticks.every(day => new Date(day * DAY_MS).getUTCMonth() === 0 && Number.isInteger(day));
  return <XAxis {...axis} type="number" dataKey="day" domain={[from, to]} ticks={ticks} tickFormatter={day => !labels ? "" : years ? String(yearOf(day)) : monthYear(day)} height={labels ? 24 : 8}/>;
};

/** First day of some months inside the range, at most `count` of them, for charts that span a year or two. */
function monthTicks(from: number, to: number, count: number) {
  const first = new Date(from * DAY_MS), months = (to - from) / 30.44, step = [1, 2, 3, 6, 12].find(size => months / size <= count) ?? 24, ticks: number[] = [];
  for (let month = first.getUTCFullYear() * 12 + first.getUTCMonth() + 1; ; month++) {
    const day = Date.UTC(Math.floor(month / 12), month % 12, 1) / DAY_MS;
    if (day > to) return ticks;
    if (month % step === 0) ticks.push(day);
  }
}
/** Whole days, evenly apart and centred in a range of a few weeks. */
function dayTicks(from: number, to: number, count: number) {
  const step = [1, 2, 3, 5, 7, 10, 14].find(size => (to - from) / size < count) ?? 21, first = Math.ceil(from), many = Math.floor((to - first) / step);
  return Array.from({ length: many + 1 }, (_, k) => first + Math.floor((to - first - many * step) / 2) + k * step);
}
/** "Jan 2026", and then only "Mar" or "May" until the year changes, so that they fit on a phone. */
const monthLabel = (ticks: readonly number[]) => (day: number) => {
  const date = new Date(day * DAY_MS);
  return day === ticks[0] || date.getUTCMonth() === 0 ? monthYear(day) : date.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" });
};
/** Dates under a chart that covers from a few weeks to many years. */
export const dateAxis = (from: number, to: number, count = 6, labels = true) => {
  const span = to - from;
  if (span > 1200) return timeAxis(from, to, labels);
  const ticks = span > 100 ? monthTicks(from, to, count) : dayTicks(from, to, count - 1);
  return <XAxis {...axis} type="number" dataKey="day" domain={[from, to]} ticks={ticks} tickFormatter={!labels ? () => "" : span > 100 ? monthLabel(ticks) : shortDay} height={labels ? 24 : 8}/>;
};
