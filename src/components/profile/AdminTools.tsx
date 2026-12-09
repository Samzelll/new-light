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
  const studioLabel = isDev
    ? 'Developer Studio'
    : isBiz
    ? 'Analytics Portal'
    : 'Admin Panel';

  return (
    <div
      className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch gap-2.5 my-1 w-full"
      role="region"
      aria-label="Studio tools"
    >
      {canCreate && (
        <Link
          href="/create"
          aria-label="Create contest"
          className="flex-1 min-h-[44px] bg-accent-solid hover:bg-accent-hover text-white rounded-full font-bold px-5 py-2.5 shadow-md flex items-center justify-center gap-2 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-accent text-sm"
        >
          <Plus size={18} strokeWidth={2.5} />
          <span>Create Contest</span>
        </Link>
      )}

      {canAccessStudio && (
        <Link
          href={studioHref}
          aria-label={studioLabel}
          className="flex-1 min-h-[44px] bg-surface border border-line-strong text-ink hover:bg-surface-2 rounded-full font-bold px-5 py-2.5 flex items-center justify-center gap-2 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-accent text-sm"
        >
          {isDev ? (
            <Terminal size={17} strokeWidth={2.2} className="text-accent" />
          ) : isBiz ? (
            <BarChart3 size={17} strokeWidth={2.2} className="text-accent" />
          ) : (
            <Shield size={17} strokeWidth={2.2} className="text-accent" />
          )}
          <span>{studioLabel}</span>
        </Link>
      )}
    </div>
  );
}

export default AdminTools;
