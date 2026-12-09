"use client";

import React from 'react';
import Link from 'next/link';
import { ChevronLeft, Pencil, User } from 'lucide-react';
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
): { label: string; percent: number } {
  if (level === 'senior' || score >= 15 && score <= 20 || score >= 900) {
    return { label: 'Senior', percent: 100 };
  }
  if (level === 'trusted' || (score >= 8 && score < 15) || (score >= 600 && score < 900)) {
    return { label: 'Trusted', percent: 74 };
  }
  if (level === 'regular' || (score >= 3 && score < 8) || (score >= 200 && score < 600)) {
    return { label: 'Regular', percent: 42 };
  }
  return { label: 'New', percent: 14 };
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
        <div className="relative w-[104px] h-[104px] rounded-full ring-2 ring-accent overflow-hidden bg-surface-2 flex items-center justify-center shadow-lg">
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
              <User size={50} strokeWidth={2} className="translate-y-1" />
            </div>
          )}
        </div>

        <h1 className="font-display text-[26px] sm:text-[28px] font-bold text-ink mt-3 leading-tight tracking-tight truncate max-w-full px-2">
          {displayName}
        </h1>

        <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 mt-1 text-sm">
          <span className="font-medium text-muted">@{username || 'user'}</span>
          {showRole && (
            <>
              <span className="text-faint">·</span>
              <span className="text-accent-soft font-semibold">
                {getRoleDisplayLabel(role)}
              </span>
            </>
          )}
          {showSubscription && (
            <>
              <span className="text-faint">·</span>
              <span className="text-ink font-semibold">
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

        {/* Trust Tier bar (no raw numeric score leaked) */}
        <div className="w-full flex items-center justify-between mt-4 px-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted shrink-0">
            Trust
          </span>
          <div
            className="flex-1 h-1.5 bg-surface-2 rounded-full overflow-hidden mx-3"
            role="progressbar"
            aria-valuenow={trustSummary.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Trust Tier Progress"
          >
            <div
              className="h-full bg-accent rounded-full transition-all duration-700"
              style={{ width: `${trustSummary.percent}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-accent-soft shrink-0">
            {trustSummary.label}
          </span>
        </div>
      </div>
    </div>
  );
}

export default ProfileHeader;
