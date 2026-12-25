"use client";

import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, Bell, ChevronsUpDown, CircleAlert, LoaderCircle, Plus, Trash2, Undo2 } from "lucide-react";
import { Rich } from "@/components/drag-forecast-results";
import { heightsOf } from "@/lib/current-orbit";
import { fullDay, height, metres, speed, speedRange } from "@/lib/drag-words";
import { EXAMPLES, MAX_FLEET, type FleetItem } from "@/lib/fleet";
import type { SatelliteSummary } from "@/lib/satellite-summary";
import { change, doing, dragFrom, fallOf, fleetLead, identity, lossOf, rangeOf, shift } from "@/lib/satellite-words";
import { askToSignIn, useAccount } from "@/lib/use-account";
import { useFleet } from "@/lib/use-fleet";
import { useMedia } from "@/lib/use-media";
import { notInCatalogue, useSummaries, type Entry, type useOrbits } from "@/lib/use-satellites";
import type { ActiveWatchAlert, LiveEnv } from "@/services/watchAlertService";
import { FleetAlerts } from "./FleetAlerts";
import { MissionLink } from "./MissionLink";
import { Pending } from "./Pending";
import { SatelliteSearch } from "./SatelliteSearch";
import { Seen } from "./Seen";
import { State } from "./State";
import { Sparkline, TrackChart } from "./charts";

const FleetMap = dynamic(() => import("./FleetMap"), { ssr: false, loading: () => <p className="mc-map-wait" role="status"><LoaderCircle size={16} className="spinning"/>Loading the globe…</p> });

type Row = { item: FleetItem; name: string; entry: Entry<SatelliteSummary> | undefined; summary: SatelliteSummary | null; altitudeKm: number | null; loss: number | null; fall: number | null;
  /** Its lowest and highest altitude, when the mean one says too little. */ range: string | null;
  /** The public catalogue has no orbit for it. */ missing: boolean };
type Order = { by: "name" | "altitudeKm" | "loss" | "fall"; up: boolean } | null;

function Head({ label, by, order, setOrder }: { label: string; by: NonNullable<Order>["by"]; order: Order; setOrder: (order: Order) => void }) {
  const on = order?.by === by;
  // First the way that matters most, then the other one, then back to the order in which they were added.
  const first = by === "name" || by === "fall" || by === "altitudeKm", next: Order = !on ? { by, up: first } : order.up === first ? { by, up: !first } : null;
  return <th scope="col" aria-sort={on ? order.up ? "ascending" : "descending" : undefined}><button type="button" onClick={() => setOrder(next)}>{label}{on ? order.up ? <ArrowUp size={13}/> : <ArrowDown size={13}/> : <ChevronsUpDown size={13}/>}</button></th>;
}

