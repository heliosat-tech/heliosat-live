import { memo } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, CircleDashed, RotateCw, TrendingDown } from "lucide-react";
import type { EventKind } from "@/lib/orbit-history";
import type { PlacedEvent } from "@/lib/orbit-record";
import { eventWords } from "@/lib/satellite-words";

const ICONS: Record<EventKind, typeof ArrowUp> = { raise: ArrowUp, raising: ArrowUp, lower: ArrowDown, descent: ArrowDown, pair: ArrowUpDown, plane: RotateCw, decay: TrendingDown, gap: CircleDashed, outlier: CircleDashed };
type Item = Omit<PlacedEvent, "from" | "to">;
function Words({ event }: { event: Item }) {
  const { title, when } = eventWords(event), Icon = ICONS[event.kind];
  return <><Icon size={16} aria-hidden="true"/><b>{title}</b><span>{when}</span></>;
}
/** Manoeuvres in plain words, the latest first. */
export function EventList({ events }: { events: readonly Item[] }) {
  return <ul className="mc-events">{events.map((event, k) => <li key={`${event.kind} ${event.start} ${k}`}><Words event={event}/></li>)}</ul>;
}
/** The same list next to a chart, where choosing one shows it on its date. */
export const EventPicker = memo(function EventPicker({ events, picked, onPick, onNear, onCloser }: { events: readonly PlacedEvent[]; picked: PlacedEvent | null; onPick: (event: PlacedEvent | null) => void; onNear: (event: PlacedEvent | null) => void; /** Null when it is already as close as it gets. */ onCloser: ((event: PlacedEvent) => void) | null }) {
  return <ul className="mc-events is-picker">{events.map((event, k) => {
    const on = event === picked;
    return <li key={`${event.kind} ${event.from} ${k}`} className={on ? "is-on" : undefined}>
      <button type="button" aria-pressed={on} onClick={() => onPick(on ? null : event)} onPointerEnter={() => onNear(event)} onPointerLeave={() => onNear(null)}><Words event={event}/></button>
      {on && onCloser && <button type="button" className="df-link" onClick={() => onCloser(event)}>Look closer</button>}</li>;
  })}</ul>;
});
