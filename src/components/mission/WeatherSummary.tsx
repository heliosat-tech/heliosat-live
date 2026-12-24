import { ArrowUpRight } from "lucide-react";
import { Rich } from "@/components/drag-forecast-results";
import { dayName, nextHour, sentence, situation, stormName } from "@/lib/space-weather-words";
import type { L1ForecastPanelData } from "@/services/l1ForecastPanelService";
import type { KpPoint, NoaaOutlookDay, ObservedStormScales } from "@/services/noaaStormScalesService";
import { MissionLink } from "./MissionLink";
import { Levels } from "./charts";

/** Whether there is a storm now, in the next hour or in the next days. */
export function WeatherSummary({ live, observed, outlook, kp }: { live: L1ForecastPanelData; observed: ObservedStormScales | null; outlook: NoaaOutlookDay[]; kp: KpPoint[] }) {
  const now = live.generatedAtMs, state = situation(observed, kp, now), next = nextHour(live);
  return <section className="mc-panel mc-weather">
    <div className="mc-row"><h2>Is there a storm?</h2><MissionLink href="?view=weather">Space weather<ArrowUpRight size={15}/></MissionLink></div>
    <Levels level={state.level} letter="G"/>
    <h3>{state.title}</h3><p className="mc-say"><Rich>{`${state.text} ${state.effect}`.trim()}</Rich></p>
    <h3 data-tone={next.tone}>{next.title}</h3><p className="mc-say"><Rich>{next.text}</Rich></p>
    {outlook.length > 0 && <><h3>The next days, according to NOAA</h3><dl>{outlook.map(day => <div key={day.dateUtc}><dt>{dayName(day.dateUtc, now)}</dt><dd>{sentence(stormName(day.g.level))}</dd></div>)}</dl></>}
  </section>;
}
