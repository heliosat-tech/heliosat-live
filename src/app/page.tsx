import { classifyL1SourceStatus, type SourceStatus } from '@/components/layout/sourceStatus';
import { MissionControl } from '@/components/mission/MissionControl';
import './mission.css';
import '@/components/drag-forecast.css';
import { SatelliteSelectionProvider } from '@/contexts/SatelliteSelectionContext';
import { SatelliteConfigProvider } from '@/contexts/SatelliteConfigContext';
import { SatelliteWatchProvider } from '@/contexts/SatelliteWatchContext';
import { DashboardSync } from '@/components/DashboardSync';
import { fetchNoaaEphemerisData, fetchNoaaMagnetometerData, fetchNoaaPlasmaData } from '@/services/noaaSolarWindService';
import { fetchNoaaAlerts } from '@/services/noaaAlertsService';
import { fetchTleGroup, type CelesTrakResponse } from '@/services/celestrakService';
import { buildL1ForecastPanelData } from '@/services/l1ForecastPanelService';
import { fetchNoaaStormScales } from '@/services/noaaStormScalesService';
import { loadG3StudySummary } from '@/services/geomagneticStormStudySummaryService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// The home is server-rendered on every navigation (force-dynamic). CelesTrak can be slow or
// down — its service retries for ~12s — and must not hold the whole dashboard render hostage.
// Cap the initial TLE fetch: if it overruns, render with an empty catalog and let the globe
// hydrate from /api/tle client-side. The in-flight fetchTleGroup keeps running and populates
// celestrakService's own cache, so the next render is warm.
const TLE_RENDER_BUDGET_MS = 3_000;
async function fetchTleForRender(): Promise<CelesTrakResponse> {
  const fallback: CelesTrakResponse = {
    isConnected: false,
    lastUpdated: null,
    errorMessage: 'CelesTrak slow — loading in background',
    tles: [],
    stale: false,
  };
  return Promise.race([
    fetchTleGroup('stations'),
    new Promise<CelesTrakResponse>(resolve => setTimeout(() => resolve(fallback), TLE_RENDER_BUDGET_MS)),
  ]);
}

export default async function Home() {
  const [noaaMagData, noaaPlasmaData, noaaEphemerisData, noaaAlertsData, celestrakData, l1ForecastData, stormScalesData, g3StudySummary] = await Promise.all([
    fetchNoaaMagnetometerData(),
    fetchNoaaPlasmaData(),
    fetchNoaaEphemerisData(),
    fetchNoaaAlerts(),
    fetchTleForRender(),
    buildL1ForecastPanelData(),
    fetchNoaaStormScales(),
    loadG3StudySummary(),
  ]);

  const magneticAvailable = l1ForecastData.latest.bt !== null || l1ForecastData.latest.bz !== null;
  const plasmaAvailable = l1ForecastData.latest.speed !== null || l1ForecastData.latest.density !== null;
  const l1Status = classifyL1SourceStatus({
    sampleTimeUtc: l1ForecastData.latest.sampleTimeUtc,
    freshness: l1ForecastData.freshness,
    magneticAvailable,
    plasmaAvailable,
  });

  // Server snapshot for NOAA-backed sources. CelesTrak is appended by the client bridge so
  // the one existing catalog fetch can reconcile a time-capped SSR result after hydration.
  const sources: SourceStatus[] = [
    {
      id: 'l1-solar-wind',
      name: 'L1 Solar Wind',
      status: l1Status,
      lastUpdated: l1ForecastData.latest.sampleTimeUtc,
      detail: l1ForecastData.sourceLabel ? `Live source: ${l1ForecastData.sourceLabel}` : l1ForecastData.warnings[0] ?? null,
    },
    {
      id: 'noaa-alerts',
      name: 'NOAA Alerts',
      status: noaaAlertsData.isConnected ? 'connected' : 'offline',
      lastUpdated: noaaAlertsData.lastUpdated,
      detail: noaaAlertsData.errorMessage,
    },
    {
      id: 'noaa-storm-scales',
      name: 'NOAA Storm Scales (G/S/R)',
      status: stormScalesData.observed === null
        ? 'offline'
        : stormScalesData.observed.observedAtUtc
          ? 'connected'
          : 'partial',
      lastUpdated: stormScalesData.observed?.observedAtUtc ?? null,
      detail: stormScalesData.errorMessage,
    },
  ];

  return (
    <SatelliteSelectionProvider>
      <SatelliteConfigProvider initialTleData={celestrakData}>
        <SatelliteWatchProvider>
          <DashboardSync />
          <MissionControl
            sources={sources}
            observed={stormScalesData.observed}
            l1={l1ForecastData}
            study={g3StudySummary}
            noaaMagData={noaaMagData}
            noaaPlasmaData={noaaPlasmaData}
            noaaEphemerisData={noaaEphemerisData}
            noaaAlertsData={noaaAlertsData}
          />
        </SatelliteWatchProvider>
      </SatelliteConfigProvider>
    </SatelliteSelectionProvider>
  );
}
