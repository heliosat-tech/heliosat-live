"use client";
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { watchById } from '@/lib/fleet';

// The alerts of each satellite, by catalogue number: lists of thresholds on the live solar wind and Kp, grouped by the
// instrument that they protect (see watchAlertService). Kept in localStorage and, with an account, in the database.

export type Comparator = 'gt' | 'lt' | 'gte' | 'lte';
export type EnvVariable = 'speed' | 'bz' | 'density' | 'bt' | 'kp' | 'dynamicPressure';

export interface Threshold {
  id: string;
  variable: EnvVariable;
  comparator: Comparator;
  value: number;
}

export interface Instrument {
  id: string;
  name: string;
  thresholds: Threshold[];
}

export type WatchConfig = Record<string, Instrument[]>;

interface SatelliteWatchCtx {
  config: WatchConfig;
  hydrated: boolean;
  /** Replace the whole config at once (used to hydrate from saved/remote config). */
  replaceConfig: (config: WatchConfig) => void;
  /** Adds an alert to the first group of the satellite, or to a new one when it has none. */
  saveThreshold: (satelliteKey: string, threshold: Omit<Threshold, 'id'>) => void;
  /** Removes an alert, and its group when nothing else is left in it. */
  removeThreshold: (satelliteKey: string, instrumentId: string, thresholdId: string) => void;
}

const STORAGE_KEY = 'helios.watchConfig.v1';

const SatelliteWatchContext = createContext<SatelliteWatchCtx | null>(null);

export const useSatelliteWatch = () => {
  const ctx = useContext(SatelliteWatchContext);
  if (!ctx) throw new Error('useSatelliteWatch must be used within SatelliteWatchProvider');
  return ctx;
};

const newId = () => Math.random().toString(36).slice(2, 10);

export const SatelliteWatchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<WatchConfig>({});
  const [hydrated, setHydrated] = useState(false);

  // Load persisted config once after mount (localStorage is client-only). Until then config stays
  // empty, which matches the server render and avoids a hydration mismatch.
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) setConfig(watchById(JSON.parse(raw)));
      } catch {
        /* ignore unreadable/corrupt storage */
      }
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // Persist on change — but only after hydration, so the empty initial state can't clobber a
  // previously saved config before it has loaded.
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      /* ignore quota/serialization failures */
    }
  }, [config, hydrated]);

  const replaceConfig = useCallback((next: WatchConfig) => {
    setConfig(next);
  }, []);

  const saveThreshold = useCallback((satelliteKey: string, threshold: Omit<Threshold, 'id'>) => {
    setConfig(current => {
      const [first = { id: newId(), name: 'Alerts', thresholds: [] }, ...rest] = current[satelliteKey] ?? [];
      return { ...current, [satelliteKey]: [{ ...first, thresholds: [...first.thresholds, { id: newId(), ...threshold }] }, ...rest] };
    });
  }, []);

  const removeThreshold = useCallback((satelliteKey: string, instrumentId: string, thresholdId: string) => {
    setConfig(current => {
      const groups = (current[satelliteKey] ?? []).flatMap(group => {
        if (group.id !== instrumentId) return [group];
        const thresholds = group.thresholds.filter(threshold => threshold.id !== thresholdId);
        return thresholds.length ? [{ ...group, thresholds }] : [];
      });
      const next = { ...current, [satelliteKey]: groups };
      if (!groups.length) delete next[satelliteKey];
      return next;
    });
  }, []);

  return (
    <SatelliteWatchContext.Provider value={{ config, hydrated, replaceConfig, saveThreshold, removeThreshold }}>
      {children}
    </SatelliteWatchContext.Provider>
  );
};
