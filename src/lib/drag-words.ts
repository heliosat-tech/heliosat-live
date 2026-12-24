/** Numbers and sentences of the drag forecast, kept apart from the page so they can be tested. */
import { propellantFor } from "./drag-model";
import type { Spread } from "./drag-forecast";
import type { Craft, Result } from "./drag-plan";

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

const words = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const count = (n: number, of: number) => `${words[n] ?? n} of the ${words[of] ?? of} solar scenarios`;
/** "It lasts in every solar scenario", with the verb that fits how many of them there are. */
export const inScenarios = (n: number, of: number, does: string, doesNot: string) => n === of ? `${does} in every solar scenario` : n === 0 ? `${doesNot} in any solar scenario` : `${does} in ${count(n, of)}`;
const YEAR_DAYS = 365.25;

export type Verdict = { title: string; text: string; /** Whether it can afford it. */ check: { good: boolean; text: string } | null };

/** The answer in plain words: what the satellite loses, what that costs, and whether it can afford it. */
export function verdict(name: string, flying: boolean, craft: Craft, result: Result): Verdict {
  const { budget, outlook, empty, now, futures } = result, orbit = height(result.orbit.altitudeKm), mission = duration(craft.years);
  const losing = outlook ? `${name} could lose about ${metres(outlook.days[outlook.days.length - 1].drop / outlook.days.length)} per day without boosts` : null;
  if (!craft.thrust) {
    const long = now.years.typical > 100, when = (years: number) => now.years.low < 4 ? monthYear(result.startDay + years * YEAR_DAYS) : String(new Date((result.startDay + years * YEAR_DAYS) * DAY_MS).getUTCFullYear());
    const [first, middle, final] = long ? [] : [when(now.years.low), when(now.years.typical), Number.isFinite(now.years.high) ? when(now.years.high) : null];
    const other = [first !== middle && `as early as ${first}`, final === null ? "much later if the Sun stays quiet" : final !== middle && `as late as ${final}`].filter(Boolean).join(" or ");
    return { title: losing ?? (long ? `From ${orbit}, it stays in orbit for over a century` : `From ${orbit}, it stays in orbit for about ${duration(now.years.typical)}`),
      text: long ? "Without thrust, it would stay up for more than a century." : `Without thrust, it re-enters around ${middle}${other ? `. Depending on the Sun, that could happen ${other}` : ", across all six scenarios"}.`,
      check: { good: result.lasts === futures, text: `${flying ? inScenarios(result.lasts, futures, `It stays up for the next ${mission}`, `It does not stay up for the next ${mission}`)
        : inScenarios(result.lasts, futures, `It lasts the ${mission} of mission`, `It does not last the ${mission} of mission`)}.` } };
  }
  const fuel = craft.massKg ? mass(propellantFor(budget.total.typical, craft.massKg, craft.ispS)) : null;
  const need = `Holding ${orbit} for ${flying ? "another " : ""}${mission} takes about ${speed(budget.total.typical)}`;
  const sun = `Depending on the Sun, it could be anywhere from ${fuel ? massRange(budget.total, craft) : speedRange(budget.total)}.`;
  let check: Verdict["check"] = null;
  if (result.available !== null) {
    const dry = empty.filter((day): day is number => day !== null).sort((a, b) => a - b), tank = `The ${exact(craft.fuelKg!, "kg")} of propellant on board`;
    check = dry.length ? { good: false, text: `${tank} would run out early in ${dry.length === futures ? "every solar scenario" : count(dry.length, futures)}, the first in ${monthYear(dry[0])}.` }
      : result.available < reserveOf(result) ? { good: true, text: `${tank} is enough in every solar scenario, although with little margin.` }
      : { good: true, text: `${tank} is enough in every solar scenario, with margin to spare.` };
  }
  return losing ? { title: losing, text: `${need}${fuel ? `, or ${fuel} of propellant` : ""}. ${sun}`, check }
    : { title: need, text: `${fuel ? `That is ${fuel} of propellant. ` : ""}${sun}`, check };
}
/** Delta-v that has covered 19 out of 20 past cases. */
export const reserveOf = (result: Result) => result.budget.total.high * Math.max(1, result.budget.check.highest_factor_95);
