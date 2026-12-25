/** Numbers and sentences of the drag forecast, kept apart from the page so they can be tested.
 * Sentences mark what goes in bold with double asterisks. */
import { propellantFor } from "./drag-model";
import { meanLoss, type Past, type SatelliteFit, type Spread } from "./drag-forecast";
import type { Craft, Decay, Result } from "./drag-plan";
import type { DragEstimate, Kind, Usual } from "./drag-source";

const DAY_MS = 86_400_000;
/** Keeps a number and its unit on the same line. */
const NB = "\u00a0";
const date = (day: number, options: Intl.DateTimeFormatOptions) => new Date(day * DAY_MS).toLocaleDateString("en-GB", { timeZone: "UTC", ...options }).replaceAll(" ", NB);
export const shortDay = (day: number) => date(day, { day: "numeric", month: "short" });
export const fullDay = (day: number) => date(day, { day: "numeric", month: "short", year: "numeric" });
export const monthYear = (day: number) => date(day, { month: "short", year: "numeric" });

/** `digits` significant digits, thousands separators, no trailing zeros. Two are enough for an estimate. */
export function tidy(value: number, digits = 2): string {
  return Number.isFinite(value) ? Number(value.toPrecision(digits)).toLocaleString("en-GB", { maximumFractionDigits: 8 }) : "—";
}
/** A value as the user typed it. */
export const exact = (value: number, unit: string) => `${value.toLocaleString("en-GB", { maximumFractionDigits: 4 })}${NB}${unit}`;
/** Picks the unit after rounding, so that 0.996 kg reads 1 kg and not 1,000 g. */
const scaled = (value: number, units: readonly (readonly [factor: number, unit: string])[]) => {
  const rounded = Number(value.toPrecision(2)), [factor, unit] = units.find(([size]) => rounded >= size) ?? units[units.length - 1];
  return `${tidy(value / factor)}${NB}${unit}`;
};
export const mass = (kg: number) => scaled(kg, [[1, "kg"], [1e-3, "g"]]);
export const speed = (metresPerSecond: number) => `${tidy(metresPerSecond)}${NB}m/s`;
export const force = (newtons: number) => scaled(newtons, [[1, "N"], [1e-3, "mN"], [1e-6, "µN"]]);
/** Distances from centimetres to kilometres, for altitude losses and position errors. */
export const metres = (value: number) => scaled(value, [[1000, "km"], [1, "m"], [0.01, "cm"]]);
export const height = (altitudeKm: number) => `${Math.round(altitudeKm).toLocaleString("en-GB")}${NB}km`;

export function duration(years: number): string {
  if (!Number.isFinite(years)) return `over 100${NB}years`;
  if (years >= 1.95) return `${tidy(years)}${NB}years`;
  const months = Math.round(years * 12), days = Math.max(1, Math.round(years * 365.25));
  return years * 12 >= 1.5 ? `${months}${NB}months` : `${days}${NB}${days === 1 ? "day" : "days"}`;
}
/** "8.3 to 14 years", with a single unit when both ends share it. */
function range(low: string, high: string): string {
  const [a, unitA] = low.split(NB), [, unitB] = high.split(NB);
  return low === high ? low : unitA === unitB && /^\d/.test(low) && /^\d/.test(high) ? `${a} to ${high}` : `${low} to ${high}`;
}
export const durationRange = (spread: Spread) => range(duration(spread.low), duration(spread.high));
export const speedRange = (spread: Spread) => range(speed(spread.low), speed(spread.high));
export const metresRange = (spread: Spread) => range(metres(spread.low), metres(spread.high));
export const massRange = (spread: Spread, craft: Craft) => range(...[spread.low, spread.high].map(dv => mass(propellantFor(dv, craft.massKg!, craft.ispS))) as [string, string]);
/** The range, or nothing when it would only repeat the typical value. */
export const unlessSame = (text: string, typical: string) => text === typical ? null : text;

/** "between 52 and 87 kg" out of "52 to 87 kg". */
export const between = (text: string) => text.includes(" to ") ? `between ${text.replace(" to ", " and ")}` : text;

const words = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight"];
export const word = (n: number) => words[n] ?? String(n);
/** "all six solar scenarios", "none of the six…" or "four of the six…". */
export const inScenarios = (n: number, of: number) => n === of ? `all ${word(of)} solar scenarios` : `${word(n)} of the ${word(of)} solar scenarios`;
/** How likely something is when it happens in `n` of `of` possible futures. */
export const likelihood = (n: number, of: number) => n === of ? "Yes" : n === 0 ? "No" : n > of / 2 ? "Likely" : n < of / 2 ? "Unlikely" : "Even odds";
const YEAR_DAYS = 365.25;
const yearOf = (day: number) => new Date(day * DAY_MS).getUTCFullYear();

