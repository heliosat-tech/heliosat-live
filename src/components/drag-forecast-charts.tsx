"use client";

import { Area, Bar, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { axis, cursor, dateAxis, DAY_MS, fullGrid, grid, halo, margin, niceStep, Plot, scale, text, tight, timeAxis, Tip, yearOf, type TipRow } from "@/components/chart-kit";
import { YEAR_DAYS, REENTRY_KM, type Budget, type Fall, type FitMonth, type OutlookDay, type Past, type Sun, type YearLoss } from "@/lib/drag-forecast";
import { fullDay, height as altitude, metres, monthYear, shortDay, tidy } from "@/lib/drag-words";

export function OutlookChart({ days, reentry, band }: { days: OutlookDay[]; /** Days left when it re-enters before the last one. */ reentry: number | null; band: number }) {
  const first = days[0].day, end = days[days.length - 1], close = reentry === null ? end.day + 1 : first + reentry, unit = end.high >= 2000 ? 1000 : 1;
  const data = [{ day: first, line: 0, range: [0, 0] }, ...days.map(d => ({ ...d, day: Math.min(d.day + 1, close), line: -d.drop / unit, range: [-d.high / unit, -d.low / unit] }))];
  const fluxes = days.map(d => d.f107), flux = scale(Math.min(...fluxes), Math.max(...fluxes), 2), ap = scale(0, Math.max(20, ...days.map(d => d.ap)), 2);
  // Half a day before the first one, so that its bar does not climb onto the axis.
  const step = [1, 2, 3, 5, 7].find(size => days.length / size <= 5) ?? 10, domain = [first - 0.5, Math.max(close, end.day + 0.5)], hidden = <XAxis hide type="number" dataKey="day" domain={domain}/>;
  // Next to the axis the line would say nothing, and past the end it is not reached.
  const showBand = band < end.high && band > end.high * 0.12;
  return <div className="df-stack">
    <p className="df-axis">Altitude change{Number.isFinite(band) && " without a boost"} ({unit === 1 ? "m" : "km"})</p>
    <Plot size={210} label={`Altitude change over the next ${days.length} days, reaching about minus ${metres(end.drop)}`}><ComposedChart data={data} margin={margin} syncId="df-outlook" syncMethod="value">{grid}
      <XAxis {...axis} type="number" dataKey="day" domain={domain} ticks={Array.from({ length: Math.floor((days.length - 1) / step) + 1 }, (_, k) => first + k * step)} tickFormatter={shortDay} height={24}/>
      <YAxis {...axis} {...scale(-end.high / unit, 0)} width={52} tickFormatter={v => tidy(v, 4)}/>
      <Tooltip cursor={cursor} content={<Tip<{ day: number; line: number; range: number[]; fall?: number }> title={r => fullDay(r.day)} rows={r => r.fall === undefined ? [{ label: "Today", value: "0 m" }] : [
        { label: "Change since today", value: `−${metres(-r.line * unit)}` }, { label: "Two out of three cases", value: `−${metres(-r.range[1] * unit)} to −${metres(-r.range[0] * unit)}` }, { label: "Loss the day before", value: metres(r.fall) }]}/>}/>
      <Area dataKey="range" stroke="none" fill="var(--df-main)" fillOpacity={.16} isAnimationActive={false} activeDot={false}/>
      {showBand && <ReferenceLine y={-band / unit} stroke="var(--foreground)" strokeWidth={1} strokeDasharray="5 4" label={{ value: `Boost after ${metres(band)}`, position: "insideBottomLeft", ...text }}/>}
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

type BudgetRow = { day: number; range: number[]; typical: number };
/** A tank several times larger than the need would flatten the curves, so then it is left out; the text already says it is enough. */
export const tankFits = (tank: number, most: number) => tank < most * 2;
/** What has been spent up to each date, in the unit the reader asked for (kilograms when the mass is known). */
export function BudgetChart({ plan, startDay, tank, empty, unit, amount }: {
  plan: Budget; startDay: number; tank: number | null;
  /** Typical day on which the tank runs out. */
  empty: number | null; unit: "kg" | "m/s"; amount: (dv: number) => number;
}) {
  const data: BudgetRow[] = [{ day: startDay, range: [0, 0], typical: 0 }, ...plan.days.map((day, k) => ({ day, range: [amount(plan.band[k].low), amount(plan.band[k].high)], typical: amount(plan.band[k].typical) }))];
  const last = data[data.length - 1], value = (v: number) => `${tidy(v)} ${unit}`;
  const line = tank !== null && tankFits(tank, last.range[1]) ? tank : null, late = empty !== null && (empty - startDay) / (last.day - startDay) > 0.75;
  return <><p className="df-axis">{unit === "kg" ? "Propellant used since the start (kg)" : "Delta-v used since the start (m/s)"}</p>
    <Plot size={250} label={`${unit === "kg" ? "Propellant" : "Delta-v"} used to hold the altitude, reaching ${value(last.typical)}`}><ComposedChart data={data} margin={margin}>{grid}{timeAxis(startDay, last.day)}
      <YAxis {...axis} {...scale(0, Math.max(last.range[1], line ?? 0))} width={52} tickFormatter={v => tidy(v, 4)}/>
      <Tooltip cursor={cursor} content={<Tip<BudgetRow> title={r => monthYear(r.day)} rows={r => [{ label: "Typical", value: value(r.typical) }, { label: "Six solar scenarios", value: `${tidy(r.range[0])} to ${value(r.range[1])}` }]}/>}/>
      <Area dataKey="range" stroke="none" fill="var(--df-main)" fillOpacity={.16} isAnimationActive={false} activeDot={false}/>
      <Line dataKey="typical" stroke="var(--df-main)" strokeWidth={2} dot={false} isAnimationActive={false}/>
      {line !== null && <ReferenceLine y={line} stroke="var(--foreground)" strokeWidth={1.5} label={{ value: `${value(line)} on board`, position: "insideTopLeft", ...text }}/>}
      {line !== null && empty !== null && <ReferenceDot x={empty} y={line} r={4.5} fill="var(--foreground)" stroke="var(--card)" strokeWidth={2} label={{ value: `Empty in ${monthYear(empty)}`, position: late ? "left" : "right", dy: 14, ...halo }}/>}
    </ComposedChart></Plot></>;
}

/** Altitude or activity of one fall on any day; null once it has re-entered. */
function altitudeAt(fall: Fall, day: number) {
  if (fall.reentry !== null && day > fall.reentry) return null;
  let k = 1;
  while (k < fall.points.length - 1 && fall.points[k].day < day) k++;
  const a = fall.points[k - 1], b = fall.points[k];
  return a.altitudeKm + (b.altitudeKm - a.altitudeKm) * Math.min(1, (day - a.day) / (b.day - a.day));
}
/** The falls from first to last, with the years of the past whose Sun each one repeats. */
export function orderedFalls(falls: readonly Fall[], sun: Sun, startDay: number) {
  return [...falls].sort((a, b) => (a.reentry ?? Infinity) - (b.reentry ?? Infinity)).map(fall => {
    const from = yearOf(sun.repeated(fall.cycle, startDay)), to = fall.reentry === null ? Infinity : yearOf(sun.repeated(fall.cycle, fall.reentry));
    return { ...fall, years: to - from > 11 ? `from ${from} on` : to === from ? `of ${from}` : `of ${from} to ${to}` };
  });
}
type FallRow = { day: number } & Record<`h${number}` | `f${number}`, number | null>;
export function FallChart({ falls, sun, startDay, marks }: { falls: ReturnType<typeof orderedFalls>; sun: Sun; startDay: number; marks: { day: number; label: string }[] }) {
  const first = falls[0], last = falls[falls.length - 1], fell = falls.flatMap(fall => fall.reentry === null ? [] : [fall.reentry]), end = last.reentry ?? startDay + 100 * YEAR_DAYS, span = end - startDay;
  // Dates long after the last fall would squeeze it into a corner. The margin on the right leaves room for its date, also on a phone.
  const to = end + span * 0.07, shown = marks.filter(mark => mark.day > startDay && mark.day <= to), steps = 160, room = { ...margin, top: 18, right: 46 };
  // Two marks close together write their names outwards, and one near the end writes it backwards.
  const place = (k: number): { textAnchor: "start" | "middle" | "end"; dx: number } => shown.length > 1 && shown[1].day - shown[0].day < 0.22 * (to - startDay) ? { textAnchor: k ? "start" : "end", dx: k ? -4 : 4 }
    : (shown[k].day - startDay) / (to - startDay) > 0.85 ? { textAnchor: "end", dx: 6 } : { textAnchor: "middle", dx: 0 };
  const days = [...Array.from({ length: steps + 1 }, (_, k) => startDay + (to - startDay) * k / steps), ...fell].sort((a, b) => a - b);
  const data = days.map(day => Object.fromEntries([["day", day], ...falls.flatMap((fall, k) => { const height = altitudeAt(fall, day); return [[`h${k}`, height], [`f${k}`, height === null ? null : sun.future(fall.cycle, day).f81]]; })]) as FallRow);
  const top = first.points[0].altitudeKm, step = niceStep(top - 150, 4), ticks = Array.from({ length: Math.floor(top / step) }, (_, k) => (k + 1) * step).filter(value => value >= 150);
  // Over several solar cycles the lower panel would be a tangle, and the cycles even out anyway. In a few weeks the Sun hardly changes.
  const activity = span > 90 && span < 22 * YEAR_DAYS, on = span < 100 ? shortDay : monthYear, title = span < 100 ? fullDay : monthYear, fluxes = data.flatMap(row => falls.map((_, k) => row[`f${k}`])).filter((value): value is number => value !== null);
  const style = (k: number) => k === 0 ? { stroke: "var(--df-other)", strokeWidth: 2.25 } : k === falls.length - 1 ? { stroke: "var(--df-main)", strokeWidth: 2.25 } : { stroke: "var(--df-input)", strokeWidth: 1.25, strokeOpacity: .7 };
  const lines = (key: "h" | "f") => [...falls.keys()].sort((a, b) => Number(a === 0 || a === falls.length - 1) - Number(b === 0 || b === falls.length - 1))
    .map(k => <Line key={k} dataKey={`${key}${k}`} {...style(k)} dot={false} activeDot={false} isAnimationActive={false}/>);
  const rows = (key: "h" | "f", say: (value: number | null) => string) => (row: FallRow): TipRow[] => [{ label: "Falls first", value: say(row[`${key}0`]) }, { label: "Falls last", value: say(row[`${key}${falls.length - 1}`]) }];
  const landing = (fall: Fall, k: number) => fall.reentry !== null && <ReferenceDot key={k} x={fall.reentry} y={REENTRY_KM} r={4} fill={style(k).stroke} stroke="var(--card)" strokeWidth={1.5} label={{ value: on(fall.reentry), position: k ? "right" : "left", ...halo }}/>;
  return <div className="df-stack"><p className="df-axis">Mean altitude without boosts (km)</p>
    <Plot size={230} label={`Altitude without boosts, one line for each solar scenario${first.reentry === null ? "" : `, reaching the ground from ${title(first.reentry)}`}`}><ComposedChart data={data} margin={room} syncId="df-fall" syncMethod="value">{fullGrid}{dateAxis(startDay, to, 6, !activity)}
      <YAxis {...axis} width={46} domain={[150, top + (top - 150) * 0.04]} ticks={ticks} allowDataOverflow/>
      <Tooltip cursor={cursor} content={<Tip<FallRow> title={r => title(r.day)} rows={rows("h", value => value === null || value < REENTRY_KM ? "burned up" : altitude(value))}/>}/>
      {shown.map((mark, k) => <ReferenceLine key={mark.label} x={mark.day} stroke="var(--foreground)" strokeWidth={1} strokeDasharray="5 4" label={{ value: mark.label, position: "top", ...place(k), ...text }}/>)}
      {lines("h")}
      {last !== first && landing(last, falls.length - 1)}{landing(first, 0)}
    </ComposedChart></Plot>
    {activity && <><p className="df-axis">Solar activity in each scenario (F10.7)</p>
      <Plot size={128} label="Solar activity F10.7 in each solar scenario"><ComposedChart data={data} margin={{ ...tight, right: room.right }} syncId="df-fall" syncMethod="value">{fullGrid}{dateAxis(startDay, to)}
        <YAxis {...axis} {...scale(Math.min(...fluxes), Math.max(...fluxes))} width={46}/>
        <Tooltip cursor={cursor} content={<Tip<FallRow> title={r => title(r.day)} rows={rows("f", value => value === null ? "—" : `${Math.round(value)} sfu`)}/>}/>
        {lines("f")}
      </ComposedChart></Plot></>}
  </div>;
}

/** Months far from the model, in proportion and also next to what it usually loses. */
export function oddMonths(months: readonly FitMonth[]) {
  const usual = [...months].map(month => month.modelled).sort((a, b) => a - b)[Math.floor(months.length * 0.9)] ?? 0;
  return new Set(months.filter(month => Math.abs(month.measured - month.modelled) > 0.12 * usual && !(month.measured > month.modelled / 2 && month.measured < month.modelled * 2)));
}
type HistoryRow = { day: number; altitudeKm: number | null; f107: number; model: number | null; measured: number | null; odd: number | null; month: FitMonth | null };
/** Altitude, its change and solar activity on the same days, so that the panels share their cursor. What is lost goes down. */
function historyRows(past: Past, months: readonly FitMonth[]): HistoryRow[] {
  const odd = oddMonths(months), centre = (month: FitMonth) => month.start / DAY_MS + 15;
  const rows: HistoryRow[] = past.points.map(point => ({ ...point, model: null, measured: null, odd: null, month: null }));
  for (const month of months) rows.push({ day: centre(month), altitudeKm: null, f107: NaN, model: -month.modelled, measured: odd.has(month) ? null : -month.measured, odd: odd.has(month) ? -month.measured : null, month });
  rows.sort((a, b) => a.day - b.day);
  // Each kind of row takes what it lacks from its neighbours of the other kind. Months more than 45 days apart are not joined.
  let k = 0, m = 0;
  const { points } = past, blend = (a: number, b: number, w: number) => a + (b - a) * w;
  for (const row of rows) {
    while (k < points.length - 2 && points[k + 1].day <= row.day) k++;
    while (m < months.length - 2 && centre(months[m + 1]) <= row.day) m++;
    const a = points[k], b = points[Math.min(k + 1, points.length - 1)], w = b.day > a.day ? Math.max(0, Math.min(1, (row.day - a.day) / (b.day - a.day))) : 0;
    if (row.month) { row.f107 = blend(a.f107, b.f107, w); row.altitudeKm = a.altitudeKm === null || b.altitudeKm === null ? null : blend(a.altitudeKm, b.altitudeKm, w); continue; }
    const c = months[m], d = months[Math.min(m + 1, months.length - 1)];
    if (!c || row.day < centre(c) || row.day > centre(d) || centre(d) - centre(c) > 45) continue;
    const v = (row.day - centre(c)) / (centre(d) - centre(c) || 1);
    row.model = -blend(c.modelled, d.modelled, v); row.month = v < 0.5 ? c : d;
  }
  return rows;
}
/** The Sun above and what it does to the altitude below, on the same dates. The altitude itself is left out where another chart already shows it. */
export function HistoryChart({ past, months, altitude: whole = true }: { past: Past; months: readonly FitMonth[]; altitude?: boolean }) {
  const data = historyRows(past, months), from = past.first.day, to = past.last.day, odd = oddMonths(months), kept = months.filter(month => !odd.has(month));
  const altitudes = [past.last.altitudeKm, ...data.flatMap(row => row.altitudeKm ?? [])], low = Math.min(...altitudes), high = Math.max(...altitudes), middle = (low + high) / 2, half = Math.max(5, (high - low) / 2);
  const fluxes = past.points.map(point => point.f107), losses = kept.flatMap(month => [month.measured, month.modelled]), most = Math.max(...losses), least = Math.min(...losses);
  const dot = months.length > 200 ? 1.8 : months.length > 110 ? 2.3 : 3, compared = [past.quiet, past.active].filter((year): year is YearLoss => year !== null);
  const shade = compared.map(({ year }) => <ReferenceArea key={year} x1={Date.UTC(year, 0, 1) / DAY_MS} x2={Date.UTC(year + 1, 0, 1) / DAY_MS} fill="var(--foreground)" fillOpacity={.07} stroke="none" ifOverflow="hidden"/>);
  const sync = { data, syncId: "df-history", syncMethod: "value" as const }, title = (row: HistoryRow) => monthYear(row.day), signed = (value: number) => tidy(value, 4).replace("-", "−"), change = (loss: number) => `${loss > 0 ? "−" : loss < 0 ? "+" : ""}${tidy(Math.abs(loss))} m a day`;
  return <div className="df-stack">
    <p className="df-axis">Solar activity, F10.7 (about 70 when the Sun is quiet, over 200 when it is very active)</p>
    <Plot size={136} label="Solar activity F10.7 over the same years"><ComposedChart {...sync} margin={margin}>{fullGrid}{shade}{timeAxis(from, to, !months.length && !whole)}
      <YAxis {...axis} {...scale(Math.min(65, ...fluxes), Math.max(...fluxes))} width={46}/>
      <Tooltip cursor={cursor} content={<Tip<HistoryRow> title={title} rows={r => [{ label: "F10.7", value: `${Math.round(r.f107)} sfu` }]}/>}/>
      <Line dataKey="f107" stroke="var(--df-input)" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false}/>
    </ComposedChart></Plot>
    {months.length > 0 && <><p className="df-axis">Altitude change from drag, average of each month (m a day)</p>
      <Plot size={190} label="Altitude change from drag each month, measured and with the model"><ComposedChart {...sync} margin={margin}>{fullGrid}{shade}{timeAxis(from, to, !whole)}
        <YAxis {...axis} {...scale(-most, least < -0.1 * most ? -least : 0, 3)} width={46} tickFormatter={signed} allowDataOverflow/>
        <Tooltip cursor={cursor} content={<Tip<HistoryRow> title={r => r.month ? monthYear(r.month.start / DAY_MS + 15) : title(r)} rows={r => r.month ? [{ label: "Measured", value: change(r.month.measured) }, { label: "Model", value: change(r.month.modelled) }] : []}/>}/>
        <Area dataKey="model" baseValue={0} stroke="none" fill="var(--df-main)" fillOpacity={.14} isAnimationActive={false} activeDot={false}/>
        <ReferenceLine y={0} stroke="var(--muted-foreground)"/>
        <Line dataKey="measured" stroke="var(--df-ink)" strokeWidth={0} dot={{ r: dot, fill: "var(--df-ink)", strokeWidth: 0 }} activeDot={false} isAnimationActive={false}/>
        <Line dataKey="odd" stroke="var(--df-ink)" strokeWidth={0} dot={{ r: dot, fill: "var(--card)", stroke: "var(--df-ink)", strokeWidth: 1 }} activeDot={false} isAnimationActive={false}/>
        <Line dataKey="model" stroke="var(--df-main)" strokeWidth={1.75} dot={false} activeDot={false} isAnimationActive={false}/>
      </ComposedChart></Plot></>}
    {whole && <><p className="df-axis">Mean altitude (km)</p>
      <Plot size={150} label={`Mean altitude since ${monthYear(from)}, now ${altitude(past.last.altitudeKm)}`}><ComposedChart {...sync} margin={margin}>{fullGrid}{shade}{timeAxis(from, to)}
        <YAxis {...axis} {...scale(middle - half, middle + half, 3)} width={46}/>
        <Tooltip cursor={cursor} content={<Tip<HistoryRow> title={title} rows={r => r.altitudeKm === null ? [] : [{ label: "Altitude", value: `${r.altitudeKm.toFixed(high - low < 20 ? 1 : 0)} km` }]}/>}/>
        <Line dataKey="altitudeKm" stroke="var(--df-ink)" strokeWidth={1.75} dot={false} activeDot={false} isAnimationActive={false}/>
        <ReferenceDot x={to} y={past.last.altitudeKm} r={3.5} fill="var(--df-ink)" stroke="var(--card)" strokeWidth={1.5}/>
      </ComposedChart></Plot></>}
  </div>;
}
