'use client';

import React from 'react';

export interface LoadingSpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<LoadingSpinnerProps['size']>, string> = {
  xs: 'w-4 h-4 border-[1.5px]',
  sm: 'w-5 h-5 border-2',
  md: 'w-8 h-8 border-2',
  lg: 'w-10 h-10 border-[2.5px]',
};

/**
 * Refined brass-on-obsidian circular spinner for Opinion Net.
 * Replaces heavy blocky skeletons and oversized splash loaders.
 */
export function LoadingSpinner({
  size = 'md',
  label,
  className = '',
}: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={`inline-flex flex-col items-center justify-center gap-3 select-none ${className}`}
    >
      <span className="relative inline-flex items-center justify-center">
        <span
          className={`${SIZE_MAP[size]} rounded-full border-line-strong/80 border-t-accent border-r-accent/45 animate-spin [animation-duration:750ms]`}
        />
      </span>
      {label ? (
        <span className="text-xs font-medium tracking-wide text-muted">
          {label}
        </span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </div>
  );
}

export interface PageLoaderProps {
  label?: string;
  fullScreen?: boolean;
  minHeightClass?: string;
  className?: string;
}

export function PageLoader({
  label,
  fullScreen = false,
  minHeightClass = 'min-h-[52vh]',
  className = '',
}: PageLoaderProps) {
  return (
    <div
      className={`w-full flex flex-col items-center justify-center bg-bg text-ink px-6 py-12 animate-fade-in ${
        fullScreen ? 'min-h-dvh' : minHeightClass
      } ${className}`}
    >
      <LoadingSpinner size="lg" label={label} />
    </div>
  );
}

export default LoadingSpinner;
