"use client";

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { getParticipantById } from '@/services/participantService';
import { getStageResultsForParticipant } from '@/services/groupService';
import { formatPercentage } from '@/utils/formatters';
import { SwipeablePhotoGallery } from '@/components/common/SwipeablePhotoGallery';
import { ContestParticipantModal } from '@/components/contest/ContestParticipantModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import {
  ArrowLeft,
  ShieldCheck,
  Award,
  Maximize2,
  Camera,
  Send,
  Globe,
} from 'lucide-react';

export default function ParticipantPageClient({ params }: { params?: { id?: string } }) {
  const routeParams = useParams();
  const participantId =
    (typeof routeParams?.id === 'string'
      ? routeParams.id
      : Array.isArray(routeParams?.id)
      ? routeParams.id[0]
      : params?.id) || '';

  const [participant, setParticipant] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<any[]>([]);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchErr } = await getParticipantById(participantId);
      if (fetchErr) {
        setError(fetchErr);
        return;
      }
      if (!data) {
        setError('Participant profile not found.');
        return;
      }
      setParticipant(data);

      const { data: resultsData } = await getStageResultsForParticipant(participantId);
      if (resultsData) setResults(resultsData);
    } catch (err: any) {
      setError(err.message || 'Unable to load participant details.');
    } finally {
      setLoading(false);
    }
  }, [participantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title="Entry" backHref="/" />
        <PageShell size="wide">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
            <div className="lg:col-span-7 h-80 sm:h-[480px] rounded-2xl bg-surface animate-pulse border border-line" />
            <div className="lg:col-span-5 h-56 rounded-2xl bg-surface animate-pulse border border-line" />
          </div>
        </PageShell>
      </div>
    );
  }

  if (error || !participant) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Entry" backHref="/" />
        <PageShell size="narrow" className="py-20 text-center space-y-4">
          <div className="p-4 rounded-xl bg-surface border border-danger/40 text-danger text-sm font-medium">
            {error || 'Participant not found.'}
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-surface-2 hover:bg-line text-ink font-semibold text-xs transition-colors border border-line"
          >
            <ArrowLeft size={14} />
            <span>Return to Contests</span>
          </Link>
        </PageShell>
      </div>
    );
  }

  const name =
    participant.profiles?.display_name ||
    participant.profiles?.username ||
    participant.submission_data?.name ||
    'Participant';
  const description = participant.submission_data?.description;
  const rawPhotos: string[] = participant.submission_data?.photos || [];
  const photos: string[] = rawPhotos.map((p) => resolveImageUrl(p, 'submissions'));
  const rawMain = rawPhotos[0] || participant.submission_data?.photo || '';
  const mainPhoto = rawMain ? resolveImageUrl(rawMain, 'submissions') : '';
  const socialLinks = participant.submission_data?.social_links || {};
  const sponsor = participant.submission_data?.sponsor || null;
  const backHref = participant.contest_id ? `/contest/${participant.contest_id}` : '/';

  return (
    <div className="min-h-screen bg-bg text-ink font-sans select-none">
      <PageHeader
        title={name}
        backHref={backHref}
        actions={
          mainPhoto ? (
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              aria-label="View fullscreen"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface hover:bg-surface-2 text-ink border border-line transition-colors"
            >
              <Maximize2 size={16} strokeWidth={2.2} />
            </button>
          ) : undefined
        }
      />

      <PageShell size="wide">
        <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-8 items-start">
          {/* Photo Stage */}
          <div className="lg:col-span-7">
            <SwipeablePhotoGallery
              photos={photos.length > 0 ? photos : [mainPhoto]}
              title={name}
              author={name}
              cornerAccent="none"
            />
          </div>

          {/* Sticky Details Column */}
          <div className="lg:col-span-5 lg-sticky flex flex-col card-gap">
            <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-line space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="relative w-12 h-12 rounded-full overflow-hidden bg-surface-2 border border-line shrink-0 ring-1 ring-accent/30">
                  {(() => {
                    const resolvedAvatar = participant.profiles?.avatar_url
                      ? resolveImageUrl(participant.profiles.avatar_url, 'avatars')
                      : null;
                    const isValid =
                      resolvedAvatar &&
                      (resolvedAvatar.startsWith('http://') ||
                        resolvedAvatar.startsWith('https://') ||
                        resolvedAvatar.startsWith('data:') ||
                        resolvedAvatar.startsWith('/'));
                    return isValid ? (
                      <Image
                        src={resolvedAvatar}
                        alt={name}
                        fill
                        unoptimized={shouldBeUnoptimized(resolvedAvatar)}
                        className="object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-bold text-base text-accent bg-surface-2 font-display">
                        {name[0]?.toUpperCase() || 'U'}
                      </div>
                    );
                  })()}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-lg sm:text-xl font-bold text-ink truncate font-display">
                      {name}
                    </h1>
                    <ShieldCheck size={16} className="text-accent shrink-0" />
                  </div>
                  {participant.profiles?.username && (
                    <p className="text-xs text-muted truncate">
                      @{participant.profiles.username}
                    </p>
                  )}
                </div>
              </div>

              {description && (
                <p className="text-sm text-muted leading-relaxed pt-3 border-t border-line">
                  {description}
                </p>
              )}

              {Object.keys(socialLinks).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-line">
                  {socialLinks.instagram && (
                    <a
                      href={`https://instagram.com/${socialLinks.instagram.replace('@', '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-bg text-ink text-xs font-medium transition-colors border border-line"
                    >
                      <Camera size={13} className="text-accent" />
                      <span>Instagram</span>
                    </a>
                  )}
                  {socialLinks.telegram && (
                    <a
                      href={`https://t.me/${socialLinks.telegram.replace('@', '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-bg text-ink text-xs font-medium transition-colors border border-line"
                    >
                      <Send size={13} className="text-accent" />
                      <span>Telegram</span>
                    </a>
                  )}
                  {socialLinks.website && (
                    <a
                      href={socialLinks.website}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-bg text-ink text-xs font-medium transition-colors border border-line"
                    >
                      <Globe size={13} className="text-accent" />
                      <span>Website</span>
                    </a>
                  )}
                </div>
              )}

              <div className="pt-2">
                <Link
                  href={backHref}
                  className="w-full py-2.5 px-4 rounded-xl bg-surface-2 hover:bg-line text-ink text-xs font-semibold border border-line transition-colors flex items-center justify-center gap-2"
                >
                  <ArrowLeft size={14} />
                  <span>Back to Contest</span>
                </Link>
              </div>
            </div>

            {sponsor && (
              <div className="p-4 rounded-2xl bg-surface border border-line flex items-center gap-3">
                <Award size={18} className="text-accent shrink-0" />
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-accent-soft block">
                    Submission sponsor
                  </span>
                  <h4 className="text-sm font-bold text-ink truncate font-display">
                    {sponsor.name}
                  </h4>
                  {sponsor.product_name && (
                    <p className="text-xs text-muted truncate">{sponsor.product_name}</p>
                  )}
                </div>
              </div>
            )}

            {results.length > 0 && (
              <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
                <h3 className="text-xs font-semibold text-muted uppercase tracking-wider">
                  Round history
                </h3>
                <div className="space-y-2">
                  {results.map((res) => (
                    <div
                      key={res.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-bg border border-line text-xs"
                    >
                      <div>
                        <span className="font-semibold text-ink block">
                          {res.contest_stages?.title || `Stage ${res.contest_stages?.stage_number}`}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            res.passed ? 'text-accent' : 'text-faint'
                          }`}
                        >
                          {res.passed ? 'Advanced' : 'Eliminated'}
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-ink block">
                          {formatPercentage(res.vote_percentage)}
                        </span>
                        <span className="text-[11px] text-muted">Rank #{res.rank_in_group}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </PageShell>

      {isLightboxOpen && (
        <ContestParticipantModal
          isOpen={isLightboxOpen}
          onClose={() => setIsLightboxOpen(false)}
          photoUrl={mainPhoto}
          photos={photos.length > 0 ? photos : [mainPhoto]}
          title={name}
          contestTitle="Contest"
          author={participant.profiles?.username ? `@${participant.profiles.username}` : name}
          authorAvatar={participant.profiles?.avatar_url}
          authorBio={description}
          rulesVerified={true}
        />
      )}
    </div>
  );
}
