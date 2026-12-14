"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { ImageCropUploadModal, type CropAspectKey } from '@/components/common/ImageCropUploadModal';
import { ContestPreviewCard } from '@/components/create/ContestPreviewCard';
import {
  Swords,
  Trophy,
  Flame,
  Crown,
  Upload,
  AlertCircle,
  Link as LinkIcon,
  Lock,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { createContest, getCategories } from '@/services/contestService';
import { addBattleParticipants } from '@/services/participantService';
import { canViewHiddenAnalyticsTags } from '@/constants/permissions';
import { saveContestAnalyticsMeta } from '@/services/analyticsService';
import {
  ANALYTICS_DOMAIN_LABELS,
  CONTEST_PURPOSE_LABELS,
  type AnalyticsDomain,
  type ContestPurpose,
} from '@/types/analytics';
import type { ContestType, ContestStatus } from '@/constants/contestTypes';

interface CategoryItem {
  id: string;
  name: string;
}

const INPUT_CLASS =
  'w-full rounded-xl bg-bg border border-line px-4 py-3 text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent transition-colors';

const LABEL_CLASS = 'block text-xs font-medium text-muted mb-1.5';

const FORMAT_OPTIONS: Array<{
  id: ContestType;
  label: string;
  sub: string;
  icon: LucideIcon;
}> = [
  { id: 'battle', label: '1v1 Battle', sub: 'Two photos head-to-head', icon: Swords },
  { id: 'standard', label: 'Tournament', sub: 'Multi-round groups', icon: Trophy },
  { id: 'race', label: 'Live Race', sub: 'Open leaderboard', icon: Flame },
  { id: 'eternal', label: 'Hall of Fame', sub: 'Evergreen ranking', icon: Crown },
];

const SIDE_A_SAMPLES = [
  { label: 'Night Court', url: '/img/contests/tennis_court.jpg' },
  { label: 'Design Study', url: '/img/contests/design_ideas.jpg' },
];

const SIDE_B_SAMPLES = [
  { label: 'Writer Desk', url: '/img/contests/writer_pen.jpg' },
  { label: 'Tennis Balls', url: '/img/contests/tennis_balls.jpg' },
];

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function CreateContestPage() {
  const router = useRouter();
  const { profile, isAuthenticated, isInitialized } = useAuth();
  const canConfigureDevAnalytics = canViewHiddenAnalyticsTags(profile?.role);

  const [selectedFormat, setSelectedFormat] = useState<ContestType>('battle');
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);

  // Core metadata
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [prize, setPrize] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [publishImmediately, setPublishImmediately] = useState(true);

  // Scheduling
  const [registrationEnd, setRegistrationEnd] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 3600_000);
    return toDatetimeLocalValue(d);
  });
  const [votingEnd, setVotingEnd] = useState(() => {
    const d = new Date(Date.now() + 14 * 24 * 3600_000);
    return toDatetimeLocalValue(d);
  });

  // 1v1 Battle contenders
  const [redName, setRedName] = useState('');
  const [redAuthor, setRedAuthor] = useState('');
  const [redPhoto, setRedPhoto] = useState('');

  const [greenName, setGreenName] = useState('');
  const [greenAuthor, setGreenAuthor] = useState('');
  const [greenPhoto, setGreenPhoto] = useState('');

  // Multi-entry format settings
  const [groupSize, setGroupSize] = useState(4);
  const [swissEnabled, setSwissEnabled] = useState(true);
  const [swissRoundsTotal, setSwissRoundsTotal] = useState(3);
  const [maxParticipants, setMaxParticipants] = useState<number | ''>(32);
  const [initialStatus, setInitialStatus] = useState<ContestStatus>('registration');

  // Cropper modal state
  const [cropTarget, setCropTarget] = useState<'cover' | 'red' | 'green' | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const redInputRef = useRef<HTMLInputElement | null>(null);
  const greenInputRef = useRef<HTMLInputElement | null>(null);

  // Developer/Admin Hidden Analytics Classification
  const [purpose, setPurpose] = useState<ContestPurpose>('community_battle');
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [analyticsDomain, setAnalyticsDomain] = useState<AnalyticsDomain>('food_beverage');
  const [signalDimension, setSignalDimension] = useState('');
  const [hiddenDevTagsInput, setHiddenDevTagsInput] = useState('');
  const [sideATrait, setSideATrait] = useState('');
  const [sideBTrait, setSideBTrait] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [formNotice, setFormNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    async function loadCats() {
      const { data } = await getCategories();
      if (data && data.length > 0) {
        setCategories(data);
        setCategoryId(data[0].id);
      }
    }
    loadCats();
  }, []);

  const openCropper = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'cover' | 'red' | 'green'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCropTarget(target);
    setCropFile(file);
  };

  const cropDefaultAspect: CropAspectKey = cropTarget === 'cover' ? '16:9' : '4:5';

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isAuthenticated) {
      setFormNotice({ type: 'error', message: 'Sign in to create a contest.' });
      return;
    }

    if (!title.trim()) {
      setFormNotice({ type: 'error', message: 'Please enter a title.' });
      return;
    }

    if (selectedFormat === 'battle') {
      if (!redName.trim() || !redPhoto.trim()) {
        setFormNotice({ type: 'error', message: 'Add a title and photo for Side A.' });
        return;
      }
      if (!greenName.trim() || !greenPhoto.trim()) {
        setFormNotice({ type: 'error', message: 'Add a title and photo for Side B.' });
        return;
      }
    }

    setIsLoading(true);
    setFormNotice(null);

    try {
      const isBattle = selectedFormat === 'battle';
      const isEternal = selectedFormat === 'eternal';

      const finalStatus: ContestStatus = isBattle
        ? publishImmediately
          ? 'active'
          : 'draft'
        : isEternal
        ? 'active'
        : initialStatus;

      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);

      const analyticsMeta =
        canConfigureDevAnalytics &&
        (analyticsEnabled || purpose !== 'community_battle' || hiddenDevTagsInput.trim())
          ? {
              purpose,
              analytics_enabled: analyticsEnabled,
              analytics_domain: analyticsEnabled ? analyticsDomain : null,
              signal_dimension: analyticsEnabled ? signalDimension.trim() || null : null,
              hidden_dev_tags: hiddenDevTagsInput
                .split(',')
                .map((t) => t.trim().toLowerCase())
                .filter(Boolean),
              side_a_trait: isBattle ? sideATrait.trim() || null : null,
              side_b_trait: isBattle ? sideBTrait.trim() || null : null,
            }
          : undefined;

      const { data, error } = await createContest({
        title: title.trim(),
        description: description.trim() || undefined,
        rules: rules.trim() || undefined,
        prize: prize.trim() || undefined,
        tags: parsedTags,
        category_id: categoryId || undefined,
        type: selectedFormat,
        status: finalStatus,
        cover_url: coverUrl.trim() || (isBattle ? redPhoto.trim() : undefined),
        group_size: isBattle ? 2 : selectedFormat === 'standard' && swissEnabled ? 4 : groupSize,
        swiss_enabled: selectedFormat === 'standard' ? swissEnabled : false,
        swiss_rounds_total:
          selectedFormat === 'standard' && swissEnabled ? swissRoundsTotal : undefined,
        max_participants: isBattle
          ? 2
          : maxParticipants === ''
          ? null
          : Number(maxParticipants),
        registration_end:
          !isBattle && !isEternal && registrationEnd
            ? new Date(registrationEnd).toISOString()
            : undefined,
        voting_end:
          !isEternal && votingEnd ? new Date(votingEnd).toISOString() : undefined,
        analytics_meta: analyticsMeta,
      });

      if (error || !data) {
        setFormNotice({ type: 'error', message: error || 'Failed to create contest.' });
        setIsLoading(false);
        return;
      }

      if (isBattle) {
        await addBattleParticipants(data.id, [
          {
            name: redName.trim(),
            author: redAuthor.trim() || undefined,
            photoUrl: redPhoto.trim(),
            description: 'Side A Contender',
          },
          {
            name: greenName.trim(),
            author: greenAuthor.trim() || undefined,
            photoUrl: greenPhoto.trim(),
            description: 'Side B Contender',
          },
        ]);
      }

      if (analyticsMeta) {
        saveContestAnalyticsMeta(data.id, analyticsMeta);
      }

      setFormNotice({
        type: 'success',
        message: isBattle ? 'Battle published.' : 'Contest created.',
      });

      setTimeout(() => {
        router.push(`/contest/${data.id}`);
      }, 650);
    } catch (err: unknown) {
      setFormNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create.',
      });
      setIsLoading(false);
    }
  };

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Create" backHref="/" />
        <div className="flex-1 flex items-center justify-center py-20">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Create" backHref="/" />
        <PageShell size="narrow" className="flex-1 flex flex-col items-center justify-center py-20 text-center">
          <div className="w-full rounded-2xl bg-surface border border-line p-8 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-surface-2 border border-line text-accent flex items-center justify-center mx-auto">
              <Lock size={22} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">Sign in required</h2>
            <p className="text-sm text-muted leading-relaxed">
              Sign in to publish a battle or contest.
            </p>
            <button
              type="button"
              onClick={() => router.push('/auth?next=/create')}
              className="w-full h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </PageShell>
      </div>
    );
  }

  const activeCategoryName =
    categories.find((c) => c.id === categoryId)?.name || 'Photography';

  const optionalSummaryParts: string[] = [];
  if (selectedFormat !== 'eternal') optionalSummaryParts.push('deadlines');
  if (prize.trim()) optionalSummaryParts.push('prize');
  if (tagsInput.trim()) optionalSummaryParts.push('tags');
  if (selectedFormat !== 'battle') optionalSummaryParts.push('capacity & rules');
  if (canConfigureDevAnalytics) optionalSummaryParts.push('analytics');
  const optionalSummary =
    optionalSummaryParts.length > 0
      ? optionalSummaryParts.join(', ')
      : 'deadlines, prize, tags';

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader title="Create" backHref="/" />

      <ImageCropUploadModal
        isOpen={Boolean(cropFile && cropTarget)}
        file={cropFile}
        title={
          cropTarget === 'cover'
            ? 'Crop cover photo'
            : cropTarget === 'red'
            ? 'Crop Side A photo'
            : 'Crop Side B photo'
        }
        defaultAspect={cropDefaultAspect}
        uploadKind={cropTarget === 'cover' ? 'cover' : 'submission'}
        contestId="new"
        onClose={() => {
          setCropFile(null);
          setCropTarget(null);
        }}
        onUploaded={(res) => {
          if (cropTarget === 'cover') setCoverUrl(res.url);
          if (cropTarget === 'red') setRedPhoto(res.url);
          if (cropTarget === 'green') setGreenPhoto(res.url);
        }}
      />

      <PageShell size="wide" className="max-w-[1200px] space-y-6">
        <header>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            New contest
          </h1>
        </header>

        {/* Format Selector */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {FORMAT_OPTIONS.map((fmt) => {
            const Icon = fmt.icon;
            const active = selectedFormat === fmt.id;
            return (
              <button
                key={fmt.id}
                type="button"
                onClick={() => setSelectedFormat(fmt.id)}
                className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-accent bg-accent/12 text-ink'
                    : 'border-line bg-surface text-muted hover:text-ink hover:border-line-strong'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-ink">
                  <Icon size={15} className="text-accent shrink-0" />
                  <span className="truncate">{fmt.label}</span>
                </div>
                <span className="text-xs text-muted block mt-1">{fmt.sub}</span>
              </button>
            );
          })}
        </div>

        {formNotice && (
          <div
            className={`p-3.5 rounded-xl text-sm font-medium border flex items-center gap-2.5 ${
              formNotice.type === 'error'
                ? 'bg-danger/10 border-danger/35 text-danger'
                : 'bg-accent/15 border-accent/40 text-accent-soft'
            }`}
          >
            <AlertCircle size={16} className="shrink-0" />
            <span>{formNotice.message}</span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Form */}
          <form onSubmit={onSubmit} className="xl:col-span-8 space-y-5">
            {/* Primary Details Card */}
            <section className="p-5 sm:p-6 rounded-2xl bg-surface border border-line space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="c-title" className={LABEL_CLASS}>
                    Title *
                  </label>
                  <input
                    id="c-title"
                    type="text"
                    required
                    maxLength={160}
                    placeholder={
                      selectedFormat === 'battle'
                        ? 'e.g. Dusk Alleyway vs Midnight Neon'
                        : 'e.g. Minimalist Architecture 2026'
                    }
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="c-category" className={LABEL_CLASS}>
                    Category
                  </label>
                  <select
                    id="c-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className={`${INPUT_CLASS} cursor-pointer`}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="c-desc" className={LABEL_CLASS}>
                  Description
                </label>
                <textarea
                  id="c-desc"
                  rows={2}
                  placeholder="Theme, mood, or what voters should look for..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={`${INPUT_CLASS} resize-none`}
                />
              </div>

              {selectedFormat !== 'battle' && (
                <div>
                  <label className={LABEL_CLASS}>Cover image</label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="h-11 px-4 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                    >
                      <Upload size={14} className="text-accent" />
                      <span>Upload &amp; crop</span>
                    </button>
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => openCropper(e, 'cover')}
                    />
                    <input
                      type="url"
                      placeholder="Or paste image URL"
                      value={coverUrl}
                      onChange={(e) => setCoverUrl(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              )}

              {/* Battle Contenders inline inside the main card */}
              {selectedFormat === 'battle' && (
                <div className="pt-4 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Side A */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-side-a font-display">
                        Side A
                      </span>
                      <span className="text-xs text-faint">Left / Top</span>
                    </div>

                    <div>
                      <label htmlFor="red-name" className={LABEL_CLASS}>
                        Work title *
                      </label>
                      <input
                        id="red-name"
                        type="text"
                        required
                        placeholder="e.g. Shinjuku Rain"
                        value={redName}
                        onChange={(e) => setRedName(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="red-author" className={LABEL_CLASS}>
                        Author
                      </label>
                      <input
                        id="red-author"
                        type="text"
                        placeholder="@creator"
                        value={redAuthor}
                        onChange={(e) => setRedAuthor(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className={LABEL_CLASS}>Photo *</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => redInputRef.current?.click()}
                          className="h-11 px-3.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <Upload size={14} className="text-side-a" />
                          <span>Upload</span>
                        </button>
                        <input
                          ref={redInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => openCropper(e, 'red')}
                        />
                        <div className="flex-1 flex items-center rounded-xl bg-bg border border-line px-3 focus-within:border-accent">
                          <LinkIcon size={13} className="text-muted shrink-0 mr-1.5" />
                          <input
                            type="text"
                            required
                            placeholder="Or paste URL"
                            value={redPhoto}
                            onChange={(e) => setRedPhoto(e.target.value)}
                            className="w-full bg-transparent py-2.5 text-xs text-ink placeholder:text-faint focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px]">
                        <span className="text-faint">Sample:</span>
                        {SIDE_A_SAMPLES.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setRedPhoto(p.url)}
                            className="text-accent hover:text-accent-soft underline underline-offset-2 cursor-pointer"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Side B */}
                  <div className="space-y-3 md:border-l md:border-line md:pl-5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-side-b font-display">
                        Side B
                      </span>
                      <span className="text-xs text-faint">Right / Bottom</span>
                    </div>

                    <div>
                      <label htmlFor="green-name" className={LABEL_CLASS}>
                        Work title *
                      </label>
                      <input
                        id="green-name"
                        type="text"
                        required
                        placeholder="e.g. Neon Crossing"
                        value={greenName}
                        onChange={(e) => setGreenName(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="green-author" className={LABEL_CLASS}>
                        Author
                      </label>
                      <input
                        id="green-author"
                        type="text"
                        placeholder="@creator"
                        value={greenAuthor}
                        onChange={(e) => setGreenAuthor(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className={LABEL_CLASS}>Photo *</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => greenInputRef.current?.click()}
                          className="h-11 px-3.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <Upload size={14} className="text-side-b" />
                          <span>Upload</span>
                        </button>
                        <input
                          ref={greenInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => openCropper(e, 'green')}
                        />
                        <div className="flex-1 flex items-center rounded-xl bg-bg border border-line px-3 focus-within:border-accent">
                          <LinkIcon size={13} className="text-muted shrink-0 mr-1.5" />
                          <input
                            type="text"
                            required
                            placeholder="Or paste URL"
                            value={greenPhoto}
                            onChange={(e) => setGreenPhoto(e.target.value)}
                            className="w-full bg-transparent py-2.5 text-xs text-ink placeholder:text-faint focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px]">
                        <span className="text-faint">Sample:</span>
                        {SIDE_B_SAMPLES.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setGreenPhoto(p.url)}
                            className="text-accent hover:text-accent-soft underline underline-offset-2 cursor-pointer"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Collapsible More Options Disclosure */}
              <div className="pt-4 border-t border-line">
                <button
                  type="button"
                  onClick={() => setMoreOptionsOpen((v) => !v)}
                  aria-expanded={moreOptionsOpen}
                  className="w-full flex items-center justify-between gap-3 py-1 text-left group cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-sm font-semibold text-ink group-hover:text-accent transition-colors">
                      More options
                    </span>
                    <span className="block text-xs text-faint truncate mt-0.5 capitalize">
                      {optionalSummary}
                    </span>
                  </div>
                  <ChevronDown
                    size={16}
                    className={`text-muted shrink-0 transition-transform duration-200 ${
                      moreOptionsOpen ? 'rotate-180 text-accent' : ''
                    }`}
                  />
                </button>

                {moreOptionsOpen && (
                  <div className="mt-5 space-y-5 pt-4 border-t border-line/70">
                    {/* Prize & Tags */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="c-prize" className={LABEL_CLASS}>
                          Prize or recognition
                        </label>
                        <input
                          id="c-prize"
                          type="text"
                          maxLength={160}
                          placeholder="e.g. Featured Spotlight"
                          value={prize}
                          onChange={(e) => setPrize(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label htmlFor="c-tags" className={LABEL_CLASS}>
                          Tags (comma-separated)
                        </label>
                        <input
                          id="c-tags"
                          type="text"
                          placeholder="photography, portrait, street"
                          value={tagsInput}
                          onChange={(e) => setTagsInput(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    {/* Non-battle Rules, Launch Mode & Capacity */}
                    {selectedFormat !== 'battle' && (
                      <div className="space-y-4 pt-4 border-t border-line/70">
                        <div>
                          <label htmlFor="c-rules" className={LABEL_CLASS}>
                            Rules
                          </label>
                          <textarea
                            id="c-rules"
                            rows={2}
                            placeholder="Original photography only, up to 4 photos per entrant..."
                            value={rules}
                            onChange={(e) => setRules(e.target.value)}
                            className={`${INPUT_CLASS} resize-none`}
                          />
                        </div>

                        {selectedFormat !== 'eternal' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {[
                              {
                                id: 'registration' as ContestStatus,
                                label: 'Open registration',
                                desc: 'Collect entries before voting',
                              },
                              {
                                id: 'active' as ContestStatus,
                                label: 'Direct voting',
                                desc: 'Start voting right away',
                              },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setInitialStatus(opt.id)}
                                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                                  initialStatus === opt.id
                                    ? 'border-accent bg-accent/12 text-ink'
                                    : 'border-line bg-bg text-muted hover:border-line-strong'
                                }`}
                              >
                                <span className="block text-sm font-semibold text-ink">
                                  {opt.label}
                                </span>
                                <span className="block text-xs text-muted mt-0.5">
                                  {opt.desc}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="c-max" className={LABEL_CLASS}>
                              Max participants (blank = unlimited)
                            </label>
                            <input
                              id="c-max"
                              type="number"
                              min={2}
                              max={500}
                              placeholder="e.g. 32"
                              value={maxParticipants}
                              onChange={(e) =>
                                setMaxParticipants(
                                  e.target.value === '' ? '' : Number(e.target.value)
                                )
                              }
                              className={INPUT_CLASS}
                            />
                          </div>

                          {selectedFormat === 'standard' && (
                            <div>
                              <label htmlFor="c-group-size" className={LABEL_CLASS}>
                                Cards per voting group
                              </label>
                              <select
                                id="c-group-size"
                                value={swissEnabled ? 4 : groupSize}
                                disabled={swissEnabled}
                                onChange={(e) => setGroupSize(Number(e.target.value))}
                                className={`${INPUT_CLASS} disabled:opacity-60`}
                              >
                                <option value={2}>2 (Head-to-head)</option>
                                <option value={4}>4 (Standard group)</option>
                              </select>
                            </div>
                          )}
                        </div>

                        {selectedFormat === 'standard' && (
                          <div className="space-y-3 pt-2">
                            <label className="flex items-start justify-between gap-3 cursor-pointer">
                              <div>
                                <span className="block text-sm font-medium text-ink">
                                  Swiss system pairing
                                </span>
                                <span className="block text-xs text-muted mt-0.5">
                                  Equal-score matchups across rounds in groups of 4.
                                </span>
                              </div>
                              <input
                                type="checkbox"
                                checked={swissEnabled}
                                onChange={(e) => {
                                  setSwissEnabled(e.target.checked);
                                  if (e.target.checked) setGroupSize(4);
                                }}
                                className="mt-1 h-4 w-4 accent-[#c4a574] cursor-pointer"
                              />
                            </label>

                            {swissEnabled && (
                              <div className="max-w-xs">
                                <label htmlFor="c-swiss-rounds" className={LABEL_CLASS}>
                                  Rounds
                                </label>
                                <select
                                  id="c-swiss-rounds"
                                  value={swissRoundsTotal}
                                  onChange={(e) => setSwissRoundsTotal(Number(e.target.value))}
                                  className={INPUT_CLASS}
                                >
                                  <option value={2}>2 rounds</option>
                                  <option value={3}>3 rounds</option>
                                  <option value={4}>4 rounds</option>
                                  <option value={5}>5 rounds</option>
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Deadlines */}
                    {selectedFormat !== 'eternal' && (
                      <div className="space-y-3 pt-4 border-t border-line/70">
                        <div className="text-xs font-medium text-ink">Schedule</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {selectedFormat !== 'battle' && (
                            <div>
                              <label htmlFor="c-reg-end" className={LABEL_CLASS}>
                                Registration closes
                              </label>
                              <input
                                id="c-reg-end"
                                type="datetime-local"
                                value={registrationEnd}
                                onChange={(e) => setRegistrationEnd(e.target.value)}
                                className={INPUT_CLASS}
                              />
                            </div>
                          )}

                          <div>
                            <label htmlFor="c-vote-end" className={LABEL_CLASS}>
                              Voting closes
                            </label>
                            <input
                              id="c-vote-end"
                              type="datetime-local"
                              value={votingEnd}
                              onChange={(e) => setVotingEnd(e.target.value)}
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Hidden Dev Analytics */}
                    {canConfigureDevAnalytics && (
                      <div className="space-y-4 pt-4 border-t border-line/70">
                        <div>
                          <div className="text-xs font-medium text-ink">
                            Research &amp; analytics
                          </div>
                          <p className="text-xs text-muted mt-0.5">
                            Hidden from voters. Collects anonymized signals only from opted-in voters.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className={LABEL_CLASS}>Purpose</label>
                            <select
                              value={purpose}
                              onChange={(e) => {
                                const next = e.target.value as ContestPurpose;
                                setPurpose(next);
                                if (next === 'research_preference') setAnalyticsEnabled(true);
                              }}
                              className={INPUT_CLASS}
                            >
                              {Object.entries(CONTEST_PURPOSE_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className={LABEL_CLASS}>Domain</label>
                            <select
                              value={analyticsDomain}
                              onChange={(e) => setAnalyticsDomain(e.target.value as AnalyticsDomain)}
                              className={INPUT_CLASS}
                            >
                              {Object.entries(ANALYTICS_DOMAIN_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <label className="flex items-center gap-2.5 cursor-pointer text-sm text-ink">
                          <input
                            type="checkbox"
                            checked={analyticsEnabled}
                            onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                            className="h-4 w-4 accent-[#c4a574] rounded"
                          />
                          <span>Collect consented preference signals</span>
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className={LABEL_CLASS}>Signal dimension</label>
                            <input
                              type="text"
                              value={signalDimension}
                              onChange={(e) => setSignalDimension(e.target.value)}
                              placeholder="e.g. architecture_style"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Hidden tags</label>
                            <input
                              type="text"
                              value={hiddenDevTagsInput}
                              onChange={(e) => setHiddenDevTagsInput(e.target.value)}
                              placeholder="q4_research, visual_affinity"
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>

                        {selectedFormat === 'battle' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className={LABEL_CLASS}>Side A trait</label>
                              <input
                                type="text"
                                value={sideATrait}
                                onChange={(e) => setSideATrait(e.target.value)}
                                placeholder="e.g. monochrome"
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLASS}>Side B trait</label>
                              <input
                                type="text"
                                value={sideBTrait}
                                onChange={(e) => setSideBTrait(e.target.value)}
                                placeholder="e.g. warm_color"
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Publish Bar */}
              <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
                {selectedFormat === 'battle' ? (
                  <div className="inline-flex rounded-xl bg-bg border border-line p-1">
                    <button
                      type="button"
                      onClick={() => setPublishImmediately(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        publishImmediately
                          ? 'bg-surface-2 text-ink'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Live
                    </button>
                    <button
                      type="button"
                      onClick={() => setPublishImmediately(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        !publishImmediately
                          ? 'bg-surface-2 text-ink'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Draft
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-muted">
                    {selectedFormat === 'eternal'
                      ? 'Publishes live'
                      : initialStatus === 'registration'
                      ? 'Opens for registration'
                      : 'Publishes live'}
                  </span>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isLoading
                    ? 'Publishing...'
                    : selectedFormat === 'battle'
                    ? publishImmediately
                      ? 'Publish battle'
                      : 'Save draft'
                    : 'Publish contest'}
                </button>
              </div>
            </section>
          </form>

          <ContestPreviewCard
            selectedFormat={selectedFormat}
            activeCategoryName={activeCategoryName}
            title={title}
            description={description}
            coverUrl={coverUrl}
            redPhoto={redPhoto}
            redName={redName}
            greenPhoto={greenPhoto}
            greenName={greenName}
            maxParticipants={maxParticipants}
            prize={prize}
          />
        </div>
      </PageShell>
    </div>
  );
}
