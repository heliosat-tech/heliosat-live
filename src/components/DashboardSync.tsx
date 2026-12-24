"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useFleet } from '@/contexts/FleetContext';
import { useSatelliteWatch } from '@/contexts/SatelliteWatchContext';
import { joinAccount, toAccount } from '@/lib/fleet';
import { useOrbits } from '@/lib/use-satellites';
import { loadDashboardConfig, saveDashboardConfig } from '@/services/watchPersistenceService';

const SAVE_DEBOUNCE_MS = 800;
const RETRY_MS = 30_000;

/**
 * Keeps the fleet and its alerts in the user's account. Renders nothing.
 *  - On sign-in: brings the list of the account and adds what this browser had before signing in.
 *    If the account cannot be read, nothing is changed or saved until it can.
 *  - On change (while signed in): debounced upsert to the user's row.
 *  - Signed out / no Supabase env: does nothing; the contexts keep their localStorage behaviour.
 */
export function DashboardSync() {
  const supabase = useMemo(() => createClient(), []);
  const { items, owner, ready, replace } = useFleet();
  const { config, hydrated, replaceConfig } = useSatelliteWatch();
  const [userId, setUserId] = useState<string | null>(null), [attempt, setAttempt] = useState(0);

  const orbits = useOrbits(useMemo(() => items.map(item => item.id), [items]));

  // Latest values, read after an answer arrives without asking again whenever they change.
  const configRef = useRef(config), ownerRef = useRef(owner), orbitsRef = useRef(orbits);
  useEffect(() => { configRef.current = config; ownerRef.current = owner; orbitsRef.current = orbits; }, [config, owner, orbits]);
  // Guards against the load→change→save loop and redundant writes.
  const syncedUserRef = useRef<string | null>(null), lastSavedRef = useRef('');

  // Track the authenticated user.
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getUser().then(({ data }) => { if (active) setUserId(data.user?.id ?? null); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => { active = false; subscription.unsubscribe(); };
  }, [supabase]);

  // Bring the list of the account once the one of this browser has been read.
  useEffect(() => {
    if (!supabase || !userId || !ready || !hydrated) return;
    let cancelled = false, retry: ReturnType<typeof setTimeout> | undefined;
    void loadDashboardConfig(supabase, userId).catch(() => ({ status: 'failed' as const })).then(saved => {
      if (cancelled) return;
      if (saved.status === 'failed') { retry = setTimeout(() => setAttempt(n => n + 1), RETRY_MS); return; }
      const own = ownerRef.current === null || ownerRef.current === userId, found = saved.status === 'found' ? saved : null;
      lastSavedRef.current = found ? JSON.stringify(toAccount(found.items, found.config)) : '';
      syncedUserRef.current = userId;
      replaceConfig({ ...(own ? configRef.current : {}), ...found?.config });
      replace(local => joinAccount(local, userId, found && found.items));
    });
    return () => { cancelled = true; clearTimeout(retry); };
  }, [supabase, userId, ready, hydrated, attempt, replace, replaceConfig]);

  // Debounced save on change, once the first answer for this user is in.
  useEffect(() => {
    if (!supabase || !userId || syncedUserRef.current !== userId || owner !== userId) return;
    // A new orbit is no reason to write: only the list and its alerts are.
    const serialized = JSON.stringify(toAccount(items, config));
    if (serialized === lastSavedRef.current) return;
    const timer = setTimeout(() => {
      void saveDashboardConfig(supabase, userId, toAccount(items, config, id => orbitsRef.current.get(id)?.value))
        .then(done => { if (done) lastSavedRef.current = serialized; }, () => {});
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [supabase, userId, owner, items, config]);

  return null;
}
