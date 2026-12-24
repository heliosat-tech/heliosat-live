"use client";

import type { ReactElement } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { YEAR_DAYS, REENTRY_KM, type Budget, type Fall, type FitMonth, type OutlookDay } from "@/lib/drag-forecast";
import { fullDay, height as altitude, metres, monthYear, shortDay, speed, speedRange, tidy } from "@/lib/drag-words";

const DAY_MS = 86_400_000;

type TipRow = { label: string; value: string };
function Tip<T>({ active, payload, title, rows }: { active?: boolean; payload?: readonly { payload?: T }[]; title: (row: T) => string; rows: (row: T) => TipRow[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return <div className="chart-tooltip"><strong>{title(row)}</strong>{rows(row).map(item => <div key={item.label}><span>{item.label}</span><span>{item.value}</span></div>)}</div>;
}
function Plot({ label, size, children }: { label: string; size: number; children: ReactElement }) {
  return <div className="df-plot" style={{ height: size }} role="img" aria-label={label}><ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: size }}>{children}</ResponsiveContainer></div>;
}

const axis = { tick: { fontSize: 11, fill: "var(--muted-foreground)" }, tickLine: false, axisLine: false, interval: 0 } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--border)" syncWithTicks/>;
const cursor = { stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" };
const margin = { top: 10, right: 12, bottom: 0, left: 0 }, tight = { ...margin, top: 7, bottom: 7 };
const text = { fontSize: 11, fill: "var(--foreground)" };

/** Round tick values, about `count` steps between both ends. */
function niceStep(span: number, count: number) {
  const raw = Math.max(span, 1e-9) / count, power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(factor => factor * power).find(step => step >= raw * 0.999)!;
}
function scale(low: number, high: number, count = 4) {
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
const timeAxis = (from: number, to: number) => {
  const ticks = yearTicks(from, to), years = ticks.every(day => new Date(day * DAY_MS).getUTCMonth() === 0 && Number.isInteger(day));
  return <XAxis {...axis} type="number" dataKey="day" domain={[from, to]} ticks={ticks} tickFormatter={day => years ? String(new Date(day * DAY_MS).getUTCFullYear()) : monthYear(day)} height={24}/>;
};

export function OutlookChart({ days, band }: { days: OutlookDay[]; band: number }) {
  const first = days[0].day, end = days[days.length - 1];
  const data = [{ day: first, line: 0, range: [0, 0] }, ...days.map(d => ({ ...d, day: d.day + 1, line: -d.drop, range: [-d.high, -d.low] }))];
  const fluxes = days.map(d => d.f107), flux = scale(Math.min(...fluxes), Math.max(...fluxes), 2), ap = scale(0, Math.max(20, ...days.map(d => d.ap)), 2);
  const hidden = <XAxis hide type="number" dataKey="day" domain={[first, end.day + 1]}/>;
  // Next to the axis the line would say nothing, and past the end it is not reached.
  const showBand = band < end.high && band > end.high * 0.12;
  return <div className="df-stack">
    <p className="df-axis">Altitude change{Number.isFinite(band) && " without a boost"} (m)</p>
    <Plot size={210} label={`Altitude change over the next ${days.length} days, reaching about minus ${metres(end.drop)}`}><ComposedChart data={data} margin={margin} syncId="df-outlook" syncMethod="value">{grid}
      <XAxis {...axis} type="number" dataKey="day" domain={[first, end.day + 1]} ticks={[0, 10, 20, 30, 40].map(k => first + k)} tickFormatter={shortDay} height={24}/>
      <YAxis {...axis} {...scale(-end.high, 0)} width={52} tickFormatter={v => tidy(v, 4)}/>
      <Tooltip cursor={cursor} content={<Tip<{ day: number; line: number; range: number[]; fall?: number }> title={r => fullDay(r.day)} rows={r => r.fall === undefined ? [{ label: "Today", value: "0 m" }] : [
        { label: "Change since today", value: `−${metres(-r.line)}` }, { label: "Two out of three cases", value: `−${metres(-r.range[1])} to −${metres(-r.range[0])}` }, { label: "Loss the day before", value: metres(r.fall) }]}/>}/>
      <Area dataKey="range" stroke="none" fill="var(--df-main)" fillOpacity={.16} isAnimationActive={false} activeDot={false}/>
      {showBand && <ReferenceLine y={-band} stroke="var(--foreground)" strokeWidth={1} strokeDasharray="5 4" label={{ value: `Boost after ${metres(band)}`, position: "insideBottomLeft", ...text }}/>}
      <Line dataKey="line" stroke="var(--df-main)" strokeWidth={2} dot={false} isAnimationActive={false}/>
    </ComposedChart></Plot>
    <p className="df-axis">Solar flux F10.7 (sfu)</p>
    <Plot size={84} label="Forecast solar flux F10.7 for the same days"><ComposedChart data={days} margin={tight} syncId="df-outlook" syncMethod="value">{grid}{hidden}
      <YAxis {...axis} {...flux} width={52}/>
      <Tooltip cursor={cursor} content={<Tip<OutlookDay> title={r => fullDay(r.day)} rows={r => [{ label: "F10.7", value: `${Math.round(r.f107)} sfu` }]}/>}/>
      <Line dataKey="f107" type="step" stroke="var(--df-input)" strokeWidth={2} dot={false} isAnimationActive={false}/>
    </ComposedChart></Plot>
    <p className="df-axis">Geomagnetic activity, daily Ap</p>
    <Plot size={84} label="Forecast daily Ap index for the same days"><ComposedChart data={days} margin={tight} syncId="df-outlook" syncMethod="value">{grid}{hidden}
      <YAxis {...axis} {...ap} width={52}/>
      <Tooltip cursor={cursor} content={<Tip<OutlookDay> title={r => fullDay(r.day)} rows={r => [{ label: "Ap", value: String(Math.round(r.ap)) }]}/>}/>
      <Bar dataKey="ap" fill="var(--df-input)" radius={[2, 2, 0, 0]} isAnimationActive={false}/>
    </ComposedChart></Plot>
  </div>;
}

type BudgetRow = { day: number; range: number[]; typical: number; noaa: number | null };
export function BudgetChart({ plan, startDay, available }: { plan: Budget; startDay: number; available: number | null }) {
  const data: BudgetRow[] = [{ day: startDay, range: [0, 0], typical: 0, noaa: plan.noaa[0] === null ? null : 0 },
    ...plan.days.map((day, k) => ({ day, range: [plan.band[k].low, plan.band[k].high], typical: plan.band[k].typical, noaa: plan.noaa[k] }))];
  // A tank several times larger than the need would flatten the curves; the text already says it is enough.
  const tank = available !== null && available < plan.total.high * 2 ? available : null;
  return <><p className="df-axis">Delta-v spent since the start (m/s)</p>
    <Plot size={250} label={`Delta-v to hold the altitude, reaching ${speedRange(plan.total)}`}><ComposedChart data={data} margin={margin}>{grid}{timeAxis(startDay, plan.days[plan.days.length - 1])}
      <YAxis {...axis} {...scale(0, Math.max(plan.total.high, tank ?? 0))} width={46} tickFormatter={v => tidy(v, 4)}/>
      <Tooltip cursor={cursor} content={<Tip<BudgetRow> title={r => monthYear(r.day)} rows={r => [{ label: "Typical", value: speed(r.typical) }, { label: "Six solar cycles", value: speedRange({ low: r.range[0], typical: r.typical, high: r.range[1] }) },
        ...(r.noaa === null ? [] : [{ label: "NOAA prediction", value: speed(r.noaa) }])]}/>}/>
      <Area dataKey="range" stroke="none" fill="var(--df-main)" fillOpacity={.16} isAnimationActive={false} activeDot={false}/>
      <Line dataKey="typical" stroke="var(--df-main)" strokeWidth={2} dot={false} isAnimationActive={false}/>
      <Line dataKey="noaa" stroke="var(--df-other)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false}/>
      {tank !== null && <ReferenceLine y={tank} stroke="var(--foreground)" strokeWidth={1.5} label={{ value: `Propellant on board, ${speed(tank)}`, position: "insideTopLeft", ...text }}/>}
    </ComposedChart></Plot></>;
}

type FallRow = { day: number; low: number; middle: number; high: number } & Record<`c${number}`, number | null>;
export function FallChart({ falls, startDay, limitDay }: { falls: Fall[]; startDay: number; limitDay: number }) {
  const ends = falls.map(fall => fall.reentry), all = ends.every((day): day is number => day !== null);
  const last = Math.max(limitDay, all ? Math.max(...ends as number[]) : startDay + 100 * YEAR_DAYS) + 60, steps = 160;
  const at = (fall: Fall, day: number) => {
    if (fall.reentry !== null && day > fall.reentry) return null;
    let k = 1;
    while (k < fall.points.length - 1 && fall.points[k].day < day) k++;
    const a = fall.points[k - 1], b = fall.points[k];
    return a.altitudeKm + (b.altitudeKm - a.altitudeKm) * Math.min(1, (day - a.day) / (b.day - a.day));
  };
  const days = [...Array.from({ length: steps + 1 }, (_, k) => startDay + (last - startDay) * k / steps), ...ends.filter((day): day is number => day !== null)].sort((a, b) => a - b);
  const data = days.map(day => {
    const values = falls.map(fall => at(fall, day)), here = values.map(value => value ?? 0).sort((a, b) => a - b);
    return { day, low: here[0], middle: (here[2] + here[3]) / 2, high: here[here.length - 1], ...Object.fromEntries(falls.map((fall, k) => [`c${fall.cycle}`, values[k]])) } as FallRow;
  });
  const state = (value: number) => value < REENTRY_KM ? "re-entered" : altitude(value);
  const top = falls[0].points[0].altitudeKm, step = niceStep(top - 150, 4), ticks = Array.from({ length: Math.floor(top / step) }, (_, k) => (k + 1) * step).filter(value => value >= 150);
  const late = (limitDay - startDay) / (last - startDay) > 0.85;
  return <><p className="df-axis">Mean altitude (km)</p>
    <Plot size={250} label="Altitude without thrust, one line for each past solar cycle"><ComposedChart data={data} margin={{ ...margin, top: 18 }}>{grid}{timeAxis(startDay, last)}
      <YAxis {...axis} width={46} domain={[150, top + (top - 150) * 0.04]} ticks={ticks} allowDataOverflow/>
      <Tooltip cursor={cursor} content={<Tip<FallRow> title={r => monthYear(r.day)} rows={r => [{ label: "Highest", value: state(r.high) }, { label: "Typical", value: state(r.middle) }, { label: "Lowest", value: state(r.low) }]}/>}/>
      <ReferenceLine x={limitDay} stroke="var(--foreground)" strokeWidth={1} strokeDasharray="5 4" label={{ value: "5-year limit", position: "top", textAnchor: late ? "end" : "middle", dx: late ? 6 : 0, ...text }}/>
      {falls.map(fall => <Line key={fall.cycle} dataKey={`c${fall.cycle}`} stroke="var(--df-main)" strokeWidth={2} strokeOpacity={.75} dot={false} activeDot={false} isAnimationActive={false}/>)}
    </ComposedChart></Plot></>;
}

/** Months far from the model, in proportion and also at the scale of the chart. */
const isOdd = (month: FitMonth, largest: number) => Math.abs(month.measured - month.modelled) > 0.12 * largest && !(month.measured > month.modelled / 2 && month.measured < month.modelled * 2);
/** The last eight years, split into months that follow the model and months that do not. */
export function matchMonths(months: FitMonth[]) {
  const shown = months.slice(-96), largest = Math.max(...shown.map(month => month.modelled));
  return shown.map(month => ({ ...month, odd: isOdd(month, largest) }));
}
type MatchRow = { day: number; measured: number | null; odd: number | null; modelled: number | null };
export function MatchChart({ months }: { months: ReturnType<typeof matchMonths> }) {
  // Months without enough quiet days stay blank instead of being joined.
  const data: MatchRow[] = [];
  for (const month of months) {
    const day = month.start / DAY_MS + 15, previous = data.at(-1)?.day;
    if (previous !== undefined && day - previous > 45) data.push({ day: previous + 30, measured: null, odd: null, modelled: null });
    data.push({ day, measured: month.odd ? null : month.measured, odd: month.odd ? month.measured : null, modelled: month.modelled });
  }
  const values = months.flatMap(month => [month.measured, month.modelled]);
  return <><p className="df-axis">Altitude loss by month (m/day)</p>
    <Plot size={220} label="Measured and modelled altitude loss, month by month"><ComposedChart data={data} margin={margin}>{grid}{timeAxis(data[0].day, data[data.length - 1].day)}
      <YAxis {...axis} {...scale(Math.min(0, ...values), Math.max(...values))} width={46} tickFormatter={v => tidy(v, 4)}/>
      <Tooltip cursor={cursor} content={<Tip<MatchRow> title={r => monthYear(r.day)} rows={r => r.modelled === null ? [] : [{ label: "Measured", value: `${tidy((r.measured ?? r.odd)!)} m/day` }, { label: "Model", value: `${tidy(r.modelled)} m/day` }]}/>}/>
      <Line dataKey="measured" stroke="var(--df-ink)" strokeWidth={0} dot={{ r: 3, fill: "var(--df-ink)", strokeWidth: 0 }} isAnimationActive={false}/>
      <Line dataKey="odd" stroke="var(--df-ink)" strokeWidth={0} dot={{ r: 3, fill: "var(--card)", stroke: "var(--df-ink)", strokeWidth: 1.25 }} isAnimationActive={false}/>
      <Line dataKey="modelled" stroke="var(--df-main)" strokeWidth={2} dot={false} isAnimationActive={false}/>
    </ComposedChart></Plot></>;
}
