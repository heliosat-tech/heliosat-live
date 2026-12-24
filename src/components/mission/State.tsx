import { ArrowDownRight, ArrowUpRight, CircleAlert, CircleDashed, Minus, MoveRight } from "lucide-react";
import { stateOf } from "@/lib/satellite-words";

const ICONS = { holding: MoveRight, climbing: ArrowUpRight, falling: ArrowDownRight, reentering: CircleAlert, gone: Minus, high: Minus, unknown: CircleDashed };
/** What a satellite is doing, with a mark that does not depend on the colour alone. */
export function State({ summary }: { summary: Parameters<typeof stateOf>[0] }) {
  const Icon = ICONS[summary.state], { label, tone } = stateOf(summary);
  return <span className="mc-state" data-tone={tone}><Icon size={15} aria-hidden="true"/>{label}</span>;
}
