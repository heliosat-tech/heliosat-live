"use client";

/** What the space weather view asks for by itself: the feeds of the Sun, and the model that turns them into drag. */
import { useEffect, useMemo, useState } from "react";
import { withKp, type DragModel } from "./drag-ahead";
import { createSun, DAY_MS } from "./drag-forecast";
import { getJson, getSolar, loadModel, type DragFiles } from "./mission-data";
import type { SolarOutlook } from "./solar-outlook";
import type { SpaceWeatherFeed } from "./space-weather-feed";
import type { KpPoint } from "@/services/noaaStormScalesService";

export type Drag = DragModel & { /** Ballistic coefficient of a usual satellite. */ typical: number };
/** `today` in days from 1970-01-01 UTC. */
export function useSpaceWeather(today: number, kp: readonly KpPoint[]): { /** Undefined until it answers and null when it cannot. */ feed: SpaceWeatherFeed | null | undefined; drag: Drag | null; /** The model could not be read. */ failed: boolean } {
  const [feed, setFeed] = useState<SpaceWeatherFeed | null>(), [read, setRead] = useState<{ files: DragFiles; solar: SolarOutlook | null } | "failed" | null>(null);
  useEffect(() => {
    let gone = false;
    const ask = () => { if (!document.hidden) getJson<SpaceWeatherFeed>("/api/space-weather").then(value => { if (!gone) setFeed(value); }, () => { if (!gone) setFeed(last => last ?? null); }); };
    ask();
    const timer = setInterval(ask, 10 * 60_000);
    document.addEventListener("visibilitychange", ask);
    return () => { gone = true; clearInterval(timer); document.removeEventListener("visibilitychange", ask); };
  }, []);
  // The forecast of the Sun changes once a day.
  useEffect(() => {
    let gone = false;
    Promise.all([loadModel(), getSolar()]).then(([files, solar]) => { if (!gone) setRead({ files, solar }); }, () => { if (!gone) setRead("failed"); });
    return () => { gone = true; };
  }, [today]);
  const drag = useMemo(() => read === null || read === "failed" ? null
    : { table: read.files.table, file: read.files.solar, sun: withKp(createSun(read.files.solar, read.solar, today * DAY_MS), kp), typical: read.files.usual.typical.coefficient }, [read, today, kp]);
  return { feed, drag, failed: read === "failed" };
}
