'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  isPhotoDecoded,
  markPhotoDecoded,
  prefetchPhotos,
  preloadPhotoGroup,
  type Priority,
} from '@/perf/imageScheduler';

export function isImageWarmed(url?: string | null): boolean {
  return isPhotoDecoded(url);
}

export function markImageWarmed(url?: string | null): void {
  markPhotoDecoded(url);
}

/**
 * Quietly warms a list of image URLs through the unified priority scheduler
 * at low priority so background prefetch never stalls active visible photos.
 */
export function warmImageUrls(urls: Array<string | null | undefined>): void {
  prefetchPhotos(urls, { priority: 2, scope: 'warm', direct: true });
}

export interface UseCohesiveImageGroupOptions {
  /** Maximum wait before revealing the whole group together even if 1 photo is slow */
  timeoutMs?: number;
  /** Disable loading until parent data is ready */
  enabled?: boolean;
  /** Scheduler priority (0 = active viewport, 1 = next slide, 2 = background) */
  priority?: Priority;
  /** Cancellation scope for the unified scheduler */
  scope?: string;
}

/**
 * Coordinates a group of photos via the unified image scheduler so they decode
 * in parallel and fade in cohesively at the exact same moment.
 */
export function useCohesiveImageGroup(
  urls: Array<string | null | undefined>,
  options: UseCohesiveImageGroupOptions = {},
): { ready: boolean; totalCount: number } {
  const { timeoutMs = 1350, enabled = true, priority = 0, scope = 'group' } = options;

  const cleanUrls = useMemo(() => {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const u of urls) {
      if (typeof u === 'string' && u.trim().length > 0 && !seen.has(u)) {
        seen.add(u);
        unique.push(u);
      }
    }
    return unique;
  }, [urls]);

  const signature = cleanUrls.join('|');

  const alreadyReady =
    !enabled || cleanUrls.length === 0 || cleanUrls.every((u) => isPhotoDecoded(u));

  const [readySignature, setReadySignature] = useState<string>(() =>
    alreadyReady ? signature : '',
  );

  const isReady = alreadyReady || readySignature === signature;

  useEffect(() => {
    if (!enabled || cleanUrls.length === 0) {
      setReadySignature(signature);
      return;
    }

    if (cleanUrls.every((u) => isPhotoDecoded(u))) {
      setReadySignature(signature);
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;

    const reveal = () => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(() => {
        if (!cancelled) {
          setReadySignature(signature);
        }
      });
    };

    void preloadPhotoGroup(cleanUrls, {
      priority,
      scope,
      timeoutMs,
      direct: true,
    }).then(reveal);

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [signature, cleanUrls, enabled, timeoutMs, priority, scope]);

  return {
    ready: isReady,
    totalCount: cleanUrls.length,
  };
}
