'use client';

import { useEffect, useMemo, useState } from 'react';

const decodedUrlCache = new Set<string>();
const inflightLoads = new Map<string, Promise<void>>();

export function isImageWarmed(url?: string | null): boolean {
  if (!url) return false;
  return decodedUrlCache.has(url);
}

export function markImageWarmed(url?: string | null): void {
  if (url) decodedUrlCache.add(url);
}

function loadSingleImage(url: string): Promise<void> {
  if (!url || typeof window === 'undefined') return Promise.resolve();
  if (decodedUrlCache.has(url)) return Promise.resolve();

  const existing = inflightLoads.get(url);
  if (existing) return existing;

  const promise = new Promise<void>((resolve) => {
    const img = new window.Image();
    img.referrerPolicy = 'no-referrer';

    let settled = false;
    const done = (markDecoded: boolean) => {
      if (settled) return;
      settled = true;
      if (markDecoded) decodedUrlCache.add(url);
      inflightLoads.delete(url);
      resolve();
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => done(true))
          .catch(() => done(true));
      } else {
        done(true);
      }
    };

    img.onerror = () => done(false);
    img.src = url;

    if (img.complete && img.naturalWidth > 0) {
      done(true);
    }
  });

  inflightLoads.set(url, promise);
  return promise;
}

/**
 * Quietly warms a list of image URLs into browser cache & memory set
 * (ideal for hover/touch prefetching or preparing the next gallery).
 */
export function warmImageUrls(urls: Array<string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  for (const raw of urls) {
    if (typeof raw === 'string' && raw.trim().length > 0) {
      void loadSingleImage(raw);
    }
  }
}

export interface UseCohesiveImageGroupOptions {
  /** Maximum wait before revealing the whole group together even if 1 photo is slow */
  timeoutMs?: number;
  /** Disable loading until parent data is ready */
  enabled?: boolean;
}

/**
 * Coordinates a group of photos so they decode in parallel and fade in
 * cohesively at the exact same moment, preventing ragged piece-by-piece popping.
 */
export function useCohesiveImageGroup(
  urls: Array<string | null | undefined>,
  options: UseCohesiveImageGroupOptions = {}
): { ready: boolean; totalCount: number } {
  const { timeoutMs = 1350, enabled = true } = options;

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
    !enabled || cleanUrls.length === 0 || cleanUrls.every((u) => decodedUrlCache.has(u));

  const [readySignature, setReadySignature] = useState<string>(() =>
    alreadyReady ? signature : ''
  );

  const isReady = alreadyReady || readySignature === signature;

  useEffect(() => {
    if (!enabled || cleanUrls.length === 0) {
      setReadySignature(signature);
      return;
    }

    if (cleanUrls.every((u) => decodedUrlCache.has(u))) {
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

    const timer = window.setTimeout(reveal, timeoutMs);

    Promise.all(cleanUrls.map((url) => loadSingleImage(url))).then(() => {
      window.clearTimeout(timer);
      reveal();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [signature, cleanUrls, enabled, timeoutMs]);

  return {
    ready: isReady,
    totalCount: cleanUrls.length,
  };
}
