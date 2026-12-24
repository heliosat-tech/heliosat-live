"use client";

/** Browser notifications of strong geomagnetic storms (G3 or more), for whoever asks for them.
 * The whole workspace uses this hook once, so they arrive in any view while the page is open. */
import { useCallback, useEffect, useState } from "react";
import type { GeomagneticSevereEvent, L1ForecastPanelData } from "@/services/l1ForecastPanelService";

const ENABLED_KEY = "heliosat.g3Notifications.enabled.v1", LAST_KEY = "heliosat.g3Notifications.lastEvent.v1";
/** Updates of the same storm are not announced again within these hours, unless it gets stronger. */
const SAME_EVENT_MS = 2 * 3_600_000, MEMORY_MS = 6 * 3_600_000;
/** The forecast needs recent readings and most of the arrival window to be worth an alarm. */
export const LEAST_COVERAGE = 80;
export const isForecastReady = ({ freshness, geomagneticForecast }: Pick<L1ForecastPanelData, "freshness" | "geomagneticForecast">) => freshness === "fresh" && geomagneticForecast.coveragePct >= LEAST_COVERAGE;

export function waitLabel(minutes: number) {
  if (minutes < 60) return `${Math.max(0, Math.round(minutes))} min`;
  const hours = Math.floor(minutes / 60), rest = Math.round(minutes % 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
export const utcClock = (iso: string | null) => iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(11, 16) : "—";

export function isNewStorm(event: GeomagneticSevereEvent, saved: string | null, now: number) {
  try {
    const last = JSON.parse(saved ?? "null") as { firstArrivalMs?: number; peakLevel?: number; notifiedAtMs?: number } | null;
    if (!last || !Number.isFinite(last.firstArrivalMs) || !Number.isFinite(last.notifiedAtMs)) return true;
    const same = Math.abs(last.firstArrivalMs! - Date.parse(event.firstArrivalUtc)) <= SAME_EVENT_MS, recent = now - last.notifiedAtMs! <= MEMORY_MS;
    return !(same && recent && (last.peakLevel ?? 0) >= event.peak.level);
  } catch { return true; }
}

async function announce(event: GeomagneticSevereEvent) {
  const title = `HelioSat · ${event.peak.code} geomagnetic storm forecast`;
  const options: NotificationOptions = {
    body: `${event.peak.code} ${event.peak.label.toLowerCase()} expected at Earth in ${waitLabel(event.etaMinutes)} (${utcClock(event.firstArrivalUtc)} UTC). Peak estimated Kp ${event.peak.kp.toFixed(1)}.`,
    icon: "/icon.svg", badge: "/icon.svg", tag: "heliosat-g3-storm", data: { url: "/?view=weather" },
  };
  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("/heliosat-alerts-sw.js", { scope: "/" });
      await (await navigator.serviceWorker.ready).showNotification(title, options);
      return;
    } catch { /* Computers can do without it. Phones cannot. */ }
  }
  const notification = new Notification(title, options);
  notification.onclick = () => { window.focus(); notification.close(); };
}

export type StormNotifications = { state: "on" | "off" | "blocked" | "unsupported"; toggle: () => Promise<void> };
export function useStormNotifications(data: L1ForecastPanelData): StormNotifications {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported"), [enabled, setEnabled] = useState(false);
  const event = data.geomagneticForecast.severeEvent, ready = isForecastReady(data);
  useEffect(() => {
    if (!("Notification" in window)) return;
    const timer = setTimeout(() => {
      setPermission(Notification.permission);
      try { setEnabled(Notification.permission === "granted" && localStorage.getItem(ENABLED_KEY) === "true"); } catch { /* Off by default. */ }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!enabled || permission !== "granted" || !event || !ready) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(LAST_KEY); } catch { /* It may be announced twice. */ }
    if (!isNewStorm(event, saved, Date.now())) return;
    announce(event).then(() => localStorage.setItem(LAST_KEY, JSON.stringify({ firstArrivalMs: Date.parse(event.firstArrivalUtc), peakLevel: event.peak.level, notifiedAtMs: Date.now() }))).catch(() => {});
  }, [enabled, event, permission, ready]);

  const toggle = useCallback(async () => {
    if (!("Notification" in window)) return;
    const allowed = permission === "granted" ? permission : await Notification.requestPermission(), next = allowed === "granted" && !enabled;
    setPermission(allowed); setEnabled(next);
    try { localStorage.setItem(ENABLED_KEY, String(next)); } catch { /* It lasts as long as the page. */ }
  }, [enabled, permission]);
  return { state: permission === "unsupported" ? "unsupported" : permission === "denied" ? "blocked" : enabled ? "on" : "off", toggle };
}
