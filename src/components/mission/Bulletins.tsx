import { useMemo, useState } from "react";
import { announcements, bulletinName, bulletinTiming, span } from "@/lib/space-weather-words";
import type { NoaaAlertsResponse } from "@/services/noaaAlertsService";

const RECENT_MS = 3 * 86_400_000;
/** What NOAA has announced, one line for each phenomenon. Inside, what it does to satellites and each bulletin with its original text. */
export function Bulletins({ data, now }: { data: NoaaAlertsResponse; now: number }) {
  const all = useMemo(() => announcements(data.alerts, now), [data.alerts, now]), [open, setOpen] = useState(false), recent = all.filter(item => item.at > now - RECENT_MS), older = all.length - recent.length;
  return <section className="mc-panel"><h2>What has NOAA announced?</h2>
    <p className="mc-lead">NOAA warns the whole world when something from the Sun is likely to reach us, and again when it measures it. Open one to see what it does to satellites.</p>
    {recent.length === 0 && <p className="mc-hint">{data.isConnected ? "Nothing in the last three days." : "NOAA’s bulletins could not be read. They come back by themselves in a few minutes."}</p>}
    {(open ? all : recent).length > 0 && <ul className="mc-bulletins">{(open ? all : recent).map(group => <li key={group.title} data-tone={group.tone}><details>
      <summary><b>{group.title}</b><span>{group.text}</span></summary>
      {group.relevance && <p>{group.relevance}</p>}
      <ul>{group.items.map(item => <li key={item.dedupeKey}><details><summary><b>{bulletinName(item, now)}</b><span>{bulletinTiming(item.timing, now) ?? (item.issuedMs !== null && `Issued ${span(now - item.issuedMs)} ago`)}</span></summary>
        <pre>{item.raw.trim() || "It came without text."}</pre></details></li>)}</ul></details></li>)}</ul>}
    {older > 0 && <button type="button" className="df-link" onClick={() => setOpen(!open)}>{open ? "Show only the last three days" : `Show ${older} older`}</button>}
  </section>;
}
