/** Public orbital histories: parsing, derived mean orbits, coverage and events.
 *
 * Inputs are general-perturbations (GP) mean elements published by the US Space
 * Force through Space-Track and CelesTrak, as archived by IAU CPS SatChecker.
 * They are fitted mean elements, not precise orbits or telemetry. Every event
 * found here is inferred from them; operator records are kept separately.
 * Imports stay relative so the server, the browser and Node tests share one copy.
 */

export const DAY_MS = 86_400_000;
// SGP4 interprets GP elements with WGS-72 constants.
export const EARTH_RADIUS_KM = 6378.135;
const XKE = 60 / Math.sqrt(EARTH_RADIUS_KM ** 3 / 398600.8);
const J2 = 0.001082616;
const ALPHA5 = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // Alpha-5 skips I and O.

export type HistoryRow = { epoch?: unknown; data_source?: unknown; tle_line1?: unknown; tle_line2?: unknown };

export type ParsedTle = {
  norad: number; classification: string; t: number; n: number; e: number; i: number;
  raan: number; argp: number; m: number; bstar: number; ndot: number; nddot: number; standard: boolean;
};

export type ElementSet = ParsedTle & {
  source: "spacetrack" | "celestrak"; a: number; alt: number; hp: number; ha: number;
};

export type SetCounts = { rows: number; official: number; supplemental: number; rejected: number; nonstandard: number; other_object: number };

/** Catalog number in classic or Alpha-5 form (A0690 = 100690). */
export function catalogNumber(field: string): number | null {
  const value = field.trim();
  if (/^\d{1,5}$/.test(value)) return Number(value);
  if (/^[A-HJ-NP-Z]\d{4}$/.test(value)) return (10 + ALPHA5.indexOf(value[0])) * 10_000 + Number(value.slice(1));
  return null;
}

function checksumOk(line: string) {
  if (line.length < 69 || !/\d/.test(line[68])) return false;
  let sum = 0;
  for (const character of line.slice(0, 68)) sum += character >= "0" && character <= "9" ? Number(character) : character === "-" ? 1 : 0;
  return sum % 10 === Number(line[68]);
}

function decimal(field: string) {
  const value = field.trim();
  return value === "" || !/^[+\-]?(\d+\.?\d*|\.\d+)$/.test(value) ? NaN : Number(value);
}

/** TLE "assumed decimal point" exponent field, e.g. -11606-4 = -0.11606e-4. */
function exponent(field: string) {
  const value = field.trim();
  if (value === "") return 0;
  const match = /^([+\-]?)(\d{1,5})([+\-]\d)$/.exec(value);
  return match ? (match[1] === "-" ? -1 : 1) * Number(`0.${match[2]}`) * 10 ** Number(match[3]) : NaN;
}

/** Fixed-column TLE parser. It also accepts the archive variant used by Space-Track
 * history for 2001–2004 and 2015–2020 (signed zero-padded fields, a replaced or
 * missing checksum). Such pairs keep standard = false. */
export function parseTle(line1: string, line2: string): ParsedTle | null {
  if (typeof line1 !== "string" || typeof line2 !== "string" || line1.length < 68 || line2.length < 68) return null;
  if (line1[0] !== "1" || line2[0] !== "2") return null;
  const norad = catalogNumber(line1.slice(2, 7));
  if (norad === null || catalogNumber(line2.slice(2, 7)) !== norad) return null;
  const yearField = line1.slice(18, 20), day = decimal(line1.slice(20, 32));
  if (!/^\d\d$/.test(yearField) || !(day >= 1 && day < 367)) return null;
  const year = Number(yearField) < 57 ? 2000 + Number(yearField) : 1900 + Number(yearField);
  const t = Date.UTC(year, 0, 1) + (day - 1) * DAY_MS;
  const n = decimal(line2.slice(52, 63)), e = decimal(`0.${line2.slice(26, 33).replace(/ /g, "0")}`);
  const i = decimal(line2.slice(8, 16)), raan = decimal(line2.slice(17, 25));
  const argp = decimal(line2.slice(34, 42)), m = decimal(line2.slice(43, 51));
  const ndot = decimal(line1.slice(33, 43)), nddot = exponent(line1.slice(44, 52)), bstar = exponent(line1.slice(53, 61));
  if (!(n > 0 && n < 20 && e >= 0 && e < 1 && i >= 0 && i <= 180)) return null;
  for (const angle of [raan, argp, m]) if (!(angle >= 0 && angle <= 360)) return null;
  return { norad, classification: line1[7], t, n, e, i, raan, argp, m,
    bstar: Number.isFinite(bstar) ? bstar : NaN, ndot: Number.isFinite(ndot) ? ndot : 0,
    nddot: Number.isFinite(nddot) ? nddot : 0, standard: checksumOk(line1) && checksumOk(line2) };
}

/** Brouwer mean semi-major axis recovered exactly as SGP4 initialisation does, and
 * mean, perigee and apogee heights above the WGS-72 equatorial radius. */
