"use client";

import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Check, ChevronRight } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getDevAuthConfig,
  type DevPersonaKey,
  type DevPersonaOption,
} from '@/services/authService';
import { peekPendingVote, type PendingVote } from '@/lib/pendingVote';
import { PageLoader } from '@/components/common/LoadingSpinner';

function resolveSafeNextPath(raw: string | null): string {
  if (!raw) return '/profile';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/profile';
  return trimmed;
}

function AuthPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isInitialized, signInWithGoogle, signInAsDev } = useAuth();

  const nextPath = useMemo(
    () => resolveSafeNextPath(searchParams.get('next')),
    [searchParams]
  );

  const [pendingVote, setPendingVote] = useState<PendingVote | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeDevPersona, setActiveDevPersona] = useState<DevPersonaKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devAuthEnabled, setDevAuthEnabled] = useState(false);
  const [devPersonas, setDevPersonas] = useState<DevPersonaOption[]>([]);

  useEffect(() => {
    setPendingVote(peekPendingVote());
  }, []);

  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      router.replace(nextPath);
    }
  }, [isAuthenticated, isInitialized, nextPath, router]);

  useEffect(() => {
    let active = true;
    getDevAuthConfig().then((cfg) => {
      if (!active) return;
      setDevAuthEnabled(cfg.enabled);
      setDevPersonas(cfg.personas);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setError(null);
    const { error: authError } = await signInWithGoogle();
    if (authError) {
      setError(authError);
      setIsLoading(false);
    } else {
      router.replace(nextPath);
    }
  };

  const handleDevSignIn = async (persona: DevPersonaKey) => {
    setActiveDevPersona(persona);
    setError(null);
    const { error: devError } = await signInAsDev(persona);
    if (devError) {
      setError(devError);
      setActiveDevPersona(null);
    } else {
      router.replace(nextPath);
    }
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col items-center justify-center p-4 sm:p-6 lg:p-10 selection:bg-accent/30 font-sans">
      <div className="w-full max-w-md lg:max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 rounded-2xl lg:rounded-3xl overflow-hidden bg-surface border border-line shadow-2xl">
        {/* Left Editorial Visual (Desktop only) */}
        <div className="hidden lg:flex lg:col-span-6 relative flex-col justify-between p-9 overflow-hidden bg-surface-2 min-h-[520px]">
          <Image
            src="/img/contests/tennis_court.jpg"
            alt="Opinion Net photography showcase"
            fill
            priority
            sizes="560px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#131110]/90 via-[#131110]/35 to-[#131110]/25" />

          <div className="relative z-10">
            <Link
              href={nextPath !== '/profile' ? nextPath : '/'}
              className="inline-flex items-center gap-2 text-xs font-medium text-ink/85 hover:text-ink transition-colors"
            >
              <ArrowLeft size={15} />
              <span>Back</span>
            </Link>
          </div>

          <div className="relative z-10 space-y-2 max-w-xs">
            <p className="text-xs font-medium text-accent">Opinion Net</p>
            <h2 className="font-display text-3xl font-bold text-ink leading-snug text-balance">
              Visual craft, judged fairly.
            </h2>
          </div>
        </div>

        {/* Right Sign-In Column */}
        <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <Link
            href={nextPath !== '/profile' ? nextPath : '/'}
            className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink mb-6 transition-colors min-h-[40px] self-start"
          >
            <ArrowLeft size={15} />
            <span>Back</span>
          </Link>

          <div className="space-y-2 mb-7">
            <p className="font-display text-sm font-semibold tracking-tight text-accent lg:hidden">
              Opinion Net
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              {pendingVote ? 'Count your vote' : 'Sign in'}
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              {pendingVote
                ? 'Sign in once and we will record your selection automatically.'
                : 'Vote in battles, submit entries, and track your profile.'}
            </p>
          </div>

          {pendingVote && (
            <div className="mb-5 px-3.5 py-3 rounded-xl bg-accent/10 border border-accent/30 text-xs text-ink flex items-center gap-2.5">
              <Check size={15} className="text-accent shrink-0" />
              <span className="truncate">
                Selected:{' '}
                <strong className="text-accent-soft font-semibold">
                  {pendingVote.label || 'Entry'}
                </strong>
              </span>
            </div>
          )}

          {error && (
            <div className="mb-5 px-3.5 py-3 rounded-xl bg-bg border border-danger/40 text-xs text-danger leading-relaxed animate-fade-in font-medium">
              {error}
            </div>
          )}

          <div className="space-y-5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isLoading || activeDevPersona !== null}
              className="w-full h-12 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-sm shadow-md transition-all active:scale-[0.99] flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                />
              </svg>
              <span>{isLoading ? 'Connecting...' : 'Continue with Google'}</span>
            </button>

            {devAuthEnabled && devPersonas.length > 0 && (
              <div className="pt-5 border-t border-line space-y-2.5">
                <p className="text-xs font-medium text-faint">Preview accounts</p>
                <div className="divide-y divide-line rounded-xl border border-line bg-bg/60 overflow-hidden">
                  {devPersonas.map((p) => {
                    const busy = activeDevPersona === p.key;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => handleDevSignIn(p.key)}
                        disabled={isLoading || activeDevPersona !== null}
                        className="w-full min-h-[48px] px-3.5 py-2.5 hover:bg-surface-2/80 text-left transition-colors disabled:opacity-50 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink truncate">{p.label}</p>
                          <p className="text-[11px] text-muted truncate">{p.subtitle}</p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-accent shrink-0 whitespace-nowrap">
                          {busy ? 'Entering...' : 'Enter'}
                          {!busy && <ChevronRight size={14} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<PageLoader fullScreen />}>
      <AuthPageContent />
    </Suspense>
  );
}
