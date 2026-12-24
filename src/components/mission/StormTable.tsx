"use client";

import { useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { dragByHours, extraOf, flyerOf, lossAt, lostBetween } from "@/lib/drag-ahead";
import { leftOut, roughly, type LeftOut } from "@/lib/drag-ahead-words";
import { height, metres } from "@/lib/drag-words";
import { EXAMPLES, type FleetItem } from "@/lib/fleet";
import { useSummaries } from "@/lib/use-satellites";
import type { Drag } from "@/lib/use-space-weather";
import type { KpPoint } from "@/services/noaaStormScalesService";
import { MissionLink } from "./MissionLink";

const MANY = 10, DAY_MS = 86_400_000, NEXT = 3;
/** The same storm does very different things to satellites at different heights. */
export function StormTable({ drag, kp, now, fleet }: { drag: Drag | null; kp: KpPoint[]; now: number; fleet: FleetItem[] }) {
  const items = fleet.length ? fleet : EXAMPLES, summaries = useSummaries(useMemo(() => items.map(item => item.id), [items])), [open, setOpen] = useState(false);
  const rows = useMemo(() => !drag ? [] : items.flatMap(({ id, name }) => {
    const summary = summaries.get(id)?.value, flyer = summary && flyerOf(summary);
    if (!flyer) return [];
    const day = now / DAY_MS, series = dragByHours(drag, flyer, kp, Math.floor(day), Math.floor(day) + NEXT + 1), here = lossAt(series, day);
    return here ? [{ id, name, altitudeKm: flyer.altitudeKm, here, next: lostBetween(series, day, day + NEXT), storm: summary.storm }] : [];
  }).sort((a, b) => b.here.loss - a.here.loss), [drag, items, summaries, kp, now]);
  const waiting = !drag || items.some(({ id }) => summaries.get(id)?.busy ?? true), /* Without NOAA nobody knows what storms are doing now. */ known = kp.length > 0 || !!drag?.sun.official, without = items.flatMap(({ id, name }): LeftOut[] => {
    const entry = summaries.get(id), summary = entry?.value;
    return summary ? flyerOf(summary) ? [] : [{ name, why: summary.state === "gone" || summary.state === "reentering" ? summary.state : "high" }] : entry?.failed && !entry.busy ? [{ name, why: "unread" }] : [];
  });
  return <section className="mc-panel"><h2>What does it do to {fleet.length ? "your satellites" : "each satellite"}?</h2>
    <p className="mc-lead">The lower a satellite flies, the more air it meets and the more a storm costs it. To see how bad it can get, the last column has what a storm like the one of May 2024, the strongest in two decades, would take on top of the usual in four days.</p>
    {rows.length > 0 && <div className="df-scroll"><table className="df-table is-centred"><thead><tr><th scope="col">Satellite</th><th scope="col">Drag takes now</th><th scope="col">Due to storms</th><th scope="col">In the next three days</th><th scope="col">A storm like May 2024 adds</th></tr></thead>
      <tbody>{(open ? rows : rows.slice(0, MANY)).map(({ id, name, altitudeKm, here, next, storm }) => <tr key={id}><th scope="row"><MissionLink href={`?view=forecast&sat=${id}`}>{name}</MissionLink><small>{height(altitudeKm)}</small></th>
        <td>{metres(here.loss)} a day</td><td>{!known ? "—" : extraOf(here) < 0.025 ? "Nothing" : `${roughly(extraOf(here))} more`}</td><td>{metres(next)}</td><td>{storm ? metres(storm) : "—"}</td></tr>)}</tbody></table></div>}
    {rows.length > MANY && <button type="button" className="df-link" onClick={() => setOpen(!open)}>{open ? "Show fewer" : `Show the other ${rows.length - MANY}`}</button>}
    {waiting && <p className="mc-hint" role="status"><LoaderCircle size={14} className="spinning"/> Reading their orbits…</p>}
    {without.length > 0 && <p className="mc-hint">{leftOut(without)}</p>}
  </section>;
}
