"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Rich } from "@/components/drag-forecast-results";
import { extraOf, lossWithAp, typicalFlyer, type Loss } from "@/lib/drag-ahead";
import { metres } from "@/lib/drag-words";
import type { SpaceWeatherFeed } from "@/lib/space-weather-feed";
import { windNow, windRows } from "@/lib/space-weather-words";
import { airDots, CALM_DAY, dayLine, dots, edge, MAY_2024, minutesAhead, nightLine, shieldOf, stepsOf, stormOf, threadAt, wayIn, wayOf, type Moment, type Point } from "@/lib/storm-path";
import type { Drag } from "@/lib/use-space-weather";
import { waitLabel } from "@/lib/use-storm-notifications";
import { useWidth } from "@/lib/use-width";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";

const round = (value: number) => Math.round(value * 10) / 10, RAD = Math.PI / 180;
const lineOf = (points: readonly Point[]) => points.map(([x, y], k) => `${k ? "L" : "M"}${round(x)} ${round(y)}`).join("");
const mirror = (points: readonly Point[]): Point[] => points.map(([x, y]) => [x, -y]);
/** A line that closes on itself, out of its northern half. */
const whole = (half: readonly Point[]): Point[] => [...half, ...mirror(half).reverse().slice(1)];

const MODES = [
  { id: "now", label: "Now", lead: "This is each step **right now**" }, { id: "calm", label: "Calm day", lead: "This is each step on **a calm day**" },
  { id: "may", label: "May 2024 storm", lead: "This is each step in **a storm like that of May 2024**, the strongest in two decades" },
] as const;
/** From WIDE on, the close look at the air goes over the picture, on its right, and up to NARROW everything is smaller. The styles
 * count on the same figures, so that nothing moves once the width is known. */
