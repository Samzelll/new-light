"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LazyImage } from '@/components/common/LazyImage';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import {
  Swords,
  Trophy,
  Upload,
  Image as ImageIcon,
  AlertCircle,
  Link as LinkIcon,
  AtSign,
  Camera,
  CheckCircle2,
  Type,
  Lock,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { createContest, getCategories } from '@/services/contestService';
import { addBattleParticipants } from '@/services/participantService';
import { uploadContestCover, uploadSubmissionPhoto } from '@/services/storageService';
import {
  canViewHiddenAnalyticsTags,
} from '@/constants/permissions';
import {
  logAdminAction,
  saveContestAnalyticsMeta,
} from '@/services/analyticsService';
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

const LABEL_CLASS =
  'block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5';

const SIDE_A_SAMPLES = [
  { label: 'Night Court', url: '/img/contests/tennis_court.jpg' },
  { label: 'Design Study', url: '/img/contests/design_ideas.jpg' },
  { label: 'Tennis Balls', url: '/img/contests/tennis_balls.jpg' },
];

const SIDE_B_SAMPLES = [
  { label: 'Writer Desk', url: '/img/contests/writer_pen.jpg' },
  { label: 'Tennis Balls', url: '/img/contests/tennis_balls.jpg' },
  { label: 'Night Court', url: '/img/contests/tennis_court.jpg' },
];

