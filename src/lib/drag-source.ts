/** Where the drag of a satellite comes from. In this order:
 *  1. measured on its own public orbit (fitSatellite);
 *  2. for a Starlink that cannot be measured, what others of its generation lost once they stopped thrusting;
 *  3. for any other satellite, the usual value of a random sample.
 * So there is always an answer, together with how far it can be off. The figures of 2 and 3 come from
 * public/research/drag/usual.json, built by scripts/usual-drag.mjs. */
import { turned, type Turning } from "./drag-model";
import type { Kin, SatelliteFit } from "./drag-forecast";

export type Family = {
  /** "first-generation Starlink", to be read after "other". */
  label: string; isp_s: number; satellites: number;
  altitude_km: number[]; coefficient: number[]; two_thirds_within_percent: number;
};
export type UsualFile = {
  version: 1; as_of: string; source: string; catalogue: string;
  typical: { coefficient: number; low: number; high: number; satellites: number };
  recent: { satellites: number; two_thirds_within_percent: number };
  families: Family[];
  starlink: { models: { label: string; mass_kg: number; family: number }[]; /** Steps from one catalogue number to the next. */ id: number[]; number: number[]; /** One digit for each. */ model: string };
};
/** A satellite built in series, whose siblings tell how much drag it feels. */
export type Kind = { id: number; name: string; model: string; massKg: number; ispS: number; family: Family };
export type Usual = { typical: UsualFile["typical"]; kinds: Map<number, Kind>; /** For the ones launched after the list was made. */ newest: Omit<Kind, "id" | "name"> };

export function readUsual(file: UsualFile): Usual {
  const { models, id, number, model } = file?.starlink ?? {};
  if (file?.version !== 1 || !file.families.length || id.length !== number.length || id.length !== model.length) throw new Error("Unsupported list of usual drag");
  const describe = (k: number) => { const { label, mass_kg, family } = models[k]; return { model: label, massKg: mass_kg, ispS: file.families[family].isp_s, family: file.families[family] }; };
  const described = models.map((_, k) => describe(k)), kinds = new Map<number, Kind>();
  let at = 0;
  id.forEach((step, k) => { at += step; kinds.set(at, { id: at, name: `STARLINK-${number[k]}`, ...described[Number(model[k])] }); });
  return { typical: file.typical, kinds, newest: described[Number(model[model.length - 1])] };
}

export const kindOf = (usual: Usual, id: number, name = ""): Kind | null =>
  usual.kinds.get(id) ?? (/^starlink/i.test(name) ? { id, name, ...usual.newest } : null);

/** What its siblings lose at this altitude, and how that changes on the way down. */
export function kinAt({ family }: Pick<Kind, "family">, altitudeKm: number): Kin {
  const turning: Turning = { altitudeKm: family.altitude_km, ln: family.coefficient.map(Math.log), at: altitudeKm };
  return { turning, coefficient: family.coefficient[0] / turned({ altitudeKm: family.altitude_km[0], turning }) };
}

export type DragEstimate = {
  source: "measured" | "kin" | "typical" | "size";
  /** Ballistic coefficient Cd·A/m in m2/kg at the present altitude. */
  coefficient: number;
  /** Two out of three cases fall within this fraction of it. Null when we cannot tell, for the numbers of the user. */
  spread: number | null;
  /** Factor by which the drag of other satellites can miss that of this one; one when it is its own. It lasts for the
   * whole forecast, so it widens every range on top of what the Sun does. */
  doubt: number;
  turning?: Turning;
};

/** The siblings that were measured had stopped working. Those at work may fly in another attitude, however well the others agree. */
const LEAST_DOUBT = 0.2;
/** `size` is the coefficient that the user typed as mass and area, which goes before anything else. */
export function estimateDrag(usual: Usual, kind: Kind | null, altitudeKm: number, fit: Pick<SatelliteFit, "coefficient" | "spread"> | null, size: number | null = null): DragEstimate {
  if (size) return { source: "size", coefficient: size, spread: null, doubt: 1 };
  const kin = kind && kinAt(kind, altitudeKm), turning = kin?.turning;
  if (fit?.coefficient) return { source: "measured", coefficient: fit.coefficient, spread: fit.spread, doubt: 1, ...(turning && { turning }) };
  if (kin) { const spread = Math.max(LEAST_DOUBT, kind.family.two_thirds_within_percent / 100); return { source: "kin", coefficient: kin.coefficient, spread, doubt: 1 + spread, turning }; }
  const { coefficient, low, high } = usual.typical, doubt = Math.sqrt(high / low);
  return { source: "typical", coefficient, spread: doubt - 1, doubt };
}
