/** What a solar storm goes through on its way from the Sun to a satellite: the readings of each step in plain words, and the
 * shapes of their picture. Distances around the Earth are in Earth radii, with x towards the Sun and y towards the north. */
import { extraOf, type Loss } from "./drag-ahead";
import { roughly } from "./drag-ahead-words";
import { kpWordNow, levelOf, windWord } from "./space-weather-words";

export type Moment = { /** Solar wind: km/s, particles in each cm³ and the part of its field that points north (nT). */ speed: number | null; density: number | null; bz: number | null; kp: number | null; /** Of the storm, from 0 to 5, on NOAA's scale. */ level: number | null; /** What drag takes from a usual satellite. */ loss: Loss | null };
/** An example of a day without storms, with the Sun of 5 December 2019, near the quietest point of its cycle. */
export const CALM_DAY = { speed: 350, density: 5, bz: 2, kp: 1, level: 0, sun: "/sun/calm.webp" } as const;
/** Averages of the three hours from midnight on 11 May 2024, when Kp got to 9 (OMNI, NASA), with the Ap of that day and a picture
 * of the Sun as it was then. Its drag is the one that such a storm would bring today, with the light that the Sun gives off now. */
export const MAY_2024 = { speed: 744, density: 29.5, bz: -31, kp: 9, level: 5, ap: 271, sun: "/sun/may-2024.webp" } as const;
/** NOAA's level or, without it, the one that goes with the Kp index. */
export const stormOf = ({ level, kp }: Pick<Moment, "level" | "kp">) => level ?? (kp === null ? 0 : levelOf(kp));

/* ---------- In words ---------- */

/** Weaker than this, its direction changes from one minute to the next. */
const WEAK_NT = 0.5;
export type Way = "south" | "north" | "neither";
export const wayOf = (bz: number): Way => bz < -WEAK_NT ? "south" : bz > WEAK_NT ? "north" : "neither";

const SUN_KM = 149_600_000, L1_KM = 1_500_000;
/** Minutes that the wind takes from the satellites that measure it. */
export const minutesAhead = (speed: number) => L1_KM / speed / 60;

export type Step = { title: string; /** Null when there is no reading. */ value: string | null; note: string | null; text: string };
export function stepsOf({ speed, bz, kp, level, loss }: Moment, altitude: string): [wind: Step, field: Step, earth: Step, air: Step] {
  const days = speed && Math.max(1, Math.round(SUN_KM / speed / 86_400)), way = bz === null ? null : wayOf(bz), extra = loss && extraOf(loss), more = extra !== null && extra >= 0.075, storm = stormOf({ level, kp }) > 0;
  return [
    { title: "Solar wind", value: speed === null ? null : `${Math.round(speed)}\u00a0km/s`, note: speed === null ? null : windWord(speed), text: `The Sun blows it all the time.${days ? ` At this speed it takes about ${days} ${days === 1 ? "day" : "days"} to get here.` : ""}` },
    { title: "Its magnetic field", value: way && (way === "neither" ? "Hardly any" : `Points ${way}`), note: bz === null ? null : `Bz\u00a0${bz.toFixed(1).replace("-", "−")}\u00a0nT`,
      text: way === "south" ? "This is what decides. It points against the field of the Earth, so it opens it and the energy of the wind gets in." : way === "north" ? "This is what decides. It points the same way as the field of the Earth, so it leaves it closed and the wind slides past."
        : way ? "This is what decides. It is too weak to open the field of the Earth, so the wind slides past." : "This is what decides. If it points south it opens the field of the Earth, and if it points north it leaves it closed." },
    { title: "Magnetic field of the Earth", value: kp === null ? null : `Kp\u00a0${kp.toFixed(1)}`, note: kp === null ? null : kpWordNow(kp, level), text: "It is our shield against the wind. Kp says how much it shakes, from 0 to 9, every three hours. Storms begin at about 5." },
    { title: "Upper air", value: extra === null ? null : more ? `${roughly(extra)} more drag` : "Usual drag", note: extra === null ? null : `at ${altitude}`,
      text: extra === null || more ? `${extra === null ? "Storms heat it and it swells" : storm ? "The storm heats it and it swells" : "It is still hot and swollen from the last storm"}, so satellites meet more of it and come down faster.`
        : storm ? "A storm takes hours to heat it, so for now satellites only lose the usual altitude." : "When storms do not heat it, it stays thin up there, and satellites only lose the usual altitude." },
  ];
}

/* ---------- The shield ---------- */

/** Where the field of the Earth holds the wind back, after Shue and others (1998): how far it gets towards the Sun and how much
 * it opens behind. A faster and denser wind squeezes it. */
export type Shield = { nose: number; flare: number };
export function shieldOf({ speed, density, bz }: Pick<Moment, "speed" | "density" | "bz">): Shield {
  // Dynamic pressure in nPa, with the usual share of helium.
  const pressure = Math.max(0.3, 1.94e-6 * (density ?? 5) * (speed ?? 400) ** 2), north = bz ?? 0;
  return { nose: (10.22 + 1.29 * Math.tanh(0.184 * (north + 8.14))) * pressure ** (-1 / 6.6), flare: (0.58 - 0.007 * north) * (1 + 0.024 * Math.log(pressure)) };
}
/** Its distance from the Earth in one direction, counted in radians from that of the Sun. */
export const edgeAt = ({ nose, flare }: Shield, angle: number) => nose * (2 / (1 + Math.cos(angle))) ** flare;

