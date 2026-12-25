/** What the summary of a satellite says, in plain words and apart from the page, so that it can be tested.
 * Key figures go between double asterisks, as in drag-words.ts. */
import { YEAR_DAYS } from "./drag-forecast";
import { datesBetween, duration, exact, fallDates, fullDay, height, metres, monthYear, tidy, word } from "./drag-words";
import type { EventKind } from "./orbit-history";
import type { SatelliteSummary, SummaryEvent } from "./satellite-summary";

export type Tone = "good" | "note" | "bad" | "off";
/** A fall further away than this is nothing to worry about yet. */
const SLOW_YEARS = 25;
const yearsTo = (day: number | null, today: number) => day === null ? Infinity : (day - today) / YEAR_DAYS;
const slowly = ({ fall, today }: Pick<SatelliteSummary, "fall" | "today">) => yearsTo(fall?.typical ?? null, today) > SLOW_YEARS;

/** What it is doing, in two or three words. */
export function stateOf(summary: Pick<SatelliteSummary, "state" | "fall" | "today" | "perigeeKm" | "apogeeKm">): { label: string; tone: Tone } {
  switch (summary.state) {
    case "holding": return { label: "Holding its altitude", tone: "good" };
    case "climbing": return { label: "Climbing", tone: "good" };
    case "falling": return slowly(summary) ? { label: "Coming down slowly", tone: "off" } : { label: "Coming down", tone: "note" };
    case "reentering": return { label: "About to re-enter", tone: "bad" };
    case "gone": return { label: "No longer in orbit", tone: "off" };
    case "high": return { label: elongated(summary) ? "Elongated orbit" : "Too high for drag", tone: "off" };
    case "unknown": return { label: "Not known yet", tone: "off" };
  }
}

/** "NORAD 44714 · Starlink V1.0 · 260 kg". The number is left out when it is already the name. */
export const identity = (id: number, name: string, summary: Pick<SatelliteSummary, "model" | "massKg"> | null) =>
  [name !== `NORAD ${id}` && `NORAD ${id}`, summary?.model, summary?.massKg && exact(summary.massKg, "kg")].filter(Boolean).join(" · ");
/** An orbit that goes into the air and far out of it. Its drag is real, but our table is for near-circular orbits. */
export const elongated = ({ perigeeKm, apogeeKm }: Pick<SatelliteSummary, "perigeeKm" | "apogeeKm">) => perigeeKm < 1500 && apogeeKm - perigeeKm > 600;

/** "460 to 1,474 km" for an orbit whose height changes so much in each lap that its mean altitude is misleading. With 200 km from the
 * lowest to the highest point, one at 450 to 650 km already feels between 1.6 and 2.2 times the drag of a round orbit. */
export const rangeOf = ({ altitudeKm, perigeeKm, apogeeKm }: Pick<SatelliteSummary, "altitudeKm" | "perigeeKm" | "apogeeKm">): string | null =>
  apogeeKm - perigeeKm > Math.max(200, altitudeKm / 10) ? `${Math.round(perigeeKm).toLocaleString("en-GB")} to ${height(apogeeKm)}` : null;

/** Altitude changes under this many kilometres are noise in the public orbit. */
const NOISE_KM = 0.01;
/** "8.8 km lower than a month ago", from the last month or, when nothing shows in it, from the last year. In a table, "Down 8.8 km in a month". */
export function change({ month, year }: Pick<SatelliteSummary, "month" | "year">, brief = false): string | null {
  const [km, time] = month !== null && Math.abs(month) >= NOISE_KM ? [month, "a month"] : year !== null && Math.abs(year) >= NOISE_KM ? [year, "a year"] : [0, ""], size = metres(Math.abs(km) * 1000);
  return !time ? null : brief ? `${km < 0 ? "Down" : "Up"} ${size} in ${time}` : `${size} ${km < 0 ? "lower" : "higher"} than ${time} ago`;
}
/** For one that holds its altitude, where only a kilometre or more is worth telling. One that boosts now and then goes up and down
 * all the time, so for that one it has to be more than two of its usual boosts. */
export function shift({ month, year, boosts }: Pick<SatelliteSummary, "month" | "year" | "boosts">, brief = false): string | null {
  const least = Math.max(1, 2 * (boosts?.metres ?? 0) / 1000), far = (km: number | null) => km !== null && Math.abs(km) >= least ? km : null;
  return change({ month: far(month), year: far(year) }, brief);
}
const inLast = (years: number) => years >= 1.95 ? `the last ${word(Math.round(years))} years` : `the last ${duration(years)}`;

