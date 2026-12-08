"use client";

import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getContestById, Contest } from '@/services/contestService';
import { submitApplication } from '@/services/participantService';
import { uploadSubmissionPhoto, getPublicUrl } from '@/services/storageService';
import { LazyImage } from '@/components/common/LazyImage';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';

const INPUT_CLASS =
  'w-full rounded-xl bg-bg border border-line px-4 py-3 text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent transition-colors';

const LABEL_CLASS =
  'block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5';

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

  const [description, setDescription] = useState('');
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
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
      const { data, error } = await getContestById(id);
      if (error || !data) {
        setFetchError(error || 'Contest not found');
      } else {
        setContest(data);
      }
      setLoadingContest(false);
    }
    fetchContest();
  }, [id]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      const preview = URL.createObjectURL(file);
      setFilePreview(preview);
    }
  };

  const handleAddPhotoUrl = () => {
    const trimmed = photoUrlInput.trim();
    if (trimmed) {
      setUploadedPhotos((prev) => [...prev, trimmed]);
      setPhotoUrlInput('');
    }
  };

  const handleRemovePhoto = (index: number) => {
    setUploadedPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice(null);

    if (!isAuthenticated || !user) {
      setFormNotice({ type: 'error', message: 'You must be signed in to submit an application.' });
      return;
    }

    if (!contest) {
      setFormNotice({ type: 'error', message: 'Contest details could not be loaded.' });
      return;
    }

    setIsSubmitting(true);

    try {
      const finalPhotos: string[] = [...uploadedPhotos];

      if (selectedFile) {
        const tempId = `p_${Date.now()}`;
        const { path, error: uploadErr } = await uploadSubmissionPhoto(contest.id, tempId, 0, selectedFile);
        if (uploadErr) {
          console.warn('Storage upload warning:', uploadErr);
          if (filePreview) finalPhotos.push(filePreview);
        } else if (path) {
          finalPhotos.push(getPublicUrl('submissions', path));
        }
      } else if (filePreview) {
        finalPhotos.push(filePreview);
      }

      if (finalPhotos.length === 0) {
        setFormNotice({ type: 'error', message: 'Please provide at least one photo or photo URL for your entry.' });
        setIsSubmitting(false);
        return;
      }

      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const socialLinks: Record<string, string> = {};
      if (instagram.trim()) socialLinks.instagram = instagram.trim();
      if (website.trim()) socialLinks.website = website.trim();

      const sponsor = sponsorName.trim()
        ? { name: sponsorName.trim(), url: sponsorUrl.trim() || '#' }
        : undefined;

      const { error: appError } = await submitApplication({
        contestId: contest.id,
        photos: finalPhotos,
        description: description.trim(),
        socialLinks,
        sponsor,
        tags,
      });

      if (appError) {
        setFormNotice({ type: 'error', message: appError });
      } else {
        setFormNotice({
          type: 'success',
          message: 'Your entry has been submitted and registered successfully.',
        });
        setTimeout(() => {
          router.push(`/contest/${contest.id}`);
        }, 1200);
      }
    } catch (err: any) {
      setFormNotice({ type: 'error', message: err.message || 'Failed to submit entry.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isInitialized || loadingContest) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title="Submit Entry" backHref="/" />
        <PageShell size="wide">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 h-[460px] rounded-2xl bg-surface border border-line animate-pulse" />
            <div className="lg:col-span-5 h-72 rounded-2xl bg-surface border border-line animate-pulse" />
          </div>
        </PageShell>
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

  const previewCover = filePreview || uploadedPhotos[0] || null;
  const authorLabel = profile?.display_name || profile?.username || user?.email?.split('@')[0] || 'Creator';

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader title="Submit Entry" backHref={`/contest/${contest.id}`} />

      <PageShell size="wide">
        {/* Page Heading */}
        <div className="mb-6 lg:mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            Registration Open · {contest.categories?.name || 'Contest Entry'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1">
            Enter {contest.title}
          </h1>
          <p className="text-sm text-muted mt-1">
            Upload your photography and story to join the community leaderboard.
          </p>
        </div>

        {!isAuthenticated ? (
          <div className="max-w-md mx-auto rounded-2xl bg-surface border border-line p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-line flex items-center justify-center text-accent mx-auto">
              <Lock size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">Sign in required</h2>
            <p className="text-sm text-muted leading-relaxed">
              Sign in with your Google account to register your entry in this contest.
            </p>
            <Link
              href="/auth"
              className="inline-flex w-full justify-center py-3 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm transition-colors"
            >
              Sign In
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

              {/* Photo Upload Section */}
              <div className="space-y-4 pb-6 border-b border-line">
                <label className={LABEL_CLASS}>Entry Photo(s) *</label>

                {(filePreview || uploadedPhotos.length > 0) && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 card-gap">
                    {filePreview && (
                      <div className="relative aspect-square rounded-xl overflow-hidden border border-accent bg-bg">
                        <LazyImage src={filePreview} alt="Uploaded preview" fill className="object-cover" />
                        <span className="absolute bottom-1.5 left-1.5 bg-scrim text-ink text-[10px] font-semibold px-2 py-0.5 rounded z-10 border border-line">
                          Uploaded
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFile(null);
                            setFilePreview(null);
                          }}
                          aria-label="Remove uploaded file"
                          className="absolute top-1.5 right-1.5 bg-scrim text-ink hover:text-danger w-7 h-7 rounded-full flex items-center justify-center border border-line z-10"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}

                    {uploadedPhotos.map((url, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-square rounded-xl overflow-hidden border border-line bg-bg"
                      >
                        <LazyImage src={url} alt={`Photo ${idx + 1}`} fill className="object-cover" />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          aria-label={`Remove photo ${idx + 1}`}
                          className="absolute top-1.5 right-1.5 bg-scrim text-ink hover:text-danger w-7 h-7 rounded-full flex items-center justify-center border border-line z-10"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3">
                  <label className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-surface-2 hover:bg-line border border-line-strong text-ink text-xs font-semibold cursor-pointer transition-colors shrink-0">
                    <Upload size={15} className="text-accent" />
                    <span>Upload from device</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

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
              </div>

              {/* Description */}
              <div>
                <label htmlFor="entry-description" className={LABEL_CLASS}>
                  Entry Title &amp; Story *
                </label>
                <textarea
                  id="entry-description"
                  placeholder="Share the title, inspiration, camera notes, or story behind your work..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={`${INPUT_CLASS} resize-none leading-relaxed`}
                  rows={4}
                  required
                />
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
                  className="px-5 py-3 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink text-sm font-semibold border border-line transition-colors"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-sm font-semibold shadow-md transition-all active:scale-[0.99] cursor-pointer"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Entry'}
                </button>
              </div>
            </form>

            {/* Right Sticky: Live Preview & Submission Checklist */}
            <aside className="lg:col-span-5 lg-sticky space-y-5">
              <div className="rounded-2xl bg-surface border border-line p-5 space-y-3.5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                  Live Entry Preview
                </p>

                <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-bg border border-line">
                  {previewCover ? (
                    <>
                      <LazyImage src={previewCover} alt="Entry preview" fill className="object-cover" />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/85 via-[#131110]/45 to-transparent pt-10 px-4 pb-3.5">
                        <p className="font-display text-base font-bold text-ink truncate">
                          {authorLabel}
                        </p>
                        <p className="text-xs text-ink/80 line-clamp-1 mt-0.5">
                          {description.trim() || 'Your caption will appear here'}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-faint gap-2 p-6 text-center">
                      <ImageIcon size={28} strokeWidth={1.6} />
                      <span className="text-xs text-muted">
                        Add a photo to preview how your entry appears in voting
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-surface border border-line p-5 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                  Before Submitting
                </p>
                {[
                  'Use high-resolution original photography without watermarks',
                  'Entries are verified before entering live voting rounds',
                  'You can track your status anytime in your Profile',
                ].map((tip) => (
                  <div key={tip} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-muted">
                    <Check size={15} className="text-accent shrink-0 mt-0.5" strokeWidth={2.6} />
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
