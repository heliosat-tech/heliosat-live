/** The current public orbit of a satellite, next to the archive of its past ones. The archive can take a minute to answer
 * or be days behind, and CelesTrak gives the present orbit at once. */
import { altitudeFromRevolutions, EARTH_RADIUS_KM } from "./drag-model";
import { buildHistory, DAY_MS, parseTle, type HistoryPayload } from "./orbit-history";

export type CurrentTle = { name: string; line1: string; line2: string };

/** Mean, lowest and highest altitude (km) of the present orbit, worked out as everywhere else in the site. */
export function heightsOf(tle: Pick<CurrentTle, "line1" | "line2"> | null | undefined): { altitudeKm: number; perigeeKm: number; apogeeKm: number } | null {
  const set = tle && parseTle(tle.line1, tle.line2);
  if (!set) return null;
  const altitudeKm = altitudeFromRevolutions(set.n), swing = set.e * (altitudeKm + EARTH_RADIUS_KM);
  return { altitudeKm, perigeeKm: altitudeKm - swing, apogeeKm: altitudeKm + swing };
}
export const altitudeOf = (tle: Parameters<typeof heightsOf>[0]): number | null => heightsOf(tle)?.altitudeKm ?? null;

/** A record made of the present orbit alone, to stand in for the archive while it does not answer. */
export const historyOf = (id: number, { name, line1, line2 }: CurrentTle): HistoryPayload =>
  ({ ...buildHistory(id, [{ tle_line1: line1, tle_line2: line2, data_source: "celestrak" }], new Date().toISOString(), "https://celestrak.org"), name });

/** Adds the present orbit to an archive that ends before today's. */
export function withCurrent(history: HistoryPayload, tle: CurrentTle | null | undefined): HistoryPayload {
  if (!tle) return history;
  const { sets, last } = historyOf(history.id, tle), end = history.sets.t.length - 1;
  if (!sets.t.length || Math.floor(sets.t[0] / DAY_MS) <= Math.floor(history.sets.t[end] / DAY_MS)) return history;
  const fields = Object.keys(history.sets) as (keyof HistoryPayload["sets"])[];
  return { ...history, last, sets: Object.fromEntries(fields.map(field => [field, [...history.sets[field], sets[field][0]]])) as HistoryPayload["sets"] };
}
