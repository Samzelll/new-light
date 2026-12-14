// src/perf/imageScheduler.ts
import { getImageProps } from 'next/image';
import { PROFILE_LIMITS, getProfile } from './netProfile';
import { FEED_SIZES, photoLoader } from './imageUrls';

/** 0 = active visible photo/group · 1 = next slide / primary batch · 2 = hover / previous · 3 = background */
export type Priority = 0 | 1 | 2 | 3;

export interface ScheduleOpts {
  priority: Priority;
  sizes?: string;
  /** Jobs of one scope are cancelled together by setPhotoWindow(scope, keys). */
  scope?: string;
  /** Bypass Next.js srcset builder for direct URLs (e.g. /api/media/* or data URLs). */
  direct?: boolean;
}

export interface GroupPreloadOpts {
  priority?: Priority;
  sizes?: string;
  scope?: string;
  timeoutMs?: number;
  direct?: boolean;
}

export const CANCELLED = 'cancelled';

interface Job {
  key: string;
  src: string;
  sizes: string;
  scope: string;
  priority: Priority;
  direct: boolean;
  seq: number;
  promise: Promise<void>;
  resolve: () => void;
  reject: (e: Error) => void;
}

interface Entry {
  img: HTMLImageElement;
  promise: Promise<void>;
  bytes: number; // 0 until decoded
}

const entries = new Map<string, Entry>(); // insertion order = LRU order, oldest first
const decodedUrls = new Set<string>(); // fast URL-level lookup shared across all views & LazyImage
const pending: Job[] = [];
const keeps = new Map<string, Set<string>>(); // scope -> keys that must not be evicted or cancelled
let running = 0;
let seq = 0;

export const photoKey = (src: string, sizes: string = FEED_SIZES) => `${src}|${sizes}`;

const isProtected = (key: string) => {
  for (const set of keeps.values()) if (set.has(key)) return true;
  return false;
};

/** Synchronous check: has this URL already been decoded into browser memory? */
export function isPhotoDecoded(src?: string | null, sizes?: string): boolean {
  if (typeof window === 'undefined' || !src) return false;
  if (decodedUrls.has(src)) return true;
  if (sizes) {
    return (entries.get(photoKey(src, sizes))?.bytes ?? 0) > 0;
  }
  return (entries.get(photoKey(src, FEED_SIZES))?.bytes ?? 0) > 0;
}

/** Register an already-loaded URL (e.g. from <Image onLoad>) so all views share cache state. */
export function markPhotoDecoded(src?: string | null): void {
  if (src) decodedUrls.add(src);
}

/** Schedule a single image through the unified priority & concurrency queue. */
export function schedulePhoto(src: string, opts: ScheduleOpts): Promise<void> {
  if (typeof window === 'undefined' || !src) return Promise.resolve();

  const { priority, sizes = FEED_SIZES, scope = 'feed', direct = false } = opts;
  const key = photoKey(src, direct ? 'direct' : sizes);

  const hit = entries.get(key);
  if (hit) {
    // Already loading or ready: refresh LRU position
    entries.delete(key);
    entries.set(key, hit);
    return hit.promise;
  }

  if (decodedUrls.has(src)) {
    return Promise.resolve();
  }

  const queued = pending.find((j) => j.key === key);
  if (queued) {
    // Same photo requested again: upgrade priority, never duplicate
    if (priority < queued.priority) queued.priority = priority;
    pump();
    return queued.promise;
  }

  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  pending.push({
    key,
    src,
    sizes,
    scope,
    priority,
    direct,
    seq: (seq += 1),
    promise,
    resolve,
    reject,
  });
  pump();
  return promise;
}

/** Fire-and-forget low/medium-priority prefetching through the shared queue. */
export function prefetchPhotos(
  urls: Array<string | null | undefined>,
  opts: ScheduleOpts,
): void {
  if (typeof window === 'undefined') return;
  for (const raw of urls) {
    if (typeof raw === 'string' && raw.trim().length > 0) {
      schedulePhoto(raw, opts).catch(() => {});
    }
  }
}

/**
 * Cohesively preload & decode a group of sibling images through the shared queue.
 * Always resolves (never throws) once all images settle or `timeoutMs` elapses.
 */
