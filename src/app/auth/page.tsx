"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, ShieldCheck, Trophy, Swords, Award } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export default function AuthPage() {
  const router = useRouter();
  const { isAuthenticated, isInitialized, signInWithGoogle } = useAuth();

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      router.push('/profile');
    }
  }, [isAuthenticated, isInitialized, router]);

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setError(null);
    const { error: authError } = await signInWithGoogle();
    if (authError) {
      setError(authError);
      setIsLoading(false);
    } else {
      router.push('/profile');
    }
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col items-center justify-center p-4 sm:p-6 lg:p-10 selection:bg-accent/30 font-sans">
      {/* Dual-Mode: Centered card on mobile → Editorial 12-col split showcase on desktop */}
      <div className="w-full max-w-md lg:max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 rounded-2xl lg:rounded-3xl overflow-hidden bg-surface border border-line shadow-2xl">
        {/* Left Editorial Visual Showcase (Desktop only) */}
        <div className="hidden lg:flex lg:col-span-7 relative flex-col justify-between p-10 overflow-hidden bg-surface-2">
          <Image
            src="/img/contests/tennis_court.jpg"
            alt="Opinion Net visual competition showcase"
            fill
            priority
            sizes="640px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#131110]/92 via-[#131110]/55 to-[#131110]/30" />

          <div className="relative z-10">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-ink/85 hover:text-ink transition-colors"
            >
              <ArrowLeft size={15} />
              <span>Back to Contests</span>
            </Link>
          </div>

          <div className="relative z-10 space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">
                Opinion Net
              </p>
              <h2 className="font-display text-3xl xl:text-4xl font-bold text-ink leading-tight mt-2">
                Where visual craft meets fair community judgement.
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-3 border-t border-white/15">
              <div>
                <Swords size={16} className="text-accent mb-1.5" />
                <p className="text-xs font-semibold text-ink">1v1 Battles</p>
                <p className="text-[11px] text-ink/70 mt-0.5">Instant head-to-head voting</p>
              </div>
              <div>
                <Trophy size={16} className="text-accent mb-1.5" />
                <p className="text-xs font-semibold text-ink">Prize Pools</p>
                <p className="text-[11px] text-ink/70 mt-0.5">Verified creator awards</p>
              </div>
              <div>
                <Award size={16} className="text-accent mb-1.5" />
                <p className="text-xs font-semibold text-ink">Trust Index</p>
                <p className="text-[11px] text-ink/70 mt-0.5">Reputation-weighted votes</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sign-In Column */}
        <div className="lg:col-span-5 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <Link
            href="/"
            className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink mb-6 transition-colors"
          >
            <ArrowLeft size={15} />
            <span>Back to Contests</span>
          </Link>

          <div className="space-y-2 mb-7">
            <p className="font-display text-sm font-semibold tracking-tight text-accent lg:hidden">
              Opinion Net
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Sign in to participate
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              Use your Google account to vote in battles, submit contest entries, and build your Trust Index.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-bg border border-danger/40 text-xs text-danger text-center animate-fade-in font-medium">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isLoading}
              className="w-full py-3.5 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-sm shadow-md transition-all active:scale-[0.99] flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                />
              </svg>
              <span>{isLoading ? 'Connecting...' : 'Continue with Google'}</span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-xs text-faint pt-2">
              <ShieldCheck size={14} className="text-accent shrink-0" />
              <span>Secured by Firebase Authentication</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
