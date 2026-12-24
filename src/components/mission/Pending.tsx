import { LoaderCircle, Undo2 } from "lucide-react";
import type { SatelliteSummary } from "@/lib/satellite-summary";
import { retrySummary, type Entry } from "@/lib/use-satellites";

/** What stands in for a satellite until we know what it is doing. `missing` means that the public catalogue has no orbit for it. */
export function Pending({ id, entry, missing }: { id: number; entry: Entry<SatelliteSummary> | undefined; missing: boolean }) {
  if (!entry?.failed) return <p className="mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Reading its past orbits. The first time it can take up to a minute.</p>;
  return <div className="mc-trouble" role="alert">
    <p>{missing ? `The public catalogue has no orbit for NORAD ${id}. Check the number, because satellites that came down long ago and some military ones are not in it.` : "We could not read its past orbits, so we cannot tell what it is doing. This usually passes in a few minutes, and its drag forecast works in the meantime."}</p>
    <button type="button" className="mc-button" disabled={entry.busy} onClick={() => retrySummary(id)}>{entry.busy ? <LoaderCircle size={14} className="spinning"/> : <Undo2 size={14}/>}Try again</button>
  </div>;
}
