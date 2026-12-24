import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOrbitSourceStatus,
  classifyL1SourceStatus,
  summarizeSourceStatuses,
  type SourceStatus,
} from './sourceStatus';

const staticConnectedSources: SourceStatus[] = [
  { id: 'l1', name: 'L1', status: 'connected', lastUpdated: '2026-07-16T10:00:00Z' },
  { id: 'alerts', name: 'Alerts', status: 'connected', lastUpdated: '2026-07-16T10:00:00Z' },
  { id: 'scales', name: 'Scales', status: 'connected', lastUpdated: '2026-07-16T10:00:00Z' },
];

const read = { value: {}, at: Date.parse('2026-07-16T10:05:00Z'), busy: false, failed: false };
const waiting = { value: null, at: 0, busy: true, failed: false };
const failed = { value: null, at: Date.parse('2026-07-16T10:06:00Z'), busy: false, failed: true };

test('orbits that have not arrived yet are Checking and do not count as available', () => {
  for (const entries of [[], [waiting], [waiting, waiting]]) {
    const orbits = buildOrbitSourceStatus(entries);
    assert.equal(orbits.status, 'checking');
    assert.equal(orbits.lastUpdated, null);
    assert.deepEqual(summarizeSourceStatuses([...staticConnectedSources, orbits]), { availableCount: 3, totalCount: 4, tone: 'checking' });
  }
});

test('orbits are working as soon as some have arrived and none has failed', () => {
  const orbits = buildOrbitSourceStatus([read, waiting]);
  assert.equal(orbits.status, 'connected');
  assert.equal(orbits.lastUpdated, '2026-07-16T10:05:00.000Z');
  assert.equal(orbits.detail, null);
  // A satellite without a public orbit is an answer too.
  assert.equal(buildOrbitSourceStatus([{ ...read, value: null }]).status, 'connected');
  assert.deepEqual(summarizeSourceStatuses([...staticConnectedSources, orbits]), { availableCount: 4, totalCount: 4, tone: 'connected' });
});

test('some orbits that cannot be read leave the source incomplete, and all of them, offline', () => {
  const some = buildOrbitSourceStatus([read, failed]);
  assert.equal(some.status, 'partial');
  assert.equal(some.detail, '1 of 2 orbits could not be read.');
  assert.equal(some.lastUpdated, '2026-07-16T10:05:00.000Z', 'the time of a failure is not news');
  assert.equal(summarizeSourceStatuses([...staticConnectedSources, some]).tone, 'degraded');
  const all = buildOrbitSourceStatus([failed]);
  assert.equal(all.status, 'offline');
  assert.deepEqual(summarizeSourceStatuses([...staticConnectedSources, all]), { availableCount: 3, totalCount: 4, tone: 'offline' });
});

test('Partial sources count as available while an Offline source controls overall severity', () => {
  const sources: SourceStatus[] = [
    { id: 'partial', name: 'Partial', status: 'partial', lastUpdated: null },
    { id: 'working', name: 'Working', status: 'connected', lastUpdated: null },
    { id: 'offline', name: 'Offline', status: 'offline', lastUpdated: null },
  ];

  assert.deepEqual(summarizeSourceStatuses(sources), {
    availableCount: 2,
    totalCount: 3,
    tone: 'offline',
  });
});

test('live L1 state is based on usable sample families and scientific freshness', () => {
  assert.equal(classifyL1SourceStatus({
    sampleTimeUtc: '2026-07-16T10:00:00Z',
    freshness: 'fresh',
    magneticAvailable: true,
    plasmaAvailable: true,
  }), 'connected');
  assert.equal(classifyL1SourceStatus({
    sampleTimeUtc: '2026-07-16T10:00:00Z',
    freshness: 'fresh',
    magneticAvailable: true,
    plasmaAvailable: false,
  }), 'partial');
  assert.equal(classifyL1SourceStatus({
    sampleTimeUtc: '2026-07-16T10:00:00Z',
    freshness: 'degraded',
    magneticAvailable: true,
    plasmaAvailable: true,
  }), 'partial');
  assert.equal(classifyL1SourceStatus({
    sampleTimeUtc: '2026-07-16T10:00:00Z',
    freshness: 'stale',
    magneticAvailable: true,
    plasmaAvailable: true,
  }), 'offline');
  assert.equal(classifyL1SourceStatus({
    sampleTimeUtc: null,
    freshness: 'stale',
    magneticAvailable: false,
    plasmaAvailable: false,
  }), 'offline');
});
