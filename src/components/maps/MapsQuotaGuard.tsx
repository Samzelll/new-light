'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __gmpQuotaTapInstalled?: boolean;
  }
}

/**
 * Top-level Google Maps Platform quota listener (Tier 1 & Tier 2).
 * Persists across child component unmounts and renders a non-intrusive sticky bar
 * only when Google Maps reports auth/billing/quota exhaustion.
 */
export function MapsQuotaGuard() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const trigger = () => {
      setQuotaExceeded(true);
      setDismissed(false);
    };

    window.gm_authFailure = () => {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    };

    if (!window.__gmpQuotaTapInstalled) {
      window.__gmpQuotaTapInstalled = true;
      const origError = console.error;
      console.error = (...args: unknown[]) => {
        origError.apply(console, args);
        const msg = args.map((a) => String(a)).join(' ');
        if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      };
    }

    window.addEventListener('gmp-quota-exceeded', trigger);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', trigger);
    };
  }, []);

  if (!quotaExceeded || dismissed) return null;

  return (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss Google Maps notice"
        className="p-1 rounded-md text-amber-900/70 hover:text-amber-950 hover:bg-amber-200/50 transition-colors shrink-0"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export default MapsQuotaGuard;
