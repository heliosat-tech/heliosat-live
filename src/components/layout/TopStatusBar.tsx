"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { AdminIndicator } from '../auth/AdminIndicator';
import { AuthControls } from '../auth/AuthControls';
import { SOURCE_STATUS_LABEL, summarizeSourceStatuses, type SourceStatus } from './sourceStatus';

const TIME_ZONES: { id: string; label: string; tz?: string }[] = [
  { id: 'UTC', label: 'UTC', tz: 'UTC' },
  { id: 'local', label: 'Local' }, // no tz => browser local
  { id: 'America/New_York', label: 'New York', tz: 'America/New_York' },
  { id: 'America/Los_Angeles', label: 'Los Angeles', tz: 'America/Los_Angeles' },
  { id: 'Europe/London', label: 'London', tz: 'Europe/London' },
  { id: 'Europe/Madrid', label: 'Madrid', tz: 'Europe/Madrid' },
  { id: 'Asia/Tokyo', label: 'Tokyo', tz: 'Asia/Tokyo' },
];

const TZ_STORAGE_KEY = 'helios.clockTz';

const zoneOf = (id: string) => TIME_ZONES.find(zone => zone.id === id) ?? TIME_ZONES[0];
const timeOf = (date: Date, zone: { tz?: string }) => new Intl.DateTimeFormat('en-GB', { timeZone: zone.tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
const dayOf = (date: Date, zone: { tz?: string }) => new Intl.DateTimeFormat('en-GB', { timeZone: zone.tz, weekday: 'short', day: 'numeric', month: 'short' }).format(date);

/** A button that opens a small panel. Clicking outside or pressing Escape closes it. */
function Menu({ label, name, children }: { label: ReactNode; name: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return (
    <div className="mc-menu" ref={box}>
      <button type="button" aria-expanded={open} aria-label={name} onClick={() => setOpen(!open)}>{label}<ChevronDown size={13} aria-hidden="true" /></button>
      {open && <div>{children(() => setOpen(false))}</div>}
    </div>
  );
}

const HEALTH = {
  connected: 'All data live',
  degraded: 'Some data incomplete',
  checking: 'Checking data',
  offline: 'Some data missing',
} as const;

export function TopStatusBar({ sources, children }: { sources: SourceStatus[]; children?: ReactNode }) {
  // Null until mount, so that the server and the first render of the browser agree.
  const [now, setNow] = useState<Date | null>(null);
  const [zoneId, setZoneId] = useState('UTC');
  const zone = zoneOf(zoneId), { tone } = summarizeSourceStatuses(sources);

  useEffect(() => {
    const first = window.setTimeout(() => {
      setNow(new Date());
      try { setZoneId(zoneOf(window.localStorage.getItem(TZ_STORAGE_KEY) ?? 'UTC').id); } catch { /* UTC then. */ }
    }, 0);
    const timer = setInterval(() => setNow(new Date()), 5_000);
    return () => { window.clearTimeout(first); clearInterval(timer); };
  }, []);
  const chooseZone = (id: string) => {
    setZoneId(id);
    try { window.localStorage.setItem(TZ_STORAGE_KEY, id); } catch { /* Not remembered. */ }
  };

  return (
    <header className="mc-header">
      <div className="mc-bar">
        {children}
        <div className="mc-tools">
          <Menu name="Time zone" label={<span>{now ? timeOf(now, zone) : '--:--'} <small>{zone.label}</small></span>}>{close => <>
            <p>{now && dayOf(now, zone)}</p>
            <ul>{TIME_ZONES.map(item => <li key={item.id}><button type="button" aria-pressed={item.id === zone.id} onClick={() => { chooseZone(item.id); close(); }}><span>{item.label}</span><span>{now && timeOf(now, item)}</span></button></li>)}</ul></>}
          </Menu>
          <Menu name={`Data sources: ${HEALTH[tone]}`} label={<><i data-tone={tone} aria-hidden="true" /><span>{HEALTH[tone]}</span></>}>{() => <>
            <p>Where the data comes from, and when it last arrived ({zone.label})</p>
            <ul>{sources.map(source => <li key={source.id} title={source.detail ?? undefined}>
              <i data-tone={source.status === 'partial' ? 'degraded' : source.status} aria-hidden="true" /><span>{source.name}</span>
              <span>{source.status === 'connected' && source.lastUpdated ? timeOf(new Date(source.lastUpdated), zone) : SOURCE_STATUS_LABEL[source.status]}</span></li>)}</ul></>}
          </Menu>
          <div className="mc-account">
            <AdminIndicator />
            <AuthControls />
          </div>
        </div>
      </div>
    </header>
  );
}
