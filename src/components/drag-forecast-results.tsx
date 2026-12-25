"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDownToLine, Check, CircleAlert, CircleCheck, Link2, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { BudgetChart, FallChart, HistoryChart, oddMonths, orderedFalls, OutlookChart, tankFits } from "@/components/drag-forecast-charts";
import { MissionLink } from "@/components/mission/MissionLink";
import { deltaV, propellantFor, type QuietCheck } from "@/lib/drag-model";
import { dayOf, DAY_MS, meanLoss, YEAR_DAYS, type Past, type SatelliteFit, type SolarFile, type Sun } from "@/lib/drag-forecast";
import { LIMITS, type Craft, type Result } from "@/lib/drag-plan";
import type { DragEstimate, Kind, Usual } from "@/lib/drag-source";
import {
  between, duration, durationRange, fallLead, force, fullDay, height, inScenarios, likelihood, mass, massRange, metres, metresRange, monthYear, pastLead, propellantLead, reserveOf, sourceOf, speed, speedRange,
  tidy, tradeLead, unlessSame, verdict,
} from "@/lib/drag-words";
import { rangeOf } from "@/lib/satellite-words";
import type { SolarOutlook } from "@/lib/solar-outlook";

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);
/** A sentence with its key figures between double asterisks. */
export const Rich = ({ children }: { children: string }) => <>{children.split("**").map((part, k) => k % 2 ? <strong key={k}>{part}</strong> : part)}</>;
const Key = ({ kind, children }: { kind: string; children: ReactNode }) => <span className="df-key"><i data-kind={kind}/>{children}</span>;

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return <div className="df-tile"><span>{label}</span><strong>{sentence(value)}</strong><p>{children}</p></div>;
}
function Card({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return <section className="df-card"><h3>{title}</h3>{lead && <p className="df-lead">{lead}</p>}{children}</section>;
}

export type Context = {
  result: Result; craft: Craft; name: string; flying: boolean; id: number | null;
  /** What the public orbit says. */
  fit: SatelliteFit | null; past: Past | null;
  /** Its past orbits are still on their way or could not be read, so only the present one is known. */
  record: "complete" | "reading" | "missing";
  /** Where the drag of a satellite in orbit comes from. */
  estimate: DragEstimate; kind: Kind | null; usual: Usual;
  solar: SolarFile; sun: Sun; live: SolarOutlook | null; check: QuietCheck | null;
};

export default function DragResults({ context, pickAltitude, onCopy, onDownload, onRetry }: {
  context: Context; pickAltitude: ((altitudeKm: number) => void) | null; onCopy: () => Promise<boolean>; onDownload: () => void; onRetry: () => void;
}) {
  const { result, craft, name, flying, sun, live, check, record } = context, { outlook, budget } = result, answer = verdict(name, flying, craft, result, record === "complete");
  const [copied, setCopied] = useState(false);
  const last = outlook?.days[outlook.days.length - 1];
  return <>
    <section className="df-card df-verdict">
      <div aria-live="polite"><h2>{answer.title}</h2><p>{answer.text}</p>
        {answer.check ? <p className={`df-check-line ${answer.check.good ? "is-good" : "is-short"}`}>{answer.check.good ? <CircleCheck size={17} aria-hidden="true"/> : <TriangleAlert size={17} aria-hidden="true"/>}<span>{answer.check.text}</span></p>
          : craft.thrust && <p className="df-hint">Add the {craft.massKg ? "" : "mass and the "}propellant on board to see whether it is enough.</p>}</div>
      <div className="df-actions">
        <button type="button" className="df-action" onClick={() => void onCopy().then(done => { setCopied(done); if (done) setTimeout(() => setCopied(false), 2500); })}>{copied ? <Check size={14}/> : <Link2 size={14}/>}{copied ? "Link copied" : "Copy link"}</button>
        <button type="button" className="df-action" onClick={onDownload}><ArrowDownToLine size={14}/>Download CSV</button>
      </div>
    </section>
    <Notices {...context} onRetry={onRetry}/>
    <Tiles {...context}/>
    <p className="df-note"><strong>What is a solar scenario?</strong> Drag depends on how active the Sun is, and nobody can predict that years ahead. So we take where it is today and let it do what it did in each of the last six solar cycles, which last about 11 years each. That gives six possible futures. On {budget.check.starts} past dates, what really happened fell between the lowest and the highest {budget.check.inside_range_percent}% of the time.</p>

    <History {...context}/>

    {/* A chart of one or two days would say nothing that is not above. */}
    {outlook && last && outlook.days.length > 2 && <Card title={outlook.reentry === null ? `Next ${outlook.days.length} days` : "Until it re-enters"} lead={outlook.reentry === null
      ? <>{craft.thrust || record !== "complete" ? "Without a boost it would be" : "It will be"} about <strong>{metres(last.drop)}</strong> lower on {fullDay(last.day + 1)}.</>
      : <>{craft.thrust || record !== "complete" ? "Without a boost it would come" : "It will come"} down the last <strong>{metres(last.drop)}</strong> in about <strong>{duration(outlook.reentry / YEAR_DAYS)}</strong>, faster and faster as the air gets thicker.</>}>
      <OutlookChart days={outlook.days} reentry={outlook.reentry} band={craft.thrust ? craft.bandM : Infinity}/>
      <p className="df-foot">{sun.official ? `NOAA issued this forecast of solar flux and geomagnetic activity on ${fullDay(dayOf(live!.forecast!.issued))}.` : "NOAA's forecast is not available right now, so the last solar rotation is repeated."} The band goes a factor of {outlook.factor.toFixed(1)} up and down, which held in about two out of three past cases. A strong storm can go beyond it.</p>
    </Card>}

    {craft.thrust && <Propellant {...context}/>}
    {(craft.thrust || !flying) && <Trade context={context} pick={pickAltitude}/>}
    <Decay key={flying && craft.thrust ? "choice" : "single"} {...context}/>
    {!(outlook?.reentry != null && outlook.reentry < 14) && <Storm {...context}/>}
    <Method {...context} check={check}/>
  </>;
}

function Method({ result, estimate, kind, usual, check, live }: Context) {
  const { orbit } = result, { source } = estimate;
  return <details className="details-panel df-method"><summary>How it is calculated and how far to trust it</summary>
    <p>The air density along the orbit comes from NRLMSIS 2.0, which depends on solar flux and geomagnetic activity. The satellite enters through a single number, its ballistic coefficient, which is {tidy(result.coefficient, 3)} m²/kg here. {source === "measured" ? "We measured it from the public orbit of the satellite itself." : source === "kin" ? `It is the median of ${kind!.family.satellites} other ${kind!.family.label} satellites at this altitude.`
      : source === "typical" ? `It is the median of ${usual.typical.satellites} satellites in low orbit chosen at random.` : "It is the drag coefficient times the frontal area divided by the mass."}</p>
    {estimate.turning && <p>Starlink satellites turn to offer less area as they come down, so their coefficient is not a single number. We let it change with altitude as it did for {kind!.family.satellites} {kind!.family.label} satellites that have already come down.</p>}
    {check && <p>When the Sun is very quiet, NRLMSIS gives too much air between 250 and 620 km. We measured by how much on {check.orbits} orbits and corrected it. To test the correction we left each orbit out in turn. With the Sun it really had, the altitude it lost over {check.years} years was typically {check.median_error_percent}% off, instead of {check.uncorrected_median_error_percent}% without the correction. Above 600 km the correction fades, and above 900 km there is none.</p>}
    <p>We also tested the model on 12 satellites that publish their manoeuvres, before adding that correction. For years it had not seen, the loss was typically within 12% of the real one. When the coefficient comes from size and mass, spheres of known shape agree within about 30% between 300 and 1,100 km. Other satellites can be further off, because their frontal area is harder to know and changes when they turn.{orbit.eccentricity > 0.003 && " This orbit is slightly elliptical, so single days can be off by a further 10 to 20%, although long averages are not affected."}</p>
    <p>To test the band of the next 45 days we repeated the last solar rotation on past dates, which is where NOAA&apos;s own forecast starts from. The solar cycles were tested by standing on past dates and predicting each cycle with the others.</p>
    <p>Only drag is counted here. Launch errors, collision avoidance, plane changes and disposal need their own propellant. This is a research estimate and should not be the only basis for planning manoeuvres.</p>
    <p>Solar flux and Ap come from GFZ Potsdam, forecasts from NOAA SWPC, orbits from CelesTrak and from Space-Track through SatChecker, and masses and sizes from the GCAT catalogue of J. McDowell. {live?.warnings.join(" ")}</p>
  </details>;
}

const Notice = ({ children, icon }: { children: ReactNode; icon?: ReactNode }) => <div className="notice">{icon ?? <CircleAlert size={18}/>}<span>{children}</span></div>;
function Notices({ flying, fit, record, estimate, kind, usual, result, sun, onRetry }: Context & { onRetry: () => void }) {
  const { altitudeKm } = result.orbit, source = flying && (estimate.source !== "measured" || (fit?.spread ?? 0) <= 0.35) ? sourceOf(estimate, record === "complete" ? fit : null, kind, usual) : null;
  return <>
    {flying && record === "reading" && <Notice icon={<LoaderCircle size={18} className="spinning"/>}><strong>Still reading its past orbits.</strong> This first forecast starts from its present orbit. It will be replaced by a better one in a few seconds, once we know how much altitude it has really been losing.</Notice>}
    {flying && record === "missing" && <Notice><strong>Its past orbits are not available right now.</strong> {source?.why ? `We cannot measure its own drag. ${source.text}` : "This forecast starts from its present orbit."} <button type="button" className="df-link" onClick={onRetry}>Try again</button></Notice>}
    {fit?.lowered && <Notice><strong>It came down {height(fit.lowered)} in the last year.</strong> That is far more than drag explains, so it was probably lowered on purpose. This forecast starts from its latest orbit and only counts drag.</Notice>}
    {source && record !== "reading" && estimate.source !== "measured" && !(record === "missing" && source.why) && <Notice><strong>{source.title}.</strong> {source.why} {source.text}</Notice>}
    {estimate.source === "measured" && fit?.spread && fit.spread > 0.35 && <Notice><strong>Its drag is hard to pin down.</strong> What we measure changes a lot over time, and only two out of three {fit.method === "boosts" ? "half-years" : fit.method === "recent" ? "ten-day steps" : "months"} fall within {Math.round(fit.spread * 100)}% of the model. These numbers can be off by as much.</Notice>}
    {flying && fit && sun.today - fit.day > 14 && <Notice><strong>Its last public orbit is from {fullDay(fit.day)}.</strong> The forecast starts from that altitude, which may have changed since.</Notice>}
    {(altitudeKm < 300 || altitudeKm > 1100) && <Notice><strong>Use these numbers with care.</strong> {altitudeKm < 300 ? "Below 300 km the model has not been checked against real satellites." : "Above 1,100 km the model overestimates drag, and other forces matter as much."}</Notice>}</>;
}

function Tiles({ result, craft, flying, fit, estimate }: Context) {
  const { budget, outlook, orbit, now, after, futures, lasts, endDay, doubt } = result, last = outlook?.days[outlook.days.length - 1];
  const range = (text: string, typical: string) => { const other = unlessSame(text, typical); return other ? `${sentence(between(other))}, depending on the Sun${doubt > 1 ? " and on its real drag" : ""}.` : ""; };
  // Drag is the force that would need this much delta-v over the same time.
  const drag = craft.massKg ? force(craft.massKg * (last ? deltaV(orbit.altitudeKm, meanLoss(outlook!)) : budget.total.typical / (result.endDay - result.startDay)) / 86_400) : null;
  const end = flying ? now : after, dv = budget.total;
  return <div className="df-tiles">
    {last ? <Tile label="Altitude loss" value={`${metres(meanLoss(outlook!))} a day`}>Average {outlook!.reentry === null ? `of the next ${outlook!.days.length} days` : "until it re-enters"}{drag && <>, from a drag of {drag}</>}.{estimate.source === "measured" && fit?.recent && fit.recent.fall > 0 && <> It lost {metres(fit.recent.fall)} a day in the last month.</>}</Tile>
      : <Tile label="Altitude loss" value={`${metres(budget.fall.typical)} a day`}>Average over the mission. {range(metresRange(budget.fall), metres(budget.fall.typical))}{drag && <> Mean drag {drag}.</>}</Tile>}
    {craft.thrust ? <>
      <Tile label={flying ? `Time to lose ${metres(craft.bandM)}` : "Time between boosts"} value={result.boostDays === null ? "over 20 years" : duration(result.boostDays / YEAR_DAYS)}>{flying ? result.boostDays === null ? "At this height drag hardly matters." : `From today, so around ${fullDay(result.startDay + result.boostDays)}.` : `On average, to lose ${metres(craft.bandM)}.`}</Tile>
      {craft.massKg ? <Tile label={`Propellant until ${monthYear(endDay)}`} value={mass(propellantFor(dv.typical, craft.massKg, craft.ispS))}>{range(massRange(dv, craft), mass(propellantFor(dv.typical, craft.massKg, craft.ispS)))}</Tile>
        : <Tile label={`Delta-v until ${monthYear(endDay)}`} value={speed(dv.typical)}>{range(speedRange(dv), speed(dv.typical))}</Tile>}
      <Tile label={flying ? "Falls without boosts in" : "Falls after the mission in"} value={duration(end.years.typical)}>{range(durationRange(end.years), duration(end.years.typical))}</Tile>
    </> : <>
      <Tile label={flying ? "Time left in orbit" : "Time in orbit"} value={duration(now.years.typical)}>{range(durationRange(now.years), duration(now.years.typical))}</Tile>
      <Tile label={`Still up in ${monthYear(endDay)}?`} value={likelihood(lasts, futures)}>It is in {inScenarios(lasts, futures)}.</Tile>
      <Tile label="Meets the five-year rule?" value={likelihood(now.clears, futures)}>It has to fall within five years after its mission, by {monthYear(now.limitDay)}. It does in {inScenarios(now.clears, futures)}.</Tile>
    </>}
  </div>;
}

/** Altitude, loss and solar activity since launch, so that anyone can see how they move together. */
export function History({ past, fit, name, id, sun, link = true }: Pick<Context, "past" | "fit" | "name" | "id" | "sun"> & { link?: boolean }) {
  if (!past || !fit || past.points.length < 3) return null;
  const { months, coefficient, spread, method } = fit, boosts = method === "boosts", odd = oddMonths(months).size > 0;
  const why = method === "recent" ? `its engine was running most of the time. We can only tell its drag apart in the last ${Math.round(fit.usedMonths * 30.4375)} days, while it has been coming down on its own.`
    : "it corrects its orbit too often, or has been up for too little time, to measure it.";
  // Without any month to draw, there would only be the activity of the Sun, which is already on the chart above.
  if (!link && !months.length) return <Card title="How does its drag follow the Sun?" lead={`We cannot tell from its past, because ${why}`}/>;
  return <Card title={link ? "Its history so far" : "How does its drag follow the Sun?"} lead={<Rich>{pastLead(past, fit.share >= 0.5, sun.today, rangeOf({ altitudeKm: fit.orbit.altitudeKm, perigeeKm: fit.perigeeKm, apogeeKm: fit.apogeeKm }) !== null)}</Rich>}>
    <div className={link ? undefined : "df-beside"}><div><div className="df-legend">{months.length > 0 && <><Key kind="dot">Measured from its public orbit</Key>{odd && <Key kind="ring">Odd month, probably because it was manoeuvring</Key>}<Key kind="line">Our model</Key></>}{past.quiet && <Key kind="shade">The two years compared above</Key>}</div>
    <HistoryChart past={past} months={months} altitude={link}/></div><div>
    <p className="df-foot">An active Sun heats the upper atmosphere, which swells. The satellite then meets more air and comes down faster. {months.length > 0 && "That is why the second line goes down when the first one goes up. "}It also comes down faster the lower it flies. F10.7 is the usual measure of how active the Sun is, the radio signal it emits at 10.7 cm.</p>
    {months.length > 0 && coefficient && spread ? <p className="df-foot">{boosts ? `${name} boosts too often to watch it fall, so each dot adds up the altitude that its boosts won back.` : "Each dot leaves out the days around its boosts."} The model uses a single number for the satellite, a ballistic coefficient of {tidy(coefficient, 3)} m²/kg measured over the {fit.usedMonths} months up to {monthYear(Math.min(fit.day, months[months.length - 1].start / DAY_MS + 15))}. In that time, two out of three {boosts ? "half-years" : "months"} are within {Math.max(1, Math.round(spread * 100))}% of it.{past.different && ` Until ${past.different.until} it lost ${past.different.more ? "more" : "less"} than the line says, probably because its shape or its mass was different.`}</p>
      : <p className="df-foot">There is no line with the altitude it loses because {why}</p>}
    {link && id !== null && <p className="df-foot"><MissionLink href={`?view=analysis&sat=${id}`}>See its manoeuvres one by one in Orbit history</MissionLink></p>}</div></div>
  </Card>;
}

function Propellant({ result, craft }: Context) {
  const { budget, available, futures, doubt } = result, { check } = budget, kilos = craft.massKg !== null, amount = (dv: number) => kilos ? propellantFor(dv, craft.massKg!, craft.ispS) : dv;
  const dry = result.empty.filter((day): day is number => day !== null).sort((a, b) => a - b), reserve = reserveOf(result);
  return <Card title={`${kilos ? "Propellant" : "Delta-v"} to stay at ${height(result.orbit.altitudeKm)}`} lead={<Rich>{propellantLead(result, craft)}</Rich>}>
    <div className="df-legend"><Key kind="line">Typical</Key><Key kind="band">{doubt > 1 ? "Range of the solar scenarios and of its real drag" : "Range of the six solar scenarios"}</Key></div>
    <BudgetChart plan={budget} startDay={result.startDay} tank={available === null ? null : craft.fuelKg} empty={dry.length > futures / 2 ? dry[Math.floor((futures - 1) / 2)] : null} unit={kilos ? "kg" : "m/s"} amount={amount}/>
    <p className="df-foot">The line adds up what it has used until each date, so it climbs faster while the Sun is active.{available !== null && tankFits(craft.fuelKg!, amount(budget.total.high)) && " The tank is empty where it crosses the horizontal line."} The range is not a hard limit, because on past dates it was exceeded {check.over_highest_percent}% of the time. To be safe in 19 out of 20 cases, set aside <strong>{kilos ? `${mass(amount(reserve))} (${speed(reserve)})` : speed(reserve)}</strong>. This only counts drag, not collision avoidance or the final descent.</p>
  </Card>;
}

/** "Yes", "No" or in how many of the scenarios. */
function Answer({ n, of }: { n: number; of: number }) {
  return <span className={`df-answer ${n === of ? "is-yes" : n === 0 ? "is-no" : "is-some"}`}>{n === of ? <Check size={15} aria-hidden="true"/> : n === 0 ? <X size={15} aria-hidden="true"/> : <CircleAlert size={14} aria-hidden="true"/>}{n === of ? "Yes" : n === 0 ? "No" : `In ${n} of ${of}`}</span>;
}
function Trade({ context, pick }: { context: Context; pick: ((altitudeKm: number) => void) | null }) {
  const { result, craft, flying } = context, { trade, orbit, futures } = result, kilos = craft.massKg !== null, stay = duration(craft.years);
  const cell = (typical: string, range: string) => { const other = unlessSame(range, typical); return <td>{sentence(typical)}{other && <small>{other}</small>}</td>; };
  const amount = (dv: number) => kilos ? mass(propellantFor(dv, craft.massKg!, craft.ispS)) : speed(dv);
  const partly = trade.map(row => [row.clears, craft.thrust ? row.covered ?? 0 : row.lasts]).flat().find(n => n > 0 && n < futures);
  return <Card title="What if it flew higher or lower?" lead={<Rich>{tradeLead(result, craft)}</Rich>}>
    <div className="df-scroll"><table className="df-table"><thead><tr><th scope="col">Altitude</th>
      {craft.thrust ? <>{flying && <th scope="col">To get there</th>}<th scope="col">{kilos ? "Propellant" : "Delta-v"} for {stay}</th>{result.available !== null && <th scope="col">Enough on board?</th>}<th scope="col">Falls after the mission in</th></>
        : <><th scope="col">Stays up for</th><th scope="col">Lasts the mission?</th></>}<th scope="col">Down within five years?</th></tr></thead>
      <tbody>{trade.map(row => {
        const here = row.altitudeKm === orbit.altitudeKm, can = pick && !here && row.altitudeKm >= LIMITS.altitudeKm[0] && row.altitudeKm <= LIMITS.altitudeKm[1];
        return <tr key={row.altitudeKm} className={here ? "is-here" : ""}>
          <th scope="row">{can ? <button type="button" onClick={() => pick(row.altitudeKm)} title="Use this altitude">{height(row.altitudeKm)}</button> : height(row.altitudeKm)}{here && <small>{pick ? "chosen" : "now"}</small>}</th>
          {craft.thrust && flying && <td>{here ? "—" : amount(row.move)}{row.wait !== null && row.wait <= 25 && <small>or wait {duration(row.wait)}</small>}</td>}
          {craft.thrust && cell(amount(row.total.typical), kilos ? massRange(row.total, craft) : speedRange(row.total))}
          {craft.thrust && row.covered !== null && <td><Answer n={row.covered} of={futures}/></td>}
          {cell(duration(row.years.typical), durationRange(row.years))}
          {!craft.thrust && <td><Answer n={row.lasts} of={futures}/></td>}
          <td><Answer n={row.clears} of={futures}/></td></tr>;
      })}</tbody></table></div>
    <p className="df-foot">Small figures are the range of the six solar scenarios{result.doubt > 1 && ", widened by what we do not know about its drag"}{craft.thrust && flying && trade.some(row => row.wait !== null && row.wait <= 25) && ", or how long drag would take to bring it down"}.{partly !== undefined && ` “In ${partly} of ${futures}” means that it happens in ${partly} of those ${futures} scenarios.`}{pick && " Choose an altitude to see everything for it."}</p>
  </Card>;
}

function Decay({ result, craft, flying, sun, check }: Context) {
  // Only a satellite that is up and boosts has both. A mission in design always counts from its end.
  const choice = flying && craft.thrust, [picked, setPicked] = useState<"now" | "after">("now"), when = choice ? picked : craft.thrust ? "after" : "now";
  const decay = result[when], { startDay, limitDay, falls, clears, disposalKm } = decay, { futures, orbit, endDay, doubt } = result;
  const ordered = useMemo(() => orderedFalls(falls, sun, startDay), [falls, sun, startDay]), first = ordered[0], last = ordered[ordered.length - 1];
  const down = disposalKm === null ? 0 : deltaV((orbit.altitudeKm + disposalKm) / 2, (orbit.altitudeKm - disposalKm) * 1000), today = choice && when === "now";
  const marks = [...(craft.thrust ? [] : [{ day: endDay, label: flying ? `In ${duration(craft.years)}` : "Mission ends" }]), { day: limitDay, label: "Five-year limit" }];
  return <Card title={choice ? "When would it fall without boosts?" : craft.thrust ? "When will it fall after the mission?" : "When will it fall?"} lead={<Rich>{fallLead(decay, craft, today, orbit.altitudeKm, doubt)}</Rich>}>
    {choice && <div className="df-switch is-small" role="group" aria-label="When does it stop boosting?"><button type="button" aria-pressed={when === "now"} onClick={() => setPicked("now")}>If boosts stop today</button><button type="button" aria-pressed={when === "after"} onClick={() => setPicked("after")}>If they stop in {monthYear(endDay)}</button></div>}
    {first.reentry !== null && <>
      <div className="df-legend"><Key kind="first">Falls first, with a Sun like that {first.years}{doubt > 1 && " and more drag than usual"}</Key><Key kind="line">Falls last, with a Sun like that {last.years}{doubt > 1 && " and less drag than usual"}</Key><Key kind="rest">The other four scenarios</Key></div>
      <FallChart falls={ordered} sun={sun} startDay={startDay} marks={marks}/>
      <p className="df-foot">Each line is a solar scenario. The more active the Sun, the denser the air and the sooner it falls. Below about 180 km the air is so thick that it has only days left, and there it re-enters.{doubt === 1 && check && orbit.altitudeKm <= 650 && ` The spread comes from the Sun and hardly from the model. With the real Sun, the altitude lost over ${check.years} years was typically within ${check.median_error_percent}% of what the model gives, on ${check.orbits} orbits that we checked.`}{orbit.altitudeKm > 650 && " From this high the fall takes decades, and errors in the model matter as much as the Sun, so take the dates as a rough guide."}</p></>}
    <p className="df-foot">Satellites in low orbit are usually asked to re-enter within five years after their mission ends, which is by {monthYear(limitDay)}{today ? " if it ended today" : ""}. {clears === 0 ? `Here that does not happen in any of the solar scenarios.` : `Here that happens in ${inScenarios(clears, futures)}.`}{disposalKm !== null && (craft.thrust
      ? <> To be sure, it would have to finish at {height(disposalKm)} or lower. Going down there takes about {craft.massKg ? <>{mass(propellantFor(down, craft.massKg, craft.ispS))} of propellant ({speed(down)})</> : speed(down)}, or less if only the lowest point of the orbit is lowered.</>
      : !flying && <> To be sure, it would have to start at {height(disposalKm)} or lower.</>)} The rule applies to satellites licensed in the United States and to new ESA missions.</p>
  </Card>;
}

function Storm({ result, craft, solar }: Context) {
  const { storm } = result, fuel = craft.thrust && craft.massKg;
  return <Card title="If a storm like May 2024 hit today" lead="A geomagnetic storm heats the upper atmosphere for a few days, and satellites suddenly meet more air. The one of 10–13 May 2024 was the strongest in two decades.">
    <div className="df-storm">
      <div><strong>{metres(storm.extra.typical)}</strong><span>of extra altitude lost in four days</span></div>
      <div><strong>{metres(storm.ahead.typical * 1000)}</strong><span>ahead of its predicted position</span></div>
      {craft.thrust && <div><strong>{fuel ? mass(propellantFor(storm.dv, craft.massKg!, craft.ispS)) : speed(storm.dv)}</strong><span>{fuel ? "of propellant to climb back" : "to climb back"}</span></div>}
    </div>
    <p className="df-foot">{craft.thrust ? "A storm costs little propellant. What it spoils is the predicted position," : "What a storm spoils is the predicted position,"} so contact times, pointing and collision checks need fresh orbit data for several days. These figures are scaled to what {solar.storm.satellites} satellites really lost in that storm. The quarter of them that suffered most lost at least {Math.round((solar.storm.measured_over_model[2] / solar.storm.measured_over_model[1] - 1) * 100)}% more.</p>
  </Card>;
}
