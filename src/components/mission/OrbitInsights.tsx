import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ArrowRight, MoveHorizontal, LoaderCircle } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DAY_MS, createSun, fitSatellite, outlook, type OutlookDay } from "@/lib/drag-forecast";
import { fullDay, shortDay, metres, tidy, speed, monthYear } from "@/lib/drag-words";
import { deltaV } from "@/lib/drag-model";
import { getHistory, getSolar, loadModel, outOfRange } from "@/lib/mission-data";
import type { HistoryPayload, EventKind } from "@/lib/orbit-history";
import { MissionLink } from "./MissionLink";

const events: Record<EventKind, string> = {
  raise: "Orbit raise", lower: "Orbit lowering", raising: "Sustained raising", descent: "Descent",
  plane: "Plane change", decay: "Orbital decay", gap: "Record gap", pair: "Paired manoeuvre", outlier: "Outlier",
};
const axis = { axisLine: false, tickLine: false, tick: { fill: "var(--muted-foreground)", fontSize: 11 }, tickMargin: 8 };
const tip = { background: "#15191e", border: "1px solid #394047", borderRadius: 6, fontSize: 13 };

function OutlookPreview({ days, altitude, official }: { days: OutlookDay[]; altitude: number; official: boolean }) {
  const [length, setLength] = useState(45);
  const end = days[length - 1];
  const series = [{ day: days[0].day, loss: 0, range: [0, 0] },
    ...days.slice(0, length).map(d => ({ day: d.day+1, loss: -d.drop, range: [-d.high, -d.low] }))];
  return <section className="mc-panel mc-outlook">
    <div className="mc-row"><h2>Altitude change</h2>
      <div className="mc-range" role="group" aria-label="Forecast length">
        {[7, 14, 45].map(n => <button key={n} onClick={() => setLength(n)} aria-pressed={n === length}>{n}D</button>)}
      </div>
    </div>
    <div className="mc-loss"><strong>−{metres(end.drop)}</strong> without boosts by {shortDay(end.day+1)}</div>
    <div className="mc-chart" role="img" aria-label={`Estimated altitude loss in metres over ${length} days with historical uncertainty band`}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 440, height: 190 }}>
        <ComposedChart data={series} margin={{ left: 0, right: 24, top: 8, bottom: 5 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/>
          <XAxis {...axis} dataKey="day" type="number" domain={["dataMin","dataMax"]} tickFormatter={shortDay}
            ticks={Array.from({ length: 5 }, (_, i) => days[0].day + Math.round(length*i/4))}/>
          <YAxis {...axis} tickFormatter={n => tidy(n, 3) + "\u00a0m"} width={74}/>
          <Tooltip contentStyle={tip} labelFormatter={v => fullDay(Number(v))} formatter={v => [tidy(Number(v), 3) + " m", "Change"]}/>
          <Area dataKey="range" fill="var(--sun)" fillOpacity={.13} stroke="none" tooltipType="none" activeDot={false} isAnimationActive={false}/>
          <Line dataKey="loss" stroke="var(--sun)" strokeWidth={2} dot={false} isAnimationActive={false}/>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    <div className="mc-foot"><span>Estimated Δv to recover altitude <b>{speed(deltaV(altitude, end.drop))}</b></span>
      <span>{official ? "NOAA solar outlook" : "Last solar rotation repeated"} · Research estimate</span></div>
  </section>;
}

function RecordPlot({ history, name, planner }: { history: HistoryPayload; name: string; planner: string }) {
  const [span, setSpan] = useState(365);
  const { t, alt } = history.sets;
  const from = t[t.length-1] - span * DAY_MS;
  const rows = t.flatMap((time, i) => {
    if (time < from) return [];
    const gap = i && t[i-1] >= from && time-t[i-1] > 4*DAY_MS;
    return [...(gap ? [{ time: time-1, km: null }] : []), { time, km: alt[i] }];
  });
  return <section className="mc-panel mc-record">
    <div className="mc-row"><h2>{name}</h2><MissionLink href={planner}>Drag forecast <ArrowRight size={16}/></MissionLink></div>
    <div className="mc-row">
      <p className="mc-caption">Mean altitude · km · NORAD {history.id}</p>
      <div className="mc-range" role="group" aria-label="History range">
        {[[90, "90D"], [365, "1Y"], [1095, "3Y"], [Infinity, "All"]].map(([value,label]) =>
          <button key={label} aria-pressed={span === value} onClick={() => setSpan(Number(value))}>{label}</button>)}
      </div>
    </div>
    <div className="mc-chart" role="img" aria-label="Daily mean altitude from public orbital elements">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 440, height: 190 }}>
        <ComposedChart data={rows} margin={{ left: 0, right: 20, top: 10, bottom: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/>
          <XAxis {...axis} type="number" domain={["dataMin", "dataMax"]} dataKey="time" minTickGap={30}
            tickFormatter={time => span > 365 ? monthYear(time/DAY_MS) : shortDay(time/DAY_MS)}/>
          <YAxis {...axis} domain={["auto","auto"]} width={66} tickFormatter={n => tidy(n, 5)}/>
          <Tooltip contentStyle={tip} labelFormatter={v => fullDay(Number(v)/DAY_MS)} formatter={v => [Number(v).toFixed(3) + " km", "Mean altitude"]}/>
          <Line dataKey="km" stroke="var(--sun)" strokeWidth={1.7} dot={rows.length === 1} isAnimationActive={false}/>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    <p className="mc-caption">Daily elements from <a href={history.source.url} target="_blank" rel="noreferrer">IAU CPS SatChecker</a>. Breaks indicate gaps of more than four days.</p>
  </section>;
}

function EventList({ history, analysis }: { history: HistoryPayload; analysis: boolean }) {
  const [limit, setLimit] = useState(analysis ? 8 : 4);
  const list = history.events.filter(e => e.kind !== "outlier").reverse();
  return <section className="mc-panel mc-events">
    <div className="mc-row"><h2>Orbital events</h2>{!analysis && <MissionLink href="?view=analysis" aria-label="View orbit analysis"><ArrowUpRight size={19}/></MissionLink>}</div>
    <p className="mc-caption">Inferred from public elements · NORAD {history.id}</p>
    {!list.length && <p>No events detected in the available record.</p>}
    <ul>{list.slice(0,limit).map((e,i) => {
      const Icon = e.kind === "raise" || e.kind === "raising" ? ArrowUpRight : ["lower","descent","decay"].includes(e.kind) ? ArrowDownRight : MoveHorizontal;
      return <li key={i}><Icon size={17}/><div><b>{events[e.kind]}</b>
        <p>{fullDay(e.start/DAY_MS)}</p></div>
        <span>{e.da != null ? (e.da > 0 ? "+" : "−") + metres(Math.abs(e.da)*1000)
          : e.di != null ? tidy(e.di) + "°" : e.kind === "gap" ? tidy((e.end-e.start)/DAY_MS) + " d" : ""}</span></li>;
    })}</ul>
    {analysis && limit < list.length && <button className="mc-button" onClick={() => setLimit(n => n+10)}>Older events</button>}
  </section>;
}

type Data = { history: HistoryPayload; model: Awaited<ReturnType<typeof loadModel>> | null; live: Awaited<ReturnType<typeof getSolar>> };
export function OrbitInsights({ id, name, analysis, planner }: { id: number | null; name: string; analysis: boolean; planner: string }) {
  const [data, setData] = useState<Data | "unavailable">();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    let active = true;
    const orbit = getHistory(id);
    const model = loadModel().catch(() => null);
    const solar = getSolar();
    void Promise.all([orbit, model, solar]).then(([history, model, live]) => {
      if (active) setData({ history, model, live });
    }).catch(() => { if (active) setData("unavailable"); });
    return () => { active = false; };
  }, [id, attempt]);

  const result = useMemo(() => {
    if (!data || data === "unavailable" || !data.model) return null;
    const { history, live, model: { table, solar, now } } = data;
    const sun = createSun(solar, live, now);
    const fit = fitSatellite(table, sun, history);
    const days = fit.coefficient && !outOfRange(fit, sun.today)
      ? outlook(table, sun, solar, fit.orbit, fit.coefficient, fit.spread).days : null;
    return { fit, days, sun };
  }, [data]);

  if (!id || data === "unavailable") return <section className="mc-panel mc-intro" role="status">
    <p>Public orbit history unavailable for {name}. You can still model a satellite in design.</p>
    {id && <button className="mc-button" onClick={() => { setData(undefined); setAttempt(n => n+1); }}>Retry</button>}
    <MissionLink href="?view=forecast">Drag forecast <ArrowRight size={16}/></MissionLink>
  </section>;
  if (!data) return <div className="mc-panel mc-loading" role="status"><LoaderCircle className="spinning" size={18}/>Reading the orbital history of {name}…</div>;

  const { history, model } = data;
  return <>
    {(history.stale || (result && result.sun.today - result.fit.day > 7)) &&
      <p className="notice">Last public orbit dated {fullDay(history.sets.t.at(-1)!/DAY_MS)}. Current altitude may differ.</p>}
    <div className="mc-grid">
      <div className="mc-stack">
        {analysis && <RecordPlot history={history} name={name} planner={planner}/>}
        {!analysis && (result?.days
          ? <OutlookPreview days={result.days} altitude={result.fit.orbit.altitudeKm} official={result.sun.official}/>
          : <section className="mc-panel"><h2>Altitude change</h2>
            <p className="mc-caption">No reliable orbit-based estimate. Check orbital coverage or enter your satellite parameters.</p>
            <MissionLink className="mc-button" href={planner}>Review inputs <ArrowRight size={16}/></MissionLink></section>)}
        {analysis && model && result && <section className="mc-panel mc-method">
          <h2>Model validation</h2>
          <p>NRLMSIS 2.0 supplies the density along the orbit. The lookup table differs from direct calculations by {model.accuracy.daily_rms_percent.toFixed(1)}% daily and {model.accuracy.yearly_rms_percent.toFixed(1)}% annually (RMS).</p>
          <p>{result.fit.coefficient ? `Estimated Cd × area / mass for ${name} is ${tidy(result.fit.coefficient, 3)} m²/kg, using ${result.fit.method === "boosts" ? "altitude recovered by boosts" : "loss between manoeuvres"}.` : "There is insufficient evidence to fit this satellite’s ballistic coefficient."} The shaded range in Drag forecast reflects historical errors. Unannounced manoeuvres, attitude changes and severe storms can exceed it.</p>
          <p>Events are inferred from changes in public mean orbital elements. They have not been confirmed by the operator. Use these estimates for research only.</p>
        </section>}
      </div>
      <EventList history={history} analysis={analysis}/>
    </div>
  </>;
}
