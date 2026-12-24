import {
  CELESTRAK_FAILURE_COOLDOWN_SECONDS,
  CELESTRAK_TLE_GROUPS,
  fetchSatelliteOrbits,
  fetchTleGroup,
  MAX_SATELLITES_PER_REQUEST,
} from '@/services/celestrakService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_GROUPS = new Set<string>(CELESTRAK_TLE_GROUPS);

function secondsUntil(value: string | null | undefined): number {
  const atMs = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(atMs)
    ? Math.max(1, Math.ceil((atMs - Date.now()) / 1_000))
    : CELESTRAK_FAILURE_COOLDOWN_SECONDS;
}

/** `?ids=25544,41335`: the current orbit of each of those satellites. */
async function satellites(list: string) {
  const ids = list.split(',').map(item => item.trim()).filter(Boolean);
  if (!ids.length || ids.length > MAX_SATELLITES_PER_REQUEST || !ids.every(id => /^[1-9]\d{0,8}$/.test(id))) {
    return Response.json({ error: `Give up to ${MAX_SATELLITES_PER_REQUEST} catalog numbers, separated by commas.` }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const data = await fetchSatelliteOrbits(ids.map(Number));
  return Response.json(data, {
    headers: { 'Cache-Control': data.failed.length ? 'no-store' : 'public, max-age=300, s-maxage=1800, stale-while-revalidate=21600' },
  });
}

/**
 * Same-origin CelesTrak proxy. Upstream polling is held to the official two-hour interval by
 * the service; this response cache is only a short browser/CDN convenience layer.
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams, list = query.get('ids');
  if (list !== null) return satellites(list);
  const requested = query.get('group')?.toLowerCase() ?? 'stations';
  const group = ALLOWED_GROUPS.has(requested) ? requested : 'stations';
  const data = await fetchTleGroup(group);

  if (data.tles.length === 0) {
    return Response.json(data, {
      status: 503,
      headers: {
        'Cache-Control': 'no-store',
        'Retry-After': String(secondsUntil(data.nextRetryAtUtc)),
        'X-Heliosat-Tle-Status': 'unavailable',
      },
    });
  }

  return Response.json(data, {
    status: 200,
    headers: {
      'Cache-Control': data.stale
        ? 'public, max-age=60, stale-while-revalidate=300'
        : 'public, max-age=300, stale-while-revalidate=3600',
      'X-Heliosat-Tle-Status': data.stale ? 'stale' : 'fresh',
    },
  });
}
