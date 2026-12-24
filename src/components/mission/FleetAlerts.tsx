"use client";

import { useState } from "react";
import { Bell, Plus, X } from "lucide-react";
import { useSatelliteWatch, type Comparator, type EnvVariable, type Threshold } from "@/contexts/SatelliteWatchContext";
import { COMPARATORS, crosses, ENV_VARIABLE_ORDER, ENV_VARS, formatEnvValue, type LiveEnv } from "@/services/watchAlertService";

/** What each reading tells, for whoever does not work with them every day. */
const MEANING: Record<EnvVariable, string> = {
  kp: "How disturbed the magnetic field of the Earth is, from 0 to 9. Storms begin at 5. We take the higher of NOAA’s latest index and our estimate for the next hour.", speed: "Fast solar wind makes storms stronger. It is usually around 400 km/s.",
  bz: "When it points south, below zero, the solar wind gets in. Below −10 nT a storm is likely.", density: "How many particles the solar wind carries. It is usually around 5 cm⁻³.",
  bt: "Strength of the magnetic field of the solar wind. It is usually around 5 nT.", dynamicPressure: "How hard the solar wind pushes on the magnetic field of the Earth. It is usually around 2 nPa.",
};

/** Alerts of a satellite on the live space weather. They are kept in groups, by the instrument that they protect. */
export function FleetAlerts({ id, live }: { id: number; live: LiveEnv }) {
  const { config, saveThreshold, removeThreshold } = useSatelliteWatch(), groups = config[id] ?? [], [adding, setAdding] = useState(false);
  const alerts = groups.flatMap(group => group.thresholds.map(threshold => ({ group, threshold })));
  return <section className="mc-alerts" aria-label="Alerts">
    <div className="mc-row"><h3>Tell me when the space weather gets rough</h3>{!adding && <button type="button" className="df-link" onClick={() => setAdding(true)}><Plus size={14}/>Add an alert</button>}</div>
    {alerts.length ? <ul>{alerts.map(({ group, threshold }) => {
      const value = live[threshold.variable], on = value !== null && crosses(value, threshold.comparator, threshold.value), def = ENV_VARS[threshold.variable];
      return <li key={threshold.id} className={on ? "is-on" : ""}><Bell size={15} aria-hidden="true"/><span><b>{def.label} {COMPARATORS[threshold.comparator]} {threshold.value}{def.unit && ` ${def.unit}`}</b>
        <small>{on ? "Active. " : ""}Now {value === null ? "without data" : formatEnvValue(threshold.variable, value)}{/^(Instrument \d+|Alerts)$/.test(group.name) ? "" : ` · ${group.name}`}</small></span>
        <button type="button" aria-label={`Remove the alert on ${def.label}`} onClick={() => removeThreshold(String(id), group.id, threshold.id)}><X size={15}/></button></li>;
    })}</ul> : !adding && <p className="mc-hint">There are none yet. You could add one for when the Kp index reaches 5, which is when a storm begins.</p>}
    {adding && <AlertForm live={live} onSave={threshold => { saveThreshold(String(id), threshold); setAdding(false); }} onCancel={() => setAdding(false)}/>}
    {alerts.length > 0 && <p className="mc-hint">Checked while this page is open. An active alert also shows at the top of every view.</p>}
  </section>;
}

function AlertForm({ live, onSave, onCancel }: { live: LiveEnv; onSave: (threshold: Omit<Threshold, "id">) => void; onCancel: () => void }) {
  const [variable, setVariable] = useState<EnvVariable>("kp"), def = ENV_VARS[variable], [comparator, setComparator] = useState<Comparator>(def.defaultComparator), [draft, setDraft] = useState(String(def.defaultValue));
  const value = Number(draft.replace(",", ".")), valid = draft.trim() !== "" && Number.isFinite(value), now = live[variable];
  const pick = (next: EnvVariable) => { setVariable(next); setComparator(ENV_VARS[next].defaultComparator); setDraft(String(ENV_VARS[next].defaultValue)); };
  return <form className="mc-alert-form" onSubmit={event => { event.preventDefault(); if (valid) onSave({ variable, comparator, value }); }}>
    <label className="df-field"><span>When this</span><span className="df-input"><select autoFocus value={variable} onChange={event => pick(event.target.value as EnvVariable)}>{ENV_VARIABLE_ORDER.map(key => <option key={key} value={key}>{ENV_VARS[key].label}</option>)}</select></span></label>
    <label className="df-field"><span>goes</span><span className="df-input"><select value={comparator} onChange={event => setComparator(event.target.value as Comparator)}><option value="gte">to or above</option><option value="gt">above</option><option value="lte">to or below</option><option value="lt">below</option></select></span></label>
    <label className="df-field"><span>this value</span><span className="df-input"><input inputMode="decimal" value={draft} aria-invalid={!valid || undefined} onChange={event => setDraft(event.target.value)}/>{def.unit && <em>{def.unit}</em>}</span></label>
    <p className="mc-hint">{MEANING[variable]} Now it is {now === null ? "not available" : formatEnvValue(variable, now)}.</p>
    <div className="mc-actions"><button type="submit" className="mc-button is-main" disabled={!valid}>Save</button><button type="button" className="mc-button is-quiet" onClick={onCancel}>Cancel</button></div>
  </form>;
}
