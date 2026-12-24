/** What the Sun does to drag, in sentences made with the figures of drag-ahead. Key figures go between double asterisks. */
import { extraOf, lossAt, lostBetween, type CycleStep, type Loss } from "./drag-ahead";
import { metres, monthYear } from "./drag-words";
import { onDay } from "./space-weather-words";

const DAY_MS = 86_400_000;
/** In steps of five points, which is as much as anybody can tell. */
export const roughly = (share: number) => `${Math.round(share * 20) * 5}%`;

/** What storms add to drag at one altitude, now and in the days ahead. */
export function stormDrag(series: readonly Loss[], now: number, height: string): string | null {
  const here = lossAt(series, now);
  if (!here) return null;
  const extra = extraOf(here), ahead = series.filter(point => point.day > now), peak = ahead.reduce((best, point) => extraOf(point) > extraOf(best) ? point : best, here);
  const when = (day: number) => onDay(day * DAY_MS, now * DAY_MS), rises = extraOf(peak) >= Math.max(0.12, extra + 0.07), settled = ahead.find(point => point.day > peak.day && extraOf(point) < 0.1);
  if (extra < 0.075) return rises ? `Storms are not adding drag yet, but at ${height} they could raise it by about **${roughly(extraOf(peak))}** ${when(peak.day)}.` : "Storms are not adding drag to satellites in low orbit.";
  return `At ${height}, satellites meet about **${roughly(extra)} more drag** than without storms${rises ? `, and it could be **${roughly(extraOf(peak))}** ${when(peak.day)}` : settled ? `. That should wear off ${when(settled.day).replace(/^on |^/, "by ")}` : ""}.`;
}

/** Who the figures are about: "STARLINK-1008", or "a typical satellite" with its altitude apart. */
export type Subject = { name: string; altitude: string; /** Whether the name alone does not say where it flies. */ typical: boolean };
const whole = ({ name, altitude, typical }: Subject) => typical ? `${name} at ${altitude}` : name;

/** Days: storms. */
export function daysLead(who: Subject, series: readonly Loss[], now: number): string {
  const here = lossAt(series, now), why = "When the wind from the Sun picks up, it shakes the magnetic field of the Earth. That heats the upper air within hours, and drag stays high for a day or two.";
  if (!here) return why;
  const extra = extraOf(here);
  return `${why} Right now drag takes **${metres(here.loss)} a day** from ${whole(who)}, ${extra < 0.075 ? "with next to nothing due to storms" : `about **${roughly(extra)} more** than without storms`}. In the next three days it will take about **${metres(lostBetween(series, now, now + 3))}**.`;
}

/** What fills the place of a forecast that is missing. Null when nothing is. */
export function repeated(range: "days" | "weeks" | "years", official: boolean, blocks: boolean): string | null {
  return official || range === "years" ? null : range === "weeks" ? "NOAA’s forecast is not available right now, so this repeats the last 27 days."
    : blocks ? "NOAA’s long forecast is not available right now, so after its first three days this repeats the last 27." : "NOAA’s readings are not available right now, so this repeats the last 27 days.";
}

export type LeftOut = { name: string; why: "high" | "gone" | "reentering" | "unread" };
const WHY = { high: ["flies too high for drag to matter", "fly too high for drag to matter"], gone: ["is no longer in orbit", "are no longer in orbit"], reentering: ["is about to re-enter the atmosphere", "are about to re-enter the atmosphere"] };
const listed = (names: readonly string[]) => { const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names; return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown[0]; };
/** The satellites that a table of drag leaves out, with the reason of each one. */
export function leftOut(all: readonly LeftOut[]): string {
  return (["high", "gone", "reentering", "unread"] as const).flatMap(why => {
    const names = all.filter(item => item.why === why).map(item => item.name), many = names.length > 1;
    return !names.length ? [] : why === "unread" ? `The past orbits of ${listed(names)} could not be read.` : `${listed(names)} ${many ? "are" : "is"} not here because ${many ? "they" : "it"} ${WHY[why][many ? 1 : 0]}.`;
  }).join(" ");
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** Weeks: the light of the Sun. `flux` and `series` go day by day over as much time before `today` as after it. */
export function weeksLead(who: Subject, series: readonly Loss[], flux: readonly { day: number; value: number }[], today: number): string {
  const why = "Over weeks, what counts is how much ultraviolet light the Sun gives off, because it is what heats the upper air most. The F10.7 solar flux follows it";
  const next = flux.filter(point => point.day >= today), days = next.length, before = flux.filter(point => point.day < today && point.day >= today - days);
  if (!days || before.length < days) return `${why}.`;
  const lost = (from: number) => metres(series.reduce((sum, point) => point.day >= from && point.day < from + days ? sum + point.loss : sum, 0));
  return `${why}, and NOAA expects it to average **${Math.round(mean(next.map(point => point.value)))}** in the next ${days} days, against ${Math.round(mean(before.map(point => point.value)))} in the ${days} before. In that time, drag should take about **${lost(today)}** from ${whole(who)}, against ${lost(today - days)}.`;
}

/** Years: the solar cycle. */
export function yearsLead({ name, altitude }: Subject, { past, next }: { past: readonly CycleStep[]; next: readonly CycleStep[] }): string {
  const by = (steps: readonly CycleStep[], better: (a: number, b: number) => boolean) => steps.reduce((best, step) => better(step.loss.typical, best.loss.typical) ? step : best);
  const most = by(past, (a, b) => a > b), least = by(past, (a, b) => a < b), low = by(next, (a, b) => a < b);
  return `Over the years, drag follows the solar cycle, which lasts about 11 years. At ${altitude}, it would have taken **${metres(most.loss.typical)} a day** from ${name} in ${monthYear(most.day)}, but only **${metres(least.loss.typical)}** in ${monthYear(least.day)}. It should be at its lowest again around **${new Date(low.day * DAY_MS).getUTCFullYear()}**. Nobody knows how strong the cycle after that will be, so the band covers what the Sun did in the last six.`;
}
