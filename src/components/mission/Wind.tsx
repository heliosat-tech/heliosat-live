"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Undo2 } from "lucide-react";
import { getJson } from "@/lib/mission-data";
import { pastReadings, stepOf, windRows } from "@/lib/space-weather-words";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import { DAY_MS } from "../chart-kit";
import { PastWindChart, WindChart } from "./charts";

/** The record behind each period. The one of a month has a reading every hour, so the last week comes out of it. */
const PERIODS = [{ days: 0, label: "Now", record: null }, { days: 1, label: "1 day", record: "24h" }, { days: 7, label: "7 days", record: "30d" }, { days: 30, label: "30 days", record: "30d" }, { days: 91, label: "3 months", record: "90d" }, { days: 365, label: "1 year", record: "1y" }] as const;
type Record_ = { endMs: number; gForecast: { t: number; bzNt: number | null; speedKmS: number | null }[] };

/** The first two steps of a storm over time: the readings of the solar wind, now and further back. */
export function Wind({ live }: { live: L1ForecastPanelData }) {
  const [open, setOpen] = useState(false);
  return <details className="mc-more" onToggle={event => setOpen(event.currentTarget.open)}><summary>How has the wind been changing?</summary>{open && <Readings live={live}/>}</details>;
}
function Readings({ live }: { live: L1ForecastPanelData }) {
  const [days, setDays] = useState<number>(0), rows = useMemo(() => windRows(live), [live]), now = live.generatedAtMs;
  return <>
    <div className="mc-row"><p className="mc-lead">The longer its magnetic field points south, the stronger the storm. A fast wind adds to it.</p><div className="df-switch is-small" role="group" aria-label="How far back">{PERIODS.map(period => <button key={period.days} type="button" aria-pressed={days === period.days} onClick={() => setDays(period.days)}>{period.label}</button>)}</div></div>
    {days ? <Past days={days}/> : !rows.length ? <p className="mc-hint">The readings of the solar wind are not arriving right now. They come back by themselves.</p> : <><div className="mc-pair"><div><WindChart rows={rows} now={now} field="speed"/></div><div><WindChart rows={rows} now={now} field="bz"/></div></div><p className="mc-hint">What is to the right of “Now” has already been measured by satellites 1.5 million km away, and is on its way here.</p></>}
  </>;
}

function Past({ days }: { days: number }) {
  const [records, setRecords] = useState<Record<string, Record_ | "failed">>({}), record = PERIODS.find(period => period.days === days)!.record!, wind = records[record];
  useEffect(() => {
    if (wind) return;
    let gone = false;
    const keep = (value: Record_ | "failed") => { if (!gone) setRecords(all => ({ ...all, [record]: value })); };
    getJson<Record_>(`/api/console/corridor?window=${record}`, 60_000).then(keep, () => keep("failed"));
    return () => { gone = true; };
  }, [record, wind]);
  const readings = useMemo(() => {
    if (!wind || wind === "failed") return null;
    const from = wind.endMs - days * DAY_MS;
    return { bz: pastReadings(wind.gForecast, "bzNt", from), speed: pastReadings(wind.gForecast, "speedKmS", from) };
  }, [wind, days]);
  const hours = readings ? Math.round(stepOf(readings.speed) * 24) : 0;
  return readings ? <><div className="mc-pair"><div><PastWindChart points={readings.speed} field="speed"/></div><div><PastWindChart points={readings.bz} field="bz"/></div></div>
      <p className="mc-hint">Measured by NOAA and NASA satellites, at the time when it reached the Earth.{hours > 1 && ` Each point is the most disturbed hour out of every ${hours}.`}</p></>
    : wind === "failed" ? <div className="mc-trouble" role="alert"><p>The past readings could not be loaded.</p><button type="button" className="mc-button" onClick={() => setRecords(all => Object.fromEntries(Object.entries(all).filter(([key]) => key !== record)))}><Undo2 size={14}/>Try again</button></div>
    : <p className="mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Loading the past readings…</p>;
}