export type Point = readonly [x: number, y: number];
const at = (r: number, angle: number): Point => [r * Math.cos(angle), r * Math.sin(angle)], RAD = Math.PI / 180;
/** Its northern half from an angle to a distance behind the Earth. The southern one is its mirror. */
export function edge(shield: Shield, from: number, behind: number): Point[] {
  const points: Point[] = [];
  for (let angle = from; angle < 178 * RAD; angle += 3 * RAD) { const point = at(edgeAt(shield, angle), angle); points.push(point); if (point[0] < -behind) break; }
  return points;
}

/** How the wind goes round it: `far` is the height at which a thread of wind comes, and the answer the one it has at each x. The
 * same wind has to fit in the room that the shield leaves, so nobody has to draw the bend. */
export function threadAt(shield: Shield) {
  const outline = edge(shield, 0, 60), SOFT = 0.9;
  const half = (x: number) => { const k = outline.findIndex(point => point[0] <= x); if (k <= 0) return k ? outline[outline.length - 1][1] : 0; const [x0, y0] = outline[k - 1], [x1, y1] = outline[k]; return y0 + (y1 - y0) * (x0 - x) / (x0 - x1); };
  return (x: number, far: number) => { const ahead = shield.nose - SOFT * Math.log(1 + Math.exp(Math.min(500, (shield.nose - x) / SOFT))); return Math.hypot(far, half(Math.min(shield.nose, ahead))); };
}

/** A line of the field of the Earth that closes on its day side, from the ground in the north to the equator. `size` goes from
 * 0 to 1, and the outer ones take the shape of the shield. `ground` is the radius with which the Earth is drawn: a line that would
 * hardly come out of it is left empty. */
export function dayLine(shield: Shield, size: number, ground: number): Point[] {
  const power = 2 - 1.3 * size, points: Point[] = [];
  if (size * shield.nose < 1.2 * ground) return points;
  for (let angle = 0; angle <= 89 * RAD; angle += 3 * RAD) { const r = size * (1 + (edgeAt(shield, angle) / shield.nose - 1) * size) * shield.nose * Math.cos(angle) ** power; if (r < ground) break; points.push(at(r, angle)); }
  return points.reverse();
}
/** The same on the night side, where the wind pulls them into a long tail, the more the further they get from the ground. */
export function nightLine(size: number, ground: number): Point[] {
  const reach = ground * 1.35 + size * 9, start = Math.acos(Math.sqrt(ground / reach)), STEPS = 24;
  return Array.from({ length: STEPS + 1 }, (_, k) => {
    const angle = start * (1 - k / STEPS), r = reach * Math.cos(angle) ** 2, [x, y] = at(r, angle), pull = size * (r - ground) / (reach - ground);
    return [-x * (1 + 1.3 * pull), y * (1 + 0.5 * pull)];
  });
}
/** The way in while the wind points south: through the gap in front, under the edge and down to the ground near the pole. */
export function wayIn(shield: Shield, depth: number, ground: number): Point[] {
  const points: Point[] = [], TURN = 70;
  for (let angle = 6; angle <= TURN; angle += 4) points.push(at(depth * edgeAt(shield, angle * RAD), angle * RAD));
  const top = depth * edgeAt(shield, TURN * RAD);
  for (let part = 1; part <= 6; part++) points.push(at(top + (ground - top) * part / 6, (TURN + 8 * Math.sin(part / 6 * Math.PI)) * RAD));
  return points;
}

/* ---------- The air ---------- */

/** Numbers from 0 to 1 as if by chance, the same ones every time (mulberry32, so that seeds in a row do not look alike). */
export function dots(count: number, seed: number): number[] {
  let state = seed;
  return Array.from({ length: count }, () => {
    state = state + 0x6d2b79f5 | 0;
    let mixed = Math.imul(state ^ state >>> 15, 1 | state);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  });
}
/** Dots of air over the horizon, fewer and fewer with the height. The usual ones never move, and `extra` adds the ones that a storm
 * brings, in the share that drag grows. */
export function airDots(width: number, height: number, satellite: number, extra: number): { usual: Point[]; added: Point[] } {
  const SCALE = 46, AT_SATELLITE = 5.4e-4, MOST = 0.026, usual: Point[] = [], added: Point[] = [];
  // The heights fill the space in even steps (Roberts' sequence), because with chance alone the share would come out wrong. Chance
  // only moves the dots to the sides, so that they do not make rows.
  const place = (k: number, step: number) => (0.5 + k * step) % 1, tries = Math.round(width * height * MOST), across = dots(tries, 77);
  for (let k = 0; k < tries; k++) {
    const x = across[k] * width, y = place(k, 0.6710436067) * height, need = place(k, 0.5497004779) * MOST, here = AT_SATELLITE * Math.exp((satellite - y) / SCALE);
    if (need < here) usual.push([x, y]); else if (need < here * (1 + extra)) added.push([x, y]);
  }
  return { usual, added };
}
