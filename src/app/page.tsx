import { classifyL1SourceStatus, type SourceStatus } from '@/components/layout/sourceStatus';
import { MissionControl } from '@/components/mission/MissionControl';
import './mission.css';
import '@/components/drag-forecast.css';
import { FleetProvider } from '@/contexts/FleetContext';
import { SatelliteWatchProvider } from '@/contexts/SatelliteWatchContext';
import { DashboardSync } from '@/components/DashboardSync';
import { fetchNoaaAlerts } from '@/services/noaaAlertsService';
import { buildL1ForecastPanelData } from '@/services/l1ForecastPanelService';
import { fetchKpForecast, fetchNoaaStormScales } from '@/services/noaaStormScalesService';
import { loadG3StudySummary } from '@/services/geomagneticStormStudySummaryService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// The server brings the space weather. Everything about satellites is asked for by the browser, which knows which ones to show.
export default async function Home() {
  const [alerts, l1, scales, kp, study] = await Promise.all([
    fetchNoaaAlerts(),
    buildL1ForecastPanelData(),
    fetchNoaaStormScales(),
    fetchKpForecast(),
    loadG3StudySummary(),
  ]);

  const sources: SourceStatus[] = [
    {
      id: 'l1-solar-wind',
      name: 'Solar wind at L1',
      status: classifyL1SourceStatus({
        sampleTimeUtc: l1.latest.sampleTimeUtc,
        freshness: l1.freshness,
        magneticAvailable: l1.latest.bt !== null || l1.latest.bz !== null,
        plasmaAvailable: l1.latest.speed !== null || l1.latest.density !== null,
      }),
      lastUpdated: l1.latest.sampleTimeUtc,
      detail: l1.sourceLabel ?? l1.warnings[0] ?? null,
    },
    {
      id: 'noaa-alerts',
      name: 'NOAA bulletins',
      status: alerts.isConnected ? 'connected' : 'offline',
      lastUpdated: alerts.lastUpdated,
      detail: alerts.errorMessage,
    },
    {
      id: 'noaa-storm-scales',
      name: 'NOAA storm scales',
      status: scales.observed === null ? 'offline' : scales.observed.observedAtUtc ? 'connected' : 'partial',
      lastUpdated: scales.observed?.observedAtUtc ?? null,
      detail: scales.errorMessage,
    },
  ];

  return (
    <FleetProvider>
      <SatelliteWatchProvider>
        <DashboardSync />
        <MissionControl sources={sources} observed={scales.observed} outlook={scales.outlook} kp={kp} l1={l1} study={study} alerts={alerts} />
      </SatelliteWatchProvider>
    </FleetProvider>
  );
}
