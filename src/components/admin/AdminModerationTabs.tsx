"use client";

import React from 'react';
import Link from 'next/link';
import { Send } from 'lucide-react';
import { LazyImage } from '@/components/common/LazyImage';
import type { Contest } from '@/services/contestService';
import type { Participant } from '@/services/participantService';
import type { SystemNotification } from '@/services/notificationService';
import type { ModerationPresetKey } from '@/components/admin/ModerationActionModal';
import { formatDate } from '@/utils/formatters';

interface AdminParticipantsTabProps {
  pendingApplications: Participant[];
  actionLoading: boolean;
  onSelectTarget: (target: { participant: Participant; preset: ModerationPresetKey }) => void;
}

export function AdminParticipantsTab({
  pendingApplications,
  actionLoading,
  onSelectTarget,
}: AdminParticipantsTabProps) {
  return (
    <div className="space-y-4">
      {pendingApplications.length === 0 ? (
        <div className="text-center py-12 bg-surface border border-line rounded-2xl">
          <p className="text-muted text-sm">No pending or waitlisted applications.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 card-gap">
          {pendingApplications.map((app) => {
            const name = app.profiles?.display_name || app.profiles?.username || 'Anonymous';
            const handle = app.profiles?.username || null;
            const image = app.submission_data?.photos?.[0];
            const isWaitlist = app.status === 'waitlisted';
            const trustScore = app.profiles?.trust_score ?? 1.0;

            return (
              <div
                key={app.id}
                className="bg-surface border border-line p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row gap-4"
              >
                <div className="w-full sm:w-40 aspect-video sm:aspect-square bg-bg overflow-hidden rounded-xl border border-line relative shrink-0">
                  {image ? (
                    <LazyImage src={image} alt="Application" fill className="object-cover" />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-faint">
                      No media
                    </div>
                  )}
                </div>

                <div className="flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display font-bold text-ink text-base truncate">
                        {name}
                      </h4>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          isWaitlist ? 'text-side-b' : 'text-accent'
                        }`}
                      >
                        {isWaitlist ? 'Waitlist' : 'Pending'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted mt-0.5">
                      {handle && (
                        <Link
                          href={`/u/${encodeURIComponent(handle)}`}
                          className="hover:text-accent transition-colors"
                        >
                          @{handle}
                        </Link>
                      )}
                      <span className="text-faint">·</span>
                      <span className="tabular-nums">Trust {trustScore.toFixed(2)}</span>
                    </div>
                    {app.contests?.title && (
                      <span className="text-xs text-accent block mt-1 truncate">
                        {app.contests.title}
                      </span>
                    )}
                    {app.submission_data?.description && (
                      <p className="text-muted text-xs sm:text-sm mt-2 leading-relaxed line-clamp-3">
                        {app.submission_data.description}
                      </p>
                    )}
                    {app.admin_note && (
                      <p className="text-[11px] text-side-b mt-1.5 line-clamp-2">{app.admin_note}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 mt-4 justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectTarget({ participant: app, preset: 'reject_censorship' })
                      }
                      className="px-3.5 py-2 rounded-xl bg-surface-2 hover:bg-danger/15 text-muted hover:text-danger text-xs font-semibold border border-line hover:border-danger/40 transition-colors cursor-pointer"
                      disabled={actionLoading}
                    >
                      Reject
                    </button>
                    {!isWaitlist && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectTarget({ participant: app, preset: 'waitlist_priority' })
                        }
                        className="px-3.5 py-2 rounded-xl bg-surface-2 hover:bg-line text-side-b text-xs font-semibold border border-line transition-colors cursor-pointer"
                        disabled={actionLoading}
                      >
                        Waitlist
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onSelectTarget({ participant: app, preset: 'approve_entry' })
                      }
                      className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
                      disabled={actionLoading}
                    >
                      {isWaitlist ? 'Promote' : 'Approve'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface AdminNotificationsTabProps {
  contests: Contest[];
  systemNotifications: SystemNotification[];
  noticeRecipient: string;
  onRecipientChange: (v: string) => void;
  noticeContestId: string;
  onContestIdChange: (v: string) => void;
  noticeTrustDelta: number;
  onTrustDeltaChange: (v: number) => void;
  noticeTitle: string;
  onTitleChange: (v: string) => void;
  noticeBody: string;
  onBodyChange: (v: string) => void;
  actionLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function AdminNotificationsTab({
  contests,
  systemNotifications,
  noticeRecipient,
  onRecipientChange,
  noticeContestId,
  onContestIdChange,
  noticeTrustDelta,
  onTrustDeltaChange,
  noticeTitle,
  onTitleChange,
  noticeBody,
  onBodyChange,
  actionLoading,
  onSubmit,
}: AdminNotificationsTabProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-6 items-start">
      <form
        onSubmit={onSubmit}
        className="lg:col-span-5 rounded-2xl bg-surface border border-line p-5 space-y-3.5"
      >
        <div>
          <h3 className="font-display text-base font-bold text-ink">Send System Notice</h3>
          <p className="text-xs text-muted mt-0.5">
            Send a customized platform notification to any member with an optional Trust adjustment.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-muted mb-1">Recipient @username</label>
          <input
            type="text"
            value={noticeRecipient}
            onChange={(e) => onRecipientChange(e.target.value)}
            placeholder="e.g. tomas.novak"
            className="w-full rounded-xl bg-bg border border-line px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-muted mb-1">
              Contest (optional)
            </label>
            <select
              value={noticeContestId}
              onChange={(e) => onContestIdChange(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-bg border border-line text-xs text-ink focus:outline-none focus:border-accent"
            >
              <option value="">General platform notice</option>
              {contests.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">Trust adjustment</label>
            <select
              value={String(noticeTrustDelta)}
              onChange={(e) => onTrustDeltaChange(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-xl bg-bg border border-line text-xs text-ink tabular-nums focus:outline-none focus:border-accent"
            >
              <option value="0">0.00 (no change)</option>
              <option value="-0.25">-0.25 (warning)</option>
              <option value="-0.55">-0.55 (content removal)</option>
              <option value="0.25">+0.25 (recognition)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-muted mb-1">Title</label>
          <input
            type="text"
            value={noticeTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            maxLength={160}
            placeholder="Priority waitlist invite / Content review update"
            className="w-full rounded-xl bg-bg border border-line px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-muted mb-1">Message</label>
          <textarea
            rows={4}
            value={noticeBody}
            onChange={(e) => onBodyChange(e.target.value)}
            maxLength={1200}
            placeholder="Write a clear, respectful message from Opinion Net..."
            className="w-full rounded-xl bg-bg border border-line px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent resize-none leading-relaxed"
          />
        </div>

        <button
          type="submit"
          disabled={actionLoading}
          className="w-full h-11 rounded-xl bg-accent text-on-accent font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Send size={14} />
          <span>{actionLoading ? 'Sending...' : 'Send Notice'}</span>
        </button>
      </form>

      <div className="lg:col-span-7 rounded-2xl bg-surface border border-line overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-ink">Sent System Notifications</h3>
          <span className="text-xs text-muted tabular-nums">
            {systemNotifications.length} logged
          </span>
        </div>

        {systemNotifications.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">
            No system notifications have been sent yet.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {systemNotifications.map((n) => (
              <div key={n.id} className="px-5 py-3.5 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink font-display leading-snug">
                      {n.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted mt-0.5">
                      {n.recipient_username ? (
                        <Link
                          href={`/u/${encodeURIComponent(n.recipient_username)}`}
                          className="text-accent hover:text-accent-soft transition-colors"
                        >
                          @{n.recipient_username}
                        </Link>
                      ) : (
                        <span>{n.user_id.slice(0, 12)}</span>
                      )}
                      {n.contest_title && (
                        <>
                          <span className="text-faint">·</span>
                          <span className="truncate">{n.contest_title}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-faint shrink-0 tabular-nums">
                    {formatDate(n.created_at)}
                  </span>
                </div>
                <p className="text-xs text-muted leading-relaxed">{n.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface AdminFlagsTabProps {
  fraudFlags: any[];
  actionLoading: boolean;
  onResolveFlag: (
    flagId: string,
    action: 'dismissed' | 'disqualified',
    participantId: string
  ) => void;
}

export function AdminFlagsTab({
  fraudFlags,
  actionLoading,
  onResolveFlag,
}: AdminFlagsTabProps) {
  return (
    <div className="space-y-4">
      {fraudFlags.length === 0 ? (
        <div className="text-center py-12 bg-surface border border-line rounded-2xl">
          <p className="text-muted text-sm">No suspicious activity reported.</p>
        </div>
      ) : (
        <div className="flex flex-col card-gap">
          {fraudFlags.map((flag) => {
            const pName = flag.participants?.profiles?.username || 'Anonymous';
            return (
              <div
                key={flag.id}
                className="bg-surface border border-line p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-danger">
                    {flag.severity} Severity ·{' '}
                    <span className="text-muted">{flag.flag_type}</span>
                  </p>
                  <h4 className="font-display font-bold text-ink text-base mt-1">
                    Suspected Participant: @{pName}
                  </h4>
                </div>

                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResolveFlag(flag.id, 'dismissed', flag.participant_id)}
                    className="px-4 py-2 rounded-xl bg-surface-2 hover:bg-line text-xs font-semibold text-ink border border-line"
                    disabled={actionLoading}
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveFlag(flag.id, 'disqualified', flag.participant_id)}
                    className="px-4 py-2 rounded-xl bg-danger/15 hover:bg-danger/25 text-xs font-semibold text-danger border border-danger/40"
                    disabled={actionLoading}
                  >
                    Disqualify
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
