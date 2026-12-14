"use client";

import React, { useState } from 'react';
import { X, Copy, Check, Share2, Send, ExternalLink, Trophy } from 'lucide-react';
import { LazyImage } from '@/components/common/LazyImage';

export interface ShareBattleSide {
  name: string;
  photo: string;
  percent: number;
  votes?: number;
}

export interface ShareContestModalProps {
  isOpen: boolean;
  onClose: () => void;
  contestId: string;
  title: string;
  subtitle?: string;
  statusLabel?: string;
  coverUrl?: string | null;
  totalVotes?: number;
  entriesCount?: number;
  prize?: string | null;
  winnerName?: string | null;
  battleSides?: [ShareBattleSide, ShareBattleSide];
}

export function ShareContestModal({
  isOpen,
  onClose,
  contestId,
  title,
  subtitle,
  statusLabel,
  coverUrl,
  totalVotes = 0,
  entriesCount,
  prize,
  winnerName,
  battleSides,
}: ShareContestModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/contest/${contestId}`
      : `/contest/${contestId}`;

  const shareMessage = battleSides
    ? `${title}: ${battleSides[0].name} (${Math.round(battleSides[0].percent)}%) vs ${battleSides[1].name} (${Math.round(battleSides[1].percent)}%) — Vote on Opinion Net`
    : winnerName
    ? `${title} official results are live! Winner: ${winnerName} — Opinion Net`
    : `Vote in "${title}" on Opinion Net`;

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      }
    } catch {}
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) return;
    try {
      await navigator.share({
        title,
        text: shareMessage,
        url: shareUrl,
      });
    } catch {}
  };

  const xShareHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    shareMessage
  )}&url=${encodeURIComponent(shareUrl)}`;

  const telegramShareHref = `https://t.me/share/url?url=${encodeURIComponent(
    shareUrl
  )}&text=${encodeURIComponent(shareMessage)}`;

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-scrim/85 backdrop-blur-sm p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Share contest"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden text-ink"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <div className="flex items-center gap-2">
            <Share2 size={16} className="text-accent" />
            <h3 className="font-display text-base font-bold text-ink">Share Competition</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 rounded-full text-muted hover:text-ink hover:bg-surface-2 flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Rich Visual Share Preview Card */}
        <div className="p-5 space-y-4">
          <div className="rounded-xl overflow-hidden bg-bg border border-line">
            {battleSides ? (
              <div className="space-y-0">
                <div className="grid grid-cols-2 gap-px bg-line">
                  <div className="relative aspect-[4/3] bg-surface-2 overflow-hidden">
                    <LazyImage
                      src={battleSides[0].photo}
                      alt={battleSides[0].name}
                      fill
                      className="object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/90 to-transparent p-2.5">
                      <p className="font-display text-xs font-bold text-ink truncate">
                        {battleSides[0].name}
                      </p>
                      <p className="text-sm font-bold text-side-a tabular-nums">
                        {Math.round(battleSides[0].percent)}%
                      </p>
                    </div>
                  </div>
                  <div className="relative aspect-[4/3] bg-surface-2 overflow-hidden">
                    <LazyImage
                      src={battleSides[1].photo}
                      alt={battleSides[1].name}
                      fill
                      className="object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/90 to-transparent p-2.5 text-right">
                      <p className="font-display text-xs font-bold text-ink truncate">
                        {battleSides[1].name}
                      </p>
                      <p className="text-sm font-bold text-side-b tabular-nums">
                        {Math.round(battleSides[1].percent)}%
                      </p>
                    </div>
                  </div>
                </div>
                {/* Split progress bar */}
                <div className="h-1.5 w-full flex bg-surface-2">
                  <div
                    className="h-full bg-side-a transition-all"
                    style={{ width: `${Math.max(4, Math.min(96, battleSides[0].percent))}%` }}
                  />
                  <div className="h-full flex-1 bg-side-b" />
                </div>
              </div>
            ) : coverUrl ? (
              <div className="relative aspect-[16/9] bg-surface-2 overflow-hidden">
                <LazyImage src={coverUrl} alt={title} fill className="object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#131110]/85 via-transparent to-transparent" />
                {winnerName && (
                  <div className="absolute bottom-2.5 left-3 flex items-center gap-1.5 text-xs font-semibold text-accent-soft">
                    <Trophy size={13} className="text-accent" />
                    <span>Winner: {winnerName}</span>
                  </div>
                )}
              </div>
            ) : null}

            <div className="p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                <span>{subtitle || 'Opinion Net'}</span>
                {statusLabel && <span className="text-accent font-medium">{statusLabel}</span>}
              </div>
              <h4 className="font-display text-sm font-bold text-ink line-clamp-2">{title}</h4>
              <div className="flex items-center gap-3 pt-1 text-[11px] text-faint tabular-nums">
                <span>{totalVotes.toLocaleString()} votes</span>
                {typeof entriesCount === 'number' && entriesCount > 0 && (
                  <>
                    <span>·</span>
                    <span>{entriesCount} entries</span>
                  </>
                )}
                {prize && (
                  <>
                    <span>·</span>
                    <span className="text-accent-soft truncate">{prize}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Direct Link Copy Row */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Share link"
              className="flex-1 rounded-xl bg-bg border border-line px-3.5 py-2.5 text-xs text-muted focus:outline-none focus:border-accent truncate"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2.5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied' : 'Copy link'}</span>
            </button>
          </div>

          {/* Share Targets */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={xShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ExternalLink size={13} className="text-accent" />
              <span>Share on X</span>
            </a>

            <a
              href={telegramShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Send size={13} className="text-accent" />
              <span>Telegram</span>
            </a>
          </div>

          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full py-2.5 px-4 rounded-xl bg-bg hover:bg-surface-2 border border-line text-xs font-semibold text-muted hover:text-ink inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Share2 size={14} />
              <span>More sharing options</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
