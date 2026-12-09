"use client";

import React, { useState } from 'react';
import { Zap, Info, Award } from 'lucide-react';
import { TRUST_LEVEL_CONFIG, type TrustLevel } from '@/constants/trustLevels';

export interface TrustTierCardProps {
  score: number;
  level?: TrustLevel;
  contestsVoted?: number;
}

function resolveTierProgress(score: number, explicitLevel?: TrustLevel) {
  // Support both 1..20 Firestore Trust scale and 0..1000 legacy scale cleanly without leaking raw numbers
  const isLegacyScale = score > 25;

  if (explicitLevel === 'senior' || (isLegacyScale ? score >= 900 : score >= 15)) {
    return {
      currentTier: TRUST_LEVEL_CONFIG[3],
      nextTier: null,
      progressPercent: 100,
    };
  }
  if (explicitLevel === 'trusted' || (isLegacyScale ? score >= 600 : score >= 8)) {
    const pct = isLegacyScale
      ? ((score - 600) / 300) * 100
      : ((score - 8) / 7) * 100;
    return {
      currentTier: TRUST_LEVEL_CONFIG[2],
      nextTier: TRUST_LEVEL_CONFIG[3],
      progressPercent: Math.max(8, Math.min(96, Math.round(pct))),
    };
  }
  if (explicitLevel === 'regular' || (isLegacyScale ? score >= 200 : score >= 3)) {
    const pct = isLegacyScale
      ? ((score - 200) / 400) * 100
      : ((score - 3) / 5) * 100;
    return {
      currentTier: TRUST_LEVEL_CONFIG[1],
      nextTier: TRUST_LEVEL_CONFIG[2],
      progressPercent: Math.max(8, Math.min(96, Math.round(pct))),
    };
  }

  const pct = isLegacyScale ? (score / 200) * 100 : (score / 3) * 100;
  return {
    currentTier: TRUST_LEVEL_CONFIG[0],
    nextTier: TRUST_LEVEL_CONFIG[1],
    progressPercent: Math.max(6, Math.min(95, Math.round(pct))),
  };
}

export function TrustTierCard({ score, level }: TrustTierCardProps) {
  const [showInfo, setShowInfo] = useState(false);

  const { currentTier, nextTier, progressPercent } = resolveTierProgress(score, level);

  const weightMultiplier =
    currentTier.level === 'senior'
      ? '2.0×'
      : currentTier.level === 'trusted'
      ? '1.5×'
      : currentTier.level === 'regular'
      ? '1.2×'
      : '1.0×';

  return (
    <div className="w-full mt-1 relative overflow-hidden rounded-2xl bg-surface border border-line p-4 shadow-md">
      {/* Header Row: Current Tier + Vote Power */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xl shrink-0" role="img" aria-label={currentTier.label}>
            {currentTier.icon}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-ink tracking-tight truncate">
                {currentTier.label}
              </span>
              <button
                type="button"
                onClick={() => setShowInfo(!showInfo)}
                className="text-faint hover:text-ink transition-colors p-1 rounded-full"
                aria-label="How Trust Tier works"
              >
                <Info size={13} />
              </button>
            </div>
            <span className="text-[11px] font-medium text-muted block leading-none mt-0.5">
              Verified voter standing
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 text-accent-soft text-xs font-semibold shrink-0">
          <Zap size={12} className="text-accent fill-accent shrink-0" />
          <span className="tabular-nums tracking-wide">{weightMultiplier} Vote Power</span>
        </div>
      </div>

      {/* Progress Bar Container */}
      <div className="space-y-1.5 mt-3">
        <div
          className="w-full h-2 rounded-full bg-surface-2 overflow-hidden p-0.5 border border-line"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-accent transition-all duration-700 ease-out"
            style={{ width: `${Math.max(4, progressPercent)}%` }}
          />
        </div>

        {/* Progress Subtext — percentage & next tier only, zero raw score */}
        <div className="flex items-center justify-between text-[11px] text-muted font-medium">
          <span>{currentTier.label}</span>
          {nextTier ? (
            <span className="text-muted">
              Next: <strong className="text-accent-soft font-semibold">{nextTier.label}</strong>
            </span>
          ) : (
            <span className="text-accent-soft font-bold flex items-center gap-1">
              <Award size={11} /> Top Tier Reached
            </span>
          )}
        </div>
      </div>

      {/* Expandable Explanation Drawer */}
      {showInfo && (
        <div className="mt-3.5 pt-3 border-t border-line text-xs text-muted space-y-2 animate-fade-in">
          <p className="text-[11px] text-muted leading-relaxed">
            Your Trust Tier grows naturally through consistent, genuine voting across diverse
            contests. Exact anti-fraud scoring stays hidden to keep community rankings fair.
          </p>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <div className="p-2 rounded-lg bg-surface-2 border border-line">
              <span className="text-[10px] uppercase font-bold text-faint block mb-0.5">
                Consistency
              </span>
              <span className="text-xs font-bold text-ink">Active Days</span>
            </div>
            <div className="p-2 rounded-lg bg-surface-2 border border-line">
              <span className="text-[10px] uppercase font-bold text-faint block mb-0.5">
                Diversity
              </span>
              <span className="text-xs font-bold text-accent">Broad Voting</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TrustTierCard;
