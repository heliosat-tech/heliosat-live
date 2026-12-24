"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { searchCatalogue, type CatalogueRow } from "@/lib/drag-plan";
import { exact } from "@/lib/drag-words";
import type { FleetItem } from "@/lib/fleet";
import { loadNames } from "@/lib/mission-data";

/** Finds a satellite by its name or by its NORAD number. The list is only downloaded when somebody starts to search. */
export function SatelliteSearch({ label, placeholder = "Name or NORAD number", onPick, note, focus = false }: {
  label: string; placeholder?: string; onPick: (item: FleetItem) => void; /** What to say next to a satellite, such as that it is already on the list. */ note?: (id: number) => string | null; focus?: boolean;
}) {
  const [query, setQuery] = useState(""), [open, setOpen] = useState(false), [rows, setRows] = useState<CatalogueRow[] | null>(null), [active, setActive] = useState(0), [failed, setFailed] = useState(false);
  const box = useRef<HTMLInputElement>(null), id = useId(), text = useDeferredValue(query), wanted = query !== "";
  useEffect(() => { if (focus) box.current?.focus(); }, [focus]);
  useEffect(() => {
    if (!wanted || rows) return;
    let gone = false;
    // Without the list, satellites can still be found by their number.
    loadNames().then(list => { if (!gone) setRows(list); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [wanted, rows]);
  const matches = useMemo(() => {
    const found = searchCatalogue(rows ?? [], text).map(([number, name, alias, massKg, , , , year]) => ({ id: number, name, about: [alias, `NORAD ${number}`, massKg && exact(massKg, "kg"), year || null].filter(Boolean).join(" · ") }));
    const number = Number(/^\s*(?:norad\s*)?([1-9]\d{0,8})\s*$/i.exec(text)?.[1]);
    return number && !found.some(match => match.id === number) ? [...found, { id: number, name: `NORAD ${number}`, about: "Look it up by its number" }] : found;
  }, [rows, text]);
  const chosen = Math.min(active, matches.length - 1);
  const pick = (match: FleetItem) => { setQuery(""); setActive(0); onPick({ id: match.id, name: match.name }); };
  return <form role="search" className="mc-search" onFocus={() => setOpen(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onSubmit={event => { event.preventDefault(); if (matches[chosen]) pick(matches[chosen]); }}>
    <label htmlFor={`${id}-box`}>{label}</label>
    <span className="df-input"><Search size={15} aria-hidden="true"/>
      <input id={`${id}-box`} ref={box} value={query} placeholder={placeholder} autoComplete="off" spellCheck={false} role="combobox" aria-expanded={open && query.trim() !== ""} aria-controls={`${id}-list`} aria-activedescendant={matches[chosen] ? `${id}-${chosen}` : undefined}
        onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }} onKeyDown={event => {
          if (event.key === "Escape") { setQuery(""); return; }
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp" || !matches.length) return;
          event.preventDefault(); setActive((chosen + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
        }}/>
      {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); box.current?.focus(); }}><X size={15}/></button>}</span>
    {/* Pressing on the list must not take the focus away from the box, because that would close it before the click. */}
    {open && query.trim() && <div className="mc-matches" id={`${id}-list`} role="listbox" aria-label="Satellites found" onMouseDown={event => event.preventDefault()}>{matches.length ? matches.map((match, k) => {
        const extra = note?.(match.id);
        return <button type="button" key={match.id} id={`${id}-${k}`} role="option" aria-selected={k === chosen} onMouseMove={() => setActive(k)} onClick={() => pick(match)}><strong>{match.name}</strong><small>{extra ? `${extra} · ` : ""}{match.about}</small></button>;
      }) : <p>{rows ? "No satellite in low orbit has that name. Any other can be found by its NORAD number." : failed ? "The list of names could not be loaded. Search by NORAD number instead." : "Loading the list of satellites…"}</p>}</div>}
  </form>;
}
