'use client';

import React from 'react';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

/**
 * Unified refined loading indicators preserving all legacy Skeleton export names
 * so every page renders a calm, cohesive brass spinner instead of blocky pulsing boxes.
 */

export function ContestCardSkeleton({ heightClass = 'h-52' }: { heightClass?: string }) {
  return (
    <div
      className={`rounded-2xl bg-surface border border-line flex items-center justify-center ${heightClass}`}
    >
      <LoadingSpinner size="sm" />
    </div>
  );
}

export function ContestGridSkeleton({ count: _count = 8 }: { count?: number }) {
  return (
    <div className="w-full min-h-[56vh] flex items-center justify-center py-16 animate-fade-in">
      <LoadingSpinner size="lg" />
    </div>
  );
}

export function BattleArenaSkeleton() {
  return (
    <div className="w-full flex-1 min-h-[60vh] flex items-center justify-center bg-bg animate-fade-in">
      <LoadingSpinner size="lg" />
    </div>
  );
}

export function FeedGroupSkeleton() {
  return (
    <div className="w-full flex-1 min-h-[60vh] flex items-center justify-center bg-bg animate-fade-in">
      <LoadingSpinner size="lg" />
    </div>
  );
}

export function SearchResultsSkeleton({ count: _count = 4 }: { count?: number }) {
  return (
    <div className="w-full min-h-[40vh] flex items-center justify-center py-12 animate-fade-in">
      <LoadingSpinner size="md" />
    </div>
  );
}

export function ProfilePageSkeleton() {
  return (
    <div className="w-full min-h-[65vh] flex items-center justify-center bg-bg animate-fade-in">
      <LoadingSpinner size="lg" />
    </div>
  );
}

export function ContestDetailSkeleton() {
  return (
    <div className="min-h-dvh w-full flex items-center justify-center bg-bg animate-fade-in">
      <LoadingSpinner size="lg" />
    </div>
  );
}