/** The satellites of the user: what each one is doing at a glance, and everything about the chosen one. */
export function Fleet({ orbits, live, alerts }: { orbits: ReturnType<typeof useOrbits>; live: LiveEnv; alerts: ActiveWatchAlert[] }) {
  const fleet = useFleet(), { items, selected } = fleet, wide = useMedia("(min-width: 1200px)"), summaries = useSummaries(useMemo(() => items.map(item => item.id), [items]));
  const [order, setOrder] = useState<Order>(null), [open, setOpen] = useState(false), [removed, setRemoved] = useState<{ item: FleetItem; at: number } | null>(null);
  const list = useRef<HTMLDivElement>(null), account = useAccount();
  const rows = useMemo(() => {
    const all = items.map((item): Row => {
      const entry = summaries.get(item.id), summary = entry?.value ?? null, found = orbits.get(item.id), heights = summary ?? heightsOf(found?.value);
      return { item, entry, summary, missing: notInCatalogue(found), name: summary && /^NORAD \d+$/.test(item.name) ? summary.name : item.name, altitudeKm: heights?.altitudeKm ?? null, range: heights && rangeOf(heights), loss: summary ? lossOf(summary)?.perDay ?? null : null, fall: summary?.fall?.typical ?? null };
    });
    if (!order) return all;
    const { by, up } = order;
    // What is not known goes last either way.
    return all.sort((a, b) => a[by] === null || b[by] === null ? Number(a[by] === null) - Number(b[by] === null) : (up ? 1 : -1) * (by === "name" ? a.name.localeCompare(b.name, "en", { numeric: true }) : Number(a[by]) - Number(b[by])));
  }, [items, order, orbits, summaries]);
  const lead = useMemo(() => fleetLead(rows), [rows]);
  const chosen = rows.find(row => row.item.id === selected) ?? rows[0], full = items.length >= MAX_FLEET;

  const add = (item: FleetItem, at?: number) => { setRemoved(null); fleet.add(item, at); setOpen(true); };
  const remove = (item: FleetItem) => { setRemoved({ item, at: items.findIndex(({ id }) => id === item.id) }); fleet.remove(item.id); };
  // Next to the list when there is room for it. Otherwise it opens under its row, and closes with another click.
  const choose = (id: number) => { setOpen(id !== chosen.item.id || !open); fleet.select(id); };
  const pick = (id: number) => { fleet.select(id); setOpen(true); if (!wide) list.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  const detail = chosen && <Detail key={chosen.item.id} row={chosen} live={live} onRemove={() => remove(chosen.item)}/>;
  const belled = new Set(alerts.map(alert => alert.id));

  if (!fleet.ready) return <p className="mc-panel mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Reading your list…</p>;
  return <>
    <section className="mc-panel mc-add-box">
      <div><h2>{items.length ? "Add a satellite" : "Which satellites do you want to follow?"}</h2>
        <p>{items.length ? "Any satellite in the public catalogue, by its name or its NORAD number." : "Add any satellite in the public catalogue. You will see how high it flies, how much altitude it loses, when it last boosted and when it would fall."}</p></div>
      {full ? <p className="mc-caption">The list is full. It can hold {MAX_FLEET} satellites.</p>
        : <SatelliteSearch label="Search the public catalogue" onPick={item => add(item)} note={id => items.some(item => item.id === id) ? "Already on your list" : null}/>}
      {!items.length && <div className="df-chips" role="group" aria-label="Examples"><span>For example</span>{EXAMPLES.map(item => <button key={item.id} type="button" onClick={() => add(item)}><Plus size={13}/>{item.name}</button>)}</div>}
    </section>
    {removed && <p className="mc-undo" role="status">{removed.item.name} is no longer on your list. <button type="button" className="df-link" onClick={() => add(removed.item, removed.at)}><Undo2 size={14}/>Undo</button></p>}
    {items.length > 0 && <>
      {lead && <p className="mc-lead" aria-live="polite"><Rich>{lead}</Rich></p>}
      <div className="mc-fleet-grid">
        <div className="mc-panel mc-fleet-list" ref={list}>
          <table className="mc-fleet"><caption className="sr-only">My satellites</caption>
            <thead><tr><Head label="Satellite" by="name" order={order} setOrder={setOrder}/><th scope="col">What it is doing</th><Head label="Altitude" by="altitudeKm" order={order} setOrder={setOrder}/><Head label="Drag takes" by="loss" order={order} setOrder={setOrder}/><Head label="Without boosts it falls" by="fall" order={order} setOrder={setOrder}/></tr></thead>
            <tbody>{rows.map(row => { const on = row === chosen; return <Fragment key={row.item.id}>
              <tr className={on ? "is-on" : ""} onClick={() => choose(row.item.id)}>
                <FleetRow row={row} on={on} open={wide ? undefined : on && open} bell={belled.has(row.item.id)}/>
              </tr>
              {!wide && on && open && <tr className="mc-fleet-open"><td colSpan={5}>{detail}</td></tr>}
            </Fragment>; })}</tbody>
          </table>
          {account.known && !account.user && <p className="mc-hint mc-fleet-kept">You are not signed in, so this list is only kept in this browser. <button type="button" className="df-link" onClick={askToSignIn}>Sign in</button> to have it on any device.</p>}
        </div>
        {wide && detail && <div className="mc-panel mc-fleet-detail">{detail}</div>}
        <section className="mc-panel mc-map"><h2>Where {items.length === 1 ? "is it" : "are they"} now?</h2><p className="mc-hint">Their positions right now, on the half of the Earth where it is day and on the one where it is night. Drag the globe to turn it, or choose a satellite on it.</p>
          <Seen className="mc-map-box"><FleetMap satellites={rows.flatMap(({ item, name }) => { const tle = orbits.get(item.id)?.value; return tle ? [{ id: item.id, name, tle }] : []; })} selected={chosen?.item.id ?? null} onSelect={pick}/></Seen>
        </section>
      </div>
    </>}
  </>;
}

const Wait = () => <i className="mc-wait" aria-hidden="true"/>;
function FleetRow({ row: { item, name, entry, summary, altitudeKm, range, missing }, on, open, bell }: { row: Row; on: boolean; open: boolean | undefined; bell: boolean }) {
  const loss = summary && lossOf(summary), fall = summary && fallOf(summary), busy = !summary && !entry?.failed, moved = summary && summary.state !== "high" && (summary.state === "holding" && shift(summary, true) || change(summary, true));
  return <>
    <th scope="row"><span className="mc-cell-name"><button type="button" aria-expanded={open} aria-current={on || undefined}>{name}</button>{bell && <Bell size={14} aria-label="One of its alerts is active"/>}</span><small>{identity(item.id, name, null)}</small></th>
    <td className="mc-cell-state">{summary ? <><State summary={summary}/><small>{summary.boosts ? `Last boost ${fullDay(summary.boosts.last)}` : moved || ""}</small></> : busy ? <Wait/> : <span className="mc-state" data-tone="off"><CircleAlert size={15} aria-hidden="true"/>{missing ? "Not in the catalogue" : "Could not be read"}</span>}</td>
    <td data-label="Altitude">{altitudeKm === null ? busy ? <Wait/> : "—" : range ? <><b className="mc-cell-range">{range}</b><small>Mean {height(altitudeKm)}</small></> : <span className="mc-cell-altitude"><b>{height(altitudeKm)}</b>{summary && <Sparkline track={summary.track} label="Its altitude over the last two years"/>}</span>}</td>
    <td data-label="Drag takes">{loss ? <><b>{metres(loss.perDay)} a day</b>{summary.drag?.source === "typical" && <small>for a typical satellite</small>}</> : busy ? <Wait/> : "—"}</td>
    <td data-label="Without boosts it falls">{fall && summary.state !== "gone" ? <><b>{fall.typical}</b>{fall.range && <small>{fall.range}</small>}</> : busy ? <Wait/> : "—"}</td>
  </>;
}

const Fact = ({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) => <div><dt>{label}</dt><dd>{children}{note && <small>{note}</small>}</dd></div>;

/** Everything about the chosen satellite that does not need another page. */
function Detail({ row: { item, name, entry, summary, missing }, live, onRemove }: { row: Row; live: LiveEnv; onRemove: () => void }) {
  const lost = !summary && !!entry?.failed, loss = summary && lossOf(summary), fall = summary && fallOf(summary), { boosts, hold, storm } = summary ?? {};
  return <article className="mc-detail" aria-label={name}>
    <header><h2>{name}</h2><p className="mc-caption">{identity(item.id, name, summary)}</p></header>
    <div className="mc-detail-links">
      {(summary ? summary.outlook : !missing) && <MissionLink className="mc-button is-main" href={`?view=forecast&sat=${item.id}`}>Drag forecast</MissionLink>}
      {!lost && <MissionLink className="mc-button" href={`?view=analysis&sat=${item.id}`}>Orbit history</MissionLink>}
      <button type="button" className="mc-button is-quiet" onClick={onRemove}><Trash2 size={14}/>Remove</button>
    </div>
    {summary ? <>
      <p className="mc-say"><Rich>{doing(summary)}</Rich></p>
      <TrackChart track={summary.track} size={160}/>
      {summary.drag && <p className="mc-hint">{summary.drag.source === "typical" && <CircleAlert size={14} aria-hidden="true"/>} {dragFrom(summary, true)}</p>}
      <dl className="mc-facts">
        {loss && <Fact label={summary.state === "falling" || summary.state === "reentering" ? "Drag will take" : "Without boosts it would lose"} note={loss.reenters ? "Average until it re-enters" : `${metres(loss.total)} in the next ${loss.days} days`}>{metres(loss.perDay)} a day</Fact>}
        {fall && <Fact label="Without boosts it would fall" note={fall.range}>{fall.typical}</Fact>}
        {hold && <Fact label="Staying at this altitude costs" note={`${speedRange(hold)} depending on the Sun`}>{speed(hold.typical)} a year</Fact>}
        {!!storm && <Fact label="A storm like May 2024 would take" note="In four days, on top of the usual">{metres(storm)}</Fact>}
        {boosts && <Fact label={`Boosts in ${boosts.years >= 1.95 ? "two years" : "its record"}`} note={`About ${metres(boosts.metres)} each`}>{boosts.count}</Fact>}
        <Fact label="Orbit" note={`Inclined ${summary.inclinationDeg.toFixed(1)}°`}>{Math.round(summary.perigeeKm).toLocaleString("en-GB")} × {height(summary.apogeeKm)}</Fact>
      </dl>
    </> : <Pending id={item.id} entry={entry} missing={missing}/>}
    {!(lost && missing) && <FleetAlerts id={item.id} live={live}/>}
  </article>;
}
