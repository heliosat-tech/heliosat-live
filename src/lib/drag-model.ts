/** Atmospheric drag on a low Earth orbit, read from a precomputed NRLMSIS 2.0 table.
 *
 * The table (public/research/drag/model.json, built by research/orbit_history/drag_table.py)
 * stores the logarithm of the time-averaged density on circular orbits. For a ballistic
 * coefficient B = Cd·A/m the mean semi-major axis falls B·X metres per day, with
 *   X = <rho v^3> · a^2/mu · F · 86400,   F = (1 - w·a/v · cos i)^2,
 * where F accounts for an atmosphere that turns with the Earth.
 *
 * NRLMSIS 2.0 gives too much air when the Sun is very quiet: satellites between 250 and 620 km
 * then lose about two thirds of what it says. The file carries the correction, measured on eight
 * orbits by research/orbit_history/quiet_sun.mjs.
 */

export const MU = 3.986004418e14;
export const EARTH_RADIUS_KM = 6378.137;
export const G0 = 9.80665;
const EARTH_ROTATION = 7.2921159e-5;
const J2 = 1.08262668e-3;
const DAY_S = 86_400;
const RAD = Math.PI / 180;
/** Mean anomalies sampled on half an orbit; the other half is symmetric. */
const ORBIT_SAMPLES = 12;
/** Below this eccentricity the altitude changes too little along the orbit to matter (<1%). */
const CIRCULAR = 0.0015;

type Packed = { shape: number[]; milli: number[] };
export type DragTableFile = {
  version: 1; model: string; quantity: string;
  axes: {
    altitude_km: number[]; f81: number[]; ap: number[]; coarse_altitude_km: number[]; coarse_f81: number[];
    inclination_deg: number[]; node_time_h: number[]; first_month_day: number; month_days: number;
  };
  base: Packed; geometry: Packed; storm: Packed; daily: { shape: number[]; micro: number[] };
  accuracy: { daily_rms_percent: number; yearly_rms_percent: number; daily_p99_percent: number };
  /** Correction for a quiet Sun: real density over NRLMSIS 2.0 at some values of F81, in full up to one altitude and gone at another. */
  quiet?: { f81: number[]; factor: number[]; full_below_km: number; none_above_km: number; check: QuietCheck };
};
/** How far the falling rate was off over some years with the real Sun, on orbits that did not serve to fit the correction. */
export type QuietCheck = { orbits: number; years: number; starts: number; median_error_percent: number; nine_in_ten_within_percent: number; uncorrected_median_error_percent: number };

export type DragTable = {
  axes: DragTableFile["axes"];
  base: Float64Array; geometry: Float64Array; storm: Float64Array; daily: Float64Array;
  /** Geometry averaged over the local time of the node, for orbits that precess through all of them. */
  precessing: Float64Array;
  quiet: { f81: readonly number[]; ln: readonly number[]; fullBelowKm: number; noneAboveKm: number; check: QuietCheck } | null;
};

/** Solar and geomagnetic drivers of one day: F10.7 of the previous day, its centred
 * 81-day mean, daily Ap, and the day of the year. */
export type Air = { f107: number; f81: number; ap: number; doy: number };

/** How the ballistic coefficient of a satellite changes as it comes down, for those that turn their panels edge-on
 * in thick air: logarithm of the coefficient at each altitude, in increasing order. Only the differences count. */
export type Turning = { altitudeKm: readonly number[]; ln: readonly number[]; /** Altitude at which the coefficient in use applies. */ at: number };
/** `altitudeKm` is the mean altitude, a - 6378.137 km. `nodeTimeH` is the mean local
 * time of the ascending node; null averages over all of them. */
export type Orbit = { altitudeKm: number; eccentricity: number; inclinationDeg: number; nodeTimeH: number | null; turning?: Turning };

const product = (values: readonly number[]) => values.reduce((a, b) => a * b, 1);

export function readDragTable(file: DragTableFile): DragTable {
  const a = file?.axes;
  const sizes = a && {
    base: [a.altitude_km.length, a.f81.length, a.ap.length],
    geometry: [a.inclination_deg.length, a.node_time_h.length, 12, a.coarse_altitude_km.length, a.coarse_f81.length],
    storm: [a.inclination_deg.length, a.coarse_altitude_km.length, a.coarse_f81.length, a.ap.length],
    daily: [a.coarse_altitude_km.length, a.f81.length],
  };
  if (!sizes || file.version !== 1 || file.base.milli.length !== product(sizes.base) || file.geometry.milli.length !== product(sizes.geometry) ||
      file.storm.milli.length !== product(sizes.storm) || file.daily.micro.length !== product(sizes.daily)) throw new Error("Unsupported drag table");
  const milli = (packed: Packed) => Float64Array.from(packed.milli, v => v / 1000);
  const geometry = milli(file.geometry);
  const [inclinations, times, months, altitudes, fluxes] = sizes.geometry;
  const precessing = new Float64Array(inclinations * months * altitudes * fluxes);
  const stride = months * altitudes * fluxes;
  for (let i = 0; i < inclinations; i++) for (let rest = 0; rest < stride; rest++) {
    let sum = 0;
    for (let t = 0; t < times; t++) sum += Math.exp(geometry[(i * times + t) * stride + rest]);
    precessing[i * stride + rest] = Math.log(sum / times);
  }
  const q = file.quiet;
  if (q && (q.f81.length < 2 || q.f81.length !== q.factor.length || !q.factor.every(v => v > 0) || !(q.none_above_km > q.full_below_km))) throw new Error("Unsupported drag table");
  return { axes: a, base: milli(file.base), geometry, storm: milli(file.storm), daily: Float64Array.from(file.daily.micro, v => v / 1e6), precessing,
    quiet: q ? { f81: q.f81, ln: q.factor.map(Math.log), fullBelowKm: q.full_below_km, noneAboveKm: q.none_above_km, check: q.check } : null };
}