export default function CreateContestPage() {
  const router = useRouter();
  const { user, profile, isAuthenticated, isInitialized } = useAuth();
  const canConfigureDevAnalytics = canViewHiddenAnalyticsTags(profile?.role);

  const [selectedFormat, setSelectedFormat] = useState<'battle' | 'standard'>('battle');

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categoryId, setCategoryId] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [publishImmediately, setPublishImmediately] = useState(true);

  const [redName, setRedName] = useState('');
  const [redAuthor, setRedAuthor] = useState('');
  const [redPhoto, setRedPhoto] = useState('/img/contests/tennis_court.jpg');

  const [greenName, setGreenName] = useState('');
  const [greenAuthor, setGreenAuthor] = useState('');
  const [greenPhoto, setGreenPhoto] = useState('/img/contests/design_ideas.jpg');

  // Swiss System config (Standard multi-round contests only, groups of 4)
  const [groupSize, setGroupSize] = useState(4);
  const [swissEnabled, setSwissEnabled] = useState(true);
  const [swissRoundsTotal, setSwissRoundsTotal] = useState(3);
  const [maxParticipants, setMaxParticipants] = useState<number | ''>(48);
  const [standardStatus, setStandardStatus] = useState<ContestStatus>('registration');
  const [standardStep, setStandardStep] = useState<1 | 2>(1);

  // Developer/Admin Hidden Analytics Classification
  const [devAnalyticsOpen, setDevAnalyticsOpen] = useState(false);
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

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'cover' | 'red' | 'green'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res =
      target === 'cover'
        ? await uploadContestCover('new', file)
        : await uploadSubmissionPhoto('new', target, 0, file);
    if (res.path) {
      if (target === 'cover') setCoverUrl(res.path);
      if (target === 'red') setRedPhoto(res.path);
      if (target === 'green') setGreenPhoto(res.path);
    } else if (res.error) {
      setFormNotice({ type: 'error', message: res.error });
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isAuthenticated) {
      setFormNotice({ type: 'error', message: 'You must be signed in to create a contest or battle.' });
      return;
    }

    if (!title.trim()) {
      setFormNotice({ type: 'error', message: 'Please enter a title.' });
      return;
    }

    if (selectedFormat === 'battle') {
      if (!redName.trim() || !redPhoto.trim()) {
        setFormNotice({ type: 'error', message: 'Please provide Challenger 1 name and photo.' });
        return;
      }
      if (!greenName.trim() || !greenPhoto.trim()) {
        setFormNotice({ type: 'error', message: 'Please provide Challenger 2 name and photo.' });
        return;
      }
    }

    if (selectedFormat === 'standard' && standardStep === 1) {
      setStandardStep(2);
      return;
    }

    setIsLoading(true);
    setFormNotice(null);

    try {
      const finalType: ContestType = selectedFormat === 'battle' ? 'battle' : 'standard';
      const finalStatus: ContestStatus =
        selectedFormat === 'battle'
          ? publishImmediately
            ? 'active'
            : 'draft'
          : standardStatus;

      const { data, error } = await createContest({
        title: title.trim(),
        description: description.trim() || undefined,
        rules: rules.trim() || undefined,
        category_id: selectedFormat === 'battle' ? undefined : categoryId || undefined,
        type: finalType,
        status: finalStatus,
        cover_url: coverUrl.trim() || (selectedFormat === 'battle' ? redPhoto : undefined),
        group_size: selectedFormat === 'battle' ? 2 : swissEnabled ? 4 : groupSize,
        swiss_enabled: selectedFormat === 'standard' ? swissEnabled : false,
        swiss_rounds_total: selectedFormat === 'standard' && swissEnabled ? swissRoundsTotal : undefined,
        max_participants:
          selectedFormat === 'battle'
            ? 2
            : maxParticipants === ''
            ? undefined
            : Number(maxParticipants),
      });

      if (error) {
        setFormNotice({ type: 'error', message: error });
        setIsLoading(false);
        return;
      }

      if (data) {
        if (selectedFormat === 'battle') {
          const competitors = [
            {
              name: redName.trim(),
              author: redAuthor.trim() || undefined,
              photoUrl: redPhoto.trim(),
              description: 'Challenger 1',
            },
            {
              name: greenName.trim(),
              author: greenAuthor.trim() || undefined,
              photoUrl: greenPhoto.trim(),
              description: 'Challenger 2',
            },
          ];

          await addBattleParticipants(data.id, competitors);
        }

        if (canConfigureDevAnalytics && (analyticsEnabled || purpose !== 'community_battle' || hiddenDevTagsInput.trim())) {
          const parsedTags = hiddenDevTagsInput
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);
          saveContestAnalyticsMeta(data.id, {
            purpose,
            analytics_enabled: analyticsEnabled,
            analytics_domain: analyticsEnabled ? analyticsDomain : null,
            signal_dimension: analyticsEnabled ? signalDimension.trim() || null : null,
            hidden_dev_tags: parsedTags,
            side_a_trait: selectedFormat === 'battle' ? sideATrait.trim() || null : null,
            side_b_trait: selectedFormat === 'battle' ? sideBTrait.trim() || null : null,
          });
          if (user?.id && profile?.role) {
            logAdminAction({
              actor_id: user.id,
              actor_role: profile.role,
              action: 'create_contest_with_analytics',
              target_type: 'contest',
              target_id: data.id,
              details: {
                title: data.title,
                purpose,
                analyticsEnabled,
                signalDimension: signalDimension.trim() || null,
              },
            });
          }
        }

        setFormNotice({
          type: 'success',
          message:
            selectedFormat === 'battle'
              ? 'Battle created and published. Redirecting to live duel...'
              : 'Contest created successfully. Redirecting...',
        });

        setTimeout(() => {
          router.push(`/contest/${data.id}`);
        }, 900);
      }
    } catch (err: any) {
      setFormNotice({ type: 'error', message: err.message || 'Failed to create.' });
      setIsLoading(false);
    }
  };

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title="Create" backHref="/" />
        <PageShell size="wide">
          <div className="h-72 rounded-2xl bg-surface border border-line animate-pulse" />
        </PageShell>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Create Contest" backHref="/" />
        <PageShell size="narrow" className="flex-1 flex flex-col items-center justify-center py-20 text-center">
          <div className="w-full rounded-2xl bg-surface border border-line p-8 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-line text-accent flex items-center justify-center mx-auto">
              <Lock size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">Sign in Required</h2>
            <p className="text-sm text-muted leading-relaxed">
              Sign in with an active account to publish a 1v1 battle or launch a multi-stage contest.
            </p>
            <button
              type="button"
              onClick={() => router.push('/auth')}
              className="w-full py-3.5 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm shadow-md transition-all"
            >
              Sign In
            </button>
          </div>
        </PageShell>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader
        title={selectedFormat === 'battle' ? 'Create 1v1 Battle' : 'Create Contest'}
        backHref="/"
      />

      <PageShell size="wide" className="max-w-[1160px] space-y-6">
        {/* Heading + Format Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              Creator Studio
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1">
              {selectedFormat === 'battle' ? 'Create 1v1 Photo Battle' : 'Create Tournament Contest'}
            </h1>
            <p className="text-sm text-muted mt-1">
              {selectedFormat === 'battle'
                ? 'Pair two visuals head-to-head and publish straight into live community voting.'
                : 'Configure registration, group sizes, and multi-stage tournament rules.'}
            </p>
          </div>

          <div className="grid grid-cols-2 card-gap lg:w-[360px] shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedFormat('battle');
                setStandardStep(1);
              }}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                selectedFormat === 'battle'
                  ? 'border-accent bg-accent/12 text-ink'
                  : 'border-line bg-surface text-muted hover:text-ink hover:border-line-strong'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-sm text-ink">
                <Swords size={16} className="text-accent shrink-0" />
                <span>1v1 Battle</span>
              </div>
              <span className="text-[11px] text-muted block mt-0.5">2 photos · Instant</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFormat('standard')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                selectedFormat === 'standard'
                  ? 'border-accent bg-accent/12 text-ink'
                  : 'border-line bg-surface text-muted hover:text-ink hover:border-line-strong'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-sm text-ink">
                <Trophy size={16} className="text-accent shrink-0" />
                <span>Tournament</span>
              </div>
              <span className="text-[11px] text-muted block mt-0.5">Groups · Registration</span>
            </button>
          </div>
        </div>

        {/* Notification Banner */}
        {formNotice && (
          <div
            className={`p-4 rounded-xl text-sm font-medium border flex items-center gap-2.5 animate-fade-in ${
              formNotice.type === 'error'
                ? 'bg-danger/10 border-danger/35 text-danger'
                : 'bg-accent/15 border-accent/40 text-accent-soft'
            }`}
          >
            <AlertCircle size={18} className="shrink-0" />
            <span>{formNotice.message}</span>
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-6">
          {selectedFormat === 'battle' ? (
            <div className="space-y-6 animate-fade-in">
              {/* 1. General Battle Info */}
              <section className="p-5 sm:p-6 rounded-2xl bg-surface border border-line space-y-5">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <h2 className="font-display text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                    <Type size={16} className="text-accent" />
                    <span>1. Battle Information</span>
                  </h2>
                  <span className="text-xs text-muted">Direct head-to-head duel</span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="battle-title-input" className={LABEL_CLASS}>
                      Battle Title *
                    </label>
                    <input
                      id="battle-title-input"
                      type="text"
                      required
                      placeholder="e.g. Night Court vs Warm Geometry"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="battle-description-input" className={LABEL_CLASS}>
                      Description &amp; Context (Optional)
                    </label>
                    <input
                      id="battle-description-input"
                      type="text"
                      placeholder="Theme, mood, or camera setup notes..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </section>

              {/* 2. Two Competitors Side-by-Side on Desktop */}
              <section className="space-y-3">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                    2. The Two Contenders
                  </h2>
                  <span className="text-xs text-muted">Side A (Brass) vs Side B (Slate)</span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 card-gap">
                  {/* Side A: Challenger 1 */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-side-a/50 space-y-4">
                    <div className="flex items-center justify-between border-b border-line pb-3">
                      <span className="text-sm font-bold text-side-a font-display">
                        Challenger 1 · Side A
                      </span>
                      <span className="text-xs text-muted">Top / Left Card</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="red-name-input" className={LABEL_CLASS}>
                          <span className="inline-flex items-center gap-1">
                            <Camera size={12} className="text-side-a" />
                            Work Title *
                          </span>
                        </label>
                        <input
                          id="red-name-input"
                          type="text"
                          required
                          placeholder="e.g. Shinjuku Rain"
                          value={redName}
                          onChange={(e) => setRedName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label htmlFor="red-author-input" className={LABEL_CLASS}>
                          <span className="inline-flex items-center gap-1">
                            <AtSign size={12} className="text-side-a" />
                            Author (Optional)
                          </span>
                        </label>
                        <input
                          id="red-author-input"
                          type="text"
                          placeholder="@creator"
                          value={redAuthor}
                          onChange={(e) => setRedAuthor(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <label className={LABEL_CLASS}>
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon size={12} className="text-side-a" />
                          Work Photo *
                        </span>
                      </label>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <label className="px-3.5 py-2.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0">
                          <Upload size={14} className="text-side-a" />
                          <span>Upload file</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleFileUpload(e, 'red')}
                          />
                        </label>

                        <div className="flex-1 flex items-center rounded-xl bg-bg border border-line px-3 focus-within:border-accent">
                          <LinkIcon size={14} className="text-muted shrink-0 mr-2" />
                          <input
                            type="text"
                            required
                            placeholder="Photo URL or path"
                            value={redPhoto}
                            onChange={(e) => setRedPhoto(e.target.value)}
                            className="w-full bg-transparent py-2.5 text-xs text-ink placeholder:text-faint focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-faint">Samples:</span>
                        {SIDE_A_SAMPLES.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setRedPhoto(preset.url)}
                            className="px-2.5 py-1 rounded-lg text-[11px] bg-surface-2 hover:bg-line text-muted hover:text-ink font-medium border border-line transition-colors"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {redPhoto && (
                        <div className="relative w-full h-44 rounded-xl overflow-hidden bg-bg border border-side-a/40 mt-2">
                          <LazyImage src={redPhoto} alt="Challenger 1 preview" fill className="object-cover" />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/85 via-[#131110]/45 to-transparent pt-8 px-3.5 pb-2.5">
                            <p className="font-display text-sm font-bold text-ink truncate">
                              {redName || 'Challenger 1'}
                            </p>
                            {redAuthor && <p className="text-xs text-ink/75 truncate">{redAuthor}</p>}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Side B: Challenger 2 */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-side-b/50 space-y-4">
                    <div className="flex items-center justify-between border-b border-line pb-3">
                      <span className="text-sm font-bold text-side-b font-display">
                        Challenger 2 · Side B
                      </span>
                      <span className="text-xs text-muted">Bottom / Right Card</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="green-name-input" className={LABEL_CLASS}>
                          <span className="inline-flex items-center gap-1">
                            <Camera size={12} className="text-side-b" />
                            Work Title *
                          </span>
                        </label>
                        <input
                          id="green-name-input"
                          type="text"
                          required
                          placeholder="e.g. Neon Crossing"
                          value={greenName}
                          onChange={(e) => setGreenName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label htmlFor="green-author-input" className={LABEL_CLASS}>
                          <span className="inline-flex items-center gap-1">
                            <AtSign size={12} className="text-side-b" />
                            Author (Optional)
                          </span>
                        </label>
                        <input
                          id="green-author-input"
                          type="text"
                          placeholder="@creator"
                          value={greenAuthor}
                          onChange={(e) => setGreenAuthor(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <label className={LABEL_CLASS}>
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon size={12} className="text-side-b" />
                          Work Photo *
                        </span>
                      </label>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <label className="px-3.5 py-2.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0">
                          <Upload size={14} className="text-side-b" />
                          <span>Upload file</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleFileUpload(e, 'green')}
                          />
                        </label>

                        <div className="flex-1 flex items-center rounded-xl bg-bg border border-line px-3 focus-within:border-accent">
                          <LinkIcon size={14} className="text-muted shrink-0 mr-2" />
                          <input
                            type="text"
                            required
                            placeholder="Photo URL or path"
                            value={greenPhoto}
                            onChange={(e) => setGreenPhoto(e.target.value)}
                            className="w-full bg-transparent py-2.5 text-xs text-ink placeholder:text-faint focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-faint">Samples:</span>
                        {SIDE_B_SAMPLES.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setGreenPhoto(preset.url)}
                            className="px-2.5 py-1 rounded-lg text-[11px] bg-surface-2 hover:bg-line text-muted hover:text-ink font-medium border border-line transition-colors"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {greenPhoto && (
                        <div className="relative w-full h-44 rounded-xl overflow-hidden bg-bg border border-side-b/40 mt-2">
                          <LazyImage src={greenPhoto} alt="Challenger 2 preview" fill className="object-cover" />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/85 via-[#131110]/45 to-transparent pt-8 px-3.5 pb-2.5">
                            <p className="font-display text-sm font-bold text-ink truncate">
                              {greenName || 'Challenger 2'}
                            </p>
                            {greenAuthor && <p className="text-xs text-ink/75 truncate">{greenAuthor}</p>}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Developer/Admin Hidden Analytics Classification */}
              {canConfigureDevAnalytics && (
                <section className="p-5 sm:p-6 rounded-2xl bg-surface border border-accent/35 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-ink">
                        Developer Research &amp; Hidden Analytics Classification
                      </h3>
                      <p className="text-xs text-muted mt-0.5">
                        Strictly invisible to regular users &amp; business partners. Only records signals for opted-in voters.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDevAnalyticsOpen((prev) => !prev)}
                      className="px-3.5 py-2 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-accent-soft hover:text-ink shrink-0"
                    >
                      {devAnalyticsOpen ? 'Hide' : 'Configure'}
                    </button>
                  </div>

                  {devAnalyticsOpen && (
                    <div className="space-y-4 pt-3 border-t border-line">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLASS}>Contest Purpose</label>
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
                          <label className={LABEL_CLASS}>Analytics Domain</label>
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

                      <label className="flex items-center gap-3 cursor-pointer text-sm text-ink font-medium">
                        <input
                          type="checkbox"
                          checked={analyticsEnabled}
                          onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                          className="h-4 w-4 accent-[#c9a87c] rounded"
                        />
                        <span>Collect consented user preference signals from votes</span>
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLASS}>Signal Dimension</label>
                          <input
                            type="text"
                            value={signalDimension}
                            onChange={(e) => setSignalDimension(e.target.value)}
                            placeholder="e.g. fast_food_brand"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Hidden Dev Tags (comma-separated)</label>
                          <input
                            type="text"
                            value={hiddenDevTagsInput}
                            onChange={(e) => setHiddenDevTagsInput(e.target.value)}
                            placeholder="qsr, brand_affinity_q4"
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLASS}>Side A Trait Key</label>
                          <input
                            type="text"
                            value={sideATrait}
                            onChange={(e) => setSideATrait(e.target.value)}
                            placeholder="e.g. mcdonalds"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Side B Trait Key</label>
                          <input
                            type="text"
                            value={sideBTrait}
                            onChange={(e) => setSideBTrait(e.target.value)}
                            placeholder="e.g. kfc"
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* 3. Publishing Controls + Submit */}
              <section className="p-5 sm:p-6 rounded-2xl bg-surface border border-line flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-accent shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Publishing Mode</h3>
                    <p className="text-xs text-muted mt-0.5">
                      {publishImmediately
                        ? 'Publishes live immediately so voters can cast ballots right away.'
                        : 'Saves privately as a draft until you publish it from Studio.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPublishImmediately(true)}
                    className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors border ${
                      publishImmediately
                        ? 'bg-accent text-on-accent border-accent'
                        : 'bg-bg text-muted border-line hover:text-ink'
                    }`}
                  >
                    Live Voting Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublishImmediately(false)}
                    className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors border ${
                      !publishImmediately
                        ? 'bg-surface-2 text-ink border-accent/60'
                        : 'bg-bg text-muted border-line hover:text-ink'
                    }`}
                  >
                    Save as Draft
                  </button>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="px-6 py-2.5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-sm flex items-center gap-2 shadow-md transition-all active:scale-[0.99] cursor-pointer"
                  >
                    <Swords size={16} />
                    <span>{isLoading ? 'Creating...' : 'Publish Battle'}</span>
                  </button>
                </div>
              </section>
            </div>
          ) : (
            /* STANDARD TOURNAMENT CONTEST */
            <div className="max-w-3xl space-y-6 animate-fade-in">
              {standardStep === 1 ? (
                <section className="p-5 sm:p-7 rounded-2xl bg-surface border border-line space-y-5">
                  <div className="flex items-center justify-between border-b border-line pb-3">
                    <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                      1. Tournament Information
                    </h2>
                    <span className="text-xs text-muted">Step 1 of 2</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="t-title" className={LABEL_CLASS}>
                        Tournament Title *
                      </label>
                      <input
                        id="t-title"
                        type="text"
                        required
                        placeholder="e.g. Architecture Photography 2026"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="t-category" className={LABEL_CLASS}>
                        Category
                      </label>
                      <select
                        id="t-category"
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
                    <label htmlFor="t-desc" className={LABEL_CLASS}>
                      Description
                    </label>
                    <textarea
                      id="t-desc"
                      rows={3}
                      placeholder="Theme criteria, background story..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className={`${INPUT_CLASS} resize-none`}
                    />
                  </div>

                  <div>
                    <label htmlFor="t-rules" className={LABEL_CLASS}>
                      Rules &amp; Requirements
                    </label>
                    <textarea
                      id="t-rules"
                      rows={3}
                      placeholder="One submission per entrant, original photography only..."
                      value={rules}
                      onChange={(e) => setRules(e.target.value)}
                      className={`${INPUT_CLASS} resize-none`}
                    />
                  </div>

                  <div>
                    <label htmlFor="t-cover" className={LABEL_CLASS}>
                      Cover Photo URL (Optional)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <label className="px-4 py-3 rounded-xl bg-surface-2 hover:bg-line border border-line text-ink text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0">
                        <Upload size={14} className="text-accent" />
                        <span>Upload cover</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, 'cover')}
                        />
                      </label>
                      <input
                        id="t-cover"
                        type="url"
                        placeholder="https://..."
                        value={coverUrl}
                        onChange={(e) => setCoverUrl(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!title.trim()) {
                          setFormNotice({ type: 'error', message: 'Please enter a title before continuing.' });
                          return;
                        }
                        setFormNotice(null);
                        setStandardStep(2);
                      }}
                      className="px-6 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm inline-flex items-center gap-2 transition-all"
                    >
                      <span>Next: Tournament Settings</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </section>
              ) : (
                <section className="p-5 sm:p-7 rounded-2xl bg-surface border border-line space-y-5 animate-fade-in">
                  <div className="flex items-center justify-between border-b border-line pb-3">
                    <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                      2. Groups &amp; Capacity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setStandardStep(1)}
                      className="text-xs text-accent hover:text-accent-soft font-semibold inline-flex items-center gap-1"
                    >
                      <ArrowLeft size={13} />
                      <span>Back to Details</span>
                    </button>
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Initial Phase</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 card-gap">
                      {[
                        {
                          id: 'registration',
                          label: 'Registration Open',
                          desc: 'Accept participant applications immediately.',
                        },
                        {
                          id: 'active',
                          label: 'Direct Voting',
                          desc: 'Jump straight into live community voting.',
                        },
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setStandardStatus(st.id as ContestStatus)}
                          className={`p-4 rounded-xl border text-left transition-all ${
                            standardStatus === st.id
                              ? 'border-accent bg-accent/12 text-ink'
                              : 'border-line bg-bg text-muted hover:border-line-strong'
                          }`}
                        >
                          <span className="block font-semibold text-sm text-ink">{st.label}</span>
                          <span className="text-xs text-muted mt-0.5 block">{st.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Swiss Tournament Toggle (Groups of 4) */}
                  <div className="rounded-xl bg-bg border border-line p-4 space-y-3">
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div>
                        <span className="block text-sm font-semibold text-ink">
                          Swiss System Pairing (Groups of 4)
                        </span>
                        <span className="block text-xs text-muted mt-0.5 leading-relaxed">
                          Multi-round format where entrants earn 3 / 2 / 1 / 0 points per 4-card
                          group and face equal-score peers with minimal rematches.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={swissEnabled}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          setSwissEnabled(enabled);
                          if (enabled) setGroupSize(4);
                        }}
                        className="mt-1 h-5 w-5 shrink-0 accent-[#c9a87c] rounded cursor-pointer"
                      />
                    </label>

                    {swissEnabled && (
                      <div className="pt-2 border-t border-line">
                        <label htmlFor="t-swiss-rounds" className={LABEL_CLASS}>
                          Swiss Rounds Before Playoffs
                        </label>
                        <select
                          id="t-swiss-rounds"
                          value={swissRoundsTotal}
                          onChange={(e) => setSwissRoundsTotal(Number(e.target.value))}
                          className={INPUT_CLASS}
                        >
                          {[3, 4, 5, 6].map((r) => (
                            <option key={r} value={r}>
                              {r} Rounds (Groups of 4)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="t-group" className={LABEL_CLASS}>
                        Group Size (Entries per Group)
                      </label>
                      <input
                        id="t-group"
                        type="number"
                        min={2}
                        max={16}
                        disabled={swissEnabled}
                        value={swissEnabled ? 4 : groupSize}
                        onChange={(e) => setGroupSize(Number(e.target.value))}
                        className={`${INPUT_CLASS} disabled:opacity-60`}
                      />
                    </div>

                    <div>
                      <label htmlFor="t-max" className={LABEL_CLASS}>
                        Max Participants Capacity
                      </label>
                      <input
                        id="t-max"
                        type="number"
                        min={4}
                        max={120}
                        placeholder="e.g. 48"
                        value={maxParticipants === '' ? '' : maxParticipants}
                        onChange={(e) =>
                          setMaxParticipants(e.target.value === '' ? '' : Number(e.target.value))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-line">
                    <button
                      type="button"
                      onClick={() => setStandardStep(1)}
                      className="px-5 py-3 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink font-semibold text-sm border border-line inline-flex items-center gap-1.5"
                    >
                      <ArrowLeft size={15} />
                      <span>Back</span>
                    </button>
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="px-6 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-sm shadow-md transition-all"
                    >
                      {isLoading ? 'Creating Contest...' : 'Publish Tournament'}
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}
        </form>
      </PageShell>
    </div>
  );
}
