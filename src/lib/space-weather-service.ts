/** Gathers the feeds of the space weather view. A source that fails leaves its part empty and never hides the others. */
import { parseExpectedWind, parseMeasuredWind, parseReason, readList, type SpaceWeatherFeed } from "./space-weather-feed";
import { getSunPicture } from "./sun-picture";

const TIMEOUT_MS = 12_000;
const NOAA = "https://services.swpc.noaa.gov";

async function ask(path: string): Promise<string> {
  const response = await fetch(`${NOAA}${path}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}
export async function getSpaceWeather(now = Date.now()): Promise<SpaceWeatherFeed> {
  const [wind, expected, reason, picture] = await Promise.all([
    ask("/products/geospace/propagated-solar-wind.json").then(text => parseMeasuredWind(readList(text), now)).catch(() => null),
    ask("/json/enlil_time_series.json").then(text => parseExpectedWind(readList(text))).catch(() => null),
    ask("/text/3-day-forecast.txt").then(parseReason).catch(() => null),
    getSunPicture({ method: "HEAD", now }).then(found => found && { at: found.at, by: found.by }).catch(() => null),
  ]);
  return { version: 1, at: now, wind, expected, reason, picture };
}
