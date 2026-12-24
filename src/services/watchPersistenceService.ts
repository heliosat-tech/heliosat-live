import type { SupabaseClient } from '@supabase/supabase-js';
import type { WatchConfig } from '@/contexts/SatelliteWatchContext';
import { fromAccount, watchById, type FleetItem, type toAccount } from '@/lib/fleet';

// Read/write the per-user fleet (satellites + alerts) in Supabase. The browser client + RLS
// (auth.uid() = user_id) means each user only ever sees their own row. See
// supabase/dashboard-watchlists.sql for the schema, and lib/fleet.ts for the shape of a row.

const TABLE = 'dashboard_watchlists';

/** What the account holds: a list, nothing yet, or an answer that could not be read. */
export type SavedDashboard = { status: 'found'; items: FleetItem[]; config: WatchConfig } | { status: 'empty' } | { status: 'failed' };

export async function loadDashboardConfig(supabase: SupabaseClient, userId: string): Promise<SavedDashboard> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('tracked, instruments')
    .eq('user_id', userId)
    .maybeSingle<{ tracked: unknown; instruments: unknown }>();
  if (error) return { status: 'failed' };
  if (!data) return { status: 'empty' };
  return { status: 'found', items: fromAccount(data.tracked), config: watchById(data.instruments) };
}

/** Upsert the signed-in user's row. Tells whether it was saved. */
export async function saveDashboardConfig(supabase: SupabaseClient, userId: string, saved: ReturnType<typeof toAccount>): Promise<boolean> {
  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: userId, ...saved, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  return !error;
}