/** Lower node and weight of the upper one, clamped to the table. */
function bracket(nodes: readonly number[], value: number): [number, number] {
  const last = nodes.length - 1;
  if (!(value > nodes[0])) return [0, 0];
  if (value >= nodes[last]) return [last - 1, 1];
  let k = 0;
  while (nodes[k + 1] <= value) k++;
  return [k, (value - nodes[k]) / (nodes[k + 1] - nodes[k])];
}

const wrap = (value: number, period: number) => ((value % period) + period) % period;

const between = (nodes: readonly number[], values: readonly number[], value: number) => {
  const [k, w] = bracket(nodes, value);
  return (1 - w) * values[k] + w * values[k + 1];
};
/** The coefficient at this altitude over the one at the reference altitude; one for satellites that do not turn. */
export const turned = ({ altitudeKm, turning }: Pick<Orbit, "altitudeKm" | "turning">) =>
  turning ? Math.exp(between(turning.altitudeKm, turning.ln, altitudeKm) - between(turning.altitudeKm, turning.ln, turning.at)) : 1;

/** Logarithm of the correction for a quiet Sun; zero when the Sun is active or the orbit is high. */
function lnQuiet({ quiet }: DragTable, altitudeKm: number, f81: number): number {
  if (!quiet || altitudeKm >= quiet.noneAboveKm) return 0;
  return Math.min(1, (quiet.noneAboveKm - altitudeKm) / (quiet.noneAboveKm - quiet.fullBelowKm)) * between(quiet.f81, quiet.ln, f81);
}

/** Natural logarithm of the mean density (kg/m3) on a circular orbit at `altitudeKm`. */
export function lnDensity(table: DragTable, altitudeKm: number, inclinationDeg: number, nodeTimeH: number | null, air: Air): number {
  const { axes } = table;
  // An orbit at 180 - i with its node at T covers the same places and local times as one at i with its node at T + 12 h.
  const flip = inclinationDeg > 90, inclination = flip ? 180 - inclinationDeg : inclinationDeg;
  const [ka, wa] = bracket(axes.altitude_km, altitudeKm), [kf, wf] = bracket(axes.f81, air.f81), [kp, wp] = bracket(axes.ap, air.ap);
  const [ca, va] = bracket(axes.coarse_altitude_km, altitudeKm), [cf, vf] = bracket(axes.coarse_f81, air.f81);
  const [ki, wi] = bracket(axes.inclination_deg, inclination);
  const month = (air.doy - axes.first_month_day) / axes.month_days, ms = Math.floor(month), ws = month - ms;
  const s0 = wrap(ms, 12), s1 = wrap(ms + 1, 12);
  const nf = axes.f81.length, np = axes.ap.length, na = axes.coarse_altitude_km.length, ncf = axes.coarse_f81.length, nt = axes.node_time_h.length;

  let value = lnQuiet(table, altitudeKm, air.f81);
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) {
    const w = (x ? wa : 1 - wa) * (y ? wf : 1 - wf);
    if (w) value += w * ((1 - wp) * table.base[((ka + x) * nf + kf + y) * np + kp] + wp * table.base[((ka + x) * nf + kf + y) * np + kp + 1]);
  }
  const hours = nodeTimeH === null ? 0 : wrap(nodeTimeH + (flip ? 12 : 0), 24) * nt / 24;
  const t0 = Math.floor(hours) % nt, t1 = (t0 + 1) % nt, wt = hours - Math.floor(hours);
  const shape = (i: number, s: number, rest: number) => nodeTimeH === null
    ? table.precessing[(i * 12 + s) * na * ncf + rest]
    : (1 - wt) * table.geometry[((i * nt + t0) * 12 + s) * na * ncf + rest] + wt * table.geometry[((i * nt + t1) * 12 + s) * na * ncf + rest];
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) {
    const w = (x ? va : 1 - va) * (y ? vf : 1 - vf) * (z ? wi : 1 - wi);
    if (!w) continue;
    const rest = (ca + x) * ncf + cf + y, i = ki + z, storm = (i * na * ncf + rest) * np + kp;
    value += w * ((1 - wp) * table.storm[storm] + wp * table.storm[storm + 1] + (1 - ws) * shape(i, s0, rest) + ws * shape(i, s1, rest));
  }
  const away = Math.max(-60, Math.min(60, air.f107 - air.f81));
  if (away) for (let x = 0; x < 2; x++) value += away * (x ? va : 1 - va) * ((1 - wf) * table.daily[(ca + x) * nf + kf] + wf * table.daily[(ca + x) * nf + kf + 1]);
  return value;
}

