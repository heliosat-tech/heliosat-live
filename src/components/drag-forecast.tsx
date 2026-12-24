"use client";

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Search, TriangleAlert } from "lucide-react";
import DragResults, { History, type Context } from "@/components/drag-forecast-results";
import { FollowButton } from "@/components/mission/FollowButton";
import { MissionLink } from "@/components/mission/MissionLink";
import { SatelliteSearch } from "@/components/mission/SatelliteSearch";
import { useFleet } from "@/contexts/FleetContext";
import { historyOf, withCurrent } from "@/lib/current-orbit";
import { createSun, dayOf, fitSatellite, isoOf, isSunSynchronous, pastOf, type SatelliteFit } from "@/lib/drag-forecast";
import { altitudeFromRevolutions } from "@/lib/drag-model";
import {
  aimAt, areaFor, designOrbit, evaluate, LIMITS, planFromQuery, planToQuery, PRESETS, resolveCraft, resultToCsv, startingPlan, unknownCraft,
  type CatalogueRow, type CraftInput, type Design, type Plan,
} from "@/lib/drag-plan";
import { estimateDrag, kinAt, kindOf, type DragEstimate } from "@/lib/drag-source";
import { duration, exact, fullDay, height, sourceOf, tidy } from "@/lib/drag-words";
import { EXAMPLES, type Fleet, type FleetItem } from "@/lib/fleet";
import { getHistory, getSolar, loadModel, loadNames, type DragFiles } from "@/lib/mission-data";
import type { HistoryPayload } from "@/lib/orbit-history";
import { outOfRange, publicName } from "@/lib/satellite-summary";
import { elongated } from "@/lib/satellite-words";
import type { SolarOutlook } from "@/lib/solar-outlook";
import { useOrbits } from "@/lib/use-satellites";

