"use client";

import { Check, Plus } from "lucide-react";
import { useFleet } from "@/contexts/FleetContext";
import type { FleetItem } from "@/lib/fleet";

/** Says that a satellite is on the list, or offers to add it. */
export function FollowButton({ item }: { item: FleetItem }) {
  const { items, ready, add } = useFleet();
  if (!ready) return null;
  return items.some(other => other.id === item.id) ? <span className="mc-following"><Check size={14}/>In My satellites</span> : <button type="button" className="mc-button" onClick={() => add(item)}><Plus size={15}/>Add to My satellites</button>;
}