export function meanOrbit(revPerDay: number, e: number, inclinationDeg: number) {
  const no = revPerDay * 2 * Math.PI / 1440;
  const cosi = Math.cos(inclinationDeg * Math.PI / 180), omeosq = 1 - e * e;
  const ak = Math.pow(XKE / no, 2 / 3);
  const d1 = 0.75 * J2 * (3 * cosi * cosi - 1) / (Math.sqrt(omeosq) * omeosq);
  let del = d1 / (ak * ak);
  const adel = ak * (1 - del * del - del * (1 / 3 + 134 * del * del / 81));
  del = d1 / (adel * adel);
  const a = Math.pow(XKE / (no / (1 + del)), 2 / 3) * EARTH_RADIUS_KM;
  return { a, alt: a - EARTH_RADIUS_KM, hp: a * (1 - e) - EARTH_RADIUS_KM, ha: a * (1 + e) - EARTH_RADIUS_KM };
}

/** Public 18th/19th SDS element sets for one object, one per epoch. Class-C rows
 * are CelesTrak supplemental fits to operator ephemerides: a different product,
 * counted but never mixed into the series. Space-Track copies win duplicates. */
export function officialSets(rows: readonly HistoryRow[], norad?: number): { sets: ElementSet[]; counts: SetCounts } {
  const byEpoch = new Map<number, ElementSet>();
  const counts: SetCounts = { rows: rows.length, official: 0, supplemental: 0, rejected: 0, nonstandard: 0, other_object: 0 };
  for (const row of rows) {
    const parsed = parseTle(String(row.tle_line1 ?? ""), String(row.tle_line2 ?? ""));
    if (!parsed) { counts.rejected++; continue; }
    if (norad !== undefined && parsed.norad !== norad) { counts.other_object++; continue; }
    if (parsed.classification !== "U") { counts.supplemental++; continue; }
    const orbit = meanOrbit(parsed.n, parsed.e, parsed.i);
    if (!Number.isFinite(orbit.a) || orbit.hp < 60 || orbit.ha > 60_000) { counts.rejected++; continue; }
    const candidate: ElementSet = { ...parsed, ...orbit, source: row.data_source === "celestrak" ? "celestrak" : "spacetrack" };
    const key = Math.round(parsed.t / 1000), previous = byEpoch.get(key);
    if (!previous || (previous.source === "celestrak" && candidate.source === "spacetrack") ||
        (previous.source === candidate.source && !previous.standard && candidate.standard)) byEpoch.set(key, candidate);
  }
  const sets = [...byEpoch.values()].sort((a, b) => a.t - b.t);
  counts.official = sets.length;
  counts.nonstandard = sets.filter(set => !set.standard).length;
  return { sets, counts };
}

/** Share of UTC days between start and end with at least one element set. */
export function coverage(times: readonly number[], startMs: number, endMs: number) {
  const startDay = Math.floor(startMs / DAY_MS), endDay = Math.floor(endMs / DAY_MS);
  const days = new Set<number>();
  for (const t of times) { const day = Math.floor(t / DAY_MS); if (day >= startDay && day <= endDay) days.add(day); }
  const span = Math.max(0, endDay - startDay + 1);
  return { days: days.size, span, fraction: span ? days.size / span : 0 };
}

