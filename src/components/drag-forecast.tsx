"use client";

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Search, TriangleAlert, X } from "lucide-react";
import DragResults, { type Context } from "@/components/drag-forecast-results";
import { getHistory, getJson, getSolar, loadModel, outOfRange } from "@/lib/mission-data";
import { useSatelliteConfig } from "@/contexts/SatelliteConfigContext";
import { catalogNumber } from "@/lib/orbit-history";
import { createSun, dayOf, fitSatellite, isoOf, isSunSynchronous, type SatelliteFit } from "@/lib/drag-forecast";
import {
  designOrbit, evaluate, LIMITS, planFromQuery, planToQuery, PRESETS, resolveCraft, resultToCsv, searchCatalogue, startingPlan, unknownCraft,
  type Catalogue, type CraftInput, type Design, type Plan,
} from "@/lib/drag-plan";
import { duration, exact, fullDay, height, tidy } from "@/lib/drag-words";
import type { HistoryPayload } from "@/lib/orbit-history";
import { MAX_SELECTED_SATELLITES, parseSatelliteSelection, SATELLITE_SELECTION_KEY, type SatelliteSelection } from "@/lib/satellite-selection";
import type { SolarOutlook } from "@/lib/solar-outlook";

const STORAGE_KEY = "heliosat.drag-forecast.v1";
const EXAMPLES = [{ id: 41335, name: "Sentinel-3A" }, { id: 43215, name: "Paz" }, { id: 62700, name: "ICEYE-X41" }, { id: 20580, name: "Hubble Space Telescope" }];
const NODE_TIMES = [[6, "06:00, dawn–dusk"], [9.5, "09:30"], [10.5, "10:30"], [12, "12:00"], [13.5, "13:30"], [15, "15:00"], [18, "18:00, dusk–dawn"], [22, "22:00"]] as const;
const clock = (hours: number) => { const minutes = Math.round(hours * 60) % 1440; return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`; };

type Files = Awaited<ReturnType<typeof loadModel>>;
type Orbit = { history: HistoryPayload } | { error: string };

const getOrbit = (id: number) => getHistory(id).then<Orbit, Orbit>(
  history => ({ history }), () => ({ error: "The public archive did not answer, or it does not know this number." }));
// Private browsing can refuse storage; then nothing is remembered.
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Not remembered. */ } };

export default function DragForecast() {
  const { trackedTles } = useSatelliteConfig();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [files, setFiles] = useState<Files | null>(null);
  const [live, setLive] = useState<SolarOutlook | null>(null);
  const [failed, setFailed] = useState(false);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [orbits, setOrbits] = useState<Record<number, Orbit>>({});
  const [fleet, setFleet] = useState<SatelliteSelection>({ items: [], focusedId: null });
  const alive = useRef(true), asked = useRef(new Set<number>());

  useEffect(() => {
    let cancelled = false;
    alive.current = true;
    const outlook = getSolar();
    void (async () => {
      const query = window.location.search;
      const today = new Date().toISOString().slice(0, 10);
      const model = await loadModel();
      // NOAA gets a moment to answer, so that the numbers do not change right after they appear.
      const early = await Promise.race([outlook, new Promise<null>(resolve => setTimeout(resolve, 4000, null))]);
      if (cancelled) return;
      setFiles(model); setLive(early);
      const shared = planFromQuery(query, today);
      const saved = planFromQuery(stored(STORAGE_KEY) ?? "", today);
      // A fleet shortcut carries just an ID. A shared URL also supplies the plan.
      const shortcut = [...new URLSearchParams(query).keys()].every(key => key === "view" || key === "sat");
      const resume = shortcut && shared?.satellite && shared.satellite.id === saved?.satellite?.id;
      setPlan(resume ? saved : shared ?? saved ?? startingPlan(today));
      setFleet(parseSatelliteSelection(stored(SATELLITE_SELECTION_KEY)) ?? { items: [], focusedId: null });
      const late = early ?? await outlook;
      if (!cancelled && late) setLive(late);
    })().catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; alive.current = false; };
  }, []);
  useEffect(() => { if (plan) store(STORAGE_KEY, planToQuery(plan)); }, [plan]);

  const flying = plan?.mode === "orbit", id = flying ? plan.satellite?.id ?? null : null;
  const load = useCallback(async (target: number) => {
    if (asked.current.has(target)) return;
    asked.current.add(target);
    const orbit = await getOrbit(target);
    if ("error" in orbit) asked.current.delete(target);
    if (alive.current) setOrbits(current => ({ ...current, [target]: orbit }));
  }, []);
  useEffect(() => { if (id !== null && !(id in orbits)) void load(id); }, [id, orbits, load]);
  useEffect(() => {
    // Without the list, satellites can still be found by their number.
    if (flying && !catalogue) void getJson<Catalogue>("/research/drag/satellites.json").then(value => { if (alive.current) setCatalogue(value); }).catch(() => {});
  }, [flying, catalogue]);

  const sun = useMemo(() => files && createSun(files.solar, live, files.now), [files, live]);
  const orbit = id === null ? undefined : orbits[id], history = orbit && "history" in orbit ? orbit.history : null;
  const fit = useMemo(() => files && sun && history ? fitSatellite(files.table, sun, history) : null, [files, sun, history]);
  const row = useMemo(() => id === null ? null : catalogue?.rows.find(item => item[0] === id) ?? null, [catalogue, id]);
  const input = plan ? flying ? plan.flying : plan.craft : unknownCraft;
  const craft = useMemo(() => resolveCraft(input, flying ? row : null, fit), [input, flying, row, fit]);
  const name = !flying ? "This satellite" : row?.[1]
    ?? trackedTles.find(t => catalogNumber(t.line1.slice(2, 7)) === id)?.name
    ?? (history && publicName(history.name)) ?? plan.satellite?.name ?? "";
  const bySize = craft.massKg && craft.areaM2 ? craft.cd * craft.areaM2 / craft.massKg : null;

  const question = useMemo(() => {
    if (!plan || !sun) return null;
    const common = { craft, name, guessed: input.areaM2 === null };
    if (!flying) return bySize ? { ...common, orbit: designOrbit(plan.design), coefficient: bySize, start: Math.max(sun.today, dayOf(plan.design.start)), flying: false, fit: null, measured: false } : null;
    const measured = plan.measured && fit?.coefficient != null, coefficient = measured ? fit!.coefficient! : bySize;
    return fit && coefficient && !outOfRange(fit, sun.today) ? { ...common, orbit: fit.orbit, coefficient, start: sun.today, flying: true, fit, measured } : null;
  }, [plan, flying, sun, craft, name, input, bySize, fit]);
  const invalidFuel = craft.thrust && craft.fuelKg !== null && craft.massKg !== null && craft.fuelKg >= craft.massKg;
  const current = useDeferredValue(invalidFuel ? null : question);
  const context = useMemo<Context | null>(() => current && files && sun ? { ...current, solar: files.solar, sun, live,
    result: evaluate(files.table, sun, files.solar, current.orbit, current.coefficient, current.craft, current.start, current.flying, current.measured ? current.fit!.spread : null) } : null, [current, files, sun, live]);

  if (failed) return <div className="empty-panel" role="alert"><TriangleAlert/><h2>The drag model could not be loaded</h2><p>Reload the page to try again.</p></div>;
  if (!plan || !sun) return <div className="empty-panel" role="status"><LoaderCircle className="spinning"/><p>Loading the atmosphere model and the solar forecast…</p></div>;

  const setInput = (change: Partial<CraftInput>) => setPlan(flying ? { ...plan, flying: { ...plan.flying, ...change } } : { ...plan, craft: { ...plan.craft, ...change } });
  const saveFleet = (items: SatelliteSelection["items"], focusedId: number | null) => { const next = { items, focusedId }; setFleet(next); store(SATELLITE_SELECTION_KEY, JSON.stringify(next)); };
  const choose = (target: { id: number; name: string }) => {
    saveFleet([target, ...fleet.items.filter(item => item.id !== target.id)].slice(0, MAX_SELECTED_SATELLITES), target.id);
    setPlan({ ...plan, mode: "orbit", satellite: target, measured: true, flying: plan.satellite?.id === target.id ? plan.flying : unknownCraft });
  };
  const forget = (target: number) => { saveFleet(fleet.items.filter(item => item.id !== target), null); if (target === id) setPlan({ ...plan, satellite: null }); };
  const copyLink = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.search = planToQuery(plan);
    url.searchParams.set("view", "forecast");
    url.searchParams.set("plan", "1");
    try { await navigator.clipboard.writeText(url.href); return true; } catch { window.prompt("Copy this link", url.href); return false; }
  };
  const download = () => {
    const href = URL.createObjectURL(new Blob([resultToCsv(context!.result, name)], { type: "text/csv" })), link = document.createElement("a");
    link.href = href; link.download = `heliosat-drag-${id ?? "design"}-${isoOf(sun.today)}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const tracked = trackedTles.flatMap(tle => {
    const number = catalogNumber(tle.line1.slice(2, 7));
    return number ? [{ id: number, name: tle.name }] : [];
  });
  return <div className="df-view">
    <section className={`df-setup df-card ${flying ? "is-short" : ""}`} aria-label="Your satellite">
      <div className="df-switch" role="group" aria-label="Where is your satellite?">
        <button type="button" aria-pressed={!flying} onClick={() => setPlan({ ...plan, mode: "design" })}>In design</button>
        <button type="button" aria-pressed={flying} onClick={() => setPlan({ ...plan, mode: "orbit" })}>In orbit</button>
      </div>
      {flying && id && <strong>{name}<span className="df-field">NORAD {id}</span></strong>}
      {flying ? <>{tracked.length > 0 && <label className="df-field"><span>My satellites</span><span className="df-input">
        <select value={tracked.some(t => t.id === id) ? String(id) : ""} onChange={event => {
          const target = tracked.find(t => t.id === Number(event.target.value));
          if (target) choose(target);
        }}><option value="" disabled>Choose from fleet</option>{tracked.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      </span></label>}<SatellitePicker catalogue={catalogue} fleet={fleet.items} chosen={id} choose={choose} forget={forget}/>{fit && <Facts fit={fit}/>}</>
        : <DesignFields plan={plan} setPlan={setPlan} today={isoOf(sun.today)}/>}
      {(!flying || id !== null) && <CraftFields input={input} craft={craft} flying={flying} fit={fit} measured={plan.measured} setInput={setInput} setMeasured={measured => setPlan({ ...plan, measured })}/>}
      <a className="mc-jump" href="#forecast-results">View results ↓</a>
    </section>
    <div className="df-results" id="forecast-results" aria-busy={!invalidFuel && question !== current || undefined}>
      {history?.stale && <div className="notice">SatChecker is unavailable. Using the cached record from {history.retrieved_at.slice(0, 10)}.</div>}
      {invalidFuel ? <div role="alert" className="notice">Propellant must weigh less than the total spacecraft mass.</div>
        : context ? <DragResults key={`${plan.mode} ${id}`} context={context} onCopy={copyLink} onDownload={download}
          pickAltitude={context.flying ? null : altitudeKm => setPlan({ ...plan, design: { ...plan.design, altitudeKm } })}/>
        : <Waiting id={id} name={name} flying={flying} today={sun.today} orbit={orbit} fit={fit} hasSize={bySize !== null} retry={() => setOrbits(all => Object.fromEntries(Object.entries(all).filter(([key]) => Number(key) !== id)))}/>}
    </div>
  </div>;
}

/** The name in the public archive, unless it is a placeholder. */
const publicName = (name: string) => /^(object|tba|unknown|to be)\b/i.test(name) || !/[A-Z]/.test(name) || /^\d{4}-\d{3}/.test(name) ? null : name;

function NumberField({ label, unit, value, limits, placeholder, hint, optional, onChange }: {
  label: string; unit?: string; value: number | null; limits: readonly [number, number]; placeholder?: string; hint?: string; optional?: boolean; onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null), note = useId();
  const wrong = !!draft?.trim() && !(Number(draft) >= limits[0] && Number(draft) <= limits[1]);
  // An empty box only counts once the user leaves it; until then a new number is probably on its way.
  const leave = () => { if (optional && draft !== null && !draft.trim()) onChange(null); setDraft(null); };
  return <label className="df-field"><span>{label}</span>
    <span className="df-input"><input inputMode="decimal" autoComplete="off" value={draft ?? value ?? ""} placeholder={placeholder} aria-invalid={wrong || undefined} aria-describedby={wrong || hint ? note : undefined}
      onChange={event => {
        const next = event.target.value.replace(",", "."), typed = Number(next);
        setDraft(next);
        if (next.trim() && typed >= limits[0] && typed <= limits[1]) onChange(typed);
      }} onBlur={leave} onKeyDown={event => { if (event.key === "Enter") leave(); }}/>{unit && <em>{unit}</em>}</span>
    {wrong ? <small id={note} className="is-wrong">Between {limits[0].toLocaleString("en-GB")} and {limits[1].toLocaleString("en-GB")}</small> : hint && <small id={note}>{hint}</small>}
  </label>;
}

function SatellitePicker({ catalogue, fleet, chosen, choose, forget }: {
  catalogue: Catalogue | null; fleet: SatelliteSelection["items"]; chosen: number | null; choose: (target: { id: number; name: string }) => void; forget: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = searchCatalogue(catalogue?.rows ?? [], query).map(row => ({ id: row[0], name: row[1], note: [row[2], `NORAD ${row[0]}`, row[3] && exact(row[3], "kg"), row[7]].filter(Boolean).join(" · ") }));
  // Any catalogue number can be tried, even when the list does not have it.
  const number = Number(/^\s*(?:norad\s*)?([1-9]\d{0,8})\s*$/i.exec(query)?.[1]);
  if (number && !matches.some(match => match.id === number)) matches.push({ id: number, name: `NORAD ${number}`, note: "Look it up by its number" });
  const pick = (target: { id: number; name: string }) => { setQuery(""); choose({ id: target.id, name: target.name }); };
  const chips = [...fleet, ...EXAMPLES.filter(example => !fleet.some(item => item.id === example.id))].slice(0, Math.max(4, fleet.length));
  return <div className="df-picker">
    <form role="search" onSubmit={event => { event.preventDefault(); if (matches[0]) pick(matches[0]); }}>
      <label htmlFor="df-search">Find your satellite</label>
      <span className="df-input"><Search size={15}/><input id="df-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or NORAD number" autoComplete="off"/>
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={15}/></button>}</span>
      {query.trim() && <div className="df-matches">{matches.length ? matches.map(match => <button type="button" key={match.id} onClick={() => pick(match)}><strong>{match.name}</strong><small>{match.note}</small></button>)
        : <p>{catalogue ? "No satellite in low orbit has that name. Starlink satellites can be found by their NORAD number." : "Loading the list of satellites…"}</p>}</div>}
    </form>
    <div className="df-chips" role="group" aria-label="Your satellites and some examples">{chips.map(item => <span key={item.id} className={item.id === chosen ? "is-on" : ""}>
      <button type="button" aria-pressed={item.id === chosen} onClick={() => pick(item)}>{item.name}</button>
      {fleet.some(other => other.id === item.id) && <button type="button" aria-label={`Remove ${item.name}`} onClick={() => forget(item.id)}><X size={12}/></button>}</span>)}</div>
  </div>;
}

function Facts({ fit }: { fit: SatelliteFit }) {
  const { orbit, boosts, share } = fit, sunny = isSunSynchronous(orbit);
  const rows = [["Mean altitude", height(orbit.altitudeKm)], ["Inclination", `${orbit.inclinationDeg.toFixed(1)}°`], sunny && ["Ascending node at", clock(orbit.nodeTimeH!)], ["Latest public orbit", fullDay(fit.day)],
    ["Last boost seen", boosts ? fullDay(boosts.last) : "None in two years"], boosts && [`Boosts in ${duration(boosts.years)}`, `${boosts.count}, about ${exact(Number(boosts.metres.toPrecision(2)), "m")} each`],
    (boosts || share >= 0.5) && share >= 0.05 && ["Altitude loss made up", `${Math.round(share * 100)}%`]].filter((row): row is [string, string] => !!row);
  return <dl className="df-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function DesignFields({ plan, setPlan, today }: { plan: Plan; setPlan: (plan: Plan) => void; today: string }) {
  const { design } = plan, preset = PRESETS.findIndex(item =>
    Object.entries(item.craft).every(([key, value]) => plan.craft[key as keyof CraftInput] === value)
    && Object.entries(item.design).every(([key, value]) => design[key as keyof Design] === value)), last = "2040-12-31";
  const set = (change: Partial<Design>) => setPlan({ ...plan, design: { ...design, ...change } });
  const times = NODE_TIMES.some(([hours]) => hours === design.nodeTimeH) ? NODE_TIMES : [...NODE_TIMES, [design.nodeTimeH, clock(design.nodeTimeH)] as const];
  return <>
    <label className="df-field"><span>Start from an example</span><span className="df-input"><select value={preset} onChange={event => { const next = PRESETS[Number(event.target.value)]; if (next) setPlan({ ...plan, craft: next.craft, design: { ...next.design, start: design.start } }); }}>
      {preset < 0 && <option value={-1}>Your own values</option>}{PRESETS.map((item, k) => <option key={item.label} value={k}>{item.label}</option>)}</select></span></label>
    <fieldset><legend>Orbit</legend><div className="df-fields">
      <div className="is-wide"><NumberField label="Altitude" unit="km" value={design.altitudeKm} limits={LIMITS.altitudeKm} onChange={value => value !== null && set({ altitudeKm: value })}/>
        <input className="df-range" type="range" aria-label="Altitude in kilometres" min={LIMITS.altitudeKm[0]} max={LIMITS.altitudeKm[1]} step={5} value={design.altitudeKm} onChange={event => set({ altitudeKm: Number(event.target.value) })}/></div>
      <label className="df-field is-wide"><span>Type of orbit</span><span className="df-input"><select value={design.sunSynchronous ? "sun" : "fixed"} onChange={event => set({ sunSynchronous: event.target.value === "sun" })}><option value="sun">Sun-synchronous</option><option value="fixed">Fixed inclination</option></select></span></label>
      {design.sunSynchronous ? <label className="df-field"><span>Ascending node at</span><span className="df-input"><select value={design.nodeTimeH} onChange={event => set({ nodeTimeH: Number(event.target.value) })}>{times.map(([hours, label]) => <option key={hours} value={hours}>{label}</option>)}</select></span></label>
        : <NumberField label="Inclination" unit="°" value={design.inclinationDeg} limits={LIMITS.inclinationDeg} onChange={value => value !== null && set({ inclinationDeg: value })}/>}
      <label className="df-field"><span>Launch</span><span className="df-input"><input type="date" value={design.start < today ? today : design.start} min={today} max={last} onChange={event => { const day = event.target.value; if (day >= today && day <= last) set({ start: day }); }}/></span></label>
    </div></fieldset>
  </>;
}

function CraftFields({ input, craft, flying, fit, measured, setInput, setMeasured }: {
  input: CraftInput; craft: Context["craft"]; flying: boolean; fit: SatelliteFit | null; measured: boolean; setInput: (change: Partial<CraftInput>) => void; setMeasured: (measured: boolean) => void;
}) {
  const known = flying && fit?.coefficient != null, sized = !known || !measured;
  const numeric = (field: "massKg" | "areaM2" | "bandM" | "fuelKg") => (value: number | null) => setInput({ [field]: value });
  const fixed = (field: "cd" | "ispS" | "years") => (value: number | null) => { if (value !== null) setInput({ [field]: value }); };
  return <>
    <fieldset><legend>Spacecraft</legend>
      {known && <><div className="df-switch is-small" role="group" aria-label="Where its drag comes from">
        <button type="button" aria-pressed={measured} onClick={() => setMeasured(true)}>Measured drag</button><button type="button" aria-pressed={!measured} onClick={() => setMeasured(false)}>Mass and area</button></div>
        {measured && <p className="df-hint">Its ballistic coefficient is {tidy(fit.coefficient!, 3)} m²/kg, measured from its public orbit.</p>}</>}
      <div className="df-fields">
        <NumberField label="Mass" unit="kg" value={craft.massKg} limits={LIMITS.massKg} optional onChange={numeric("massKg")} hint={flying && input.massKg === null && craft.massKg ? "Launch mass" : undefined}/>
        {sized && <NumberField label="Frontal area" unit="m²" value={craft.areaM2} limits={LIMITS.areaM2} optional onChange={numeric("areaM2")} hint={flying && input.areaM2 === null && craft.areaM2 ? "Rough guess" : "Facing the flight"}/>}
        {sized && <NumberField label="Drag coefficient" value={craft.cd} limits={LIMITS.cd} onChange={fixed("cd")} hint="Usually about 2.2"/>}
      </div>
    </fieldset>
    <fieldset><legend>Mission</legend>
      <label className="df-check"><input type="checkbox" checked={craft.thrust} onChange={event => setInput({ thrust: event.target.checked })}/>It holds its altitude with boosts</label>
      <div className="df-fields">
        <NumberField label={flying ? "Years to go" : "Mission length"} unit="years" value={craft.years} limits={LIMITS.years} onChange={fixed("years")}/>
        {craft.thrust && <><NumberField label="Boost after losing" unit="m" value={craft.bandM} limits={LIMITS.bandM} onChange={numeric("bandM")}/>
          <NumberField label="Propellant on board" unit="kg" value={craft.fuelKg} limits={LIMITS.fuelKg} optional placeholder="Optional" onChange={numeric("fuelKg")}/>
          <NumberField label="Specific impulse" unit="s" value={craft.ispS} limits={LIMITS.ispS} onChange={fixed("ispS")}/>
          <p className="df-hint is-wide">Typical impulses are 70 s for cold gas, 220 s for hydrazine and 1,500 s for electric thrusters.</p></>}
      </div>
    </fieldset>
  </>;
}

/** What stands in for the results while there are none. */
function Waiting({ id, name, flying, today, orbit, fit, hasSize, retry }: { id: number | null; name: string; flying: boolean; today: number; orbit: Orbit | undefined; fit: SatelliteFit | null; hasSize: boolean; retry: () => void }) {
  const say = (title: string, text: string, icon = <CircleAlert/>) => <div className="df-card df-empty">{icon}<h3>{title}</h3><p>{text}</p></div>;
  if (!flying) return say("Tell us its mass and frontal area", "Drag depends on how much area each kilogram has to push through the air.");
  if (id === null) return say("Find your satellite to see its forecast", "We read its public orbit, measure how much drag it really feels and work out what comes next.", <Search/>);
  if (orbit && "error" in orbit) return <div className="df-card df-empty" role="alert"><TriangleAlert/><h3>We could not read the orbit of {name}</h3><p>{orbit.error}</p><button type="button" className="action-button" onClick={retry}>Try again</button></div>;
  if (fit) {
    const outside = outOfRange(fit, today), last = `Its last public orbit is from ${fullDay(fit.day)}, at a mean altitude of ${height(fit.orbit.altitudeKm)}`;
    if (outside === "old") return say("The public orbit is out of date", `${last}. A newer record is needed to estimate drag.`);
    if (outside === "low") return say(`${name} is about to re-enter`, `${last}. At that height it has days left.`);
    if (outside) return say(`${name} is outside the range of this tool`, "It covers near-circular orbits with a mean altitude between 200 and 1,500 km. Higher up, drag hardly matters.");
    if (!hasSize) return say(`We need the mass and frontal area of ${name}`, "Its drag cannot be measured from the public orbit, and the public catalogue does not have its size.");
  }
  return <div className="df-card df-empty" role="status"><LoaderCircle className="spinning"/><h3>Reading the public orbit of {name}</h3><p>We download every orbit published since its launch to measure its drag. The first time it can take up to a minute.</p></div>;
}