const STORAGE_KEY = "heliosat.drag-forecast.v1";
/** The mission in design is kept apart, so that looking at a satellite in orbit does not lose it. */
const DESIGN_KEY = "heliosat.drag-forecast.design.v1";
/** After this long without its past orbits, a first forecast starts from the present one. */
const PATIENCE_MS = 4000;
const NODE_TIMES = [[6, "06:00, dawn–dusk"], [9.5, "09:30"], [10.5, "10:30"], [12, "12:00"], [13.5, "13:30"], [15, "15:00"], [18, "18:00, dusk–dawn"], [22, "22:00"]] as const;
const clock = (hours: number) => { const minutes = Math.round(hours * 60) % 1440; return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`; };

type Archive = { history: HistoryPayload } | { failed: true };
// Private browsing can refuse storage; then nothing is remembered.
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Not remembered. */ } };
/** The address follows the satellite, so that a reload or another view shows the same one. */
const show = (satellite: number | null) => window.history.replaceState(null, "", satellite === null ? "?view=forecast" : `?view=forecast&sat=${satellite}`);

/** What to show first: the plan of a shared link, the satellite in the address, or what was here the last time. */
function firstPlan(query: string, today: string, fleet: Pick<Fleet, "items" | "selected">): Plan {
  const asked = planFromQuery(query, today), last = planFromQuery(stored(STORAGE_KEY) ?? "", today);
  // A link from another view carries just the satellite. A shared one also carries the plan.
  if (asked && [...new URLSearchParams(query).keys()].some(key => key !== "view" && key !== "sat")) return asked;
  const design = planFromQuery(stored(DESIGN_KEY) ?? "", today), base = last ?? startingPlan(today), plan = design?.mode === "design" ? { ...base, craft: design.craft, design: design.design } : base;
  if (!asked && last?.mode === "design") return plan;
  return aimAt(plan, asked?.satellite ?? fleet.items.find(item => item.id === fleet.selected) ?? last?.satellite ?? EXAMPLES[0]);
}

export default function DragForecast() {
  const fleet = useFleet();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [files, setFiles] = useState<DragFiles | null>(null);
  const [live, setLive] = useState<SolarOutlook | null>(null);
  const [failed, setFailed] = useState(false);
  const [names, setNames] = useState<CatalogueRow[] | null>(null);
  const [archives, setArchives] = useState<Record<number, Archive>>({});
  const [waited, setWaited] = useState<number | null>(null);
  const alive = useRef(true), asked = useRef(new Set<number>()), mine = useRef<Pick<Fleet, "items" | "selected">>(fleet);
  useEffect(() => { mine.current = fleet; }, [fleet]);

  useEffect(() => {
    let cancelled = false;
    alive.current = true;
    const outlook = getSolar();
    void (async () => {
      const query = window.location.search, today = new Date().toISOString().slice(0, 10), model = await loadModel();
      // NOAA gets a moment to answer, so that the numbers do not change right after they appear.
      const early = await Promise.race([outlook, new Promise<null>(resolve => setTimeout(resolve, 4000, null))]);
      if (cancelled) return;
      setFiles(model); setLive(early);
      const first = firstPlan(query, today, mine.current);
      setPlan(first);
      if (first.mode === "orbit" && !new URLSearchParams(query).has("sat")) show(first.satellite!.id);
      const late = early ?? await outlook;
      if (!cancelled && late) setLive(late);
    })().catch(() => { if (!cancelled) setFailed(true); });
    // Names are a nicety: without them, satellites go by the one of the public archive.
    loadNames().then(rows => { if (!cancelled) setNames(rows); }, () => {});
    return () => { cancelled = true; alive.current = false; };
  }, []);
  useEffect(() => { if (plan) { store(STORAGE_KEY, planToQuery(plan)); store(DESIGN_KEY, planToQuery({ ...plan, mode: "design" })); } }, [plan]);

  const flying = plan?.mode === "orbit", id = flying ? plan.satellite?.id ?? null : null;
  const orbits = useOrbits(useMemo(() => id === null ? [] : [id], [id])), present = id === null ? undefined : orbits.get(id), tle = present?.value ?? null;
  const load = useCallback(async (target: number) => {
    if (asked.current.has(target)) return;
    asked.current.add(target);
    const archive = await getHistory(target).then<Archive, Archive>(history => ({ history }), () => ({ failed: true }));
    if ("failed" in archive) asked.current.delete(target);
    if (alive.current) setArchives(current => ({ ...current, [target]: archive }));
  }, []);
  useEffect(() => { if (id !== null && !(id in archives)) void load(id); }, [id, archives, load]);
  useEffect(() => {
    if (id === null) return;
    const timer = setTimeout(() => setWaited(id), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [id]);

  const sun = useMemo(() => files && createSun(files.solar, live, files.now), [files, live]);
  const archive = id === null ? undefined : archives[id], record: Context["record"] = !archive ? "reading" : "history" in archive ? "complete" : "missing";
  // The archive of past orbits can be days behind, or not answer at all. The present orbit completes it or stands in for it.
  const hurry = record === "missing" || waited === id;
  const history = useMemo(() => archive && "history" in archive ? withCurrent(archive.history, tle) : id !== null && tle && hurry ? historyOf(id, tle) : null, [archive, tle, id, hurry]);
  const row = useMemo(() => id === null ? null : names?.find(item => item[0] === id) ?? null, [names, id]);
  const name = !flying ? "This satellite" : row?.[1] ?? fleet.items.find(item => item.id === id)?.name ?? tle?.name ?? (history && publicName(history.name)) ?? plan.satellite?.name ?? "";
  const kind = useMemo(() => files && id !== null ? kindOf(files.usual, id, name) : null, [files, id, name]);
  const fit = useMemo(() => files && sun && history ? fitSatellite(files.table, sun, history, [], history.events, kind && kinAt(kind, altitudeFromRevolutions(history.sets.n.at(-1)!))) : null, [files, sun, history, kind]);
  const complete = record === "complete", past = useMemo(() => complete && sun && history && fit ? pastOf(sun, history, fit.months) : null, [complete, sun, history, fit]);
  const input = plan ? flying ? plan.flying : plan.craft : unknownCraft;
  const known = useMemo(() => kind ?? (row ? { massKg: row[3] } : null), [kind, row]);
  const craft = useMemo(() => resolveCraft(input, flying ? known : null, complete ? fit : null), [input, flying, known, complete, fit]);
  const bySize = craft.massKg && craft.areaM2 ? craft.cd * craft.areaM2 / craft.massKg : null;
  /** What we know about its drag without asking the user. */
  const own = useMemo(() => files && fit ? estimateDrag(files.usual, kind, fit.orbit.altitudeKm, complete ? fit : null) : null, [files, kind, fit, complete]);

  const question = useMemo(() => {
    if (!plan || !sun || !files) return null;
    const common = { craft, name, id, kind, usual: files.usual };
    if (!flying) return bySize ? { ...common, orbit: designOrbit(plan.design), estimate: { source: "size", coefficient: bySize, spread: null, doubt: 1 } satisfies DragEstimate, start: Math.max(sun.today, dayOf(plan.design.start)), flying: false, fit: null, past: null, record: "complete" as const } : null;
    if (!fit || !own || outOfRange(fit, sun.today)) return null;
    const estimate = plan.measured || !bySize ? own : estimateDrag(files.usual, kind, fit.orbit.altitudeKm, null, bySize), orbit = { ...fit.orbit, turning: estimate.turning };
    return { ...common, orbit, estimate, start: sun.today, flying: true, fit, past, record };
  }, [plan, flying, sun, files, craft, name, id, kind, bySize, fit, own, past, record]);
  const current = useDeferredValue(question);
  const context = useMemo<Context | null>(() => current && files && sun ? { ...current, solar: files.solar, sun, live, check: files.table.quiet?.check ?? null,
    result: evaluate(files.table, sun, files.solar, current.orbit, current.estimate, current.craft, current.start, current.flying) } : null, [current, files, sun, live]);

  if (failed) return <div className="empty-panel" role="alert"><TriangleAlert/><h2>The drag model could not be loaded</h2><p>Reload the page to try again.</p></div>;
  if (!plan || !sun || !files) return <div className="empty-panel" role="status"><LoaderCircle className="spinning"/><p>Loading the atmosphere model and the solar forecast…</p></div>;

  const setInput = (change: Partial<CraftInput>) => setPlan(flying ? { ...plan, flying: { ...plan.flying, ...change } } : { ...plan, craft: { ...plan.craft, ...change } });
  const choose = (target: FleetItem) => { fleet.select(target.id); show(target.id); setPlan(aimAt(plan, target)); };
  const setMode = (mode: Plan["mode"]) => { show(mode === "orbit" ? plan.satellite?.id ?? null : null); setPlan({ ...plan, mode }); };
  const setMeasured = (measured: boolean) => setPlan({ ...plan, measured, flying: !measured && plan.flying.areaM2 === null && own && craft.massKg ? { ...plan.flying, areaM2: areaFor(own.coefficient, craft.massKg, craft.cd) } : plan.flying });
  const retry = () => setArchives(all => Object.fromEntries(Object.entries(all).filter(([key]) => Number(key) !== id)));
  const copyLink = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.search = planToQuery(plan);
    url.searchParams.set("view", "forecast");
    url.searchParams.set("plan", "1");
    try { await navigator.clipboard.writeText(url.href); return true; } catch { window.prompt("Copy this link", url.href); return false; }
  };
  const download = () => {
    const { result, estimate } = context!, source = sourceOf(estimate, complete ? fit : null, kind, files.usual).title;
    const href = URL.createObjectURL(new Blob([resultToCsv(result, name, source, past && fit ? { past, fit, sun } : null)], { type: "text/csv" })), link = document.createElement("a");
    link.href = href; link.download = `heliosat-drag-${id ?? "design"}-${isoOf(sun.today)}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  /** Without a forecast there is no use for the spacecraft. Up high, the Sun and the boosts say nothing about drag either. */
  const outside = fit && outOfRange(fit, sun.today), far = outside === "far";
  const tooMuchFuel = craft.thrust && craft.fuelKg !== null && craft.massKg !== null && craft.fuelKg >= craft.massKg;

  return <div className="df-view">
    <section className={`df-setup df-card ${flying ? "is-short" : ""}`} aria-label="Your satellite">
      <div className="df-switch" role="group" aria-label="Where is your satellite?">
        <button type="button" aria-pressed={flying} onClick={() => setMode("orbit")}>In orbit</button>
        <button type="button" aria-pressed={!flying} onClick={() => setMode("design")}>In design</button>
      </div>
      {flying ? <><SatellitePicker chosen={id === null ? null : { id, name }} choose={choose}/>{fit && <Facts fit={fit} complete={complete && !far}/>}</>
        : <DesignFields plan={plan} setPlan={setPlan} today={isoOf(sun.today)}/>}
      {(!flying || (fit && !outside)) && <CraftFields input={input} craft={craft} flying={flying} own={own} measured={plan.measured} setInput={setInput} setMeasured={setMeasured}/>}
      {context && <a className="mc-jump" href="#forecast-results">View results ↓</a>}
    </section>
    <div className="df-results" id="forecast-results" aria-busy={question !== current || undefined}>
      {tooMuchFuel && <div role="alert" className="notice"><CircleAlert size={18}/><span><strong>The propellant weighs as much as the whole satellite.</strong> It has to be less than its {exact(craft.massKg!, "kg")}, so the tank is left out for now.</span></div>}
      {context ? <DragResults key={context.id ?? "design"} context={context} onCopy={copyLink} onDownload={download} onRetry={retry}
          pickAltitude={context.flying ? null : altitudeKm => setPlan({ ...plan, design: { ...plan.design, altitudeKm } })}/>
        : <><Waiting id={id} name={name} flying={flying} today={sun.today} fit={fit} unknown={record === "missing" && present?.value === null} failed={record === "missing" && !present?.busy} retry={retry}/>
          {flying && !far && <History past={past} fit={fit} name={name} id={id} sun={sun}/>}</>}
    </div>
  </div>;
}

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

