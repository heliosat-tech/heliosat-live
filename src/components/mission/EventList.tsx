import { ArrowDown, ArrowUp, ArrowUpDown, CircleDashed, RotateCw, TrendingDown } from "lucide-react";
import type { EventKind } from "@/lib/orbit-history";
import { eventWords } from "@/lib/satellite-words";
import type { RecordEvent } from "./charts";

const ICONS: Record<EventKind, typeof ArrowUp> = { raise: ArrowUp, raising: ArrowUp, lower: ArrowDown, descent: ArrowDown, pair: ArrowUpDown, plane: RotateCw, decay: TrendingDown, gap: CircleDashed, outlier: CircleDashed };
/** Manoeuvres in plain words, the latest first. */
export function EventList({ events }: { events: readonly RecordEvent[] }) {
  return <ul className="mc-events">{events.map((event, k) => {
    const { title, when } = eventWords(event), Icon = ICONS[event.kind];
    return <li key={`${event.kind} ${event.start} ${k}`}><Icon size={16} aria-hidden="true"/><b>{title}</b><span>{when}</span></li>;
  })}</ul>;
}
