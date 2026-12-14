"use client";

import React from 'react';

export interface StatsRowProps {
  votesCount: number;
  applicationsCount: number;
  winsCount: number;
}

export function StatsRow({ votesCount, applicationsCount, winsCount }: StatsRowProps) {
  return (
    <div
      className="grid grid-cols-3 divide-x divide-line border-t border-line mt-4 pt-4 w-full"
      role="region"
      aria-label="User statistics"
    >
      <div className="px-2 text-center flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-bold text-ink tracking-tight tabular-nums leading-none">
          {votesCount}
        </span>
        <span className="text-xs font-medium text-muted mt-1.5">Votes</span>
      </div>

      <div className="px-2 text-center flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-bold text-ink tracking-tight tabular-nums leading-none">
          {applicationsCount}
        </span>
        <span className="text-xs font-medium text-muted mt-1.5">Entries</span>
      </div>

      <div className="px-2 text-center flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-bold text-accent tracking-tight tabular-nums leading-none">
          {winsCount}
        </span>
        <span className="text-xs font-medium text-muted mt-1.5">Wins</span>
      </div>
    </div>
  );
}

export default StatsRow;
