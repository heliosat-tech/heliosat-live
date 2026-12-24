import { buildHistory, type HistoryPayload } from "./orbit-history";

/** Full public GP history of one catalog number, read on demand from IAU CPS
 * SatChecker (Space-Track history plus CelesTrak), reduced on the server to one
 * set per day plus inferred events. Only this fixed upstream is ever requested. */
export const SATCHECKER_HISTORY_URL = "https://satchecker.cps.iau.org/tools/get-tle-data/";
export const historyUrl = (id: number) => `${SATCHECKER_HISTORY_URL}?id=${id}&id_type=catalog`;

const FRESH_MS = 6 * 3600_000;
const KEEP_MS = 7 * 24 * 3600_000;
const FAILURE_BACKOFF_MS = 2 * 60_000;
const RETRY_AFTER_FAILURE_MS = 15_000;
const UPSTREAM_TIMEOUT_MS = 45_000;
// Every wait ends: a load still unsettled after this is treated as lost, for example
// when the runtime cancelled the request that started it along with its timers.
const DEADLINE_MS = 60_000;
const MAX_BODY_CHARACTERS = 80_000_000;
const MAX_ROWS = 400_000;
const MAX_MEMORY_ENTRIES = 12;
const MAX_CONCURRENT_UPSTREAM = 3;

export class HistoryError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export function parseHistoryId(value: string | null): number | null {
  if (!value || !/^\d{1,9}$/.test(value)) return null;
  const id = Number(value);
  return id >= 1 ? id : null;
}

type Stored = { payload: HistoryPayload; saved_at: number };
type CacheAdapter = { read(id: number): Promise<unknown>; write(id: number, record: Stored): Promise<void> };
type Options = { fetcher?: typeof fetch; now?: () => number; cache?: CacheAdapter; deadlineMs?: number };
/** keepAlive lets a download outlive the request that started it. */
type CallOptions = { keepAlive?: (work: Promise<unknown>) => void };
type Flight = { started: number; promise: Promise<Stored> };

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new HistoryError("The public archive took too long to respond.", 504)), ms);
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}

function storedRecord(value: unknown, id: number): Stored | null {
  const record = value as Stored | null;
  if (!record || typeof record !== "object" || typeof record.saved_at !== "number") return null;
  const payload = record.payload;
  if (!payload || payload.version !== 1 || payload.id !== id || !Array.isArray(payload.sets?.t) || !Array.isArray(payload.events)) return null;
  return record;
}

export function createHistoryService(options: Options = {}) {
  const fetcher = options.fetcher ?? fetch, now = options.now ?? Date.now, deadlineMs = options.deadlineMs ?? DEADLINE_MS;
  const memory = new Map<number, Stored>();
  const failures = new Map<number, { at: number; error: unknown }>();
  const inFlight = new Map<number, Flight>();
  let active = 0;
  const waiting: (() => void)[] = [];

  function remember(id: number, record: Stored) {
    memory.delete(id); memory.set(id, record);
    while (memory.size > MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value as number);
  }
  async function slot<T>(task: () => Promise<T>): Promise<T> {
    // Woken waiters check again, so a waiter whose request is gone cannot strand a free slot.
    while (active >= MAX_CONCURRENT_UPSTREAM) await new Promise<void>(resolve => waiting.push(resolve));
    active++;
    // A task that never settles still gives its slot back at the deadline.
    try { return await withDeadline(task(), deadlineMs); }
    finally { active--; for (const wake of waiting.splice(0)) wake(); }
  }
  async function download(id: number): Promise<Stored> {
    const url = historyUrl(id);
    let response: Response;
    try {
      response = await fetcher(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers: { Accept: "application/json", "User-Agent": "HELIOSAT/0.1 (orbit history research preview)" } });
    } catch (error) {
      const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new HistoryError(timeout ? "The public archive took too long to respond." : "The public archive could not be reached.", timeout ? 504 : 502);
    }
    if (!response.ok) throw new HistoryError(`The public archive returned HTTP ${response.status}.`, 502);
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BODY_CHARACTERS) throw new HistoryError("The history is larger than this preview accepts.", 502);
    const text = await response.text();
    if (text.length > MAX_BODY_CHARACTERS) throw new HistoryError("The history is larger than this preview accepts.", 502);
    let rows: unknown;
    try { rows = (JSON.parse(text) as { data?: unknown })?.data; } catch { rows = null; }
    if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw new HistoryError("The public archive returned an unexpected response.", 502);
    const payload = buildHistory(id, rows, new Date(now()).toISOString(), url);
    return { payload, saved_at: now() };
  }

  async function load(id: number): Promise<Stored> {
    let record = memory.get(id) ?? null;
    if (!record && options.cache) {
      try { record = storedRecord(await options.cache.read(id), id); } catch { record = null; }
      if (record) remember(id, record);
    }
    const age = record ? now() - record.saved_at : Infinity;
    if (record && age < FRESH_MS) return record;
    const failed = failures.get(id), sinceFailure = failed ? now() - failed.at : Infinity;
    const stale = record && age < KEEP_MS ? { ...record, payload: { ...record.payload, stale: true } } : null;
    // Do not hammer the archive: reuse a recent failure, or an older copy while backing off.
    if (stale && sinceFailure < FAILURE_BACKOFF_MS) return stale;
    if (!stale && failed && sinceFailure < RETRY_AFTER_FAILURE_MS) throw failed.error;
    try {
      const fresh = await slot(() => download(id));
      failures.delete(id); remember(id, fresh);
      try { await options.cache?.write(id, fresh); } catch { /* The edge cache is an optimisation only. */ }
      return fresh;
    } catch (error) {
      failures.set(id, { at: now(), error });
      while (failures.size > 200) failures.delete(failures.keys().next().value as number);
      if (stale) return stale;
      throw error;
    }
  }

  return async (id: number, call: CallOptions = {}): Promise<HistoryPayload> => {
    let flight = inFlight.get(id);
    // A shared load that outlived the deadline is stuck: stop handing it out.
    if (flight && now() - flight.started > deadlineMs) { inFlight.delete(id); flight = undefined; }
    if (!flight) {
      const created: Flight = { started: now(), promise: load(id) };
      created.promise.finally(() => { if (inFlight.get(id) === created) inFlight.delete(id); }).catch(() => {});
      inFlight.set(id, created);
      try { call.keepAlive?.(created.promise.catch(() => undefined)); } catch { /* Best effort: the deadline still bounds every wait. */ }
      flight = created;
    }
    // Each caller, including those joining a shared load, waits at most until the deadline.
    return (await withDeadline(flight.promise, deadlineMs)).payload;
  };
}

export const getOrbitHistory = createHistoryService();
