"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { User, Trophy, Share2, Pencil, Check, Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getPublicProfileByUsername,
  type PublicProfileResponse,
} from '@/services/profileService';
import { getRoleDisplayLabel } from '@/constants/permissions';
import { resolveImageUrl } from '@/services/storageService';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { LazyImage } from '@/components/common/LazyImage';
import { ProfilePageSkeleton } from '@/components/common/Skeletons';

function trustTierLabel(level: string): string {
  switch (level) {
    case 'senior':
      return 'Senior';
    case 'trusted':
      return 'Trusted';
    case 'regular':
      return 'Regular';
    default:
      return 'Member';
  }
}

export default function PublicCreatorProfilePage() {
  const params = useParams<{ username: string }>();
  const rawUsername = typeof params?.username === 'string' ? decodeURIComponent(params.username) : '';
  const { profile: viewerProfile } = useAuth();

  const [data, setData] = useState<PublicProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    if (!rawUsername) {
      setLoading(false);
      setError('Profile not found');
      return;
    }

    setLoading(true);
    setError(null);
    getPublicProfileByUsername(rawUsername).then((res) => {
      if (!active) return;
      if (res.error || !res.data) {
        setError(res.error || 'Creator profile not found');
        setData(null);
      } else {
        setData(res.data);
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [rawUsername]);

  const handleShare = async () => {
    if (typeof window === 'undefined') return;
    const shareUrl = window.location.href;
    try {
      if (navigator.share && data?.profile) {
        await navigator.share({
          title: `${data.profile.display_name || `@${data.profile.username}`} · Opinion Net`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // Fallback to clipboard copy
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title={`@${rawUsername.replace(/^@/, '')}`} backHref="/" />
        <div className="flex justify-center">
          <ProfilePageSkeleton />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Creator Profile" backHref="/" />
        <PageShell
          size="narrow"
          className="flex-1 flex flex-col items-center justify-center text-center py-20"
        >
          <div className="w-16 h-16 rounded-2xl bg-surface border border-line flex items-center justify-center text-muted mb-4">
            <User size={26} />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">Creator not found</h1>
          <p className="text-sm text-muted mt-2 max-w-xs">
            No public creator profile exists for @{rawUsername.replace(/^@/, '')}.
          </p>
          <Link
            href="/"
            className="mt-6 px-5 py-2.5 rounded-xl bg-surface border border-line hover:border-line-strong text-sm font-semibold text-ink transition-colors"
          >
            Back to Contests
          </Link>
        </PageShell>
      </div>
    );
  }

  const { profile, trust, stats, entries } = data;
  const isOwnProfile = Boolean(
    viewerProfile &&
      (viewerProfile.id === profile.id ||
        viewerProfile.username?.toLowerCase() === profile.username.toLowerCase())
  );
  const displayName = profile.display_name || profile.username;
  const showRole = Boolean(profile.role && profile.role !== 'user');

  return (
    <div className="min-h-screen bg-bg text-ink pb-16">
      <PageHeader
        title={`@${profile.username}`}
        backHref="/"
        actions={
          <div className="flex items-center gap-1.5">
            {isOwnProfile && (
              <Link
                href="/profile"
                aria-label="Edit own profile"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-line bg-surface hover:bg-surface-2 text-xs font-semibold text-ink transition-colors"
              >
                <Pencil size={13} className="text-accent" />
                <span className="hidden sm:inline">Edit Profile</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share profile"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer"
            >
              {copied ? <Check size={15} className="text-accent" /> : <Share2 size={15} />}
            </button>
          </div>
        }
      />

      <PageShell size="wide" className="space-y-8">
        {/* Top Creator Identity Card (Instagram-style Public Layout) */}
        <section className="max-w-3xl mx-auto flex flex-col sm:flex-row items-center sm:items-start gap-5 sm:gap-8 pb-7 border-b border-line">
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full ring-2 ring-accent/80 overflow-hidden bg-surface-2 shrink-0 flex items-center justify-center shadow-lg">
            {profile.avatar_url ? (
              <LazyImage
                src={profile.avatar_url}
                alt={displayName}
                fill
                className="object-cover"
                fallbackText={displayName}
              />
            ) : (
              <User size={44} className="text-accent" />
            )}
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight">
                {displayName}
              </h1>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-0.5 text-sm text-muted mt-1">
                <span>@{profile.username}</span>
                <span className="text-faint">·</span>
                <span className="text-accent-soft font-medium">
                  {trustTierLabel(trust.level)}
                </span>
                {showRole && (
                  <>
                    <span className="text-faint">·</span>
                    <span className="text-ink font-medium">
                      {getRoleDisplayLabel(profile.role)}
                    </span>
                  </>
                )}
              </div>
            </div>

            {profile.bio && (
              <p className="text-sm text-muted leading-relaxed max-w-xl">
                {profile.bio}
              </p>
            )}

            <div className="flex items-center justify-center sm:justify-start gap-7 pt-1">
              <div>
                <p className="font-display text-lg sm:text-xl font-bold text-ink tabular-nums leading-none">
                  {stats.entries_count}
                </p>
                <p className="text-xs text-muted mt-1">Entries</p>
              </div>
              <div>
                <p className="font-display text-lg sm:text-xl font-bold text-accent tabular-nums leading-none">
                  {stats.wins_count}
                </p>
                <p className="text-xs text-muted mt-1">Wins</p>
              </div>
              <div>
                <p className="font-display text-lg sm:text-xl font-bold text-ink tabular-nums leading-none">
                  {stats.votes_count}
                </p>
                <p className="text-xs text-muted mt-1">Votes Cast</p>
              </div>
            </div>
          </div>
        </section>

        {/* Public Contest Works Grid */}
        <section className="max-w-5xl mx-auto space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
              Contest Entries
            </h2>
            {profile.show_participations && (
              <span className="text-xs text-muted tabular-nums">
                {entries.length} {entries.length === 1 ? 'work' : 'works'}
              </span>
            )}
          </div>

          {!profile.show_participations ? (
            <div className="rounded-2xl bg-surface border border-line p-10 text-center space-y-2">
              <div className="w-11 h-11 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto text-muted">
                <Lock size={18} />
              </div>
              <p className="text-sm font-semibold text-ink">Entries hidden</p>
              <p className="text-xs text-muted max-w-xs mx-auto">
                @{profile.username} chose to keep their contest participation gallery private.
              </p>
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-2xl bg-surface border border-line p-10 text-center">
              <p className="text-sm text-muted">
                No public contest entries yet.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-5">
              {entries.map((entry) => {
                const resolvedPhoto = entry.photo_url
                  ? resolveImageUrl(entry.photo_url, 'submissions')
                  : null;
                return (
                  <Link
                    key={entry.id}
                    href={`/contest/${entry.contest_id}`}
                    className="group rounded-2xl overflow-hidden bg-surface border border-line hover:border-line-strong transition-all flex flex-col"
                  >
                    <div className="relative aspect-[4/5] w-full bg-surface-2 overflow-hidden">
                      <LazyImage
                        src={resolvedPhoto}
                        alt={entry.entry_title}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        fallbackText={entry.entry_title}
                      />
                      {entry.is_winner && (
                        <div className="absolute top-2.5 left-2.5 h-6 px-2.5 rounded-full bg-accent text-on-accent text-[11px] font-bold inline-flex items-center gap-1 shadow-md">
                          <Trophy size={11} strokeWidth={2.4} />
                          <span>Winner</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3 space-y-0.5">
                      <p className="font-display text-sm font-bold text-ink truncate">
                        {entry.entry_title}
                      </p>
                      <p className="text-xs text-muted truncate">
                        {entry.contest_title}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </PageShell>
    </div>
  );
}
