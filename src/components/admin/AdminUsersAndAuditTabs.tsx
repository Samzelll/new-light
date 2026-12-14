"use client";

import React from 'react';
import Link from 'next/link';
import {
  ALL_ROLES,
  ALL_SUBSCRIPTION_TIERS,
  ROLE_META,
  SUBSCRIPTION_META,
  canAssignRole,
  getRoleDisplayLabel,
  type SubscriptionTier,
  type UserRole,
} from '@/constants/permissions';
import type { Profile } from '@/services/profileService';
import type { AdminAuditEntry } from '@/types/analytics';
import { formatDate } from '@/utils/formatters';

interface AdminUsersTabProps {
  usersList: Profile[];
  viewerRole?: UserRole;
  actionLoading: boolean;
  onUpdateRole: (user: Profile, role: UserRole) => void;
  onUpdateSubscriptionTier: (user: Profile, tier: SubscriptionTier) => void;
}

export function AdminUsersTab({
  usersList,
  viewerRole,
  actionLoading,
  onUpdateRole,
  onUpdateSubscriptionTier,
}: AdminUsersTabProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-surface border border-line p-4 text-xs text-muted leading-relaxed">
        Assign platform <strong className="text-ink">Role</strong> and orthogonal{' '}
        <strong className="text-ink">Subscription Tier</strong> independently. Only Developers can
        assign Admin or Developer roles.
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 card-gap">
        {usersList.map((u) => {
          const effectiveRole = u.role === 'creator' ? 'partner' : u.role;
          const currentTier: SubscriptionTier = u.subscription_tier || 'free';
          return (
            <div
              key={u.id}
              className="bg-surface border border-line p-4 rounded-2xl flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <h4 className="font-display font-bold text-ink text-sm sm:text-base truncate">
                    {u.display_name || u.username || 'Member'}
                  </h4>
                  <p className="text-xs text-muted truncate">
                    {u.username ? (
                      <Link
                        href={`/u/${encodeURIComponent(u.username)}`}
                        className="hover:text-accent transition-colors"
                      >
                        @{u.username}
                      </Link>
                    ) : (
                      `@${u.id.slice(0, 8)}`
                    )}{' '}
                    ·{' '}
                    <span className="text-accent-soft font-semibold">
                      {getRoleDisplayLabel(effectiveRole)}
                    </span>
                    {currentTier !== 'free' && (
                      <>
                        {' · '}
                        <span className="text-ink font-semibold">
                          {SUBSCRIPTION_META[currentTier].label}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-line">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider font-semibold text-muted mb-1">
                    Role (7-Tier RBAC)
                  </label>
                  <select
                    value={effectiveRole}
                    disabled={actionLoading}
                    onChange={(e) => onUpdateRole(u, e.target.value as UserRole)}
                    className="w-full h-10 px-3 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-ink focus:outline-none focus:border-accent"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r} disabled={!canAssignRole(viewerRole, r)}>
                        {ROLE_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider font-semibold text-muted mb-1">
                    Subscription Tier
                  </label>
                  <select
                    value={currentTier}
                    disabled={actionLoading}
                    onChange={(e) =>
                      onUpdateSubscriptionTier(u, e.target.value as SubscriptionTier)
                    }
                    className="w-full h-10 px-3 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-ink focus:outline-none focus:border-accent"
                  >
                    {ALL_SUBSCRIPTION_TIERS.map((tier) => (
                      <option key={tier} value={tier}>
                        {SUBSCRIPTION_META[tier].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdminAuditTab({ auditLogs }: { auditLogs: AdminAuditEntry[] }) {
  return (
    <div className="rounded-2xl bg-surface border border-line overflow-hidden">
      <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
        <h3 className="font-display text-base font-bold text-ink">Studio Audit Log</h3>
        <span className="text-xs text-muted">{auditLogs.length} entries</span>
      </div>

      {auditLogs.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted">
          No studio actions recorded yet in this session.
        </div>
      ) : (
        <div className="divide-y divide-line">
          {auditLogs.map((entry) => (
            <div
              key={entry.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold text-ink">
                  <span className="font-mono text-accent">{entry.action}</span>{' '}
                  <span className="text-muted">on</span>{' '}
                  <span className="font-mono text-ink">
                    {entry.target_type}:{entry.target_id}
                  </span>
                </p>
                <p className="text-muted">
                  Actor: {entry.actor_role} ({entry.actor_id.slice(0, 10)})
                </p>
              </div>
              <span className="text-faint shrink-0">{formatDate(entry.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
