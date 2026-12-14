"use client";

import React from 'react';
import Link from 'next/link';
import { Plus, Shield, BarChart3, Terminal } from 'lucide-react';
import {
  canAccessAdminDashboard,
  canCreateContest,
  isBusinessPartner,
  isDeveloper,
} from '@/constants/permissions';

export interface AdminToolsProps {
  role?: string;
}

export function AdminTools({ role }: AdminToolsProps) {
  const canCreate = canCreateContest(role);
  const canAccessStudio = canAccessAdminDashboard(role);

  if (!canCreate && !canAccessStudio) {
    return null;
  }

  const isDev = isDeveloper(role);
  const isBiz = isBusinessPartner(role);
  const studioHref = isBiz ? '/admin?tab=analytics' : '/admin';
  const studioLabel = isBiz ? 'Analytics' : 'Studio';

  return (
    <div
      className="grid grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5 w-full"
      role="region"
      aria-label="Studio tools"
    >
      {canCreate && (
        <Link
          href="/create"
          aria-label="Create contest"
          className="h-11 bg-accent-solid hover:bg-accent-hover text-white rounded-xl font-semibold px-4 shadow-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-accent text-sm whitespace-nowrap"
        >
          <Plus size={16} strokeWidth={2.4} />
          <span>Create</span>
        </Link>
      )}

      {canAccessStudio && (
        <Link
          href={studioHref}
          aria-label={studioLabel}
          className="h-11 bg-surface border border-line hover:border-line-strong text-ink hover:bg-surface-2 rounded-xl font-semibold px-4 flex items-center justify-center gap-2 active:scale-[0.99] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-accent text-sm whitespace-nowrap"
        >
          {isDev ? (
            <Terminal size={15} strokeWidth={2.2} className="text-accent" />
          ) : isBiz ? (
            <BarChart3 size={15} strokeWidth={2.2} className="text-accent" />
          ) : (
            <Shield size={15} strokeWidth={2.2} className="text-accent" />
          )}
          <span>{studioLabel}</span>
        </Link>
      )}
    </div>
  );
}

export default AdminTools;
