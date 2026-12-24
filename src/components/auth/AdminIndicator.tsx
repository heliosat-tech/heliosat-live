"use client";

import { ShieldCheck } from 'lucide-react';
import { useAccount } from '@/lib/use-account';

export function AdminIndicator() {
  if (!useAccount().admin) {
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