function SatellitePicker({ chosen, choose }: { chosen: FleetItem | null; choose: (target: FleetItem) => void }) {
  const { items } = useFleet();
  // Examples only fill the space until there is a fleet.
  const others = (items.length ? items : EXAMPLES).filter(item => item.id !== chosen?.id), chips = others.slice(0, 6);
  return <div className="df-picker">
    {chosen && <div className="df-chosen"><strong>{chosen.name}</strong><span>NORAD {chosen.id}</span><FollowButton item={chosen}/></div>}
    <SatelliteSearch label={chosen ? "Look at another satellite" : "Find your satellite"} onPick={choose}/>
    {chips.length > 0 && <div className="df-chips" role="group" aria-label={items.length ? "My satellites" : "Examples"}>{chips.map(item => <button type="button" key={item.id} onClick={() => choose(item)}>{item.name}</button>)}
      {others.length > chips.length && <MissionLink href="?view=satellites">{others.length - chips.length} more</MissionLink>}</div>}
  </div>;
}

function Facts({ fit, complete }: { fit: SatelliteFit; complete: boolean }) {
  const { orbit, boosts, climbed, share, coefficient } = fit, sunny = isSunSynchronous(orbit);
  const rows = [["Mean altitude", height(orbit.altitudeKm)], ["Inclination", `${orbit.inclinationDeg.toFixed(1)}°`], sunny && ["Ascending node at", clock(orbit.nodeTimeH!)], ["Latest public orbit", fullDay(fit.day)],
    ...(complete ? [["Last boost seen", climbed === null ? "None in two years" : fullDay(climbed)], boosts && [`Boosts in ${duration(boosts.years)}`, `${boosts.count}, about ${exact(Number(boosts.metres.toPrecision(2)), "m")} each`],
      coefficient !== null && (boosts || share >= 0.5) && share >= 0.05 && ["Loss won back by boosts", `${Math.round(share * 100)}%`]] : [])].filter((row): row is [string, string] => !!row);
  return <dl className="df-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function DesignFields({ plan, setPlan, today }: { plan: Plan; setPlan: (plan: Plan) => void; today: string }) {
  const { design } = plan, last = "2040-12-31", preset = PRESETS.findIndex(item =>
    Object.entries(item.craft).every(([key, value]) => plan.craft[key as keyof CraftInput] === value)
    && Object.entries(item.design).every(([key, value]) => design[key as keyof Design] === value));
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

const DRAG_FROM: Record<DragEstimate["source"], { button: string; hint: (value: string) => string }> = {
  measured: { button: "Measured drag", hint: value => `Its ballistic coefficient is ${value} m²/kg, measured from its public orbit.` },
  kin: { button: "Drag of its kind", hint: value => `We use a ballistic coefficient of ${value} m²/kg, the one of other satellites like it at this altitude.` },
  typical: { button: "Typical drag", hint: value => `We use a ballistic coefficient of ${value} m²/kg, typical of satellites in low orbit.` },
  size: { button: "", hint: () => "" },
};
function CraftFields({ input, craft, flying, own, measured, setInput, setMeasured }: {
  input: CraftInput; craft: Context["craft"]; flying: boolean; own: DragEstimate | null; measured: boolean; setInput: (change: Partial<CraftInput>) => void; setMeasured: (measured: boolean) => void;
}) {
  const sized = !flying || !measured, unfinished = flying && sized && !(craft.massKg && craft.areaM2);
  const numeric = (field: "massKg" | "areaM2" | "bandM" | "fuelKg") => (value: number | null) => setInput({ [field]: value });
  const fixed = (field: "cd" | "ispS" | "years") => (value: number | null) => { if (value !== null) setInput({ [field]: value }); };
  return <>
    <fieldset><legend>Spacecraft</legend>
      {flying && own && <><div className="df-switch is-small" role="group" aria-label="Where its drag comes from">
        <button type="button" aria-pressed={measured} onClick={() => setMeasured(true)}>{DRAG_FROM[own.source].button}</button><button type="button" aria-pressed={!measured} onClick={() => setMeasured(false)}>Mass and area</button></div>
        <p className="df-hint">{measured ? DRAG_FROM[own.source].hint(tidy(own.coefficient, 3)) : unfinished ? "Fill in both to use them. Until then the forecast stays as it was." : input.areaM2 === areaFor(own.coefficient, craft.massKg!, craft.cd) ? "We start with the area that gives the same drag. Change it if you know the real one." : "The forecast now uses these values."}</p></>}
      <div className="df-fields">
        <NumberField label="Mass" unit="kg" value={craft.massKg} limits={LIMITS.massKg} optional onChange={numeric("massKg")} hint={flying && input.massKg === null && craft.massKg ? "Launch mass" : undefined}/>
        {sized && <NumberField label="Frontal area" unit="m²" value={craft.areaM2} limits={LIMITS.areaM2} optional onChange={numeric("areaM2")} hint="Facing the flight"/>}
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
function Waiting({ id, name, flying, today, fit, unknown, failed, retry }: { id: number | null; name: string; flying: boolean; today: number; fit: SatelliteFit | null; unknown: boolean; failed: boolean; retry: () => void }) {
  const say = (title: string, text: string, icon = <CircleAlert/>) => <div className="df-card df-empty">{icon}<h3>{title}</h3><p>{text}</p></div>;
  if (!flying) return say("Tell us its mass and frontal area", "Drag depends on how much area each kilogram has to push through the air.");
  if (id === null) return say("Find your satellite to see its forecast", "We read its public orbit, measure how much drag it really feels and work out what comes next.", <Search/>);
  if (fit) {
    const outside = outOfRange(fit, today), last = `Its last public orbit is from ${fullDay(fit.day)}, at a mean altitude of ${height(fit.orbit.altitudeKm)}`;
    if (outside === "gone") return say(`${name} is no longer in orbit`, `${last}, so it has most likely re-entered since.`);
    if (outside === "low") return say(`${name} is about to re-enter`, `${last}. At that height it has days left.`);
    if (outside && elongated(fit)) return say(`${name} has a very elongated orbit`, `It goes from ${Math.round(fit.perigeeKm).toLocaleString("en-GB")} to ${height(fit.apogeeKm)}. This tool covers near-circular orbits with a mean altitude between 200 and 1,500 km, where drag is much the same along the whole lap.`);
    if (outside) return say(`${name} flies too high for this tool`, "It covers near-circular orbits with a mean altitude between 200 and 1,500 km. Higher up, drag hardly matters.");
  }
  if (unknown) return say(`There is no public orbit for NORAD ${id}`, "Check the number. Satellites that came down long ago and some military ones are not in the public catalogue.");
  if (failed) return <div className="df-card df-empty" role="alert"><TriangleAlert/><h3>We could not read the orbit of {name}</h3><p>The public catalogues did not answer. This usually passes in a few minutes.</p><button type="button" className="action-button" onClick={retry}>Try again</button></div>;
  return <div className="df-card df-empty" role="status"><LoaderCircle className="spinning"/><h3>Reading the public orbit of {name}</h3><p>We download every orbit published since its launch to measure its drag. The first time it can take up to a minute.</p></div>;
}
