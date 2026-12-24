"use client";

import { useEffect, useState } from "react";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";

const REFRESH_MS = 60_000;

/** The solar wind of the last hours and the forecast of the next one, asked for again every minute.
 * The page brings the first reading. When an answer fails, the last good one stays. */
export function useLiveForecast(initial: L1ForecastPanelData): L1ForecastPanelData {
  const [latest, setLatest] = useState(initial);
  useEffect(() => {
    let gone = false;
    const refresh = async () => {
      const response = await fetch("/api/l1-forecast", { cache: "no-store" });
      if (response.ok && !gone) setLatest(await response.json() as L1ForecastPanelData);
    };
    const timer = setInterval(() => { refresh().catch(() => {}); }, REFRESH_MS);
    return () => { gone = true; clearInterval(timer); };
  }, []);
  // The page also refreshes on its own, and then it can be the newer one.
  return latest.generatedAtMs >= initial.generatedAtMs ? latest : initial;
}
