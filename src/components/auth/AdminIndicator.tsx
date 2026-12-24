"use client";

import { ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type AdminProfile = {
  cargo: string | null;
};

export function AdminIndicator() {
  const supabase = useMemo(() => createClient(), []);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let isMounted = true;

    const loadAdminStatus = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!isMounted || !user) {
        setIsAdmin(false);
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('cargo')
        .eq('id', user.id)
        .maybeSingle<AdminProfile>();

      if (!isMounted) {
        return;
      }

      setIsAdmin(!error && data?.cargo === 'admin');
    };

    void loadAdminStatus();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void loadAdminStatus();
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  if (!isAdmin) {
    return null;
  }

  return (
    <div
      aria-label="Administrator"
      title="Administrator"
      className="mc-admin"
    >
      <ShieldCheck size={14} aria-hidden="true" />
      <span>Admin</span>
    </div>
  );
}