export function preloadPhotoGroup(
  urls: Array<string | null | undefined>,
  opts: GroupPreloadOpts = {},
): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();

  const cleanUrls = Array.from(
    new Set(
      urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0),
    ),
  );
  if (cleanUrls.length === 0) return Promise.resolve();

  const {
    priority = 0,
    sizes = FEED_SIZES,
    scope = 'group',
    timeoutMs = 1350,
    direct = true,
  } = opts;

  if (cleanUrls.every((u) => isPhotoDecoded(u, direct ? 'direct' : sizes))) {
    return Promise.resolve();
  }

  const allSettled = Promise.all(
    cleanUrls.map((u) =>
      schedulePhoto(u, { priority, sizes, scope, direct }).catch(() => undefined),
    ),
  ).then(() => undefined);

  if (!timeoutMs || timeoutMs <= 0) return allSettled;

  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, timeoutMs);
    allSettled.finally(() => {
      window.clearTimeout(timer);
      resolve();
    });
  });
}

/** Declare which photos of a scope matter right now. Everything else queued in that scope is cancelled. */
export function setPhotoWindow(scope: string, keys: string[]): void {
  const wanted = new Set(keys);
  keeps.set(scope, wanted);
  for (let i = pending.length - 1; i >= 0; i -= 1) {
    const job = pending[i];
    if (job.scope === scope && !wanted.has(job.key)) {
      pending.splice(i, 1);
      job.reject(new Error(CANCELLED));
    }
  }
}

export function clearPhotoWindow(scope: string): void {
  keeps.delete(scope);
}

export function arePhotosDecoded(urls: string[], sizes: string = FEED_SIZES): boolean {
  if (typeof window === 'undefined') return false;
  return urls.every((u) => !u || isPhotoDecoded(u, sizes));
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** For DevTools checks: window.__photoStats = getSchedulerStats */
export function getSchedulerStats() {
  let bytes = 0;
  for (const e of entries.values()) bytes += e.bytes;
  return {
    running,
    pending: pending.length,
    entries: entries.size,
    decodedUrls: decodedUrls.size,
    decodedMB: Math.round(bytes / 1048576),
  };
}

if (typeof window !== 'undefined') {
  (window as unknown as { __photoStats?: typeof getSchedulerStats }).__photoStats = getSchedulerStats;
}

function pump(): void {
  pending.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
  while (pending.length > 0) {
    const next = pending[0];
    const limit = PROFILE_LIMITS[getProfile()].concurrency;
    if (next.priority > 0 && running >= limit) break; // priority 0 never waits
    pending.shift();
    start(next);
  }
}

function shouldUseDirectSrc(src: string, direct: boolean): boolean {
  return direct || src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/api/media/');
}

function start(job: Job): void {
  running += 1;

  let img: HTMLImageElement;
  try {
    img = new window.Image();
    img.referrerPolicy = 'no-referrer';
    img.setAttribute('fetchpriority', job.priority === 0 ? 'high' : job.priority >= 2 ? 'low' : 'auto');

    if (shouldUseDirectSrc(job.src, job.direct)) {
      img.src = job.src;
    } else {
      const { props } = getImageProps({
        src: job.src,
        alt: '',
        fill: true,
        sizes: job.sizes,
        loader: photoLoader,
      });
      if (props.srcSet) img.srcset = props.srcSet;
      img.sizes = job.sizes;
      img.src = String(props.src);
    }
  } catch (e) {
    running -= 1;
    job.reject(e instanceof Error ? e : new Error('preload failed'));
    return;
  }

  const entry: Entry = { img, promise: job.promise, bytes: 0 };
  entries.set(job.key, entry);

  let settled = false;
  const finishOk = () => {
    if (settled) return;
    settled = true;
    entry.bytes = (img.naturalWidth || 1) * (img.naturalHeight || 1) * 4;
    decodedUrls.add(job.src);
    job.resolve();
    running -= 1;
    evict();
    pump();
  };

  const finishErr = (e?: unknown) => {
    if (settled) return;
    settled = true;
    entries.delete(job.key); // allow a retry
    job.reject(e instanceof Error ? e : new Error('decode failed'));
    running -= 1;
    evict();
    pump();
  };

  if (img.complete && img.naturalWidth > 0) {
    if (typeof img.decode === 'function') {
      img.decode().then(finishOk, finishOk);
    } else {
      finishOk();
    }
    return;
  }

  img.onload = () => {
    if (typeof img.decode === 'function') {
      img.decode().then(finishOk, finishOk);
    } else {
      finishOk();
    }
  };
  img.onerror = () => finishErr(new Error('image load failed'));
}

function evict(): void {
  const limit = PROFILE_LIMITS[getProfile()].budgetMB * 1024 * 1024;
  let total = 0;
  for (const e of entries.values()) total += e.bytes;

  for (const [key, e] of entries) {
    if (total <= limit) break;
    if (e.bytes === 0 || isProtected(key)) continue; // still loading, or inside a protected window
    entries.delete(key);
    total -= e.bytes;
  }
}