/** What it is doing and how we can tell. */
export function doing(summary: SatelliteSummary): string {
  const { state, altitudeKm, boosts, climbed, lowered, stopped, day, partial } = summary, now = `**${height(altitudeKm)}**`, since = state === "holding" ? shift(summary) : change(summary), range = rangeOf(summary);
  // In an orbit that goes up and down a lot, the air near its lowest point does most of the work.
  const wide = `Its orbit goes from **${range}**, and most of its drag comes from the low end.${since ? ` Its mean altitude is ${since}.` : ""}`, at = range ? wide : `It is at ${now}${since ? `, ${since}` : ""}.`;
  switch (state) {
    case "holding": return `It is holding its altitude${range ? `. ${wide}` : ` at ${now}${since ? `, ${since}` : ""}.`} ${boosts ? `We have seen **${boosts.count} ${boosts.count === 1 ? "boost" : "boosts"}** in ${inLast(boosts.years)}, the latest on ${fullDay(boosts.last)}.`
      : "Its engine makes up for drag little by little, in steps too small to tell apart."}`;
    case "climbing": return `It is climbing with its engine. ${at}`;
    case "falling": return `It is coming down${slowly(summary) ? ", but very slowly" : ""}. ${at} ${lowered ? `It has come down ${height(lowered)} in the last year, far more than drag explains, so it was probably lowered on purpose.${stopped === null ? "" : ` Nothing has made up for drag since about ${monthYear(stopped)}.`}`
      : stopped !== null ? `It used to hold its altitude, but nothing has made up for drag since about **${monthYear(stopped)}**.`
      : boosts ? `Its boosts do not make up for what drag takes. The latest was on ${fullDay(boosts.last)}.` : climbed !== null ? "It has gone up a few times in the last two years, but that is very little next to what drag takes." : "We have seen no boosts in the last two years."}`;
    case "reentering": return `It is about to re-enter. Its last public orbit, from ${fullDay(day)}, was at ${now}, where the air is so thick that a satellite has only days left.`;
    case "gone": return `It is no longer in orbit. Its last public orbit, from ${fullDay(day)}, was at ${now}, so it has most likely re-entered since.`;
    case "high": return elongated(summary) ? `Its orbit goes from **${range}**. We can only work out the drag of near-circular orbits.`
      : `It flies ${range ? `from **${range}** up` : `at ${now}`}, where there is hardly any air. Drag only matters below about 1,500${"\u00a0"}km.`;
    case "unknown": return `${at} ${partial ? "Its past orbits are not available right now, so we cannot tell yet whether it holds its altitude." : "It has been up for less than a month, so we cannot tell yet whether it holds its altitude."}`;
  }
}

/** Metres lost by the end of the forecast, or by the time it re-enters, and on an average day of it. */
export function lossOf({ outlook }: Pick<SatelliteSummary, "outlook">): { days: number; total: number; perDay: number; endDay: number; reenters: boolean } | null {
  const last = outlook?.days.at(-1);
  return outlook && last ? { days: outlook.days.length, total: last[1], perDay: last[1] / Math.max(0.1, outlook.reentry ?? outlook.days.length), endDay: last[0] + 1, reenters: outlook.reentry !== null } : null;
}
/** Where its drag comes from and, when it is not its own, why. Right after doing(), the reason may have just been given.
 * A summary never uses numbers entered by the user. */
export function dragFrom({ drag, state, partial }: Pick<SatelliteSummary, "drag" | "state" | "partial">, afterDoing = false): string | null {
  if (!drag) return null;
  if (drag.source !== "kin" && drag.source !== "typical") return "We measured its drag on its own orbit.";
  const why = afterDoing && state === "unknown" ? "For the same reason," : `${partial ? "Its past orbits are not available right now" : drag.problem === "short" ? "It has been up for too little time to measure its drag"
    : "Its own drag cannot be told apart from its manoeuvres"}, so`;
  return `${why} these figures ${drag.source === "kin" ? "come from other satellites like it." : "are for a typical satellite in its orbit. In its drag forecast you can enter its mass and area instead."}`;
}
/** What drag will do to it in the coming weeks. */
export function ahead(summary: SatelliteSummary): string | null {
  const loss = lossOf(summary), down = summary.state === "falling" || summary.state === "reentering";
  if (!loss) return null;
  if (loss.reenters) return `${down ? "It loses" : "Without boosts it would lose"} about **${metres(loss.perDay)} a day**, more and more as the air gets thicker. It ${down ? "will" : "would"} re-enter around **${fallOf(summary)!.typical}**.`;
  return down ? `Drag will take about **${metres(loss.perDay)} a day** from it, which adds up to **${metres(loss.total)}** by ${fullDay(loss.endDay)}.`
    : `Without boosts it would lose about **${metres(loss.perDay)} a day**, which adds up to **${metres(loss.total)}** by ${fullDay(loss.endDay)}.`;
}

