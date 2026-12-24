"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Undo2 } from "lucide-react";
import { getJson } from "@/lib/mission-data";
import { pastReadings, stepOf } from "@/lib/space-weather-words";
import { DAY_MS } from "../chart-kit";
import { PastWindChart } from "./charts";

/** The record behind each period. The one of a month has a reading every hour, so the last week comes out of it. */
const PERIODS = [{ days: 1, label: "1 day", record: "24h" }, { days: 7, label: "7 days", record: "30d" }, { days: 30, label: "30 days", record: "30d" }, { days: 91, label: "3 months", record: "90d" }, { days: 365, label: "1 year", record: "1y" }] as const;
type Wind = { endMs: number; gForecast: { t: number; bzNt: number | null; speedKmS: number | null }[] };

/** The solar wind that has already reached the Earth. */
export function PastWind() {
  const [days, setDays] = useState<number>(7), [records, setRecords] = useState<Record<string, Wind | "failed">>({}), { record } = PERIODS.find(period => period.days === days)!, wind = records[record];
  useEffect(() => {
    if (wind) return;
    let gone = false;
    const keep = (value: Wind | "failed") => { if (!gone) setRecords(all => ({ ...all, [record]: value })); };
    getJson<Wind>(`/api/console/corridor?window=${record}`, 60_000).then(keep, () => keep("failed"));
    return () => { gone = true; };
  }, [record, wind]);
  const readings = useMemo(() => {
    if (!wind || wind === "failed") return null;
    const from = wind.endMs - days * DAY_MS;
    return { bz: pastReadings(wind.gForecast, "bzNt", from), speed: pastReadings(wind.gForecast, "speedKmS", from) };
  }, [wind, days]);
  const hours = readings ? Math.round(stepOf(readings.speed) * 24) : 0;
  return <>
    <p>These are the same two readings as above, further back. When Bz stays well below zero for hours there is usually a storm, and the faster the wind the stronger it gets.</p>
    <div className="df-switch is-small" role="group" aria-label="How far back">{PERIODS.map(period => <button key={period.days} type="button" aria-pressed={days === period.days} onClick={() => setDays(period.days)}>{period.label}</button>)}</div>
    {readings ? <><PastWindChart points={readings.bz} field="bz"/><PastWindChart points={readings.speed} field="speed"/>
        <p className="mc-hint">Measured by NOAA and NASA satellites at L1, at the time when it reached the Earth.{hours > 1 && ` Each point is the most disturbed hour out of every ${hours}.`}</p></>
      : wind === "failed" ? <div className="mc-trouble" role="alert"><p>The past readings could not be loaded.</p><button type="button" className="mc-button" onClick={() => setRecords(all => Object.fromEntries(Object.entries(all).filter(([key]) => key !== record)))}><Undo2 size={14}/>Try again</button></div>
      : <p className="mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Loading the past readings…</p>}
  </>;
}