/** When it re-enters: the typical date, and how early or late it could be. Null when it outlasts a century. */
export function fallDates(decay: Pick<Decay, "startDay" | "years">): { typical: string; /** The latest date is null beyond a century. */ first: string; last: string | null; others: string } | null {
  const { low, typical, high } = decay.years;
  if (typical > 100) return null;
  // Months mean nothing when the date is decades away, and say too little when it is weeks away.
  const when = (years: number) => { const day = decay.startDay + years * YEAR_DAYS; return typical < 0.25 ? fullDay(day) : low < 6 ? monthYear(day) : String(yearOf(day)); };
  const middle = when(typical), first = when(low), last = Number.isFinite(high) ? when(high) : null;
  return { typical: middle, first, last, others: [first !== middle && `as early as ${first}`, last === null ? "after more than a century" : last !== middle && `as late as ${last}`].filter(Boolean).join(" or ") };
}

/** "Mar to May 2027" or "25 to 28 Dec 2026", without repeating what both dates share. */
export function datesBetween(first: string, last: string): string {
  if (first === last) return last;
  const a = first.split(NB), b = last.split(NB);
  let own = a.length;
  while (own > 1 && a[own - 1] === b[b.length - a.length + own - 1]) own--;
  return `${a.slice(0, own).join(NB)} to ${last}`;
}

/** What makes the range wide. */
const reason = ({ doubt }: Pick<Result, "doubt">) => doubt > 1 ? "Depending on the Sun and on how much drag it really feels" : "Depending on the Sun";

export type Verdict = { title: string; text: string; /** Whether it can afford it. */ check: { good: boolean; text: string } | null };

/** The answer in plain words: what the satellite loses, what that costs, and whether it can afford it.
 * `known` is false while we cannot tell whether it boosts, because its past orbits are missing. */
export function verdict(name: string, flying: boolean, craft: Craft, result: Result, known = true): Verdict {
  const { budget, outlook, empty, now, futures, endDay } = result, orbit = height(result.orbit.altitudeKm), mission = duration(craft.years);
  const loss = outlook && `about ${metres(meanLoss(outlook))} of altitude a day`, soon = outlook?.reentry == null ? null : fallDates(now)?.typical;
  const losing = !loss ? null : craft.thrust || !known ? `Without boosts, ${name} would ${soon ? `fall around ${soon}` : `lose ${loss}`}` : soon ? `${name} will fall around ${soon}` : `${name} is losing ${loss}`;
  if (!craft.thrust) {
    const dates = fallDates(now), fallen = futures - result.lasts;
    return { title: losing ?? (dates ? `From ${orbit}, it stays in orbit for about ${duration(now.years.typical)}` : `From ${orbit}, it stays in orbit for over a century`),
      text: soon ? `It is at ${orbit} and loses ${loss}, more and more as the air gets thicker. ${dates!.others ? `${reason(result)}, it could re-enter the atmosphere ${dates!.others}.` : ""}`.trim() : dates ? `Without boosts, it ${known ? "will" : "would"} keep falling until it burns up in the atmosphere, around ${dates.typical}. ${dates.others ? `${reason(result)}, that could happen ${dates.others}.` : ""}`.trim()
        : "Without boosts, it would stay up for more than a century.",
      check: soon ? null : { good: fallen === 0, text: fallen === 0 ? `It stays up ${flying ? `for the next ${mission}` : `for the ${mission} of the mission`} in ${inScenarios(futures, futures)}.`
        : `It falls before ${flying ? `${monthYear(endDay)}, the ${mission} you ask for,` : `the ${mission} of the mission are over`} in ${inScenarios(fallen, futures)}.` } };
  }
  const fuel = craft.massKg ? mass(propellantFor(budget.total.typical, craft.massKg, craft.ispS)) : null;
  const need = `Staying at ${orbit} for ${flying ? "another " : ""}${mission} takes about ${speed(budget.total.typical)}`;
  const sun = `${reason(result)}, it could be ${between(fuel ? massRange(budget.total, craft) : speedRange(budget.total))}.`;
  let check: Verdict["check"] = null;
  if (result.available !== null) {
    const dry = emptyDays(empty), tank = `The ${exact(craft.fuelKg!, "kg")} of propellant on board`;
    check = dry.length ? { good: false, text: `${tank} would run out early in ${inScenarios(dry.length, futures)}, the first in ${monthYear(dry[0])}.` }
      : { good: true, text: `${tank} is enough in ${inScenarios(futures, futures)}, ${result.available < reserveOf(result) ? "although with little margin" : "with margin to spare"}.` };
  }
  return losing ? { title: losing, text: `${need}${fuel ? `, or ${fuel} of propellant` : ""}. ${sun}`, check }
    : { title: need, text: `${fuel ? `That is ${fuel} of propellant. ` : ""}${sun}`, check };
}
const emptyDays = (empty: Result["empty"]) => empty.filter((day): day is number => day !== null).sort((a, b) => a - b);
/** Delta-v that has covered 19 out of 20 past cases. */
export const reserveOf = (result: Result) => result.budget.total.high * Math.max(1, result.budget.check.highest_factor_95);

