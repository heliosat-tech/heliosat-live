import type { L1ForecastPanelData } from './l1ForecastPanelService';
import type { Comparator, EnvVariable, Threshold, WatchConfig } from '@/contexts/SatelliteWatchContext';
import type { FleetItem } from '@/lib/fleet';

// What an operator can set an alert on: the live solar wind and the disturbance that it causes.
export interface EnvVarDef {
  label: string;
  unit: string;
  defaultComparator: Comparator;
  defaultValue: number;
}

export const ENV_VARS: Record<EnvVariable, EnvVarDef> = {
  speed: { label: 'Solar-wind speed', unit: 'km/s', defaultComparator: 'gt', defaultValue: 600 },
  bz: { label: 'Bz of the solar wind', unit: 'nT', defaultComparator: 'lt', defaultValue: -10 },
  density: { label: 'Solar-wind density', unit: 'cm⁻³', defaultComparator: 'gt', defaultValue: 20 },
  bt: { label: 'Solar-wind magnetic field', unit: 'nT', defaultComparator: 'gt', defaultValue: 15 },
  kp: { label: 'Kp index', unit: '', defaultComparator: 'gte', defaultValue: 5 },
  dynamicPressure: { label: 'Solar-wind pressure', unit: 'nPa', defaultComparator: 'gt', defaultValue: 5 },
};

export const ENV_VARIABLE_ORDER: EnvVariable[] = ['kp', 'speed', 'bz', 'density', 'bt', 'dynamicPressure'];

export const COMPARATORS: Record<Comparator, string> = {
  gt: '>',
  lt: '<',
  gte: '≥',
  lte: '≤',
};

export type LiveEnv = Record<EnvVariable, number | null>;

/** Pressure of the solar wind in nPa, from the mass of its protons. */
const PRESSURE = 1.6726e-6;
/** What the alerts look at right now. Old readings do not count. The Kp index is the higher of NOAA's latest one and the most
 * that we expect in the next hour, the same two that the page shows, so that an alert comes as early as it can. */
export function buildLiveEnv({ latest, freshness, geomagneticForecast }: Pick<L1ForecastPanelData, 'latest' | 'freshness' | 'geomagneticForecast'>, observedKp: number | null): LiveEnv {
  const old = freshness === 'stale', { speed, bz, density, bt } = old ? { speed: null, bz: null, density: null, bt: null } : latest;
  const known = [old ? null : geomagneticForecast.peak?.kp ?? null, observedKp].filter(value => value !== null);
  return { speed, bz, density, bt, kp: known.length ? Math.max(...known) : null, dynamicPressure: speed === null || density === null ? null : PRESSURE * density * speed ** 2 };
}

export interface ActiveWatchAlert {
  id: number;
  satelliteName: string;
  instrumentName: string;
  threshold: Threshold;
  currentValue: number;
}

export function crosses(value: number, comparator: Comparator, target: number): boolean {
  switch (comparator) {
    case 'gt': return value > target;
    case 'lt': return value < target;
    case 'gte': return value >= target;
    case 'lte': return value <= target;
    default: return false;
  }
}

/** The thresholds of each satellite that the live values have crossed. */
export function evaluateWatchAlerts(
  config: WatchConfig,
  fleet: readonly FleetItem[],
  live: LiveEnv,
): ActiveWatchAlert[] {
  const alerts: ActiveWatchAlert[] = [];
  for (const { id, name } of fleet) {
    const instruments = config[id];
    if (!instruments?.length) continue;
    for (const instrument of instruments) {
      for (const threshold of instrument.thresholds) {
        const value = live[threshold.variable];
        if (value === null || !Number.isFinite(value)) continue;
        if (crosses(value, threshold.comparator, threshold.value)) {
          alerts.push({
            id,
            satelliteName: name,
            instrumentName: instrument.name,
            threshold,
            currentValue: value,
          });
        }
      }
    }
  }
  return alerts;
}

/** "Solar-wind speed > 600 km/s" */
export function formatThreshold(threshold: Threshold): string {
  const def = ENV_VARS[threshold.variable];
  return `${def.label} ${COMPARATORS[threshold.comparator]} ${threshold.value}${def.unit ? ` ${def.unit}` : ''}`;
}

/** "612 km/s" */
export function formatEnvValue(variable: EnvVariable, value: number): string {
  const def = ENV_VARS[variable];
  const digits = variable === 'speed' ? 0 : 1;
  return `${value.toFixed(digits)}${def.unit ? ` ${def.unit}` : ''}`;
}
