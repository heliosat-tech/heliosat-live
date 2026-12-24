"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Figure } from "@/lib/drag-tracks";

/** Several readings that share the time axis, so that a cause and its effect are one above the other. The figures on the left
 * are the present ones, or those of the moment that one points at. */
export function Tracks({ label, figure: { tracks, from, to, now, step, lines, dates, title } }: { /** What the whole figure is about, for screen readers. */ label: string; figure: Figure }) {
  const [near, setNear] = useState<number | null>(null), plot = useRef<HTMLDivElement>(null), at = near ?? now, x = (moment: number) => 100 * (moment - from) / (to - from);
  const go = (moment: number) => setNear(Math.max(from + step / 2, Math.min(to - step / 2, (Math.floor(moment / step) + 0.5) * step)));
  const follow = (event: PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box) return;
    const share = (event.clientX - box.left) / box.width;
    if (share < -0.01 || share > 1.01) setNear(null); else go(from + share * (to - from));
  };
  const keys = (event: KeyboardEvent) => {
    const jump = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
    if (jump) go(at + jump * step); else if (event.key === "Home") go(from); else if (event.key === "End") go(to); else if (event.key === "Escape") setNear(null); else return;
    event.preventDefault();
  };
  const when = near === null ? "Now" : title(at), readings = tracks.map(track => track.read(at));
  return <div className="mc-tracks">
    <p className="mc-tracks-when"><b>{when}</b>{near === null ? <span>Point at the chart to read any other moment</span> : at > now && <span>Forecast</span>}</p>
    <div className="mc-tracks-body" role="slider" tabIndex={0} aria-label={label} aria-valuemin={from} aria-valuemax={to} aria-valuenow={at}
      aria-valuetext={`${when}. ${tracks.map((track, k) => { const reading = readings[k]; return `${track.name}: ${reading ? `${reading.value} ${reading.unit}. ${reading.note}` : "no data"}`; }).join(". ")}`}
      onPointerDown={follow} onPointerMove={follow} onPointerLeave={() => setNear(null)} onKeyDown={keys} onBlur={() => setNear(null)}>
      {tracks.map((track, k) => {
        const [low, high] = track.range, y = (value: number) => 100 * (Math.max(low, Math.min(high, value)) - low) / (high - low), reading = readings[k], path = (points: readonly (readonly [number, number])[]) => points.map(([moment, value]) => `${x(moment).toFixed(3)} ${(100 - y(value)).toFixed(2)}`).join("L");
        return <div key={track.id} className="mc-track">
          <div className="mc-track-read"><span>{track.name}</span><strong>{reading?.value ?? "—"}{reading && <small> {reading.unit}</small>}</strong><em>{reading?.note ?? "No data"}</em></div>
          <div ref={k ? undefined : plot} className={`mc-track-plot${track.tall ? " is-tall" : ""}`}>
            {lines.map(moment => <u key={moment} style={{ left: `${x(moment)}%` }}/>)}
            {track.ticks.map(value => <span key={value} style={{ bottom: `${y(value)}%` }}><em>{value.toLocaleString("en-GB")}</em></span>)}
            {track.mark && <span className="is-mark" style={{ bottom: `${y(track.mark.value)}%` }}><small>{track.mark.label}</small></span>}
            <div className="mc-track-ahead" style={{ left: `${x(now)}%` }}>{k === 0 && <b>Now</b>}</div>
            {track.bars?.map(bar => <i key={bar.from} data-level={bar.level} data-ahead={bar.ahead || undefined} className={near !== null && at >= bar.from && at < bar.to ? "is-on" : ""}
              style={{ left: `${x(Math.max(from, bar.from))}%`, width: `${x(Math.min(to, bar.to)) - x(Math.max(from, bar.from))}%`, height: `${Math.max(1.5, y(bar.value))}%` }}/>)}
            {(track.lines || track.bands) && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {track.bands?.map(({ kind, points }) => points.length > 1 && <path key={kind} className="is-band" data-kind={kind} d={`M${path(points.map(([moment, , top]) => [moment, top] as const))}L${path([...points].reverse().map(([moment, bottom]) => [moment, bottom] as const))}Z`}/>)}
              {track.lines?.map(({ kind, points }) => <path key={kind} data-kind={kind} d={runs(points).map(run => `M${path(run)}`).join("")}/>)}
            </svg>}
            {near !== null && <s style={{ left: `${x(at)}%` }}/>}
            {reading?.y != null && <b className="mc-track-dot" data-kind={at > now ? "next" : "seen"} style={{ left: `${x(at)}%`, bottom: `${y(reading.y)}%` }}/>}
          </div>
        </div>;
      })}
    </div>
    <div className="mc-track mc-track-dates" aria-hidden="true"><div/><div>{dates.map(({ at: moment, text, more }) => <span key={moment} style={{ left: `${x(moment)}%` }}>{text}{more && <small> {more}</small>}</span>)}</div></div>
  </div>;
}
/** The stretches of a line between its gaps. */
function runs(points: readonly (readonly [number, number | null])[]): [number, number][][] {
  const found: [number, number][][] = [[]];
  for (const [at, value] of points) if (value === null) found.push([]); else found[found.length - 1].push([at, value]);
  return found.filter(run => run.length > 1);
}
