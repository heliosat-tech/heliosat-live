import { useMemo, useState } from "react";
import { bulletinKind, bulletinTiming, latestBulletins, span } from "@/lib/space-weather-words";
import type { HumanizedAlert } from "@/services/noaaAlertFormatService";
import type { NoaaAlertsResponse } from "@/services/noaaAlertsService";

const FEW = 5;
/** "Geomagnetic storm, G2 moderate". */
const titleOf = ({ title, noaaScale }: HumanizedAlert) => noaaScale ? `${title}, ${noaaScale.replace(" — ", " ").toLowerCase().replace(/^[grs]\d/, code => code.toUpperCase())}` : title;

/** The latest bulletin of each kind in one line, with what it means and the original text inside. */
export function Bulletins({ data, now }: { data: NoaaAlertsResponse; now: number }) {
  const all = useMemo(() => latestBulletins(data.alerts), [data.alerts]), [open, setOpen] = useState(false);
  return <section className="mc-panel"><h2>What has NOAA announced?</h2>
    <p className="mc-lead">These are its latest bulletins, for the whole Earth. Open one to see what it does to satellites.</p>
    {all.length ? <ul className="mc-bulletins">{(open ? all : all.slice(0, FEW)).map(item => <li key={item.dedupeKey} data-tone={item.tone}><details>
        <summary><b>{titleOf(item)}</b><span>{bulletinKind(item, now)}</span><span>{bulletinTiming(item.timing, now) ?? (item.issuedMs !== null && `Issued ${span(now - item.issuedMs)} ago`)}</span></summary>
        {item.relevance && <p>{item.relevance}</p>}<pre>{item.raw || "It came without text."}</pre></details></li>)}</ul>
      : <p className="mc-hint">{data.isConnected ? "There are no bulletins right now." : "NOAA’s bulletins could not be read. They come back by themselves in a few minutes."}</p>}
    {all.length > FEW && <button type="button" className="df-link" onClick={() => setOpen(!open)}>{open ? "Show only the latest" : `Show the other ${all.length - FEW}`}</button>}
  </section>;
}