const WIDE = 900, NARROW = 620, LENS = { width: 300, inset: 12 };
type Props = {
  live: L1ForecastPanelData; kp: number | null; /** Of the storm that there is now, on NOAA's scale. */ level: number | null; drag: Drag | null; /** What drag takes now from a usual satellite, at an altitude. */ loss: Loss | null; altitudeKm: number; altitude: string; /** The drag is on its way. */ loading: boolean;
  /** Address of the picture of the Sun, and who took it. */ sun: string; by: NonNullable<SpaceWeatherFeed["picture"]>["by"] | undefined; /** What goes under the four steps. */ children: ReactNode;
};
/** The whole way of a storm in one picture, with the readings of each step, and the same on a calm day and in a great storm. */
export function StormPath({ live, kp, level, drag, loss, altitudeKm, altitude, loading, sun, by, children }: Props) {
  const [mode, setMode] = useState<typeof MODES[number]["id"]>("now"), [box, width] = useWidth(), wide = width >= WIDE, panel = useRef<HTMLElement>(null);
  // Out of sight, nothing in it moves.
  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    const watch = new IntersectionObserver(([{ isIntersecting }]) => { node.toggleAttribute("data-away", !isIntersecting); });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  const moment = useMemo((): Moment => {
    const usual = (ap?: number) => drag && lossWithAp(drag, typicalFlyer(altitudeKm, drag.typical), ap);
    if (mode === "calm") return { ...CALM_DAY, loss: usual() };
    if (mode === "may") return { ...MAY_2024, loss: usual(MAY_2024.ap) };
    return { ...windNow(windRows(live), live.generatedAtMs), density: live.latest.density, kp, level, loss };
  }, [mode, live, kp, level, drag, loss, altitudeKm]);
  const steps = stepsOf(moment, altitude), ahead = mode === "now" && live.latest.transitMinutes !== null ? live.latest.transitMinutes : moment.speed && minutesAhead(moment.speed);
  return <section ref={panel} className="mc-panel mc-path">
    <div className="mc-row"><h2>How does a solar storm reach a satellite?</h2><div className="df-switch is-small" role="group" aria-label="Which moment">{MODES.map(({ id, label }) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}</div></div>
    <p className="mc-lead"><Rich>{`The wind from the Sun does not push satellites down. It shakes the magnetic field of the Earth, which heats the air up there, and that air slows them down. ${MODES.find(({ id }) => id === mode)!.lead}. Not to scale.`}</Rich></p>
    <div ref={box} className="mc-path-scene" data-level={stormOf(moment)}>
      <Space width={width} wide={wide} moment={moment} ahead={ahead} sun={mode === "calm" ? CALM_DAY.sun : mode === "may" ? MAY_2024.sun : sun} by={mode === "now" ? by : "SDO"}/>
      <Air width={wide ? LENS.width - 2 : width - 2} height={wide ? 294 : 200} loss={moment.loss} altitude={altitude}/>
      <ol>{steps.map(({ title, value, note, text }, k) => <li key={title}>
        <h3>{title}</h3>
        <p className="mc-path-value">{value ? <><b>{value}</b> {note}</> : k === 3 && loading ? <i className="mc-wait" role="status" aria-label="Loading"/> : "Not available right now"}</p>
        <p>{text}</p>
      </li>)}</ol>
    </div>
    {children}
  </section>;
}

/** Number of the step that a part of the picture is about. */
const Badge = ({ n, x }: { n: number; x: number }) => <g className="mc-path-badge" transform={`translate(${round(x)} 24)`}><circle r={10}/><text y={4}>{n}</text></g>;
const Craft = ({ x, y, size = 1 }: { x: number; y: number; size?: number }) => <g className="mc-path-craft" transform={`translate(${round(x)} ${round(y)}) scale(${size})`}><path d="M-19-4H-7V4H-19ZM7-4H19V4H7ZM-15-4V4M-11-4V4M11-4V4M15-4V4M-7 0H7"/><rect x={-5} y={-5.5} width={10} height={11} rx={1.5}/></g>;

/** From the Sun to the Earth: the wind, the direction of its field and the shield that stops it, or lets it in. */
function Space({ width, wide, moment, ahead, sun, by }: { width: number; wide: boolean; moment: Moment; ahead: number | null } & Pick<Props, "sun" | "by">) {
  const [failed, setFailed] = useState<string | null>(null), id = useId(), { speed, density, bz, kp } = moment, third = (wide ? width - LENS.width - LENS.inset : width) / 3;
  const narrow = width < NARROW, brief = third < 290, height = narrow ? 220 : 320, cy = height / 2, unit = narrow ? 5.2 : 7.6, planet = narrow ? 18 : 27, disc = narrow ? 58 : 118, cx = Math.round(third * (narrow ? 2.1 : 2.52));
  const scene = useMemo(() => {
    if (!width) return null;
    const shield = shieldOf({ speed, density, bz }), ground = planet / unit, place = (points: readonly Point[]) => lineOf(points.map(([x, y]) => [cx - x * unit, cy - y * unit]));
    const nose = cx - shield.nose * unit, way = bz === null ? null : wayOf(bz), strength = way === "south" ? Math.min(1, -bz! / 12) : 0, gap = way === "south" ? (10 + 16 * strength) * RAD : 0;
    // The wind: dashes that are longer the faster it goes, and closer together the denser it is.
    const dash = Math.max(3, (speed ?? 350) / 70), room = 4 * Math.max(26, Math.min(80, 64 / (Math.max(1, density ?? 5) / 5) ** 0.35)), thread = threadAt(shield), gapY = narrow ? 13 : 16, many = Math.floor(cy / gapY);
    const threads = Array.from({ length: 2 * many }, (_, k) => {
      const far = (k - many + 0.5) * gapY, x0 = Math.abs(far) < disc ? Math.sqrt(disc ** 2 - far ** 2) : 0, bend = Math.max(x0 + 1, nose - 60), points: Point[] = [[x0, far]];
      for (let x = bend; x < width + 10; x += 9) points.push([x, Math.sign(far) * unit * thread((cx - x) / unit, Math.abs(far) / unit)]);
      const share = dots(4, 131 * k + 17).map(value => 0.4 + value), sum = share.reduce((a, b) => a + b, 0);
      return { d: lineOf(points.map(([x, y]) => [x, cy + y])), dashes: share.map(part => `${round(dash)} ${round(room * part / sum)}`).join(" "), start: Math.round(1000 * share[0]) };
    });
    const line = (points: readonly Point[]) => place(whole(points)), half = edge(shield, gap, (width - cx) / unit + 2);
    const inside = [0.93, 0.8].map(depth => wayIn(shield, depth, ground)).map((path, k): Point[] => [[shield.nose * 1.35, path[0][1] * (0.5 + 0.3 * k)], ...path]);
    // The arrows of its field ride on it, the longer the stronger it is. They only get past the shield if it is open.
    const first = disc + (narrow ? 16 : 34), ride = narrow ? 34 : 78, last = nose - (gap ? narrow ? 12 : 24 : ride + 8), count = Math.max(1, Math.floor((last - first) / ride) + 1);
    return {
      threads, period: Math.round(4 * round(dash) + room), nose, way, strength, gap: { x: cx - half[0][0] * unit, y: half[0][1] * unit },
      fill: place([...edge(shield, 0, (width - cx) / unit + 2), ...mirror(edge(shield, 0, (width - cx) / unit + 2)).reverse()]), edges: gap ? [place(half), place(mirror(half))] : [line([...half].reverse())],
      days: [0.42, 0.62, 0.82, ...(gap ? [] : [0.96])].map(size => ({ half: dayLine(shield, size, ground), at: cx - size * shield.nose * unit })).filter(({ half }) => half.length > 0).map(({ half, at }) => ({ d: line(half), at })), nights: [0.05, 0.35, 0.8, 1.4].map(size => line(nightLine(size, ground))),
      inside: inside.flatMap(path => [place(path), place(mirror(path))]), arrows: Array.from({ length: count }, (_, k) => last - (count - 1 - k) * ride), ride, long: way === null || way === "neither" ? 0 : (narrow ? 5 : 8) + (narrow ? 9 : 16) * Math.min(1, Math.abs(bz!) / 25),
    };
  }, [width, narrow, cy, unit, planet, disc, cx, speed, density, bz]);
  const pace = (speed ?? 350) / (narrow ? 11 : 6), checkpoint = Math.round(narrow ? (disc + (scene?.nose ?? 0)) / 2 : 1.35 * third), face = { x: cx + planet * 0.72, y: cy - planet * 0.72 }, lens = width - LENS.width - LENS.inset;
  return <div className="mc-path-space" aria-hidden="true">
    {/* Without its picture there is still a drawn Sun. */}
    <i data-by={by} style={{ "--disc": `${2 * disc}px` } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element -- it already comes at the right size */}
      {failed !== sun && <img src={sun} alt="" onError={() => setFailed(sun)}/>}</i>
    {scene && <svg width={width} height={height} style={{ "--period": scene.period, "--flow": `${(scene.period / pace).toFixed(2)}s`, "--ride": `${scene.ride}px`, "--step": `${(scene.ride / pace).toFixed(2)}s`, "--calm": 1 - Math.min(1, ((speed ?? 350) - 300) / 300) } as CSSProperties}>
      <defs><radialGradient id={`${id}heat`}><stop offset="0" stopColor="#ffb264" stopOpacity=".9"/><stop offset="1" stopColor="#ff7a45" stopOpacity="0"/></radialGradient>
        <linearGradient id={`${id}shield`} gradientUnits="userSpaceOnUse" x1={scene.nose} x2={width}><stop offset="0" className="is-shield" stopOpacity=".3"/><stop offset=".55" className="is-shield" stopOpacity=".1"/><stop offset="1" className="is-shield" stopOpacity=".02"/></linearGradient></defs>
      <g className="mc-path-wind">{scene.threads.map(({ d, dashes, start }, k) => <path key={k} d={d} strokeDasharray={dashes} style={{ animationDelay: `${-start}ms` }}/>)}</g>
      {!narrow && <g className="mc-path-check"><line x1={checkpoint} x2={checkpoint} y1={62} y2={height - 14}/></g>}
      {scene.long > 0 && <g className="mc-path-field" data-way={scene.way}>{scene.arrows.map((x, k) => <g key={k} transform={`translate(${round(x)} ${cy})`}><path className={k === 0 ? "is-first" : k === scene.arrows.length - 1 ? "is-last" : undefined}
        d={`M0 ${-scene.long}V${scene.long}${scene.way === "south" ? `M-5 ${scene.long - 6}L0 ${scene.long}L5 ${scene.long - 6}` : `M-5 ${6 - scene.long}L0 ${-scene.long}L5 ${6 - scene.long}`}`}/></g>)}</g>}
      <g className="mc-path-shield" style={{ transformOrigin: `${cx}px ${cy}px`, "--shake": `${(4.6 - 0.38 * (kp ?? 0)).toFixed(2)}s`, "--much": 0.003 * (kp ?? 0) } as CSSProperties}>
        <path className="is-inside" d={scene.fill} fill={`url(#${id}shield)`}/>
        {scene.nights.map((d, k) => <path key={k} className="is-line" d={d}/>)}
        {scene.days.map(({ d, at }, k) => <g key={k}><path className="is-line" d={d}/><path className="is-head" d={`M${round(at - 3.5)} ${cy + 2.5}L${round(at)} ${cy - 3.5}L${round(at + 3.5)} ${cy + 2.5}`}/></g>)}
        {scene.edges.map((d, k) => <path key={k} className="is-edge" d={d}/>)}
      </g>
      {scene.strength > 0 && <g className="mc-path-in" style={{ opacity: 0.4 + 0.6 * scene.strength }}>{scene.inside.map((d, k) => <path key={k} d={d} strokeDasharray={scene.threads[k].dashes}/>)}
        {[-1, 1].map(side => <circle key={side} cx={cx} cy={cy + side * planet * 0.96} r={planet * (0.7 + 0.5 * scene.strength)} fill={`url(#${id}heat)`}/>)}</g>}
      <image href="/earth/globe.webp" x={cx - planet - 0.5} y={cy - planet - 0.5} width={2 * planet + 1} height={2 * planet + 1}/>
      {!narrow && scene.way && <g transform={`translate(${round(scene.gap.x - 10)} ${round(cy - Math.max(scene.gap.y, 26) - 14)})`}><rect className="mc-path-back" x={-82} y={-13} width={86} height={19} rx={6}/><text className="mc-path-note" textAnchor="end">{scene.way === "south" ? "Shield open" : "Shield closed"}</text></g>}
      <rect className="mc-path-back" {...(narrow ? { x: checkpoint - 43, y: 37, width: 86, height: 30 } : { x: checkpoint - 22, y: 30, width: brief ? 164 : 262, height: 38 })} rx={8}/>
      <Craft x={checkpoint} y={narrow ? 75 : 49} size={narrow ? 0.7 : 0.9}/>
      <text className="mc-path-note" x={checkpoint + (narrow ? 0 : 26)} y={narrow ? 48 : 45} textAnchor={narrow ? "middle" : "start"}>{narrow ? <>measured<tspan x={checkpoint} dy={14}>{ahead === null ? "before" : `${waitLabel(ahead)} before`}</tspan></>
        : <>{brief ? `measured${ahead === null ? "" : ` ${waitLabel(ahead)}`}` : "Satellites 1.5 million km away"}<tspan x={checkpoint + 26} dy={16}>{brief ? "before it gets here" : `measure it ${ahead === null ? "" : `${waitLabel(ahead)} `}before it gets here`}</tspan></>}</text>
      <g className="mc-path-zoom" style={wide ? undefined : { opacity: 0.55 }}><circle cx={face.x} cy={face.y} r={6}/><path d={wide ? `M${round(face.x + 2)} ${round(face.y - 6)}L${lens + 5} ${LENS.inset + 4}M${round(face.x + 2)} ${round(face.y + 6)}L${lens + 5} ${height - LENS.inset - 4}` : `M${round(face.x - 5)} ${round(face.y + 4)}L0 ${height}M${round(face.x + 6)} ${round(face.y + 2)}L${width} ${height}`}/></g>
      {[1, 2, 3].map(n => <Badge key={n} n={n} x={(n - 1) * third + 24}/>)}
    </svg>}
  </div>;
}

/** A close look at the air that a satellite goes through. The dots of the usual air stay, and a storm adds its own. */
function Air({ width, height, loss, altitude }: { width: number; height: number; loss: Loss | null; altitude: string }) {
  const id = useId(), extra = loss ? extraOf(loss) : 0, more = extra >= 0.075, ground = height - (height > 250 ? 66 : 48), radius = 560, cx = width / 2, cy = ground + radius, orbit = height > 250 ? 128 : 82, turn = width / radius;
  const { usual, added } = useMemo(() => {
    const { usual, added } = airDots(Math.max(0, width), ground, orbit, extra), wrap = (points: readonly Point[]) => [0, 1].flatMap(copy => points.map(([x, y]) => { const angle = (x - width / 2) / radius + copy * turn; return `M${round(width / 2 + (radius + y) * Math.sin(angle))} ${round(cy - (radius + y) * Math.cos(angle))}h0`; })).join("");
    return { usual: wrap(usual), added: wrap(added) };
  }, [width, ground, orbit, extra, cy, turn]);
  const side = Math.asin(Math.min(1, (width / 2 + 4) / (radius + orbit))), left = [cx - (radius + orbit) * Math.sin(side), cy - (radius + orbit) * Math.cos(side)], down = metres(loss ? loss.loss : 0);
  return <div className="mc-path-air" aria-hidden="true">
    {width > 0 && <svg width={width} height={height} style={{ "--turn": `${-turn}rad` } as CSSProperties}>
      <defs>{[["cool", "#6fa8e0", 0.5, 96], ["warm", "#ff9a52", 0.62, 190]].map(([name, color, opacity, reach]) => <radialGradient key={name} id={`${id}${name}`} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={radius + Number(reach)}>
        <stop offset={radius / (radius + Number(reach))} stopColor={String(color)} stopOpacity={opacity}/><stop offset={(radius + Number(reach) * 0.35) / (radius + Number(reach))} stopColor={String(color)} stopOpacity={Number(opacity) * 0.36}/><stop offset="1" stopColor={String(color)} stopOpacity="0"/></radialGradient>)}</defs>
      <rect width={width} height={height} fill={`url(#${id}cool)`}/><rect className="is-warm" width={width} height={height} fill={`url(#${id}warm)`} style={{ opacity: more ? Math.min(1, 0.25 + extra * 0.6) : 0 }}/>
      <g className="mc-path-dots" style={{ transformOrigin: `${cx}px ${cy}px` }}><path d={usual}/>{more && <path className="is-added" d={added}/>}</g>
      <image href="/earth/horizon.webp" x={cx - 224} y={ground - 2.4} width={448} height={76} preserveAspectRatio="none"/>
      <path className="is-orbit" d={`M${round(left[0])} ${round(left[1])}A${radius + orbit} ${radius + orbit} 0 0 1 ${round(width - left[0])} ${round(left[1])}`}/>
      <Craft x={cx} y={cy - radius - orbit}/>
      <text className="mc-path-note" x={12} y={left[1] - 10}>{altitude}</text>
      {loss && <text className="mc-path-note is-loss" x={cx} y={cy - radius - orbit + 28} textAnchor="middle">↓ {down} a day</text>}
      <Badge n={4} x={24}/>
      <g className="mc-path-key"><rect className="mc-path-back" x={width - 136} y={8} width={132} height={more ? 38 : 20} rx={6}/><circle cx={width - 12} cy={19} r={2.2}/><text x={width - 21} y={23} textAnchor="end">usual air</text>{more && <><circle className="is-added" cx={width - 12} cy={37} r={2.2}/><text x={width - 21} y={41} textAnchor="end">added by the storm</text></>}</g>
    </svg>}
  </div>;
}
