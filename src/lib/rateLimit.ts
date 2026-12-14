/**
 * Lightweight in-memory sliding-window rate limiter stored on globalThis
 * so route bundles share buckets without adding database write overhead.
 */

interface RateBucket {
  timestamps: number[];
}

const g = globalThis as unknown as {
  __opinionNetRateLimit?: Map<string, RateBucket>;
};

const buckets = (g.__opinionNetRateLimit ??= new Map<string, RateBucket>());

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  // Periodic lightweight cleanup to keep memory bounded
  if (buckets.size > 4000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] < cutoff) {
        buckets.delete(k);
      }
    }
  }

  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    buckets.set(key, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  return { allowed: true, retryAfterSec: 0 };
}
