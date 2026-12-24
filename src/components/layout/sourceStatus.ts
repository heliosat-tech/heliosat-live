export type SourceConnectionState = 'connected' | 'partial' | 'checking' | 'offline';

export interface SourceStatus {
  id: string;
  name: string;
  status: SourceConnectionState;
  lastUpdated: string | null;
  detail?: string | null;
}

export interface SourceStatusSummary {
  availableCount: number;
  totalCount: number;
  tone: 'connected' | 'degraded' | 'checking' | 'offline';
}

const AVAILABLE_STATES = new Set<SourceConnectionState>(['connected', 'partial']);

export const SOURCE_STATUS_LABEL: Record<SourceConnectionState, string> = {
  connected: 'Working',
  partial: 'Incomplete',
  checking: 'Checking',
  offline: 'Not answering',
};

export function summarizeSourceStatuses(sources: SourceStatus[]): SourceStatusSummary {
  const availableCount = sources.filter(source => AVAILABLE_STATES.has(source.status)).length;
  const statuses = new Set(sources.map(source => source.status));

  const tone = statuses.has('offline')
    ? 'offline'
    : statuses.has('checking')
      ? 'checking'
      : statuses.has('partial')
        ? 'degraded'
        : 'connected';

  return { availableCount, totalCount: sources.length, tone };
}

/** How the orbits of the satellites on screen are arriving. */
export function buildOrbitSourceStatus(entries: readonly { value: unknown; at: number; busy: boolean; failed: boolean }[]): SourceStatus {
  const failed = entries.filter(entry => entry.failed).length, known = entries.filter(entry => entry.at > 0 && !entry.failed), latest = Math.max(0, ...known.map(entry => entry.at));
  const status: SourceConnectionState = !entries.length || (!known.length && !failed) ? 'checking' : failed === entries.length ? 'offline' : failed ? 'partial' : 'connected';
  return {
    id: 'orbits',
    name: 'Orbits, from CelesTrak',
    status,
    lastUpdated: latest ? new Date(latest).toISOString() : null,
    detail: failed ? `${failed} of ${entries.length} orbits could not be read.` : null,
  };
}

export function classifyL1SourceStatus(input: {
  sampleTimeUtc: string | null;
  freshness: 'fresh' | 'degraded' | 'stale';
  magneticAvailable: boolean;
  plasmaAvailable: boolean;
}): SourceConnectionState {
  if (!input.sampleTimeUtc || input.freshness === 'stale') return 'offline';
  if (!input.magneticAvailable && !input.plasmaAvailable) return 'offline';
  if (input.freshness === 'degraded' || !input.magneticAvailable || !input.plasmaAvailable) return 'partial';
  return 'connected';
}
