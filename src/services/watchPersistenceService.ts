import type { SupabaseClient } from '@supabase/supabase-js';
import type { Remote } from '@/lib/account-sync';
import { fromAccount, toAccount } from '@/lib/fleet';

// Reads and writes what a user keeps (satellites, alerts and settings) in Supabase. The browser client and RLS
// (auth.uid() = user_id) mean that each user only ever sees their own row. See supabase/dashboard-watchlists.sql for the
// schema, and lib/fleet.ts for the shape of a row.

const TABLE = 'dashboard_watchlists';
/** Postgres says that there is already a row for that user. */
const ALREADY_THERE = '23505';

type Row = { tracked: unknown; instruments: unknown; updated_at: string };

export function accountOf(supabase: SupabaseClient, userId: string, orbitOf: Parameters<typeof toAccount>[1]): Remote {
  return {
    async read() {
      const { data, error } = await supabase.from(TABLE).select('tracked, instruments, updated_at').eq('user_id', userId).maybeSingle<Row>();
      if (error) throw error;
      return { saved: fromAccount(data), version: data?.updated_at ?? null };
    },
    async write(saved, version) {
      const row = toAccount(saved, orbitOf);
      // The database dates every change. A row with another date was written by another device in the meantime, and nothing is written over it.
      const { data, error } = version === null
        ? await supabase.from(TABLE).insert({ user_id: userId, ...row }).select('updated_at')
        : await supabase.from(TABLE).update(row).eq('user_id', userId).eq('updated_at', version).select('updated_at');
      if (error && error.code !== ALREADY_THERE) throw error;
      return data?.[0]?.updated_at ?? null;
    },
  };
}
