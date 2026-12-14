// src/perf/metrics.ts
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals';
import { getProfile } from './netProfile';

const SAMPLE_RATE = 0.2;
const sampled = typeof window !== 'undefined' && Math.random() < SAMPLE_RATE;

type Extra = Record<string, string | number | boolean>;

function send(_name: string, _value: number, _extra: Extra = {}): void {
  // Telemetry beacons intentionally disabled in v1 to preserve free-tier request quotas.
  return;
}

export function initWebVitals(): void {
  if (typeof window === 'undefined') return;
  try {
    const report = (m: Metric) => send(m.name, m.value, { rating: m.rating });
    onLCP(report);
    onINP(report);
    onCLS(report);
  } catch {
    // Graceful fallback if unsupported
  }
}

/** Time from "slide became active" to "both photos decoded and voting enabled". */
export const reportTTV = (ms: number, hit: boolean) => send('TTV', ms, { hit });

/** Round trip of the vote request. */
export const reportVoteLatency = (ms: number, ok: boolean) => send('VOTE_LATENCY', ms, { ok });

export interface BatchRevealMetric {
  ms: number;
  pins: number;
  readyAtReveal: number;
  failed: number;
  reason: 'all' | 'soft' | 'hard';
}

/** Synchronized batch reveal latency and gate reason */
export const reportBatchReveal = ({ ms, pins, readyAtReveal, failed, reason }: BatchRevealMetric) =>
  send('BATCH_REVEAL', ms, { pins, readyAtReveal, failed, reason });