export const semiMajorAxis = (altitudeKm: number) => (altitudeKm + EARTH_RADIUS_KM) * 1000;
/** Mean motion, rad/s. */
export const meanMotion = (altitudeKm: number) => Math.sqrt(MU / semiMajorAxis(altitudeKm) ** 3);
/** Mean altitude (km) from a mean motion in revolutions per day. */
export const altitudeFromRevolutions = (perDay: number) => (MU / (perDay * 2 * Math.PI / DAY_S) ** 2) ** (1 / 3) / 1000 - EARTH_RADIUS_KM;

/** Change per day for a ballistic coefficient of 1 m2/kg: `fall` is the drop of the mean
 * semi-major axis (m), `rounding` the drop of the eccentricity. */
export function dragPerCoefficient(table: DragTable, orbit: Orbit, air: Air): { fall: number; rounding: number } {
  const a = semiMajorAxis(orbit.altitudeKm), e = orbit.eccentricity, v = Math.sqrt(MU / a);
  const wind = (1 - EARTH_ROTATION * a / v * Math.cos(orbit.inclinationDeg * RAD)) ** 2 * DAY_S * turned(orbit);
  if (e < CIRCULAR) return { fall: Math.exp(lnDensity(table, orbit.altitudeKm, orbit.inclinationDeg, orbit.nodeTimeH, air)) * v * a * wind, rounding: 0 };
  let fall = 0, rounding = 0;
  for (let k = 0; k < ORBIT_SAMPLES; k++) {
    const anomaly = Math.PI * (k + 0.5) / ORBIT_SAMPLES;
    let ecc = anomaly;
    for (let j = 0; j < 6; j++) ecc -= (ecc - e * Math.sin(ecc) - anomaly) / (1 - e * Math.cos(ecc));
    const r = a * (1 - e * Math.cos(ecc)), speed = Math.sqrt(MU * (2 / r - 1 / a));
    const density = Math.exp(lnDensity(table, r / 1000 - EARTH_RADIUS_KM, orbit.inclinationDeg, orbit.nodeTimeH, air));
    fall += density * speed ** 3;
    rounding += density * speed * (e + (Math.cos(ecc) - e) / (1 - e * Math.cos(ecc)));
  }
  return { fall: fall / ORBIT_SAMPLES * a * a / MU * wind, rounding: rounding / ORBIT_SAMPLES * wind };
}

/** Mean solar local time (h) of a node with right ascension `raanDeg` at `day` (days since 1970, UTC). */
export function nodeLocalTime(raanDeg: number, day: number): number {
  return wrap(12 + (raanDeg - (280.46 + 0.9856474 * (day + 2440587.5 - 2451545))) / 15, 24);
}

/** Hours per day that the node's local time drifts; zero on a Sun-synchronous orbit. */
export function nodeDrift(orbit: Orbit): number {
  const a = semiMajorAxis(orbit.altitudeKm), n = Math.sqrt(MU / a ** 3);
  const precession = -1.5 * J2 * (EARTH_RADIUS_KM * 1000 / a) ** 2 * n * Math.cos(orbit.inclinationDeg * RAD) / (1 - orbit.eccentricity ** 2) ** 2;
  return (precession * DAY_S / RAD - 0.9856474) / 15;
}

/** Inclination (deg) that keeps the node's local time fixed at this altitude. */
export function sunSynchronousInclination(altitudeKm: number): number {
  const target = 0.9856474 * RAD / DAY_S, a = semiMajorAxis(altitudeKm);
  return Math.acos(-target / (1.5 * J2 * (EARTH_RADIUS_KM * 1000 / a) ** 2 * Math.sqrt(MU / a ** 3))) / RAD;
}

/** Along-track delta-v (m/s) that restores `metres` of semi-major axis. */
export const deltaV = (altitudeKm: number, metres: number) => meanMotion(altitudeKm) / 2 * metres;
/** Propellant (kg) for a delta-v, and the delta-v a tank gives. */
export const propellantFor = (dv: number, massKg: number, ispS: number) => massKg * (1 - Math.exp(-dv / (ispS * G0)));
export const deltaVFrom = (propellantKg: number, massKg: number, ispS: number) => ispS * G0 * Math.log(massKg / (massKg - Math.min(propellantKg, massKg * 0.95)));