/** When it would re-enter if nothing pushed it up any more. */
export function fallOf({ fall, today }: Pick<SatelliteSummary, "fall" | "today">): { typical: string; range: string | null; others: string; wait: string } | null {
  if (!fall) return null;
  const years = { low: yearsTo(fall.low, today), typical: yearsTo(fall.typical, today), high: yearsTo(fall.high, today) }, dates = fallDates({ startDay: today, years });
  if (!dates) return { typical: "In over a century", range: null, others: "", wait: "over a century" };
  return { typical: dates.typical, range: dates.first === dates.last ? null : dates.last ? datesBetween(dates.first, dates.last) : `${dates.first} to beyond a century`, others: dates.others, wait: duration(years.typical) };
}

/* ---------- Manoeuvres and other events ---------- */

/** Why a list of manoeuvres is empty. */
export const noManoeuvres = (low: boolean, name = "it") => low ? `We have not seen ${name} manoeuvre. Very small or very slow changes do not show in the public orbit.`
  : `We only look for manoeuvres in near-circular orbits below 1,500${"\u00a0"}km, which is where we have checked that we can tell them apart.`;

const size = (km: number | null) => km === null ? "" : metres(Math.abs(km) * 1000);
/** What happened, how much, and when. Days are counted from 1970-01-01 UTC. */
export function eventWords({ kind, start, end, da, di }: Omit<SummaryEvent, "kind"> & { kind: EventKind }): { title: string; when: string } {
  const by = (verb: string, amount: string) => amount ? `${verb} ${amount}` : verb;
  const title: Record<EventKind, string> = {
    raise: by("Raised by", size(da)), lower: by("Lowered by", size(da)), raising: by("Climbed", size(da)), descent: by("Came down", size(da)),
    pair: `Moved ${da === null ? "" : `${size(da)} ${da > 0 ? "up" : "down"} `}and came back`, plane: `Tilted its orbit${di === null ? "" : ` by ${tidy(Math.abs(di))}°`}`,
    decay: "Fell faster than usual", gap: `No public orbit for ${Math.max(1, Math.round(end - start))} days`, outlier: "Odd public orbit",
  };
  // A single step happens between two consecutive public orbits, so it has one date. The rest last for days.
  return { title: title[kind], when: end - start <= 2 ? fullDay(start) : datesBetween(fullDay(start), fullDay(end)) };
}

/* ---------- The whole fleet ---------- */

/** How the fleet is doing, in a sentence or two. Null for a single satellite, or while nothing is known. */
export function fleetLead(rows: readonly { name: string; summary: SatelliteSummary | null }[]): string | null {
  const known = rows.filter((row): row is { name: string; summary: SatelliteSummary } => row.summary !== null);
  if (rows.length < 2 || known.length < rows.length) return null;
  const count = (...states: SatelliteSummary["state"][]) => known.filter(({ summary }) => states.includes(summary.state)).length, total = word(rows.length);
  const holding = count("holding", "climbing"), falling = count("falling", "reentering"), unknown = count("unknown"), be = (n: number) => n === 1 ? "is" : "are";
  const every = rows.length === 2 ? "Both satellites" : `All ${total} satellites`;
  const up = holding === rows.length ? `${every} hold their altitude.` : falling === rows.length ? `${every} are coming down.`
    : unknown === rows.length ? `We cannot tell yet what your ${total} satellites are doing${known.every(({ summary }) => summary.partial) ? ", because their past orbits are not available right now" : ""}.`
    : !holding && !falling ? unknown ? `We cannot tell yet what **${word(unknown)}** of your ${total} satellites ${be(unknown)} doing.` : `Of your ${total} satellites, none feels much drag.`
    : `Of your ${total} satellites, ${[holding && `**${word(holding)}** ${holding === 1 ? "holds its altitude" : "hold their altitude"}`, falling && `**${word(falling)}** ${be(falling)} coming down`].filter(Boolean).join(" and ")}.${
      unknown ? ` We cannot tell yet about ${holding + falling + unknown === rows.length ? "the other " : ""}${word(unknown)}.` : ""}`;
  const next = known.flatMap(({ name, summary }) => { const day = summary.fall?.typical ?? null; return day === null || summary.state === "gone" ? [] : [{ name, summary, day, down: summary.state === "falling" || summary.state === "reentering" }]; })
    .sort((a, b) => Number(b.down) - Number(a.down) || a.day - b.day)[0];
  if (!next || yearsTo(next.day, next.summary.today) > SLOW_YEARS) return up;
  const date = fallOf(next.summary)!.typical;
  return `${up} ${next.down ? `${next.name} will be the first to fall, around **${date}**.` : `Without boosts, ${next.name} would be the first to fall, around **${date}**.`}`;
}
