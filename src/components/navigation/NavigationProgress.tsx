'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

const NAV_START_EVENT = 'opinionnet:nav-start';
const NAV_DONE_EVENT = 'opinionnet:nav-done';

/**
 * Programmatically trigger immediate navigation progress feedback
 * (useful before router.push / card clicks).
 */
export function startNavigationProgress() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_START_EVENT));
  }
}

export function completeNavigationProgress() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_DONE_EVENT));
  }
}

/**
 * Global non-blocking route transition progress bar & delayed micro-spinner.
 * Eliminates the perceived 2-3s "freeze" when navigating to uncached routes.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() || ''}`;

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showSpinnerChip, setShowSpinnerChip] = useState(false);

  const trickleTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const chipTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const clearAllTimers = useCallback(() => {
    if (trickleTimerRef.current) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (chipTimerRef.current) {
      window.clearTimeout(chipTimerRef.current);
      chipTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearAllTimers();
    setShowSpinnerChip(false);
    setProgress(100);
    hideTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 220);
  }, [clearAllTimers]);

  const start = useCallback(() => {
    clearAllTimers();
    activeRef.current = true;
    setVisible(true);
    setProgress(24);
    setShowSpinnerChip(false);

    // Smoothly trickle progress while waiting for Next.js route compilation / data
    trickleTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 88) return prev;
        const step = prev < 55 ? 8 : prev < 75 ? 4 : 1.5;
        return Math.min(88, prev + step);
      });
    }, 180);

    // Only display the understated floating spinner chip if transition exceeds 320ms
    chipTimerRef.current = window.setTimeout(() => {
      if (activeRef.current) {
        setShowSpinnerChip(true);
      }
    }, 320);

    // Safety guard so the indicator can never get stuck
    safetyTimerRef.current = window.setTimeout(() => {
      finish();
    }, 7500);
  }, [clearAllTimers, finish]);

  // Complete progress bar whenever the Next.js route settles
  useEffect(() => {
    finish();
  }, [routeKey, finish]);

  // Listen to explicit nav events and internal anchor clicks for instant <16ms feedback
  useEffect(() => {
    const onNavStart = () => start();
    const onNavDone = () => finish();

    const onDocumentClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const hrefAttr = anchor.getAttribute('href');
      if (!hrefAttr || hrefAttr.startsWith('#') || hrefAttr.startsWith('mailto:') || hrefAttr.startsWith('tel:')) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        const nextUrl = `${dest.pathname}${dest.search}`;
        if (currentUrl === nextUrl) return;
        start();
      } catch {
        // Ignore malformed URLs
      }
    };

    window.addEventListener(NAV_START_EVENT, onNavStart);
    window.addEventListener(NAV_DONE_EVENT, onNavDone);
    document.addEventListener('click', onDocumentClick, true);

    return () => {
      window.removeEventListener(NAV_START_EVENT, onNavStart);
      window.removeEventListener(NAV_DONE_EVENT, onNavDone);
      document.removeEventListener('click', onDocumentClick, true);
      clearAllTimers();
    };
  }, [start, finish, clearAllTimers]);

  if (!visible && !showSpinnerChip) return null;

  return (
    <>
      {/* Sleek top brass route progress bar */}
      <div
        aria-hidden="true"
        className={`fixed top-0 inset-x-0 z-[130] h-[2.5px] pointer-events-none transition-opacity duration-200 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="h-full bg-gradient-to-r from-accent-solid via-accent to-accent-soft transition-[width] duration-200 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Subtle centered spinner pill only if route load takes >320ms */}
      {showSpinnerChip && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(var(--header-h)+0.75rem)] left-1/2 -translate-x-1/2 z-[125] pointer-events-none animate-fade-in"
        >
          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-surface-2/95 border border-line-strong/80 backdrop-blur-md shadow-xl">
            <span className="w-3.5 h-3.5 rounded-full border-[1.75px] border-line-strong border-t-accent animate-spin [animation-duration:700ms]" />
            <span className="text-xs font-medium text-ink/90 tracking-wide">Loading...</span>
          </div>
        </div>
      )}
    </>
  );
}

export default NavigationProgress;
