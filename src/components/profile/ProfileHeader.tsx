"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronDown, Pencil, User } from 'lucide-react';
import {
  getRoleDisplayLabel,
  SUBSCRIPTION_META,
  type SubscriptionTier,
} from '@/constants/permissions';
import { LazyImage } from '@/components/common/LazyImage';

export interface ProfileHeaderProps {
  displayName: string;
  username: string;
  role?: string;
  subscriptionTier?: SubscriptionTier;
  avatarUrl?: string | null;
  bio?: string;
  trustScore: number;
  trustLevel?: 'new' | 'regular' | 'trusted' | 'senior';
  onEditClick: () => void;
  onBackClick?: () => void;
  backHref?: string;
  hideTopBar?: boolean;
}

function resolveTrustSummary(
  score: number,
  level?: 'new' | 'regular' | 'trusted' | 'senior'
): { label: string; nextLabel: string | null; power: string; percent: number } {
  const isLegacyScale = score > 25;
  if (level === 'senior' || (isLegacyScale ? score >= 900 : score >= 15)) {
    return { label: 'Senior', nextLabel: null, power: '2.0×', percent: 100 };
  }
  if (level === 'trusted' || (isLegacyScale ? score >= 600 : score >= 8)) {
    const pct = isLegacyScale ? ((score - 600) / 300) * 100 : ((score - 8) / 7) * 100;
    return {
      label: 'Trusted',
      nextLabel: 'Senior',
      power: '1.5×',
      percent: Math.max(12, Math.min(94, Math.round(pct))),
    };
  }
  if (level === 'regular' || (isLegacyScale ? score >= 200 : score >= 3)) {
    const pct = isLegacyScale ? ((score - 200) / 400) * 100 : ((score - 3) / 5) * 100;
    return {
      label: 'Regular',
      nextLabel: 'Trusted',
      power: '1.2×',
      percent: Math.max(12, Math.min(94, Math.round(pct))),
    };
  }
  const pct = isLegacyScale ? (score / 200) * 100 : (score / 3) * 100;
  return {
    label: 'New',
    nextLabel: 'Regular',
    power: '1.0×',
    percent: Math.max(10, Math.min(92, Math.round(pct))),
  };
}

export function ProfileHeader({
  displayName,
  username,
  role,
  subscriptionTier = 'free',
  avatarUrl,
  bio,
  trustScore,
  trustLevel,
  onEditClick,
  onBackClick,
  backHref = '/',
  hideTopBar = false,
}: ProfileHeaderProps) {
  const [trustExpanded, setTrustExpanded] = useState(false);
  const showRole = Boolean(role && role !== 'user');
  const showSubscription = subscriptionTier && subscriptionTier !== 'free';
  const trustSummary = resolveTrustSummary(trustScore, trustLevel);

  return (
    <div className="w-full flex flex-col">
      {!hideTopBar && (
        <header className="flex items-center justify-between py-3">
          <Link
            href={backHref}
            onClick={() => {
              if (onBackClick) {
                onBackClick();
              }
            }}
            aria-label="Back to Home"
            className="w-10 h-10 rounded-full text-accent hover:opacity-80 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent -ml-2 cursor-pointer"
          >
            <ChevronLeft size={28} strokeWidth={2.5} />
          </Link>

          <button
            type="button"
            onClick={onEditClick}
            aria-label="Edit Profile"
            className="w-10 h-10 rounded-full text-accent hover:opacity-80 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent -mr-2 cursor-pointer"
          >
            <Pencil size={22} strokeWidth={2.2} />
          </button>
        </header>
      )}

      {/* Centered Profile Identity */}
      <div className="flex flex-col items-center text-center mt-1">
        <div className="relative w-[96px] h-[96px] rounded-full ring-2 ring-accent/85 overflow-hidden bg-surface-2 flex items-center justify-center shadow-lg">
          {avatarUrl ? (
            <LazyImage
              src={avatarUrl}
              alt={displayName}
              fill
              className="object-cover"
              fallbackText={displayName}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-surface-2 text-accent">
              <User size={46} strokeWidth={2} className="translate-y-1" />
            </div>
          )}
        </div>

        <h1 className="font-display text-[25px] sm:text-[27px] font-bold text-ink mt-3 leading-tight tracking-tight truncate max-w-full px-2">
          {displayName}
        </h1>

        <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 mt-1 text-sm">
          <Link
            href={`/u/${encodeURIComponent(username || 'user')}`}
            title="View public creator profile"
            className="font-medium text-muted hover:text-accent transition-colors"
          >
            @{username || 'user'}
          </Link>
          {showRole && (
            <>
              <span className="text-faint">·</span>
              <span className="text-accent-soft font-medium">
                {getRoleDisplayLabel(role)}
              </span>
            </>
          )}
          {showSubscription && (
            <>
              <span className="text-faint">·</span>
              <span className="text-ink font-medium">
                {SUBSCRIPTION_META[subscriptionTier].label}
              </span>
            </>
          )}
        </div>

        {bio ? (
          <p className="text-sm text-muted mt-2 max-w-full px-2 line-clamp-2 font-normal leading-relaxed">
            {bio}
          </p>
        ) : null}

        {/* Unified Compact Trust Row with Expandable Details */}
        <div className="w-full mt-5 pt-4 border-t border-line text-left">
          <button
            type="button"
            onClick={() => setTrustExpanded((prev) => !prev)}
            aria-expanded={trustExpanded}
            className="w-full flex flex-col gap-2 py-1 group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-lg"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-muted font-medium">Trust</span>
                <span className="text-faint">·</span>
                <span className="text-ink font-semibold">{trustSummary.label}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 text-accent-soft font-semibold tabular-nums">
                <span>{trustSummary.power} vote weight</span>
                <ChevronDown
                  size={14}
                  className={`text-muted group-hover:text-ink transition-transform duration-200 ${
                    trustExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </div>

            <div
              className="w-full h-1.5 bg-surface-2 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={trustSummary.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Trust tier progress"
            >
              <div
                className="h-full bg-accent rounded-full transition-all duration-500"
                style={{ width: `${Math.max(6, trustSummary.percent)}%` }}
              />
            </div>
          </button>

          {trustExpanded && (
            <div className="mt-2.5 pt-2.5 border-t border-line/70 space-y-1.5 text-xs text-muted leading-relaxed animate-fade-in">
              <p>
                Consistent voting across diverse contests raises your vote weight automatically.
              </p>
              <p className="text-[11px] text-faint">
                {trustSummary.nextLabel
                  ? `Next tier: ${trustSummary.nextLabel}`
                  : 'Highest tier reached'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProfileHeader;
