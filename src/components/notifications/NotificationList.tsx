"use client";

import React from 'react';
import Link from 'next/link';
import {
  Bell,
  ShieldAlert,
  Clock,
  CheckCircle2,
  Trophy,
  Sparkles,
  CheckCheck,
  ChevronRight,
} from 'lucide-react';
import type { SystemNotification } from '@/services/notificationService';
import { formatDate } from '@/utils/formatters';

interface NotificationListProps {
  notifications: SystemNotification[];
  unreadCount: number;
  loading?: boolean;
  onMarkRead?: (id: string) => void;
  onMarkAllRead?: () => void;
}

function getNotificationIcon(type: string) {
  switch (type) {
    case 'entry_rejected':
      return { Icon: ShieldAlert, tone: 'text-danger bg-danger/10 border-danger/25' };
    case 'entry_waitlisted':
      return { Icon: Clock, tone: 'text-side-b bg-side-b/10 border-side-b/25' };
    case 'waitlist_promoted':
    case 'entry_approved':
      return { Icon: CheckCircle2, tone: 'text-accent bg-accent/12 border-accent/30' };
    case 'contest_winner':
      return { Icon: Trophy, tone: 'text-accent bg-accent/15 border-accent/35' };
    default:
      return { Icon: Sparkles, tone: 'text-muted bg-surface-2 border-line' };
  }
}

export function NotificationList({
  notifications,
  unreadCount,
  loading = false,
  onMarkRead,
  onMarkAllRead,
}: NotificationListProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-surface border border-line animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notifications.length > 0 && unreadCount > 0 && onMarkAllRead && (
        <div className="flex items-center justify-between text-xs text-muted pb-1">
          <span className="tabular-nums">{unreadCount} unread</span>
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 font-semibold text-accent hover:text-accent-soft transition-colors cursor-pointer"
          >
            <CheckCheck size={14} />
            <span>Mark all read</span>
          </button>
        </div>
      )}

      {notifications.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line p-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto text-muted">
            <Bell size={20} />
          </div>
          <p className="text-sm font-semibold text-ink">No notifications yet</p>
          <p className="text-xs text-muted max-w-xs mx-auto leading-relaxed">
            Contest updates, moderation decisions, waitlist promotions, and podium results appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => {
            const { Icon, tone } = getNotificationIcon(n.type);
            const trustDelta =
              typeof n.metadata?.trustDelta === 'number' ? n.metadata.trustDelta : null;
            const priorityRepeat = Boolean(n.metadata?.priorityRepeat);

            return (
              <article
                key={n.id}
                onClick={() => {
                  if (!n.is_read && onMarkRead) onMarkRead(n.id);
                }}
                className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                  n.is_read
                    ? 'bg-surface border-line'
                    : 'bg-surface border-accent/40 cursor-pointer hover:border-accent/60'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${tone}`}
                  >
                    <Icon size={17} strokeWidth={2} />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {!n.is_read && (
                          <span
                            aria-label="Unread"
                            className="w-2 h-2 rounded-full bg-accent shrink-0"
                          />
                        )}
                        <h3 className="text-sm font-bold text-ink font-display leading-snug">
                          {n.title}
                        </h3>
                      </div>
                      <span className="text-[11px] text-faint shrink-0 tabular-nums">
                        {formatDate(n.created_at)}
                      </span>
                    </div>

                    <p className="text-xs sm:text-[13px] text-muted leading-relaxed whitespace-pre-line">
                      {n.body}
                    </p>

                    {(trustDelta !== null && trustDelta !== 0) || priorityRepeat || n.contest_id ? (
                      <div className="pt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        {trustDelta !== null && trustDelta !== 0 && (
                          <span
                            className={`font-semibold tabular-nums ${
                              trustDelta < 0 ? 'text-danger' : 'text-accent'
                            }`}
                          >
                            Trust {trustDelta > 0 ? `+${trustDelta.toFixed(2)}` : trustDelta.toFixed(2)}
                          </span>
                        )}

                        {priorityRepeat && (
                          <span className="font-medium text-side-b">
                            Priority repeat eligibility saved
                          </span>
                        )}

                        {n.contest_id && (
                          <Link
                            href={`/contest/${n.contest_id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 font-semibold text-accent hover:text-accent-soft transition-colors ml-auto"
                          >
                            <span>{n.contest_title || 'Open contest'}</span>
                            <ChevronRight size={13} />
                          </Link>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default NotificationList;
