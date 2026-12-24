"use client";

import { useState, type ReactNode } from "react";
import { ArrowDownToLine, Check, CircleAlert, CircleCheck, Link2, TriangleAlert } from "lucide-react";
import { BudgetChart, FallChart, MatchChart, OutlookChart, matchMonths } from "@/components/drag-forecast-charts";
import { deltaV, propellantFor } from "@/lib/drag-model";
import { dayOf, DAY_MS, YEAR_DAYS, type SatelliteFit, type SolarFile, type Sun } from "@/lib/drag-forecast";
import { LIMITS, type Craft, type Result } from "@/lib/drag-plan";
import { duration, durationRange, force, fullDay, height, inScenarios, mass, massRange, metres, metresRange, monthYear, reserveOf, speed, speedRange, tidy, unlessSame, verdict } from "@/lib/drag-words";
import type { SolarOutlook } from "@/lib/solar-outlook";

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);
const Key = ({ kind, children }: { kind: string; children: ReactNode }) => <span className="df-key"><i data-kind={kind}/>{children}</span>;

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return <div className="df-tile"><span>{label}</span><strong>{sentence(value)}</strong><p>{children}</p></div>;
}
function Card({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return <section className="df-card"><h3>{title}</h3>{lead && <p className="df-lead">{lead}</p>}{children}</section>;
}

export type Context = {
  result: Result; craft: Craft; name: string; flying: boolean;
  /** What the public orbit says, and whether the coefficient comes from it. */
  fit: SatelliteFit | null; measured: boolean;
  /** The frontal area is our guess from the catalogue. */
  guessed: boolean;
  solar: SolarFile; sun: Sun; live: SolarOutlook | null;
};

export default function DragResults({ context, pickAltitude, onCopy, onDownload }: {
  context: Context; pickAltitude: ((altitudeKm: number) => void) | null; onCopy: () => Promise<boolean>; onDownload: () => void;
}) {
  const { result, craft, name, flying, sun, live } = context, { outlook, orbit } = result, answer = verdict(name, flying, craft, result);
  const [copied, setCopied] = useState(false);
  const fuel = (dv: number) => mass(propellantFor(dv, craft.massKg!, craft.ispS));
  const last = outlook?.days[outlook.days.length - 1];
  return <>
    <section className="df-card df-verdict">
      <div aria-live="polite"><h2>{answer.title}</h2><p>{answer.text}</p>
        {answer.check ? <p className={`df-check-line ${answer.check.good ? "is-good" : "is-short"}`}>{answer.check.good ? <CircleCheck size={17} aria-hidden="true"/> : <TriangleAlert size={17} aria-hidden="true"/>}<span>{answer.check.text}</span></p>
          : <p className="df-hint">Add the {craft.massKg ? "" : "mass and the "}propellant on board to see whether it is enough.</p>}</div>
      <div className="df-actions">
        <button type="button" className="df-action" onClick={() => void onCopy().then(done => { setCopied(done); if (done) setTimeout(() => setCopied(false), 2500); })}>{copied ? <Check size={14}/> : <Link2 size={14}/>}{copied ? "Link copied" : "Copy link"}</button>
        <button type="button" className="df-action" onClick={onDownload}><ArrowDownToLine size={14}/>Download CSV</button>
      </div>
    </section>
    <Notices {...context}/>
    <Tiles {...context}/>

    {outlook && last && <Card title={`Next ${outlook.days.length} days`} lead={<>{craft.thrust ? "Without a boost it would be" : "It will be"} about <strong>{metres(last.drop)}</strong> lower on {fullDay(last.day + 1)}.</>}>
      <OutlookChart days={outlook.days} band={craft.thrust ? craft.bandM : Infinity}/>
      <p className="df-foot">{sun.official ? `NOAA issued this forecast of solar flux and geomagnetic activity on ${fullDay(dayOf(live!.forecast!.issued))}.` : "NOAA's forecast is not available right now, so the last solar rotation is repeated."} The band goes a factor of {outlook.factor.toFixed(1)} up and down, which held in about two out of three past cases. A strong storm can go beyond it.</p>
    </Card>}

    {craft.thrust && <Card title="Holding the altitude" lead={<>The historical 95th-percentile reserve is <strong>{speed(reserveOf(result))}</strong>{craft.massKg && <> or <strong>{fuel(reserveOf(result))}</strong> of propellant</>}.{result.available !== null && <> The tank gives {speed(result.available)}.</>}</>}>
      <Budget {...context}/>
    </Card>}

    {(craft.thrust || !flying) && <Card title="Flying higher or lower" lead={craft.thrust ? "Each step changes the propellant it needs and how long it stays up afterwards." : "A small change in altitude makes a big difference to the time in orbit."}>
      <TradeTable result={result} craft={craft} pick={pickAltitude}/>
    </Card>}

    <Decay key={flying && craft.thrust ? "choice" : "single"} {...context}/>
    <Storm {...context}/>
    {flying && <Match {...context}/>}

    <details className="details-panel df-method"><summary>How it is calculated and how far to trust it</summary>
      <p>The air density along the orbit comes from NRLMSIS 2.0, which depends on solar flux and geomagnetic activity. The satellite enters through a single number, its ballistic coefficient, which is {tidy(result.coefficient, 3)} m²/kg here. {context.measured ? "We measured it from the public orbit of the satellite itself." : "It is the drag coefficient times the frontal area divided by the mass."}</p>
      <p>We tested it on 12 satellites that publish their manoeuvres. For years the model had not seen, the predicted loss was typically within 19% of the real one. When the coefficient comes from size and mass, spheres of known shape agree within 25% between 300 and 1,100 km. Other satellites can be further off, because their frontal area is harder to know and changes when they turn.{orbit.eccentricity > 0.003 && " This orbit is slightly elliptical, so single days can be off by a further 10 to 20%, although long averages are not affected."}</p>
      <p>To test the band of the next 45 days we repeated the last solar rotation on past dates, which is where NOAA&apos;s own forecast starts from. The solar cycles were tested by standing on past dates and predicting each cycle with the others.</p>
      <p>Only drag is counted here. Launch errors, collision avoidance, plane changes and disposal need their own propellant. This is a research estimate and should not be the only basis for planning manoeuvres.</p>
      <p>Solar flux and Ap come from GFZ Potsdam, forecasts from NOAA SWPC, orbits from Space-Track through SatChecker, and masses and sizes from the GCAT catalogue of J. McDowell. {live?.warnings.join(" ")}</p>
    </details>
  </>;
}

function Notices({ craft, name, flying, fit, measured, guessed, result, sun }: Context) {
  const { altitudeKm } = result.orbit;
  const source = !flying || measured ? null
    : fit?.problem === "short" ? <><strong>These numbers use its size, not its orbit.</strong> It has been up for too little time to measure its drag. Come back in a couple of months.</>
    : fit?.problem ? <><strong>These numbers use its size, not its orbit.</strong> {name} corrects its orbit too often to measure its drag from public data.{guessed && craft.areaM2 && <> Our guess of its frontal area can be off by a factor of three or more, so enter your own.</>}</>
    : <><strong>These numbers use {guessed ? "its size in the public catalogue" : "the mass and area you entered"}.</strong> The drag measured from its orbit is usually more reliable.</>;
  return <>{flying && fit?.lowered && <div className="notice"><CircleAlert size={18}/><span><strong>It came down {height(fit.lowered)} in the last year.</strong> That is far more than drag explains, so it was probably lowered on purpose. This forecast starts from its latest orbit and only counts drag.</span></div>}
    {source && <div className="notice"><CircleAlert size={18}/><span>{source}</span></div>}
    {measured && fit?.spread && fit.spread > 0.35 && <div className="notice"><CircleAlert size={18}/><span><strong>Its drag is hard to pin down.</strong> What we measure changes a lot over time, and only two out of three {fit.method === "boosts" ? "half-years" : "months"} fall within {Math.round(fit.spread * 100)}% of the model. These numbers can be off by as much.</span></div>}
    {flying && fit && sun.today - fit.day > 14 && <div className="notice"><CircleAlert size={18}/><span><strong>Its last public orbit is from {fullDay(fit.day)}.</strong> The forecast starts from that altitude, which may have changed since.</span></div>}
    {(altitudeKm < 300 || altitudeKm > 1100) && <div className="notice"><CircleAlert size={18}/><span><strong>Use these numbers with care.</strong> {altitudeKm < 300 ? "Below 300 km the model has not been checked against real satellites." : "Above 1,100 km the model overestimates drag, and other forces matter as much."}</span></div>}</>;
}

function Tiles({ result, craft, flying, fit, measured }: Context) {
  const { budget, outlook, orbit, now, after, futures } = result, last = outlook?.days[outlook.days.length - 1];
  const range = (text: string, typical: string) => { const other = unlessSame(text, typical); return other ? `Range ${other}.` : ""; };
  // Drag is the force that would need this much delta-v over the same time.
  const drag = craft.massKg ? force(craft.massKg * (last ? deltaV(orbit.altitudeKm, last.drop) / outlook!.days.length : budget.total.typical / (result.endDay - result.startDay)) / 86_400) : null;
  const end = flying ? now : after, dv = budget.total;
  return <div className="df-tiles">
    {last ? <Tile label="Altitude loss" value={`${metres(last.drop / outlook!.days.length)} a day`}>Average of the next {outlook!.days.length} days{drag && <>, from a drag of {drag}</>}.{measured && fit?.recent && fit.recent.fall > 0 && <> It lost {metres(fit.recent.fall)} a day in the last month.</>}</Tile>
      : <Tile label="Altitude loss" value={`${metres(budget.fall.typical)} a day`}>Average over the mission. {range(metresRange(budget.fall), metres(budget.fall.typical))}{drag && <> Mean drag {drag}.</>}</Tile>}
    {craft.thrust ? <>
      <Tile label={flying ? `Time to lose ${metres(craft.bandM)}` : "Time between boosts"} value={result.boostDays === null ? "over 20 years" : duration(result.boostDays / YEAR_DAYS)}>{flying ? result.boostDays === null ? "At this height drag hardly matters." : `From today, so around ${fullDay(result.startDay + result.boostDays)}.` : `On average, to lose ${metres(craft.bandM)}.`}</Tile>
      {craft.massKg ? <Tile label="Propellant to hold altitude" value={mass(propellantFor(dv.typical, craft.massKg, craft.ispS))}>Until {monthYear(result.endDay)}. {range(massRange(dv, craft), mass(propellantFor(dv.typical, craft.massKg, craft.ispS)))}</Tile>
        : <Tile label="Delta-v to hold altitude" value={speed(dv.typical)}>Until {monthYear(result.endDay)}. {range(speedRange(dv), speed(dv.typical))}</Tile>}
      <Tile label={flying ? "If boosts stopped today" : "After the mission"} value={duration(end.years.typical)}>Until re-entry. {range(durationRange(end.years), duration(end.years.typical))}</Tile>
    </> : <>
      <Tile label="Time in orbit" value={duration(now.years.typical)}>From {flying ? "today" : "launch"} to re-entry. {range(durationRange(now.years), duration(now.years.typical))}</Tile>
      <Tile label="Lasts the mission" value={`${result.lasts} of ${futures}`}>Solar scenarios in which it is still up in {monthYear(result.endDay)}.</Tile>
      <Tile label="Five-year disposal target" value={`${now.clears} of ${futures}`}>Solar scenarios in which it is down by {monthYear(now.limitDay)}.</Tile>
    </>}
  </div>;
}

function Budget({ result }: Context) {
  const { budget } = result, { check } = budget, ends = budget.noaa.findIndex(value => value === null), known = ends < 0 ? budget.noaa.length : ends;
  return <>
    <div className="df-legend"><Key kind="line">Typical</Key><Key kind="band">Range of six past solar cycles</Key>{known > 0 && <Key kind="noaa">NOAA prediction{ends > 0 && `, which ends in ${monthYear(budget.days[known - 1] - 15)}`}</Key>}</div>
    <BudgetChart plan={budget} startDay={result.startDay} available={result.available}/>
    <p className="df-foot">Nobody knows how active the Sun will be, so we replay the last six solar cycles from the point where the current one is now. We tried this on {check.starts} past dates, and what really happened fell inside the range {check.inside_range_percent}% of the time and above it {check.over_highest_percent}% of the time.{known > 0 && " NOAA's prediction is a smooth average that does not start from today's activity, so it can differ in the first months."}</p>
  </>;
}

function TradeTable({ result, craft, pick }: { result: Result; craft: Craft; pick: ((altitudeKm: number) => void) | null }) {
  const { trade, orbit, futures } = result;
  const cell = (typical: string, range: string) => { const other = unlessSame(range, typical); return <td>{sentence(typical)}{other && <small>{other}</small>}</td>; };
  return <div className="df-scroll"><table className="df-table"><thead><tr><th scope="col">Altitude</th>
    {craft.thrust ? <><th scope="col">Delta-v</th>{craft.massKg && <th scope="col">Propellant</th>}<th scope="col">Re-entry after the mission</th></> : <><th scope="col">Time in orbit</th><th scope="col">Lasts the mission</th></>}<th scope="col">Five-year rule</th></tr></thead>
    <tbody>{trade.map(row => {
      const here = row.altitudeKm === orbit.altitudeKm, can = pick && !here && row.altitudeKm >= LIMITS.altitudeKm[0] && row.altitudeKm <= LIMITS.altitudeKm[1];
      return <tr key={row.altitudeKm} className={here ? "is-here" : ""}>
        <th scope="row">{can ? <button type="button" onClick={() => pick(row.altitudeKm)} title="Use this altitude">{height(row.altitudeKm)}</button> : height(row.altitudeKm)}{here && <small>{pick ? "chosen" : "now"}</small>}</th>
        {craft.thrust && cell(speed(row.total.typical), speedRange(row.total))}
        {craft.thrust && craft.massKg && cell(mass(propellantFor(row.total.typical, craft.massKg, craft.ispS)), massRange(row.total, craft))}
        {cell(duration(row.years.typical), durationRange(row.years))}
        {!craft.thrust && <td>{row.lasts} of {futures}</td>}
        <td>{row.clears === futures ? "Always met" : row.clears === 0 ? "Never met" : `${row.clears} of ${futures}`}</td></tr>;
    })}</tbody></table></div>;
}

function Decay({ result, craft, flying }: Context) {
  const choice = flying && craft.thrust, [when, setWhen] = useState<"now" | "after">(choice || !craft.thrust ? "now" : "after");
  const { startDay, limitDay, falls, years, clears, disposalKm } = result[when], { futures, orbit } = result;
  const typical = duration(years.typical), range = unlessSame(durationRange(years), typical), down = disposalKm === null ? 0 : deltaV((orbit.altitudeKm + disposalKm) / 2, (orbit.altitudeKm - disposalKm) * 1000);
  const start = choice && when === "now" ? "If its boosts stopped today, it" : craft.thrust ? `Left at ${height(orbit.altitudeKm)} in ${monthYear(result.endDay)}, it` : "It";
  return <Card title={choice ? "If it stops boosting" : craft.thrust ? "After the mission" : "Until re-entry"} lead={years.low > 100 ? `${start} would stay in orbit for more than a century, in all six scenarios.`
    : <>{start} would re-enter after <strong>{typical}</strong>{range && `, with a range of ${range}`}. {inScenarios(clears, futures, "That meets the five-year disposal target", "That does not meet the five-year disposal target")}.</>}>
    {choice && <div className="df-switch is-small" role="group" aria-label="When does it stop boosting?"><button type="button" aria-pressed={when === "now"} onClick={() => setWhen("now")}>Today</button><button type="button" aria-pressed={when === "after"} onClick={() => setWhen("after")}>In {monthYear(result.endDay)}</button></div>}
    <div className="df-legend"><Key kind="line">One line for each past solar cycle</Key></div>
    <FallChart falls={falls} startDay={startDay} limitDay={limitDay}/>
    <p className="df-foot">{disposalKm !== null && (craft.thrust
      ? <>To meet this target in every scenario it has to finish at {height(disposalKm)} or lower. Going down to a circular orbit there takes about {speed(down)}{craft.massKg && <>, or {mass(propellantFor(down, craft.massKg, craft.ispS))} of propellant</>}, and lowering only the perigee usually takes less. </>
      : !flying && <>To meet this target in every scenario it would have to start at {height(disposalKm)} or lower. </>)}
      This example uses re-entry within five years of mission end as a planning target. Check the requirements for your mission separately.</p>
  </Card>;
}

function Storm({ result, craft, solar }: Context) {
  const { storm } = result, fuel = craft.thrust && craft.massKg;
  return <Card title="If a storm like May 2024 hit today">
    <div className="df-storm">
      <div><strong>{metres(storm.extra.typical)}</strong><span>of extra altitude lost in four days</span></div>
      <div><strong>{metres(storm.ahead.typical * 1000)}</strong><span>ahead of its predicted position</span></div>
      {craft.thrust && <div><strong>{fuel ? mass(propellantFor(storm.dv, craft.massKg!, craft.ispS)) : speed(storm.dv)}</strong><span>{fuel ? "of propellant to climb back" : "to climb back"}</span></div>}
    </div>
    <p className="df-foot">A storm can shift the predicted position, so contact times, pointing and collision checks need fresh orbit data for several days. These figures are scaled to what {solar.storm.satellites} satellites really lost in that storm. The quarter of them that suffered most lost at least {Math.round((storm.extra.high / storm.extra.typical - 1) * 100)}% more.</p>
  </Card>;
}

function Match({ fit, name }: Context) {
  if (!fit?.coefficient || !fit.months.length) return null;
  const months = matchMonths(fit.months), odd = months.some(month => month.odd), boosts = fit.method === "boosts";
  return <Card title="How well the model fits this satellite" lead={<>Two out of three {boosts ? "half-years" : "months"} fall within <strong>{Math.max(1, Math.round(fit.spread! * 100))}%</strong> of the model.</>}>
    <div className="df-legend"><Key kind="dot">Measured from its public orbit</Key>{odd && <Key kind="ring">Far from the model, probably because it was thrusting</Key>}<Key kind="line">Model</Key></div>
    <MatchChart months={months}/>
    <p className="df-foot">{boosts ? `${name} boosts too often to watch it fall, so we add up the altitude that its boosts win back.` : fit.boosts ? "We compare the altitude it lost each month with the model and leave out the days around its boosts." : "We compare the altitude it lost each month with the model."} The result is a ballistic coefficient of {tidy(fit.coefficient, 3)} m²/kg, {boosts ? "the average" : "the median"} of {fit.usedMonths} months up to {monthYear(Math.min(fit.day, fit.months[fit.months.length - 1].start / DAY_MS + 15))}.</p>
  </Card>;
}
