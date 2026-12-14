"use client";

import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, Clock, CheckCircle2, Send } from 'lucide-react';
import type { Participant } from '@/services/participantService';

export type ModerationPresetKey =
  | 'reject_censorship'
  | 'reject_format'
  | 'waitlist_priority'
  | 'approve_entry';

export interface ModerationConfirmPayload {
  status: Participant['status'];
  adminNote: string;
  trustDelta: number;
  notify: {
    type: string;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
  } | null;
}

interface ModerationActionModalProps {
  participant: Participant | null;
  initialPreset: ModerationPresetKey;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (payload: ModerationConfirmPayload) => Promise<void>;
}

function buildPresetContent(
  preset: ModerationPresetKey,
  contestTitle: string,
  isWaitlisted: boolean
): {
  status: Participant['status'];
  type: string;
  title: string;
  body: string;
  adminNote: string;
  trustDelta: number;
  priorityRepeat: boolean;
} {
  const safeContest = contestTitle || 'this contest';
  switch (preset) {
    case 'reject_censorship':
      return {
        status: 'rejected',
        type: 'entry_rejected',
        title: `Entry removed from ${safeContest}`,
        body: `Your submission for "${safeContest}" did not pass pre-contest content moderation due to policy-violating imagery. Your entry has been removed and your Trust Factor was adjusted accordingly.`,
        adminNote:
          'Removed during pre-contest content review: inappropriate imagery violating community guidelines.',
        trustDelta: -0.55,
        priorityRepeat: false,
      };
    case 'reject_format':
      return {
        status: 'rejected',
        type: 'entry_rejected',
        title: `Submission not approved for ${safeContest}`,
        body: `Your submission for "${safeContest}" did not meet the contest formatting or framing requirements and could not be admitted this round. You are welcome to submit an updated entry in future contests.`,
        adminNote: 'Not approved: submission did not meet contest formatting guidelines.',
        trustDelta: 0,
        priorityRepeat: false,
      };
    case 'waitlist_priority':
      return {
        status: 'waitlisted',
        type: 'entry_waitlisted',
        title: `Priority waitlist — ${safeContest}`,
        body: `Thank you for applying to "${safeContest}". All participant spots are currently filled, so we have placed you on the priority waitlist. If a spot opens or this contest repeats, you will receive priority entry without re-screening.`,
        adminNote:
          'Priority waitlist: eligible for automatic admission if a slot opens or this contest repeats.',
        trustDelta: 0,
        priorityRepeat: true,
      };
    case 'approve_entry':
    default:
      return {
        status: 'approved',
        type: isWaitlisted ? 'waitlist_promoted' : 'entry_approved',
        title: isWaitlisted
          ? `Promoted to active lineup — ${safeContest}`
          : `Application approved — ${safeContest}`,
        body: isWaitlisted
          ? `Good news — a spot opened in "${safeContest}" and your entry has been promoted from the waitlist into the official participant lineup.`
          : `Your submission for "${safeContest}" passed review and is officially admitted to the contest lineup.`,
        adminNote: isWaitlisted ? 'Promoted from waitlist into active lineup.' : 'Approved.',
        trustDelta: 0,
        priorityRepeat: false,
      };
  }
}