export function median(values: readonly number[]) {
  if (!values.length) return NaN;
  // A typed array sorts numerically without a comparator callback: several times
  // faster, and detection runs medians over sliding windows of every element set.
  const sorted = Float64Array.from(values).sort(), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const mad = (values: readonly number[], center = median(values)) => 1.4826 * median(values.map(v => Math.abs(v - center)));

export type EventKind = "raise" | "lower" | "pair" | "plane" | "raising" | "descent" | "decay" | "outlier" | "gap";
export type OrbitEvent = {
  kind: EventKind; start: number; end: number; alt: number;
  da?: number; back?: number; di?: number; rate?: number; ratio?: number; score?: number; note?: string;
  /** Kind as detected, when a later reading changed it (see withoutThrust). */
  was?: EventKind;
  /** Drag, a single odd public orbit or another satellite taken for this one could explain it just as well. */
  unsure?: true;
};
const LOW_ALTITUDE_KM = 300;
/** Drag changes from one day to the next, so a step has to take more than this many days of it to count as a manoeuvre.
 * With it, the 15 satellites without an engine that we tried go from 414 false manoeuvres to 110, and Hubble keeps little more
 * than the visits of the Shuttle. Of the 20 satellites with a public log, 87 % of what is left was real, instead of 85 %. */
const DRAG_DAYS = 4;
/** Times over the noise that a move and back needs when only one public orbit shows it. */
const LONE_SCORE = 15;
/** Two satellites mixed up in the catalogue: the tilt jumps by more than this (degrees) and back within these days. */
const MIXED_DEG = 0.1, MIXED_DAYS = 10;
/** The five orbits on each side of a tilt that tell whether it stayed can be this far away. */
const SETTLED_DAYS = 15;
export type DetectionOptions = {
  sigma?: number; planeSigma?: number; minStepKm?: number; minPlaneDeg?: number; pairDays?: number; gapDays?: number;
};

/** Inferred events in a GP history. Thresholds adapt to each object's element noise.
 * - outlier: a set far from both neighbours that agree with each other (spike, not step);
 * - gap: no element set for longer than four days and eight median cadences;
 * - raise/lower: a step in mean semi-major axis beyond drag trend and noise;
 * - pair: opposite steps within a few days that cancel (out-and-back pattern);
 * - plane: an inclination step;
 * - raising/descent: sustained thrust or rapid descent over several days;
 * - decay: drag-driven decay well above its local baseline (e.g. during storms), or
 *   any sudden drop below 300 km, where drag alone explains it (note "low altitude").
 */
export function detectEvents(all: readonly ElementSet[], options: DetectionOptions = {}): { events: OrbitEvent[]; clean: ElementSet[]; noise: { a: number; i: number } } {
  // Defaults chosen against 20 operator manoeuvre logs (IDS): see validation.json.
  const sigma = options.sigma ?? 5, planeSigma = options.planeSigma ?? 20;
  const minStep = options.minStepKm ?? 0.02, minPlane = options.minPlaneDeg ?? 0.004;
  const pairDays = options.pairDays ?? 4, gapFloor = options.gapDays ?? 4;
  const events: OrbitEvent[] = [];
  if (all.length < 3) return { events, clean: [...all], noise: { a: NaN, i: NaN } };

  // 1. Spikes: compare with neighbours on both sides that agree with each other.
  const outlier = new Array(all.length).fill(false);
  for (let k = 2; k < all.length - 2; k++) {
    const window = (from: number, to: number) => all.slice(Math.max(0, from), Math.max(0, to)).filter(s => Math.abs(s.t - all[k].t) <= 6 * DAY_MS);
    const before = window(k - 5, k), after = window(k + 1, k + 6);
    if (before.length < 2 || after.length < 2) continue;
    for (const key of ["a", "i"] as const) {
      const neighbours = [...before, ...after].map(s => s[key]);
      const center = median(neighbours), scale = mad(neighbours, center);
      const deviation = Math.abs(all[k][key] - center);
      const floor = key === "a" ? 0.3 : 0.05;
      const step = Math.abs(median(before.map(s => s[key])) - median(after.map(s => s[key])));
      if (deviation > Math.max(8 * scale, floor) && step < deviation / 2) outlier[k] = true;
    }
    if (outlier[k]) events.push({ kind: "outlier", start: all[k].t, end: all[k].t, alt: all[k].alt,
      da: all[k].a - median([...before, ...after].map(s => s.a)) });
  }
  const clean = all.filter((_, k) => !outlier[k]);
  if (clean.length < 3) return { events, clean, noise: { a: NaN, i: NaN } };

  // 2. Gaps in the public record.
  const steps = clean.slice(1).map((s, k) => s.t - clean[k].t);
  const cadence = median(steps), gapMs = Math.max(gapFloor * DAY_MS, 8 * cadence);
  clean.forEach((s, k) => { if (k && s.t - clean[k - 1].t > gapMs) events.push({ kind: "gap", start: clean[k - 1].t, end: s.t, alt: s.alt, da: s.a - clean[k - 1].a }); });

  // 3. Steps against the local drag trend, scaled by local noise.
  type Increment = { k: number; dt: number; da: number; di: number; rate: number; trend?: number; ra?: number; ri?: number; sa?: number; si?: number };
  const increments: Increment[] = [];
  for (let k = 1; k < clean.length; k++) {
    const dt = (clean[k].t - clean[k - 1].t) / DAY_MS;
    if (dt <= 0 || dt * DAY_MS > gapMs) continue;
    increments.push({ k, dt, da: clean[k].a - clean[k - 1].a, di: clean[k].i - clean[k - 1].i, rate: (clean[k].a - clean[k - 1].a) / dt });
  }
  const around = (index: number, half: number) => increments.slice(Math.max(0, index - half), index).concat(increments.slice(index + 1, index + 1 + half));
  increments.forEach((inc, index) => {
    const local = around(index, 15);
    const trend = median(local.map(x => x.rate)), plane = median(local.map(x => x.di / x.dt));
    inc.trend = Number.isFinite(trend) ? trend : 0;
    inc.ra = inc.da - inc.trend * inc.dt;
    inc.ri = inc.di - (Number.isFinite(plane) ? plane : 0) * inc.dt;
  });
  increments.forEach((inc, index) => {
    const local = around(index, 30);
    inc.sa = Math.max(0.004, mad(local.map(x => x.ra!)));
    inc.si = Math.max(0.0004, mad(local.map(x => x.ri!)));
  });
  const noise = { a: median(increments.map(x => x.sa!)), i: median(increments.map(x => x.si!)) };

  // 4. Sustained regimes from a ±1.5 day running rate (sliding window).
  const smooth: number[] = [];
  for (let index = 0, lo = 0, hi = 0; index < increments.length; index++) {
    const t = clean[increments[index].k].t;
    while (clean[increments[lo].k].t < t - 1.5 * DAY_MS) lo++;
    while (hi + 1 < increments.length && clean[increments[hi + 1].k].t <= t + 1.5 * DAY_MS) hi++;
    smooth.push(median(increments.slice(lo, hi + 1).map(x => x.rate)));
  }
  const regimeOf = (rate: number, alt: number): EventKind | null =>
    rate > Math.max(0.15, 4 * noise.a) ? "raising" : rate < -0.4 && alt > 320 ? "descent" : null;
  const inRegime = new Array(increments.length).fill(false);
  for (let index = 0; index < increments.length;) {
    const kind = regimeOf(smooth[index], clean[increments[index].k].alt);
    if (!kind) { index++; continue; }
    let last = index;
    while (last + 1 < increments.length && regimeOf(smooth[last + 1], clean[increments[last + 1].k].alt) === kind) last++;
    const first = clean[increments[index].k - 1], end = clean[increments[last].k];
    if ((end.t - first.t) / DAY_MS >= 3) {
      // Near re-entry drag alone brings a satellite down this fast, but it gets there little by little.
      const rate = (end.a - first.a) / ((end.t - first.t) / DAY_MS), before = median(increments.slice(0, index).filter((inc, j) => !inRegime[j] && clean[inc.k].t > first.t - 12 * DAY_MS).map(inc => inc.rate));
      for (let j = index; j <= last; j++) inRegime[j] = true;
      events.push({ kind, start: first.t, end: end.t, alt: first.alt, da: end.a - first.a, rate, ...(kind === "descent" && before < 0 && rate > 3 * before && { unsure: true as const }) });
    }
    index = last + 1;
  }

  // 5. Discrete steps, merged when consecutive sets share the same sign.
  type Step = { first: number; last: number; da: number; score: number };
  const merge = (field: "ra" | "ri", scaleField: "sa" | "si", floor: number, threshold: number) => {
    const found: Step[] = [];
    increments.forEach((inc, index) => {
      if (inRegime[index]) return;
      const value = inc[field]!, scale = inc[scaleField]!;
      if (Math.abs(value) < Math.max(threshold * scale, floor)) return;
      const previous = found.at(-1);
      if (previous && previous.last === index - 1 && Math.sign(previous.da) === Math.sign(value) &&
          clean[inc.k].t - clean[increments[previous.last].k].t <= 1.5 * DAY_MS) {
        previous.last = index; previous.da += value; previous.score = Math.max(previous.score, Math.abs(value) / scale);
      } else found.push({ first: index, last: index, da: value, score: Math.abs(value) / scale });
    });
    return found;
  };
  const explained = ({ first, last, da }: Step) => {
    const span = increments.slice(first, last + 1), days = span.reduce((sum, inc) => sum + inc.dt, 0), drag = Math.max(0, -median(span.map(inc => inc.trend!)));
    // It rises only against its usual fall when it has a day of little drag. A boost really takes it up.
    return Math.abs(da) < DRAG_DAYS * drag * Math.max(1, days) || (da > 0 && span.reduce((sum, inc) => sum + inc.da, 0) < 0.75 * da);
  };
  const found = merge("ra", "sa", minStep, sigma), inPlane = found.map(step => ({
    kind: (step.da > 0 ? "raise" : "lower") as EventKind,
    start: clean[increments[step.first].k - 1].t, end: clean[increments[step.last].k].t,
    alt: clean[increments[step.first].k - 1].alt, da: step.da, score: step.score,
  }));
  // Out-and-back: opposite steps within a few days that cancel to within half.
  for (let j = 0; j < inPlane.length; j++) {
    const a = inPlane[j], b = inPlane[j + 1];
    if (b && Math.sign(a.da) !== Math.sign(b.da) && b.start - a.end <= pairDays * DAY_MS &&
        Math.abs(a.da + b.da) <= 0.5 * Math.max(Math.abs(a.da), Math.abs(b.da))) {
      const score = Math.min(a.score, b.score), lone = found[j + 1].last - found[j].first === 1;
      events.push({ kind: "pair", start: a.start, end: b.end, alt: a.alt, da: a.da, back: b.da, score, ...((explained(found[a.da < 0 ? j : j + 1]) || (lone && score < LONE_SCORE)) && { unsure: true as const }) });
      j++;
    } else events.push(explained(found[j]) ? { ...a, unsure: true } : a);
  }
  /** Inclination after some steps minus the one before them (deg), or null while there are too few orbits to tell. */
  const settled = (first: Step, last: Step) => {
    const from = increments[first.first].k - 1, to = increments[last.last].k, before = clean.slice(Math.max(0, from - 4), from + 1).filter(set => clean[from].t - set.t <= SETTLED_DAYS * DAY_MS);
    const after = clean.slice(to, to + 5).filter(set => set.t - clean[to].t <= SETTLED_DAYS * DAY_MS);
    return before.length > 1 && after.length > 2 ? median(after.map(set => set.i)) - median(before.map(set => set.i)) : null;
  };
  // A tilt stays. After a real one the catalogue can go back and forth for a few days, so steps against each other count as
  // one, with what is left of them. Most of the time nothing is left, because a couple of orbits were wrong.
  const tilts: OrbitEvent[] = [], turns: Step[][] = [];
  for (const step of merge("ri", "si", minPlane, planeSigma)) {
    const group = turns.at(-1), previous = group?.at(-1);
    if (previous && clean[increments[step.first].k - 1].t - clean[increments[previous.last].k].t <= pairDays * DAY_MS) group!.push(step); else turns.push([step]);
  }
  for (const group of turns) for (const steps of group.some(step => step.da > 0) && group.some(step => step.da < 0) ? [group] : group.map(step => [step])) {
    const first = steps[0], last = steps[steps.length - 1], left = settled(first, last), size = Math.max(...steps.map(step => Math.abs(step.da)));
    const di = steps.length > 1 ? left ?? 0 : first.da, stays = left !== null && left * di > 0 && Math.abs(left) >= Math.max(minPlane, 0.5 * size);
    tilts.push({ kind: "plane", start: clean[increments[first.first].k - 1].t, end: clean[increments[last.last].k].t, alt: clean[increments[first.first].k - 1].alt,
      di, score: Math.max(...steps.map(step => step.score)), ...(!stays && { unsure: true as const }) });
  }
  // A large tilt that is undone within days is not an engine, which would need tens of metres per second for each way:
  // the catalogue has taken another satellite for this one.
  for (const a of tilts) if (Math.abs(a.di!) > MIXED_DEG && tilts.some(b => Math.abs(a.di! + b.di!) <= 0.2 * Math.abs(a.di!) && Math.max(a.start, b.start) - Math.min(a.end, b.end) <= MIXED_DAYS * DAY_MS)) a.unsure = true;
  events.push(...tilts);

  // 6. Enhanced decay away from thrust: daily decay rate against a ±30 day baseline.
  const busyDays = new Set<number>();
  for (const e of events) if (e.kind !== "gap" && e.kind !== "outlier")
    for (let day = Math.floor(e.start / DAY_MS) - 1; day <= Math.floor(e.end / DAY_MS) + 1; day++) busyDays.add(day);
  const perDay = new Map<number, { rates: number[]; alt: number }>();
  smooth.forEach((rate, index) => {
    const set = clean[increments[index].k], day = Math.floor(set.t / DAY_MS);
    if (inRegime[index] || busyDays.has(day) || !Number.isFinite(rate)) return;
    const bucket = perDay.get(day) ?? { rates: [], alt: set.alt };
    bucket.rates.push(rate); perDay.set(day, bucket);
  });
  const dayRates = [...perDay.entries()].sort((a, b) => a[0] - b[0]).map(([day, b]) => ({ day, rate: median(b.rates), alt: b.alt }));
  let run: { start: number; end: number; peak: number; ratio: number; alt: number } | null = null;
  const close = () => {
    if (run) events.push({ kind: "decay", start: run.start * DAY_MS, end: (run.end + 1) * DAY_MS, alt: run.alt, rate: run.peak, ratio: run.ratio });
    run = null;
  };
  for (let index = 0, lo = 0, hi = 0; index < dayRates.length; index++) {
    const point = dayRates[index];
    while (dayRates[lo].day < point.day - 30) lo++;
    while (hi + 1 < dayRates.length && dayRates[hi + 1].day <= point.day + 30) hi++;
    const window = dayRates.slice(lo, hi + 1).map(p => p.rate);
    if (window.length < 15) continue;
    const baseline = median(window), spread = mad(window, baseline);
    const enhanced = baseline < 0 && point.rate < 2.5 * baseline && point.rate - baseline < -Math.max(4 * spread, 0.02);
    if (enhanced) {
      if (run && point.day - run.end <= 2) { run.end = point.day; if (point.rate < run.peak) { run.peak = point.rate; run.ratio = point.rate / baseline; } }
      else { close(); run = { start: point.day, end: point.day, peak: point.rate, ratio: point.rate / baseline, alt: point.alt }; }
    }
  }
  close();
  // Below ~300 km natural decay is fast and speeds up towards re-entry, so a sudden
  // drop there is drag, not thrust (e.g. the last days of a deorbited Starlink).
  for (const event of events) if (event.kind === "lower" && event.alt < LOW_ALTITUDE_KM) {
    event.kind = "decay"; event.note = "low altitude";
    event.rate = (event.da ?? 0) / Math.max((event.end - event.start) / DAY_MS, 1 / 24);
  }
  events.sort((a, b) => a.start - b.start || a.kind.localeCompare(b.kind));
  return { events, clean, noise };
}

/** One set per UTC day (the latest), for charts and replay. */
export function daily(sets: readonly ElementSet[]) {
  const out: ElementSet[] = [];
  for (const set of sets) {
    const previous = out.at(-1);
    if (previous && Math.floor(previous.t / DAY_MS) === Math.floor(set.t / DAY_MS)) out[out.length - 1] = set;
    else out.push(set);
  }
  return out;
}

export type HistoryPayload = {
  version: 1; id: number; name: string; retrieved_at: string;
  source: { name: string; url: string };
  counts: SetCounts; first: string | null; last: string | null;
  cadence_hours: number | null; noise: { a_km: number | null; i_deg: number | null };
  sets: { t: number[]; n: number[]; e: number[]; i: number[]; raan: number[]; argp: number[]; m: number[];
    bstar: (number | null)[]; ndot: number[]; nddot: number[]; alt: number[]; hp: number[]; ha: number[] };
  events: OrbitEvent[]; truncated_events: number;
  /** Set when the upstream archive failed and an older cached copy is served. */
  stale?: boolean;
};

const round = (value: number, digits: number) => Number.isFinite(value) ? Number(value.toFixed(digits)) : value;

export function buildHistory(id: number, rows: readonly HistoryRow[], retrievedAt: string, sourceUrl: string): HistoryPayload {
  const { sets, counts } = officialSets(rows, id);
  const { events, clean, noise } = detectEvents(sets);
  const days = daily(clean);
  const cadence = clean.length > 1 ? median(clean.slice(1).map((s, k) => s.t - clean[k].t)) / 3600_000 : null;
  const limit = 3000, kept = events.length > limit ? events.filter(e => e.kind !== "outlier").slice(0, limit) : events;
  const name = rows.map(row => (row as { satellite_name?: unknown }).satellite_name).find(v => typeof v === "string" && v.trim()) as string | undefined;
  return {
    version: 1, id, name: name?.trim() ?? `NORAD ${id}`, retrieved_at: retrievedAt,
    source: { name: "IAU CPS SatChecker · Space-Track and CelesTrak GP history", url: sourceUrl },
    counts, first: sets.length ? new Date(sets[0].t).toISOString() : null,
    last: sets.length ? new Date(sets[sets.length - 1].t).toISOString() : null,
    cadence_hours: cadence === null ? null : round(cadence, 2),
    noise: { a_km: Number.isFinite(noise.a) ? round(noise.a, 4) : null, i_deg: Number.isFinite(noise.i) ? round(noise.i, 5) : null },
    sets: {
      t: days.map(s => Math.round(s.t)), n: days.map(s => round(s.n, 8)), e: days.map(s => round(s.e, 7)),
      i: days.map(s => round(s.i, 4)), raan: days.map(s => round(s.raan, 4)), argp: days.map(s => round(s.argp, 4)),
      m: days.map(s => round(s.m, 4)), bstar: days.map(s => Number.isFinite(s.bstar) ? round(s.bstar, 9) : null),
      ndot: days.map(s => round(s.ndot, 9)), nddot: days.map(s => round(s.nddot, 12)),
      alt: days.map(s => round(s.alt, 6)), hp: days.map(s => round(s.hp, 3)), ha: days.map(s => round(s.ha, 3)),
    },
    events: kept.map(e => ({ ...e, alt: round(e.alt, 2), da: e.da === undefined ? undefined : round(e.da, 4),
      back: e.back === undefined ? undefined : round(e.back, 4), di: e.di === undefined ? undefined : round(e.di, 5),
      rate: e.rate === undefined ? undefined : round(e.rate, 4), ratio: e.ratio === undefined ? undefined : round(e.ratio, 2),
      score: e.score === undefined ? undefined : round(e.score, 1) })),
    truncated_events: events.length - kept.length,
  };
}

/* ---------- Operator manoeuvre logs (International DORIS Service) ---------- */

export type LoggedKind = "raise" | "lower" | "plane" | "radial" | "unknown";
export type LoggedManoeuvre = {
  start: number; end: number; burns: number; duration_s: number;
  dv: { radial: number; along: number; cross: number }; kind: LoggedKind; label?: string;
  /** Median time of each burn (UTC ms), when the log gives it. */
  times?: number[];
};

/** Geometry of a logged burn from its delta-v components (m/s) in the local orbital
 * frame: dominant cross-track = plane control; otherwise the along-track sign. */
export function classifyLogged(dv: { radial: number; along: number; cross: number }): Exclude<LoggedKind, "unknown"> {
  const r = Math.abs(dv.radial), a = Math.abs(dv.along), c = Math.abs(dv.cross);
  if (c >= a && c >= r) return "plane";
  if (r > a) return "radial";
  return dv.along >= 0 ? "raise" : "lower";
}

const MANOEUVRE_KINDS = new Set<EventKind>(["raise", "lower", "pair", "plane", "raising", "descent"]);
/** Detected kinds that stand for thrust; gaps, outliers and enhanced decay do not. */
export const isManoeuvre = (event: OrbitEvent) => MANOEUVRE_KINDS.has(event.kind);
/** The ones that we can tell people about. */
export const isSureManoeuvre = (event: OrbitEvent) => isManoeuvre(event) && !event.unsure;

/** A plane detection can only confirm a plane burn and an in-plane detection an
 * in-plane burn. Logs without delta-v (TOPEX, SPOT 3) match either geometry. */
export function compatible(event: OrbitEvent, logged: LoggedManoeuvre) {
  if (logged.kind === "unknown") return true;
  return event.kind === "plane" ? logged.kind === "plane" : logged.kind !== "plane";
}

/** Pair detections with logged burns. A detection matches a burn when its window
 * overlaps the burn widened by `beforeDays`/`afterDays` (GP fits lag burns) and the
 * geometry is compatible. Returns one flag per logged burn and per detection
 * (null for detections that are not manoeuvres). */
export function crossMatch(detected: readonly OrbitEvent[], logged: readonly LoggedManoeuvre[], beforeDays = 0.5, afterDays = 2, sameGeometry = true) {
  const seen = logged.map(() => false);
  const confirmed: (boolean | null)[] = detected.map(event => isManoeuvre(event) ? false : null);
  const order = logged.map((_, k) => k).sort((a, b) => logged[a].start - logged[b].start);
  const latestEnd: number[] = [];
  order.forEach((k, j) => { latestEnd[j] = Math.max(j ? latestEnd[j - 1] : -Infinity, logged[k].end); });
  detected.forEach((event, i) => {
    if (confirmed[i] === null) return;
    // Burns starting after the detection window cannot overlap it.
    let hi = order.length;
    for (let lo = 0; lo < hi;) {
      const mid = (lo + hi) >> 1;
      if (logged[order[mid]].start - beforeDays * DAY_MS <= event.end) lo = mid + 1; else hi = mid;
    }
    for (let j = hi - 1; j >= 0 && latestEnd[j] + afterDays * DAY_MS >= event.start; j--) {
      const burn = logged[order[j]];
      if (burn.end + afterDays * DAY_MS >= event.start && (!sameGeometry || compatible(event, burn))) { seen[order[j]] = true; confirmed[i] = true; }
    }
  });
  return { seen, confirmed };
}

/** Recall and precision counts for one history against its log. */
export function matchLogged(detected: readonly OrbitEvent[], logged: readonly LoggedManoeuvre[], beforeDays = 0.5, afterDays = 2) {
  const { seen, confirmed } = crossMatch(detected, logged, beforeDays, afterDays);
  return { logged: logged.length, found: seen.filter(Boolean).length,
    detections: confirmed.filter(value => value !== null).length, confirmed: confirmed.filter(value => value === true).length };
}

/* ---------- Catalogue, context and validation files (public/research/orbit-history) ---------- */

type Nullable<T> = (T | null)[];
export type HistoryIndex = {
  version: 1; as_of: string; count: number; missing_histories: number;
  groups: Record<string, { label: string; note: string }>; buses: string[];
  id: number[]; name: string[]; group: string[]; cospar: string[];
  launch: Nullable<number>; decay: Nullable<number>; start: Nullable<number>; end: Nullable<number>;
  first: Nullable<number>; last: Nullable<number>; sets: number[]; days: number[]; coverage: number[];
  max_gap: Nullable<number>; cadence_h: Nullable<number>; supplemental: number[]; nonstandard: number[];
  alt: Nullable<number>; hp: Nullable<number>; ha: Nullable<number>; inc: Nullable<number>;
  bus: number[]; gen: Nullable<string>; mass: Nullable<number>; length: Nullable<number>;
  diameter: Nullable<number>; span_m: Nullable<number>; shape: Nullable<string>;
  log: Nullable<string>; note: Nullable<string>;
};

export type CatalogEntry = {
  id: number; name: string; group: string; cospar: string;
  /** Milliseconds since 1970. launch/decay are UTC dates; first/last are element-set epochs. */
  launch: number | null; decay: number | null; first: number | null; last: number | null;
  /** Span of the public record, first to last element set, in years. */
  years: number;
  /** Share of days in orbit with at least one official element set (0–1). */
  coverage: number;
  sets: number; days: number; maxGap: number | null; cadenceH: number | null; supplemental: number;
  alt: number | null; hp: number | null; ha: number | null; inc: number | null;
  bus: string; gen: string | null; mass: number | null; length: number | null; diameter: number | null;
  span: number | null; shape: string | null; log: string | null; note: string | null;
  search: string;
};

export const YEAR_MS = 365.25 * DAY_MS;

export function catalogEntries(index: HistoryIndex): CatalogEntry[] {
  if (!index || index.version !== 1 || !Array.isArray(index.id) || index.id.length !== index.count) throw new Error("Unsupported orbit-history catalogue");
  const days = (value: number | null) => typeof value === "number" ? value * DAY_MS : null;
  const seconds = (value: number | null) => typeof value === "number" ? value * 1000 : null;
  return index.id.map((id, k) => {
    const first = seconds(index.first[k]), last = seconds(index.last[k]);
    const name = index.name[k], cospar = index.cospar[k] ?? "";
    return {
      id, name, group: index.group[k], cospar, launch: days(index.launch[k]), decay: days(index.decay[k]), first, last,
      years: first !== null && last !== null ? (last - first) / YEAR_MS : 0, coverage: index.coverage[k] ?? 0,
      sets: index.sets[k] ?? 0, days: index.days[k] ?? 0, maxGap: index.max_gap[k], cadenceH: index.cadence_h[k],
      supplemental: index.supplemental[k] ?? 0, alt: index.alt[k], hp: index.hp[k], ha: index.ha[k], inc: index.inc[k],
      bus: index.buses[index.bus[k]] ?? "", gen: index.gen[k], mass: index.mass[k], length: index.length[k],
      diameter: index.diameter[k], span: index.span_m[k], shape: index.shape[k], log: index.log[k], note: index.note[k],
      search: `${name} ${id} ${cospar}`.toLowerCase(),
    };
  });
}

/** Times are UTC seconds (converted from the TAI of IDS files); t lists each burn's median time. */
export type RawLoggedManoeuvre = { s: number; e: number; b: number; d: number; r: number; a: number; c: number; k: string; t?: number[]; l?: string };
export type HistoryContext = {
  version: 1; as_of: string;
  /** [UTC day number, daily maximum Kp × 3] for days with Kp ≥ 7o. */
  storms: [number, number][];
  f107_monthly: { start: string; values: number[] };
  /** [first, last] UTC day numbers when the public archive has almost no sets. */
  archive_outages: [number, number][];
  logs: Record<string, { file: string; manoeuvres: RawLoggedManoeuvre[] }>;
  /** Satellites that cannot thrust, by catalog number. */
  passive?: Record<string, PassiveSpacecraft>;
  sources: { name: string; url: string; sha256?: string; retrieved_at?: string }[];
};

/** No propulsion from a UTC day number (or the whole record when null), with
 * documented external orbit changes as [first day, last day, label]. */
export type PassiveSpacecraft = { from: number | null; external?: [number, number, string][] };

/** Re-reads thrust-like detections of a satellite that cannot thrust: drops are
 * drag ("decay"), other steps are artefacts of the element fits ("outlier"), and
 * steps during a documented external event (Shuttle servicing) keep their kind. */
export function withoutThrust(events: OrbitEvent[], passive: PassiveSpacecraft | null | undefined): OrbitEvent[] {
  if (!passive) return events;
  const from = passive.from === null ? -Infinity : passive.from * DAY_MS;
  return events.map(event => {
    if (!isManoeuvre(event) || event.end < from) return event;
    const external = passive.external?.find(([first, last]) => event.end >= first * DAY_MS && event.start < (last + 1) * DAY_MS);
    if (external) return { ...event, note: `external: ${external[2]}` };
    if (event.kind === "lower" || event.kind === "descent")
      return { ...event, kind: "decay", was: event.kind, note: "no propulsion", rate: (event.da ?? 0) / Math.max((event.end - event.start) / DAY_MS, 1 / 24) };
    return { ...event, kind: "outlier", was: event.kind, note: "no propulsion" };
  });
}

const LOGGED_KINDS = new Set<string>(["raise", "lower", "plane", "radial", "unknown"]);
export function loggedManoeuvres(context: HistoryContext | null, id: number): LoggedManoeuvre[] {
  const entries = context?.logs?.[String(id)]?.manoeuvres ?? [];
  return entries.filter(m => Number.isFinite(m.s) && Number.isFinite(m.e) && LOGGED_KINDS.has(m.k)).map(m => ({
    start: m.s * 1000, end: Math.max(m.s, m.e) * 1000, burns: m.b, duration_s: m.d,
    dv: { radial: m.r, along: m.a, cross: m.c }, kind: m.k as LoggedKind, ...(m.l ? { label: m.l } : {}),
    ...(Array.isArray(m.t) && m.t.every(Number.isFinite) ? { times: m.t.map(t => t * 1000) } : {}),
  }));
}

export type ValidationBin = { min: number; max: number | null; detections: number; confirmed: number };
export type MatchCounts = { logged: number; found: number; detections: number; confirmed: number };
export type EventValidation = {
  version: 1; generated_at: string; window_days: { before: number; after: number; margin: number };
  /** Share of detections that coincide with any logged burn (a manoeuvre happened)… */
  kinds: Partial<Record<EventKind, ValidationBin[]>>;
  /** …and with a burn of the detected geometry (in-plane or plane). */
  kinds_same_geometry: Partial<Record<EventKind, ValidationBin[]>>;
  /** Burns by logged geometry (unknown: logged without delta-v) seen by any detection,
   * and detections by geometry that coincide with any burn. */
  totals: Record<"in_plane" | "plane" | "unknown", MatchCounts>;
  agreement: { matched: number; same: number };
  satellites: ({ id: number; name: string; file: string; first: string; last: string; agreement: { matched: number; same: number } }
    & Record<"in_plane" | "plane" | "unknown", MatchCounts>)[];
};
export type Confidence = { level: "high" | "medium" | "low"; precision: number; detections: number };

/** Share of comparable detections that matched an operator log, by kind and score. */
export function eventConfidence(event: OrbitEvent, validation: EventValidation | null): Confidence | null {
  const bins = validation?.kinds?.[event.kind];
  if (!bins?.length || !isManoeuvre(event)) return null;
  const score = event.score ?? Infinity;
  const bin = bins.find(b => score >= b.min && (b.max === null || score < b.max)) ?? bins[bins.length - 1];
  if (!bin.detections) return null;
  const precision = bin.confirmed / bin.detections;
  return { level: precision >= 0.85 ? "high" : precision >= 0.65 ? "medium" : "low", precision, detections: bin.detections };
}