/* ---------- What each card is about ---------- */

/** What it has done so far and how much the Sun has to do with it. `holds` tells whether its boosts make up for drag, and
 * `wide` whether its orbit goes up and down so much that its mean altitude is not where it flies. */
export function pastLead(past: Past, holds: boolean, today: number, wide = false): string {
  const [flew, flown, stayed] = wide ? ["Its mean altitude was", "its mean altitude has been", "Its mean altitude has stayed"] : ["It flew", "it has flown", "It has stayed"];
  const since = yearOf(past.first.day), now = height(past.last.altitudeKm), { lowKm, highKm, quiet, active } = past;
  // While it climbed to its orbit after the launch it was lower, and the chart shows it.
  const lowest = past.points.every(point => point.altitudeKm === null || point.altitudeKm > past.last.altitudeKm - 1);
  const steady = highKm - lowKm <= 5 && Math.abs(past.last.altitudeKm - highKm) <= 5;
  // Without public orbits for a month it has probably come down, or nobody follows it any more.
  const path = today - past.last.day > 30 ? `${flew} as high as ${height(highKm)}, and its last public orbit, from ${monthYear(past.last.day)}, was at **${now}**.`
    : steady ? `${stayed} at about **${now}** since ${since}${holds ? ", because its boosts win back what drag takes" : ""}.`
    : `Since ${since} ${flown} ${past.last.altitudeKm <= lowKm + 1 ? `as high as ${height(highKm)}, and it is now at **${now}**${lowest ? ", the lowest so far" : ""}` : `between ${Math.round(lowKm)} and ${height(highKm)}, and it is now at **${now}**`}.${holds ? " Its boosts win back what drag takes." : ""}`;
  if (!quiet || !active) return path;
  const climb = active.altitudeKm - quiet.altitudeKm;
  const other = climb >= 10 ? `, even though it was flying ${height(climb)} higher` : climb <= -10 ? `, although it was also flying ${height(-climb)} lower` : "";
  return `${path} How much it loses depends above all on the Sun. ${holds ? "Between boosts it" : "It"} lost **${metres(quiet.fall)} a day in ${quiet.year}**, when the Sun was ${quiet.f107 < 85 ? "quiet" : "calmer"}, and **${metres(active.fall)} a day in ${active.year}**, when it was ${active.f107 >= 150 ? "very active" : "active"}${other}.`;
}

/** What "falling" means, when it happens and why the date is uncertain. */
export function fallLead(decay: Decay, craft: Craft, today: boolean, altitudeKm: number, doubt: number): string {
  const dates = fallDates(decay), would = craft.thrust && today ? "would" : "will";
  const start = !craft.thrust ? "Nothing pushes it back up, so drag will bring it down little by little until it re-enters the atmosphere and burns up."
    : today ? "This is what would happen if its boosts stopped today. Drag would bring it down little by little until it re-entered the atmosphere and burned up."
    : `When the mission ends, in ${monthYear(decay.startDay)}, nothing pushes it back up any more. Drag brings it down little by little until it re-enters the atmosphere and burns up.`;
  return `${start} ${dates ? `That ${would} happen around **${dates.typical}**${dates.others ? `, but it could be ${dates.others}, because nobody knows how active the Sun will be${doubt > 1 ? " and its own drag is an estimate" : ""}` : ""}.` : `From ${height(altitudeKm)} that ${would} take **more than a century**.`}`;
}

/** Why it needs propellant, how much, and until when the tank lasts. */
export function propellantLead(result: Result, craft: Craft): string {
  const { total } = result.budget, { futures } = result, stay = `Drag pulls it down all the time, so its engine has to push it back up. Staying at ${height(result.orbit.altitudeKm)} until ${monthYear(result.endDay)} takes about`;
  if (!craft.massKg) return `${stay} **${speed(total.typical)}** of delta-v, the change of speed its engine has to give. ${reason(result)}, it could be ${between(speedRange(total))}. Add its mass to see it in kilograms.`;
  const need = `${stay} **${mass(propellantFor(total.typical, craft.massKg, craft.ispS))}** of propellant. ${reason(result)}, it could be ${between(massRange(total, craft))}.`;
  if (result.available === null) return `${need} Add the propellant on board to see how long it lasts.`;
  const dry = emptyDays(result.empty), tank = `The ${exact(craft.fuelKg!, "kg")} on board`;
  return `${need} ${!dry.length ? `${tank} is enough in ${inScenarios(futures, futures)}.`
    : dry.length === futures ? `${tank} would last until about **${monthYear(dry[Math.floor((futures - 1) / 2)])}**, or only until ${monthYear(dry[0])} with a more active Sun.`
    : `${tank} would run out before the end in ${inScenarios(dry.length, futures)}, the first in **${monthYear(dry[0])}**.`}`;
}