export function ModerationActionModal({
  participant,
  initialPreset,
  submitting = false,
  onClose,
  onConfirm,
}: ModerationActionModalProps) {
  const contestTitle = participant?.contests?.title || 'Contest';
  const isWaitlisted = participant?.status === 'waitlisted';

  const [preset, setPreset] = useState<ModerationPresetKey>(initialPreset);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [trustDelta, setTrustDelta] = useState<number>(0);
  const [sendNotification, setSendNotification] = useState(true);

  useEffect(() => {
    if (!participant) return;
    setPreset(initialPreset);
    const defaults = buildPresetContent(initialPreset, contestTitle, isWaitlisted);
    setTitle(defaults.title);
    setBody(defaults.body);
    setAdminNote(defaults.adminNote);
    setTrustDelta(defaults.trustDelta);
    setSendNotification(true);
  }, [participant, initialPreset, contestTitle, isWaitlisted]);

  if (!participant) return null;

  const applyPreset = (next: ModerationPresetKey) => {
    setPreset(next);
    const defaults = buildPresetContent(next, contestTitle, isWaitlisted);
    setTitle(defaults.title);
    setBody(defaults.body);
    setAdminNote(defaults.adminNote);
    setTrustDelta(defaults.trustDelta);
  };

  const activeConfig = buildPresetContent(preset, contestTitle, isWaitlisted);
  const applicantName =
    participant.profiles?.display_name || participant.profiles?.username || 'Applicant';
  const applicantHandle = participant.profiles?.username
    ? `@${participant.profiles.username}`
    : '';
  const currentTrust = participant.profiles?.trust_score ?? 1.0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm({
      status: activeConfig.status,
      adminNote: adminNote.trim(),
      trustDelta,
      notify: sendNotification
        ? {
            type: activeConfig.type,
            title: title.trim() || activeConfig.title,
            body: body.trim() || activeConfig.body,
            metadata: {
              ...(activeConfig.priorityRepeat ? { priorityRepeat: true } : {}),
              ...(trustDelta !== 0 ? { trustDelta } : {}),
              preset,
            },
          }
        : null,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Moderate participant entry"
      className="fixed inset-0 z-[90] bg-scrim backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-ink truncate">
              Review Entry · {applicantName}
            </h2>
            <p className="text-xs text-muted truncate mt-0.5">
              {applicantHandle ? `${applicantHandle} · ` : ''}
              {contestTitle} · Trust {currentTrust.toFixed(2)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-surface-2 hover:bg-line text-muted hover:text-ink flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-muted mb-2">
              Decision &amp; notification template
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyPreset('approve_entry')}
                className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  preset === 'approve_entry'
                    ? 'border-accent bg-accent/12 text-ink'
                    : 'border-line bg-surface-2 text-muted hover:text-ink'
                }`}
              >
                <CheckCircle2 size={14} className="text-accent shrink-0" />
                <span>{isWaitlisted ? 'Promote to lineup' : 'Approve entry'}</span>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('waitlist_priority')}
                className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  preset === 'waitlist_priority'
                    ? 'border-side-b bg-side-b/12 text-ink'
                    : 'border-line bg-surface-2 text-muted hover:text-ink'
                }`}
              >
                <Clock size={14} className="text-side-b shrink-0" />
                <span>Priority waitlist</span>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('reject_censorship')}
                className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  preset === 'reject_censorship'
                    ? 'border-danger bg-danger/12 text-ink'
                    : 'border-line bg-surface-2 text-muted hover:text-ink'
                }`}
              >
                <ShieldAlert size={14} className="text-danger shrink-0" />
                <span>Reject (content policy)</span>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('reject_format')}
                className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  preset === 'reject_format'
                    ? 'border-line-strong bg-surface-2 text-ink'
                    : 'border-line bg-surface-2 text-muted hover:text-ink'
                }`}
              >
                <X size={14} className="text-muted shrink-0" />
                <span>Reject (formatting)</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2/70 border border-line px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-ink">Trust Factor adjustment</p>
              <p className="text-[11px] text-muted">
                Apply a penalty for content violations or leave at 0.00.
              </p>
            </div>
            <select
              value={String(trustDelta)}
              onChange={(e) => setTrustDelta(Number(e.target.value))}
              className="h-9 px-2.5 rounded-lg bg-surface border border-line text-xs font-semibold text-ink tabular-nums focus:outline-none focus:border-accent"
            >
              <option value="0">0.00 (no change)</option>
              <option value="-0.25">-0.25 (minor warning)</option>
              <option value="-0.55">-0.55 (policy removal)</option>
              <option value="-0.75">-0.75 (severe violation)</option>
            </select>
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-semibold text-ink">
                Send system notification to participant
              </span>
              <input
                type="checkbox"
                checked={sendNotification}
                onChange={(e) => setSendNotification(e.target.checked)}
                className="h-4 w-4 accent-[#c4a574] cursor-pointer"
              />
            </label>

            {sendNotification && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  placeholder="Notification title"
                  className="w-full rounded-xl bg-bg border border-line px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent"
                />
                <textarea
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  maxLength={1200}
                  placeholder="Explain the decision clearly..."
                  className="w-full rounded-xl bg-bg border border-line px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent resize-none leading-relaxed"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">
              Status note (visible on participant&apos;s entry)
            </label>
            <input
              type="text"
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              maxLength={240}
              className="w-full rounded-xl bg-bg border border-line px-3.5 py-2 text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl bg-surface-2 hover:bg-line text-xs font-semibold text-muted hover:text-ink border border-line transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeConfig.status === 'rejected'
                  ? 'bg-danger text-white hover:opacity-90'
                  : 'bg-accent text-on-accent hover:opacity-90'
              }`}
            >
              <Send size={13} />
              <span>{submitting ? 'Saving...' : 'Confirm & Send'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ModerationActionModal;
