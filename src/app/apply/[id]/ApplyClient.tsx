"use client";

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle,
  Lock,
  Upload,
  X,
  Check,
  Image as ImageIcon,
  Plus,
  Star,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getContestById, Contest } from '@/services/contestService';
import { submitApplication } from '@/services/participantService';
import { MAX_PHOTOS_PER_ENTRY, isSafeMediaUrl } from '@/services/storageService';
import { LazyImage } from '@/components/common/LazyImage';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { ImageCropUploadModal } from '@/components/common/ImageCropUploadModal';

interface EntryPhoto {
  url: string;
  byteSize?: number;
}

const INPUT_CLASS =
  'w-full rounded-xl bg-bg border border-line px-4 py-3 text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent transition-colors';

const LABEL_CLASS = 'block text-xs font-medium text-muted mb-1.5';

export default function ApplyClient({ id: propId }: { id?: string }) {
  const routeParams = useParams();
  const id =
    (typeof routeParams?.id === 'string'
      ? routeParams.id
      : Array.isArray(routeParams?.id)
      ? routeParams.id[0]
      : propId) || '';

  const router = useRouter();
  const { user, profile, isAuthenticated, isInitialized } = useAuth();

  const [contest, setContest] = useState<Contest | null>(null);
  const [loadingContest, setLoadingContest] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [entryTitle, setEntryTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [photos, setPhotos] = useState<EntryPhoto[]>([]);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [instagram, setInstagram] = useState('');
  const [website, setWebsite] = useState('');
  const [sponsorName, setSponsorName] = useState('');
  const [sponsorUrl, setSponsorUrl] = useState('');
  const [tagsInput, setTagsInput] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    async function fetchContest() {
      if (!id) return;
      setLoadingContest(true);
      const { data, error } = await getContestById(id, { forceRefresh: true });
      if (error || !data) {
        setFetchError(error || 'Contest not found');
      } else {
        setContest(data);
      }
      setLoadingContest(false);
    }
    fetchContest();
  }, [id]);

  const remainingSlots = Math.max(0, MAX_PHOTOS_PER_ENTRY - photos.length);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (photos.length >= MAX_PHOTOS_PER_ENTRY) {
      setFormNotice({
        type: 'error',
        message: `You can attach up to ${MAX_PHOTOS_PER_ENTRY} photos per entry.`,
      });
      return;
    }
    setFormNotice(null);
    setCropFile(file);
  };

  const handleAddPhotoUrl = () => {
    const trimmed = photoUrlInput.trim();
    if (!trimmed) return;
    if (photos.length >= MAX_PHOTOS_PER_ENTRY) {
      setFormNotice({
        type: 'error',
        message: `Maximum ${MAX_PHOTOS_PER_ENTRY} photos allowed per entry.`,
      });
      return;
    }
    if (!isSafeMediaUrl(trimmed)) {
      setFormNotice({
        type: 'error',
        message: 'Please enter a valid https:// image URL.',
      });
      return;
    }
    setFormNotice(null);
    setPhotos((prev) => [...prev, { url: trimmed }]);
    setPhotoUrlInput('');
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSetCover = (index: number) => {
    if (index === 0) return;
    setPhotos((prev) => {
      const next = [...prev];
      const [chosen] = next.splice(index, 1);
      return [chosen, ...next];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice(null);

    if (!isAuthenticated || !user) {
      setFormNotice({ type: 'error', message: 'You must be signed in to submit an entry.' });
      return;
    }

    if (!contest) {
      setFormNotice({ type: 'error', message: 'Contest details could not be loaded.' });
      return;
    }

    if (photos.length === 0) {
      setFormNotice({
        type: 'error',
        message: 'Add at least one framed photo before submitting.',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);

      const socialLinks: Record<string, string> = {};
      if (instagram.trim()) socialLinks.instagram = instagram.trim();
      if (website.trim()) socialLinks.website = website.trim();

      const sponsor = sponsorName.trim()
        ? { name: sponsorName.trim(), url: sponsorUrl.trim() || '#' }
        : undefined;

      const combinedDescription = entryTitle.trim()
        ? `${entryTitle.trim()}${description.trim() ? ` — ${description.trim()}` : ''}`
        : description.trim();

      const { error: appError } = await submitApplication({
        contestId: contest.id,
        photos: photos.slice(0, MAX_PHOTOS_PER_ENTRY).map((p) => p.url),
        description: combinedDescription,
        socialLinks,
        sponsor,
        tags,
      });

      if (appError) {
        setFormNotice({ type: 'error', message: appError });
      } else {
        setFormNotice({
          type: 'success',
          message: 'Your entry has been registered successfully.',
        });
        setTimeout(() => {
          router.push(`/contest/${contest.id}`);
        }, 1000);
      }
    } catch (err: unknown) {
      setFormNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to submit entry.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isInitialized || loadingContest) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Submit Entry" backHref="/" />
        <div className="flex-1 flex items-center justify-center py-24">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  if (fetchError || !contest) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Submit Entry" backHref="/" />
        <PageShell size="narrow" className="py-20 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-surface border border-line text-danger flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <h2 className="font-display text-xl font-bold text-ink">
            {fetchError || 'Contest not found'}
          </h2>
          <Link
            href="/"
            className="inline-flex px-5 py-2.5 rounded-full bg-surface-2 hover:bg-line text-ink text-xs font-semibold border border-line transition-colors"
          >
            Return to Contests
          </Link>
        </PageShell>
      </div>
    );
  }

  const maxSpots = contest.max_participants;
  const currentCount = contest.participants_count ?? 0;
  const isCapacityFull = Boolean(maxSpots && maxSpots > 0 && currentCount >= maxSpots);
  const isRegistrationClosed =
    contest.status === 'completed' ||
    contest.status === 'paused' ||
    (contest.status as string) === 'blocked';

  const previewCover = photos[0]?.url || null;
  const authorLabel =
    profile?.display_name || profile?.username || user?.email?.split('@')[0] || 'Creator';

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader title="Submit Entry" backHref={`/contest/${contest.id}`} />

      <ImageCropUploadModal
        isOpen={Boolean(cropFile)}
        file={cropFile}
        title="Frame entry photo"
        defaultAspect="4:5"
        uploadKind="submission"
        contestId={contest.id}
        onClose={() => setCropFile(null)}
        onUploaded={(res) => {
          setPhotos((prev) =>
            prev.length < MAX_PHOTOS_PER_ENTRY
              ? [...prev, { url: res.url, byteSize: res.byteSize }]
              : prev
          );
        }}
      />

      <PageShell size="wide">
        {/* Page Heading */}
        <div className="mb-6 lg:mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-accent">
              {contest.categories?.name || 'Contest Entry'}
              {maxSpots ? ` · ${currentCount} / ${maxSpots} spots filled` : ''}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1">
              Enter {contest.title}
            </h1>
            <p className="text-sm text-muted mt-1">
              Upload up to {MAX_PHOTOS_PER_ENTRY} framed photographs to join this competition.
            </p>
          </div>
          {contest.prize && (
            <div className="text-xs text-muted tabular-nums">
              Prize: <span className="text-accent-soft font-semibold">{contest.prize}</span>
            </div>
          )}
        </div>

        {!isAuthenticated ? (
          <div className="max-w-md mx-auto rounded-2xl bg-surface border border-line p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-line flex items-center justify-center text-accent mx-auto">
              <Lock size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">Sign in required</h2>
            <p className="text-sm text-muted leading-relaxed">
              Sign in with your account to submit your work to this contest.
            </p>
            <Link
              href={`/auth?next=${encodeURIComponent(`/apply/${contest.id}`)}`}
              className="inline-flex w-full justify-center py-3 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm transition-colors"
            >
              Sign In
            </Link>
          </div>
        ) : isCapacityFull || isRegistrationClosed ? (
          <div className="max-w-lg mx-auto rounded-2xl bg-surface border border-line p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-line flex items-center justify-center text-accent mx-auto">
              <AlertTriangle size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">
              {isCapacityFull ? 'All contestant spots are filled' : 'Submissions are closed'}
            </h2>
            <p className="text-sm text-muted leading-relaxed">
              {isCapacityFull
                ? `This contest reached its limit of ${maxSpots} entries. You can still follow and vote for your favorites.`
                : 'This contest is no longer accepting new entries.'}
            </p>
            <Link
              href={`/contest/${contest.id}`}
              className="inline-flex px-6 py-2.5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm transition-colors"
            >
              View Contest
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-8 items-start">
            {/* Left: Form */}
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-7 rounded-2xl bg-surface border border-line p-5 sm:p-7 space-y-6"
            >
              {formNotice && (
                <div
                  className={`p-4 text-sm font-medium rounded-xl border ${
                    formNotice.type === 'error'
                      ? 'bg-danger/10 border-danger/30 text-danger'
                      : 'bg-accent/15 border-accent/40 text-accent-soft'
                  }`}
                >
                  {formNotice.message}
                </div>
              )}

              {/* Photo Upload Section (Strict 4-photo cap) */}
              <div className="space-y-4 pb-6 border-b border-line">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-ink">Entry Photos *</label>
                  <span className="text-xs text-muted tabular-nums">
                    {photos.length} / {MAX_PHOTOS_PER_ENTRY} photos · WebP ≤ 140 KB each
                  </span>
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {photos.map((photo, idx) => (
                      <div
                        key={`${photo.url}-${idx}`}
                        className={`relative aspect-[4/5] rounded-xl overflow-hidden border bg-bg ${
                          idx === 0 ? 'border-accent' : 'border-line'
                        }`}
                      >
                        <LazyImage
                          src={photo.url}
                          alt={`Entry photo ${idx + 1}`}
                          fill
                          className="object-cover"
                        />
                        {idx === 0 ? (
                          <span className="absolute bottom-1.5 left-1.5 bg-scrim/90 text-accent-soft text-[10px] font-semibold px-2 py-0.5 rounded z-10 border border-accent/40">
                            Cover
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetCover(idx)}
                            title="Make cover photo"
                            className="absolute bottom-1.5 left-1.5 bg-scrim/85 hover:bg-surface-2 text-ink text-[10px] font-medium px-2 py-0.5 rounded z-10 border border-line inline-flex items-center gap-1 transition-colors"
                          >
                            <Star size={10} className="text-accent" />
                            <span>Cover</span>
                          </button>
                        )}
                        {photo.byteSize && (
                          <span className="absolute top-1.5 left-1.5 bg-scrim/80 text-muted text-[10px] tabular-nums px-1.5 py-0.5 rounded z-10">
                            {Math.max(1, Math.round(photo.byteSize / 1024))} KB
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          aria-label={`Remove photo ${idx + 1}`}
                          className="absolute top-1.5 right-1.5 bg-scrim/85 text-ink hover:text-danger w-7 h-7 rounded-full flex items-center justify-center border border-line z-10 transition-colors"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {remainingSlots > 0 && (
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-surface-2 hover:bg-line border border-line-strong text-ink text-xs font-semibold cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                    >
                      <Upload size={15} className="text-accent" />
                      <span>Upload &amp; crop photo</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileSelected}
                      className="hidden"
                    />

                    <div className="flex flex-1 gap-2">
                      <input
                        type="url"
                        placeholder="Or paste direct image URL (https://...)"
                        value={photoUrlInput}
                        onChange={(e) => setPhotoUrlInput(e.target.value)}
                        className={INPUT_CLASS}
                      />
                      <button
                        type="button"
                        onClick={handleAddPhotoUrl}
                        className="px-4 py-3 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                      >
                        <Plus size={14} />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Title & Description */}
              <div className="space-y-4">
                <div>
                  <label htmlFor="entry-title" className={LABEL_CLASS}>
                    Work Title *
                  </label>
                  <input
                    id="entry-title"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="e.g. Dusk Over Kyoto Crossing"
                    value={entryTitle}
                    onChange={(e) => setEntryTitle(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="entry-description" className={LABEL_CLASS}>
                    Story &amp; Camera Notes *
                  </label>
                  <textarea
                    id="entry-description"
                    placeholder="Share the inspiration, location, or gear notes behind your shot..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={`${INPUT_CLASS} resize-none leading-relaxed`}
                    rows={4}
                    required
                  />
                </div>
              </div>

              {/* Social Links */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-line">
                <div>
                  <label htmlFor="entry-instagram" className={LABEL_CLASS}>
                    Instagram Handle (Optional)
                  </label>
                  <input
                    id="entry-instagram"
                    type="text"
                    placeholder="@username"
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="entry-website" className={LABEL_CLASS}>
                    Website / Portfolio (Optional)
                  </label>
                  <input
                    id="entry-website"
                    type="url"
                    placeholder="https://..."
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {/* Sponsor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-line">
                <div>
                  <label htmlFor="entry-sponsor" className={LABEL_CLASS}>
                    Sponsor Name (Optional)
                  </label>
                  <input
                    id="entry-sponsor"
                    type="text"
                    placeholder="Brand or partner"
                    value={sponsorName}
                    onChange={(e) => setSponsorName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="entry-sponsor-url" className={LABEL_CLASS}>
                    Sponsor Link (Optional)
                  </label>
                  <input
                    id="entry-sponsor-url"
                    type="url"
                    placeholder="https://..."
                    value={sponsorUrl}
                    onChange={(e) => setSponsorUrl(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {/* Tags */}
              <div className="pt-4 border-t border-line">
                <label htmlFor="entry-tags" className={LABEL_CLASS}>
                  Tags (Comma separated, optional)
                </label>
                <input
                  id="entry-tags"
                  type="text"
                  placeholder="editorial, portrait, daylight"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              {/* Actions */}
              <div className="pt-4 border-t border-line flex items-center justify-end gap-3">
                <Link
                  href={`/contest/${contest.id}`}
                  className="px-5 py-3 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink text-sm font-semibold border border-line transition-colors whitespace-nowrap"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={isSubmitting || photos.length === 0}
                  className="px-6 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-sm font-semibold shadow-md transition-all active:scale-[0.99] cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Entry'}
                </button>
              </div>
            </form>

            {/* Right Sticky: Live Preview & Guidelines */}
            <aside className="lg:col-span-5 lg-sticky space-y-5">
              <div className="rounded-2xl bg-surface border border-line p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted">Live Voting Card Preview</p>
                  <span className="text-xs text-faint tabular-nums">
                    {photos.length}/{MAX_PHOTOS_PER_ENTRY} photos
                  </span>
                </div>

                <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden bg-bg border border-line">
                  {previewCover ? (
                    <>
                      <LazyImage src={previewCover} alt="Entry preview" fill className="object-cover" />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/90 via-[#131110]/50 to-transparent pt-12 px-4 pb-4">
                        <p className="font-display text-base font-bold text-ink truncate">
                          {entryTitle.trim() || authorLabel}
                        </p>
                        <p className="text-xs text-ink/75 line-clamp-2 mt-0.5">
                          {description.trim() || 'Your story will appear here'}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-faint gap-2.5 p-6 text-center">
                      <ImageIcon size={28} strokeWidth={1.6} />
                      <span className="text-xs text-muted max-w-[220px]">
                        Upload and frame your first photo to preview how voters see your entry
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-surface border border-line p-5 space-y-2.5">
                <p className="text-xs font-medium text-muted">Submission Guidelines</p>
                {[
                  `Up to ${MAX_PHOTOS_PER_ENTRY} original photographs per entry, automatically optimized to crisp WebP`,
                  'First photo is your voting cover — tap Cover on any photo to reorder',
                  'Track approval and live standings anytime from your Profile',
                ].map((tip) => (
                  <div key={tip} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-muted">
                    <Check size={15} className="text-accent shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>{tip}</span>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        )}
      </PageShell>
    </div>
  );
}