/** What is gained and lost by flying at another altitude. */
export function tradeLead(result: Result, craft: Craft): string {
  const { limits, futures } = result, all = inScenarios(futures, futures);
  const rule = `it is usually asked to do so within five years`;
  if (!craft.thrust) return `Higher up the air is thinner, so it stays up longer. But once the mission ends ${rule.replace("do so", "fall")}.${limits ? both(limits, all, `last the ${duration(craft.years)} of the mission`, `it lasts the ${duration(craft.years)} of the mission`) : ""}`;
  const start = `Higher up the air is thinner, so it needs less propellant to stay there. In return, it takes longer to fall once the mission ends, and ${rule}.`;
  if (!limits) return `${start} Moving there costs propellant too, although to come down it can also wait for drag to do it.`;
  if (result.available === null) return `${start}${limits.toKm ? ` To fall in time in ${all}, it has to end the mission at **${height(limits.toKm)}** or lower.` : ""}`;
  return `${start}${both(limits, all, `make ${exact(craft.fuelKg!, "kg")} last`, `${exact(craft.fuelKg!, "kg")} on board is enough`)}`;
}
/** The altitudes that complete the mission and fall in time. */
function both({ fromKm, toKm }: NonNullable<Result["limits"]>, all: string, complete: string, completes: string): string {
  if (fromKm === null) return ` To ${complete} in ${all}, it would have to fly above 1,200${NB}km.`;
  if (toKm === null) return ` To ${complete} in ${all}, it has to fly at **${height(fromKm)}** or higher.`;
  if (fromKm <= toKm) return ` ${fromKm > 250 ? `**Between ${Math.round(fromKm)} and ${height(toKm)}**` : `At **${height(toKm)} or lower**`}, ${completes} and it falls in time in ${all}.`;
  return ` **No altitude meets both** in ${all}. To ${complete} it has to fly at ${height(fromKm)} or higher, and to fall in time, at ${height(toKm)} or lower.`;
}

/* ---------- Where the drag of the satellite comes from ---------- */

const percent = (spread: number) => `${Math.round(spread * 100)}%`;
/** Why its own orbit does not show its drag. Null while it is still being read. */
const obstacle = (fit: Pick<SatelliteFit, "problem"> | null) => !fit ? null
  : fit.problem === "short" ? "It has been up for too little time to measure its drag." : "It corrects its orbit too often to measure its drag from public data.";

/** Says where the number comes from and how far it can be off. */
export function sourceOf(estimate: DragEstimate, fit: Pick<SatelliteFit, "problem" | "method" | "usedMonths"> | null, kind: Kind | null, usual: Pick<Usual, "typical">): { title: string; /** Why it is not measured on its own orbit. */ why?: string; text: string } {
  const { source, spread } = estimate;
  if (source === "size") return { title: "Drag from the mass and area you entered", text: "Its frontal area changes when it turns, so the real drag can differ by 30% or more." };
  if (source === "measured") return { title: "Drag measured on its own orbit", text: fit?.method === "recent" ? `In the last ${Math.round(fit.usedMonths * 30.4375 / 10) * 10} days it has lost altitude in step with the air, so we can tell how much drag it feels.`
    : fit?.method === "boosts" ? "It boosts too often to watch it fall, so we add up the altitude its boosts win back." : "We compare what it lost between boosts in the last three years with the density of the air it met." };
  const why = obstacle(fit) ?? "Its past orbits are not available, so its own drag is not measured yet.";
  if (source === "kin" && kind) return { title: "Drag of other satellites like it", why, text: `We use what ${kind.family.satellites} other ${kind.family.label} satellites lost at the same height once they stopped boosting. Two out of three were within ${percent(spread!)} of this.` };
  return { title: "Drag of a usual satellite", why, text: `We use the middle value of ${usual.typical.satellites} satellites chosen at random. Two out of three feel between ${between(`${tidy(usual.typical.low / usual.typical.coefficient)} to ${tidy(usual.typical.high / usual.typical.coefficient)}`).replace("between ", "")} times this. Its mass and frontal area would narrow it down.` };
}
