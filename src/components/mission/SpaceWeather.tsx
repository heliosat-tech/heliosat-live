"use client";

import { useMemo, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { Rich } from "@/components/drag-forecast-results";
import { dragByHours, lossAt, typicalFlyer, type Loss } from "@/lib/drag-ahead";
import { stormDrag } from "@/lib/drag-ahead-words";
import { height } from "@/lib/drag-words";
import type { FleetItem } from "@/lib/fleet";
import type { SpaceWeatherFeed } from "@/lib/space-weather-feed";
import { laterOn, latestKpOf, nextDays, nextHour, otherEffects, situation, span, stormNow } from "@/lib/space-weather-words";
import { useSpaceWeather, type Drag } from "@/lib/use-space-weather";
import type { StormNotifications } from "@/lib/use-storm-notifications";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import type { NoaaAlertsResponse } from "@/services/noaaAlertsService";
import type { KpPoint, NoaaOutlookDay, ObservedStormScales } from "@/services/noaaStormScalesService";
import { Bulletins } from "./Bulletins";
import { DragAhead } from "./DragAhead";
import { StormPath } from "./StormPath";
import { StormTable } from "./StormTable";
import { Wind } from "./Wind";
import { Levels } from "./charts";

const DAY_MS = 86_400_000, MINUTES = 60_000;
type Weather = { live: L1ForecastPanelData; observed: ObservedStormScales | null; outlook: NoaaOutlookDay[]; kp: KpPoint[] };
type Props = Weather & { alerts: NoaaAlertsResponse; notifications: StormNotifications; fleet: FleetItem[]; selected: number | null };
/** What the Sun is doing, how that turns into drag and what it costs each satellite. */
export function SpaceWeather({ alerts, notifications, fleet, selected, ...weather }: Props) {
  const { live, observed, kp } = weather, now = live.generatedAtMs, level = observed && stormNow(observed, kp, now), { feed, drag, failed } = useSpaceWeather(Math.floor(now / DAY_MS), kp);
  // Drag changes over hours, so there is no need to work it out again every minute.
  const slow = Math.floor(now / (10 * MINUTES)) * 10 * MINUTES;
  // Without NOAA nobody knows what storms are doing now.
  const usual = useMemo(() => { if (!drag || !kp.length && !drag.sun.official) return null; const { today } = drag.sun; return dragByHours(drag, typicalFlyer(USUAL_KM, drag.typical), kp, today, today + 5); }, [drag, kp]);
  return <>
    <Today {...weather} feed={feed} drag={drag} usual={usual} failed={failed} notifications={notifications}/>
    <StormPath live={live} kp={latestKpOf(observed, kp, now)} level={level} drag={drag} loss={usual && lossAt(usual, slow / DAY_MS)} altitudeKm={USUAL_KM} altitude={height(USUAL_KM)} loading={!drag && !failed} sun={sunImage(now)} by={feed?.picture?.by}><Wind live={live}/></StormPath>
    <DragAhead drag={drag} failed={failed} feed={feed} kp={kp} level={level} now={slow} fleet={fleet} selected={selected}/>
    {!failed && <StormTable drag={drag} kp={kp} now={slow} fleet={fleet}/>}
    <Bulletins data={alerts} now={now}/>
    <details className="mc-panel mc-method"><summary>Where does all this come from, and how far to trust it?</summary>
      <p><strong>The next hour.</strong> Satellites at L1, 1.5 million km towards the Sun, measure the solar wind before it gets here. From its speed we work out when it arrives, and from its speed and its magnetic field, averaged over 30 minutes, how much it will disturb the Earth. We only announce a storm when it would be strong (G3, about Kp 7) for at least 10 minutes, and when the readings are recent and cover at least 80% of that hour. Now they cover {live.geomagneticForecast.coveragePct.toFixed(0)}% and come from {live.sourceLabel ?? "NOAA"}. {live.warnings.join(" ")}</p>
      <p><strong>The next days and weeks.</strong> Both are forecasts by NOAA. The wind comes from its WSA-ENLIL model, which follows it from the Sun and usually gets the day right within one. The Kp index is broken down in hours for three days, and after that there is only one figure for each day, up to 45 days ahead.</p>
      <p><strong>Drag.</strong> We work it out with NRLMSIS 2.0, a model of the upper air, and with the drag that we measure on the public orbit of each satellite. We compared it with 18 satellites without engines from 2010 to 2026. In ordinary storms it was right within a fifth. In the strongest ones they only lost about 60% of what it says, so we lower it by that much.</p>
      <p><strong>The next years.</strong> Nobody can predict them. We take the Sun where it is today and let it do what it did from this same point in each of the last six cycles.</p>
      <p><strong>The way of a storm.</strong> The drawing follows the readings that go with it. The shield takes its size from the model of Shue and others (1998), which works it out from the wind. The calm day is an example. The storm of May 2024 has the averages of its worst three hours, from midnight on 11 May (OMNI, NASA), and the drag that it would bring today. The Sun next to them is that of 5 December 2019 and that of 11 May 2024.</p>
      <p><strong>The picture of the Sun.</strong> {feed?.picture?.by === "GOES" ? "It comes from the SUVI telescope of NOAA’s GOES satellites, and is renewed every quarter of an hour." : "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams. It is renewed every quarter of an hour."}</p>
    </details>
  </>;
}

const USUAL_KM = 500;
/** Our own server hands the picture of the Sun over, with a new address every quarter of an hour. */
const sunImage = (now: number) => `/api/sun-image?t=${Math.floor(now / (15 * MINUTES))}`;
/** Whether there is a storm and what comes next, next to the Sun that causes it. */
function Today({ live, observed, outlook, kp, feed, drag, usual, failed, notifications }: Weather & { feed: SpaceWeatherFeed | null | undefined; drag: Drag | null; usual: Loss[] | null; failed: boolean; notifications: StormNotifications }) {
  const now = live.generatedAtMs, state = situation(observed, kp, now), next = nextHour(live), days = nextDays(outlook, feed?.reason ?? null, now), other = otherEffects(observed, outlook);
  const extra = useMemo(() => usual && stormDrag(usual, now / DAY_MS, height(USUAL_KM)), [usual, now]);
  const loading = feed === undefined || !drag && !failed, after = outlook.length ? Date.parse(outlook[outlook.length - 1].dateUtc.slice(0, 10)) + DAY_MS : now + DAY_MS, later = loading ? null : laterOn(feed?.expected ?? null, drag?.sun ?? null, after);
  return <section className="mc-panel mc-sky">
    <SunPicture picture={feed?.picture ?? null} now={now}/>
    <div className="mc-sky-info">
      <Levels letter="G" level={state.level}><small>NOAA’s scale of storms</small></Levels>
      <h2>{state.title}</h2>
      {/* What a strong storm does to a satellite goes beyond drag. */}
      <p className="mc-say"><Rich>{[state.text, (!extra || (state.level ?? 0) >= 3) && state.effect, extra].filter(Boolean).join(" ")}</Rich></p>
      <dl className="mc-next">
        <div><dt>In the next hour</dt><dd><b data-tone={next.tone}>{next.title}.</b> <Rich>{next.brief}</Rich></dd></div>
        {days && <div><dt>{days.when}</dt><dd><Rich>{days.text}</Rich></dd></div>}
        {(loading || later) && <div><dt>After that</dt><dd>{later ? <Rich>{later}</Rich> : <i className="mc-wait" role="status" aria-label="Loading"/>}</dd></div>}
        {other && <div><dt>Particles and flares</dt><dd data-tone={other.active ? "alarm" : undefined}><Rich>{other.text}</Rich></dd></div>}
      </dl>
      <Notify {...notifications}/>
    </div>
  </section>;
}

/** The Sun as it is now. */
function SunPicture({ picture, now }: { picture: SpaceWeatherFeed["picture"]; now: number }) {
  const [failed, setFailed] = useState<string | null>(null), address = sunImage(now);
  if (failed === address) return null;
  return <figure className="mc-sun" data-by={picture?.by}>
    {/* eslint-disable-next-line @next/next/no-img-element -- it already comes at the right size */}
    <img src={address} alt="The Sun in ultraviolet light" width={1024} height={1024} onError={() => setFailed(address)}/>
    <figcaption>The Sun {picture ? `${span(now - picture.at)} ago, ` : ""}in ultraviolet light. Fast wind escapes through the dark areas. <span>{picture?.by === "GOES" ? "NOAA GOES" : "NASA SDO"}</span></figcaption>
  </figure>;
}

const NOTIFY = {
  on: { icon: BellRing, button: "Stop telling me", hint: "This browser will tell you when a strong storm (G3 or more) is on its way, as long as this page is open in some tab." },
  off: { icon: Bell, button: "Tell me about strong storms", hint: "This browser can tell you when a strong storm (G3 or more) is on its way, as long as this page is open in some tab." },
  blocked: { icon: BellOff, button: null, hint: "Notifications are blocked for this page. Allow them in the settings of the browser to hear about strong storms." },
  unsupported: { icon: BellOff, button: null, hint: "This browser cannot show notifications of strong storms." },
};
function Notify({ state, toggle }: StormNotifications) {
  const { icon: Icon, button, hint } = NOTIFY[state];
  return <div className="mc-notify">{button ? <button type="button" className="mc-button" aria-pressed={state === "on"} onClick={() => void toggle()}><Icon size={15}/>{button}</button> : <Icon size={16} aria-hidden="true"/>}<p className="mc-hint">{hint}</p></div>;
}
