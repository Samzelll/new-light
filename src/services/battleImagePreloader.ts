'use client';

import { schedulePhoto, withTimeout } from '@/perf/imageScheduler';
import { FEED_SIZES, photoLoader } from '@/perf/imageUrls';
import { calcPercents } from '@/features/battle-feed/model/calcPercents';
import { useBattleReady } from '@/features/battle-feed/hooks/useBattleReady';

export { FEED_SIZES, photoLoader, calcPercents, withTimeout, useBattleReady };

/**
 * Preloads and hardware-decodes a photo using the unified priority image scheduler.
 */
export function preloadPhoto(src: string, sizes = FEED_SIZES): Promise<void> {
  if (typeof window === 'undefined' || !src) return Promise.resolve();
  return schedulePhoto(src, { priority: 1, sizes, scope: 'battle' });
}
