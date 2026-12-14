"use client";

import React, { useState, useEffect, useRef } from 'react';
import { LazyImage } from '@/components/common/LazyImage';
import { ImageCropUploadModal, type CropAspectKey } from '@/components/common/ImageCropUploadModal';
import {
  X,
  Save,
  Eye,
  EyeOff,
  Snowflake,
  Play,
  Plus,
  Trash2,
  Edit3,
  RefreshCw,
  AlertTriangle,
  Users,
  Image as ImageIcon,
  Upload,
  Copy,
  Sliders,
  ChevronDown,
} from 'lucide-react';
import type { Contest } from '@/services/contestService';
import {
  updateContest,
  deleteContest,
  duplicateContest,
  toggleFreezeContest,
  toggleHideContest,
  extendContestDeadline,
} from '@/services/contestService';
import {
  getParticipants,
  updateParticipantDetails,
  deleteParticipant,
  resetParticipantVotes,
  addBattleParticipant,
  type Participant,
} from '@/services/participantService';
import {
  getContestAnalyticsMeta,
  saveContestAnalyticsMeta,
} from '@/services/analyticsService';
import {
  ANALYTICS_DOMAIN_LABELS,
  CONTEST_PURPOSE_LABELS,
  type AnalyticsDomain,
  type ContestPurpose,
} from '@/types/analytics';
import type { ContestStatus, ContestType } from '@/constants/contestTypes';

export interface PostProductionModalProps {
  isOpen: boolean;
  onClose: () => void;
  contest: Contest | null;
  categories: Array<{ id: string; name: string }>;
  isSuperAdmin: boolean;
  isCreator: boolean;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

const INPUT_CLASS =
  'w-full rounded-xl bg-bg border border-line px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent transition-colors';

const LABEL_CLASS = 'block text-xs font-medium text-muted mb-1.5';

function isoToDatetimeLocal(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function PostProductionModal({
  isOpen,
  onClose,
  contest,
  categories,
  isSuperAdmin,
  onSaved,
  showToast,
}: PostProductionModalProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'entries' | 'settings'>('details');
  const [detailsMoreOpen, setDetailsMoreOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Details & Schedule Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [prize, setPrize] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [contestType, setContestType] = useState<ContestType>('battle');
  const [status, setStatus] = useState<ContestStatus>('active');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [maxParticipants, setMaxParticipants] = useState<string>('');
  const [registrationEnd, setRegistrationEnd] = useState('');
  const [votingEnd, setVotingEnd] = useState('');

  // Developer/Admin Analytics & Swiss Metadata
  const [purpose, setPurpose] = useState<ContestPurpose>('community_battle');
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [analyticsDomain, setAnalyticsDomain] = useState<AnalyticsDomain>('food_beverage');
  const [signalDimension, setSignalDimension] = useState('');
  const [hiddenDevTagsInput, setHiddenDevTagsInput] = useState('');
  const [sideATrait, setSideATrait] = useState('');
  const [sideBTrait, setSideBTrait] = useState('');
  const [swissEnabled, setSwissEnabled] = useState(false);
  const [swissRoundsTotal, setSwissRoundsTotal] = useState(3);

  // Participants State
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [editingParticipant, setEditingParticipant] = useState<Participant | null>(null);
  const [editPartName, setEditPartName] = useState('');
  const [editPartPhoto, setEditPartPhoto] = useState('');
  const [editPartDesc, setEditPartDesc] = useState('');

  // Add Competitor State
  const [isAddingCompetitor, setIsAddingCompetitor] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompPhoto, setNewCompPhoto] = useState('');
  const [newCompDesc, setNewCompDesc] = useState('');

  // Cropper state
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropTarget, setCropTarget] = useState<'cover' | 'newComp' | 'editPart' | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const newCompInputRef = useRef<HTMLInputElement | null>(null);
  const editPartInputRef = useRef<HTMLInputElement | null>(null);

  // Delete Contest Confirmation
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (contest) {
      setTitle(contest.title || '');
      setDescription(contest.description || '');
      setRules(contest.rules || '');
      setPrize(contest.prize || '');
      setTagsInput(Array.isArray(contest.tags) ? contest.tags.join(', ') : '');
      setCategoryId(contest.category_id || categories[0]?.id || '');
      setCoverUrl(contest.cover_url || '');
      setContestType((contest.type as ContestType) || 'battle');
      setStatus((contest.status as ContestStatus) || 'active');
      setVisibility(contest.visibility || 'public');
      setMaxParticipants(
        contest.max_participants != null ? String(contest.max_participants) : ''
      );
      setRegistrationEnd(isoToDatetimeLocal(contest.registration_end));
      setVotingEnd(isoToDatetimeLocal(contest.voting_end));
      setSwissEnabled(Boolean(contest.swiss_enabled));
      setSwissRoundsTotal(contest.swiss_rounds_total || 3);
      setShowDeleteConfirm(false);
      setDetailsMoreOpen(false);
      setAnalyticsOpen(false);
      setActiveTab('details');

      const meta = getContestAnalyticsMeta(contest.id, isSuperAdmin ? 'developer' : 'user');
      setPurpose(meta?.purpose || 'community_battle');
      setAnalyticsEnabled(Boolean(meta?.analytics_enabled));
      setAnalyticsDomain(meta?.analytics_domain || 'food_beverage');
      setSignalDimension(meta?.signal_dimension || '');
      setHiddenDevTagsInput((meta?.hidden_dev_tags || []).join(', '));
      setSideATrait(meta?.side_a_trait || '');
      setSideBTrait(meta?.side_b_trait || '');

      loadParticipants(contest.id);
    }
  }, [contest, categories, isSuperAdmin]);

  const loadParticipants = async (contestId: string) => {
    setLoadingParticipants(true);
    const { data } = await getParticipants(contestId, 'all');
    if (data) setParticipants(data);
    setLoadingParticipants(false);
  };

  if (!isOpen || !contest) return null;

  const isFrozen = status === 'paused';
  const isHidden = visibility === 'private';

  const openCropper = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'cover' | 'newComp' | 'editPart'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCropTarget(target);
    setCropFile(file);
  };

  const cropAspect: CropAspectKey = cropTarget === 'cover' ? '16:9' : '4:5';

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);

      const updates: Partial<Contest> = {
        title: title.trim(),
        description: description.trim() || null,
        rules: rules.trim() || null,
        prize: prize.trim() || null,
        tags: parsedTags,
        category_id: categoryId || null,
        cover_url: coverUrl.trim() || null,
        max_participants: maxParticipants.trim() ? Number(maxParticipants) : null,
        registration_end: registrationEnd ? new Date(registrationEnd).toISOString() : null,
        voting_end: votingEnd ? new Date(votingEnd).toISOString() : null,
      };

      if (isSuperAdmin) {
        updates.type = contestType;
      }

      const { error } = await updateContest(contest.id, updates);
      if (error) {
        showToast(error);
      } else {
        showToast('Contest saved.');
        onSaved();
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error saving contest');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateContest = async () => {
    setSaving(true);
    const { data, error } = await duplicateContest(contest.id);
    if (error || !data) {
      showToast(error || 'Could not duplicate contest.');
    } else {
      showToast(`Duplicated "${data.title}" as draft.`);
      onSaved();
    }
    setSaving(false);
  };

  const handleSaveAnalyticsAndSwiss = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSaving(true);
    try {
      const parsedTags = hiddenDevTagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      saveContestAnalyticsMeta(contest.id, {
        purpose,
        analytics_enabled: analyticsEnabled,
        analytics_domain: analyticsEnabled ? analyticsDomain : null,
        signal_dimension: analyticsEnabled ? signalDimension.trim() || null : null,
        hidden_dev_tags: parsedTags,
        side_a_trait: sideATrait.trim() || null,
        side_b_trait: sideBTrait.trim() || null,
      });

      if (contest.type === 'standard') {
        await updateContest(contest.id, {
          swiss_enabled: swissEnabled,
          swiss_rounds_total: swissRoundsTotal,
        });
      }

      showToast('Analytics & Swiss settings saved.');
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFreeze = async () => {
    if (!isSuperAdmin) {
      showToast('Requires Admin privileges.');
      return;
    }
    setSaving(true);
    const { error, newStatus } = await toggleFreezeContest(contest.id, isFrozen);
    if (!error) {
      setStatus(newStatus);
      showToast(newStatus === 'paused' ? 'Voting paused.' : 'Voting resumed.');
      onSaved();
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleToggleHide = async () => {
    if (!isSuperAdmin) {
      showToast('Requires Admin privileges.');
      return;
    }
    setSaving(true);
    const { error, newVisibility } = await toggleHideContest(contest.id, isHidden);
    if (!error) {
      setVisibility(newVisibility);
      showToast(newVisibility === 'private' ? 'Hidden from public feed.' : 'Now public.');
      onSaved();
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleExtendDeadline = async (days: number) => {
    setSaving(true);
    const { error, newEnd } = await extendContestDeadline(contest.id, days);
    if (!error) {
      setVotingEnd(isoToDatetimeLocal(newEnd));
      showToast(`Deadline extended by +${days}d.`);
      onSaved();
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleForceStatus = async (newStatus: ContestStatus) => {
    if (!isSuperAdmin) return;
    setSaving(true);
    const { error } = await updateContest(contest.id, { status: newStatus });
    if (!error) {
      setStatus(newStatus);
      showToast(`Status changed to ${newStatus}.`);
      onSaved();
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleDeleteContest = async () => {
    if (!isSuperAdmin) return;
    setSaving(true);
    const { error } = await deleteContest(contest.id);
    if (!error) {
      showToast('Contest deleted.');
      onSaved();
      onClose();
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleSaveParticipantEdit = async () => {
    if (!editingParticipant) return;
    setSaving(true);
    const { error } = await updateParticipantDetails(editingParticipant.id, {
      name: editPartName,
      photoUrl: editPartPhoto,
      description: editPartDesc,
    });
    if (!error) {
      showToast('Entry updated.');
      setEditingParticipant(null);
      loadParticipants(contest.id);
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleDisqualifyParticipant = async (pId: string) => {
    setSaving(true);
    const { error } = await updateParticipantDetails(pId, {
      status: 'eliminated',
      adminNote: 'Disqualified during review.',
    });
    if (!error) {
      showToast('Entry disqualified.');
      loadParticipants(contest.id);
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleResetVotes = async (pId: string) => {
    if (!isSuperAdmin) return;
    setSaving(true);
    const { error } = await resetParticipantVotes(pId);
    if (!error) {
      showToast('Votes reset.');
      loadParticipants(contest.id);
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleDeleteParticipant = async (pId: string) => {
    setSaving(true);
    const { error } = await deleteParticipant(pId);
    if (!error) {
      showToast('Entry removed.');
      loadParticipants(contest.id);
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompName.trim() || !newCompPhoto.trim()) {
      showToast('Provide both title and photo.');
      return;
    }
    setSaving(true);
    const { error } = await addBattleParticipant({
      contestId: contest.id,
      name: newCompName.trim(),
      photoUrl: newCompPhoto.trim(),
      description: newCompDesc.trim(),
    });
    if (!error) {
      showToast('Entry added.');
      setIsAddingCompetitor(false);
      setNewCompName('');
      setNewCompPhoto('');
      setNewCompDesc('');
      loadParticipants(contest.id);
    } else {
      showToast(error);
    }
    setSaving(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-scrim/85 backdrop-blur-sm animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <ImageCropUploadModal
        isOpen={Boolean(cropFile && cropTarget)}
        file={cropFile}
        title={cropTarget === 'cover' ? 'Crop cover photo' : 'Crop entry photo'}
        defaultAspect={cropAspect}
        uploadKind={cropTarget === 'cover' ? 'cover' : 'submission'}
        contestId={contest.id}
        onClose={() => {
          setCropFile(null);
          setCropTarget(null);
        }}
        onUploaded={(res) => {
          if (cropTarget === 'cover') setCoverUrl(res.url);
          if (cropTarget === 'newComp') setNewCompPhoto(res.url);
          if (cropTarget === 'editPart') setEditPartPhoto(res.url);
        }}
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl max-h-[92vh] bg-surface border border-line rounded-2xl shadow-2xl flex flex-col overflow-hidden text-ink font-sans my-auto"
      >
        {/* Top Header */}
        <header className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-line shrink-0">
          <div className="min-w-0 pr-3">
            <p className="text-xs text-muted">
              Edit contest · <span className="capitalize text-accent">{contest.type}</span> ·{' '}
              <span className="capitalize">{status}</span>
              {isHidden ? ' · Private' : ''}
            </p>
            <h2 className="font-display text-base sm:text-lg font-bold text-ink truncate mt-0.5">
              {contest.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={handleDuplicateContest}
              title="Duplicate as private draft"
              className="h-9 px-3 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-muted hover:text-ink inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Copy size={13} className="text-accent" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-surface-2 hover:bg-line border border-line text-muted hover:text-ink flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              aria-label="Close editor"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* 3 Clean Tabs */}
        <div className="flex border-b border-line px-5 sm:px-6 bg-bg/40 overflow-x-auto no-scrollbar shrink-0 gap-2">
          {[
            { id: 'details' as const, label: 'Details', icon: Edit3 },
            { id: 'entries' as const, label: `Entries (${participants.length})`, icon: Users },
            { id: 'settings' as const, label: 'Settings', icon: Sliders },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-3 px-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activeTab === tab.id
                    ? 'border-accent text-ink'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {/* TAB 1: DETAILS */}
          {activeTab === 'details' && (
            <form onSubmit={handleSaveDetails} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={LABEL_CLASS}>Title *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLASS}>Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cover Upload + Crop */}
              <div>
                <label className={LABEL_CLASS}>Cover image</label>
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="h-10 px-3.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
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
                    type="text"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="https://... or /api/media/..."
                    className={INPUT_CLASS}
                  />
                  {coverUrl && (
                    <div className="relative w-14 h-10 rounded-lg overflow-hidden border border-line shrink-0 bg-bg">
                      <LazyImage src={coverUrl} alt="Cover preview" fill className="object-cover" />
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={`${INPUT_CLASS} resize-none`}
                  placeholder="Theme, criteria, and story..."
                />
              </div>

              <div>
                <label className={LABEL_CLASS}>Rules</label>
                <textarea
                  rows={2}
                  value={rules}
                  onChange={(e) => setRules(e.target.value)}
                  className={`${INPUT_CLASS} resize-none`}
                  placeholder="Eligibility and submission guidelines..."
                />
              </div>

              {/* Collapsible More Options (Schedule, Format, Prize, Tags, Limit) */}
              <div className="pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setDetailsMoreOpen((v) => !v)}
                  aria-expanded={detailsMoreOpen}
                  className="w-full flex items-center justify-between gap-2 py-1 text-left group cursor-pointer"
                >
                  <div>
                    <span className="text-sm font-semibold text-ink group-hover:text-accent transition-colors">
                      More options
                    </span>
                    <span className="block text-xs text-faint mt-0.5">
                      Deadlines, format, prize, tags, capacity
                    </span>
                  </div>
                  <ChevronDown
                    size={16}
                    className={`text-muted shrink-0 transition-transform duration-200 ${
                      detailsMoreOpen ? 'rotate-180 text-accent' : ''
                    }`}
                  />
                </button>

                {detailsMoreOpen && (
                  <div className="mt-4 space-y-4 pt-4 border-t border-line/70">
                    {/* Deadlines + Quick Extend */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-xs font-medium text-ink">Deadlines</span>
                        <div className="flex items-center gap-1.5">
                          {[1, 3, 7].map((d) => (
                            <button
                              key={d}
                              type="button"
                              disabled={saving}
                              onClick={() => handleExtendDeadline(d)}
                              className="px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-line border border-line text-xs font-medium text-ink transition-colors whitespace-nowrap cursor-pointer"
                            >
                              +{d}d
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLASS}>Registration closes</label>
                          <input
                            type="datetime-local"
                            value={registrationEnd}
                            onChange={(e) => setRegistrationEnd(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Voting closes</label>
                          <input
                            type="datetime-local"
                            value={votingEnd}
                            onChange={(e) => setVotingEnd(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Format, Prize, Tags, Capacity */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-line/70">
                      <div>
                        <label className={LABEL_CLASS}>
                          Format {isSuperAdmin ? '' : '(Admin only)'}
                        </label>
                        <select
                          disabled={!isSuperAdmin}
                          value={contestType}
                          onChange={(e) => setContestType(e.target.value as ContestType)}
                          className={`${INPUT_CLASS} disabled:opacity-60`}
                        >
                          <option value="battle">1v1 Battle</option>
                          <option value="standard">Tournament</option>
                          <option value="race">Live Race</option>
                          <option value="eternal">Hall of Fame</option>
                        </select>
                      </div>

                      <div>
                        <label className={LABEL_CLASS}>Max participants (blank = unlimited)</label>
                        <input
                          type="number"
                          min={2}
                          max={500}
                          value={maxParticipants}
                          onChange={(e) => setMaxParticipants(e.target.value)}
                          placeholder="e.g. 32"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLASS}>Prize or recognition</label>
                        <input
                          type="text"
                          value={prize}
                          onChange={(e) => setPrize(e.target.value)}
                          placeholder="e.g. Featured Spotlight"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLASS}>Tags (comma-separated)</label>
                        <input
                          type="text"
                          value={tagsInput}
                          onChange={(e) => setTagsInput(e.target.value)}
                          placeholder="photography, portrait, street"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Save size={15} />
                  <span>{saving ? 'Saving...' : 'Save changes'}</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: ENTRIES */}
          {activeTab === 'entries' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-base font-bold text-ink">
                  Entries ({participants.length})
                </h3>

                <button
                  type="button"
                  onClick={() => setIsAddingCompetitor((v) => !v)}
                  className="h-9 px-3.5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Add entry</span>
                </button>
              </div>

              {isAddingCompetitor && (
                <form
                  onSubmit={handleAddCompetitor}
                  className="p-4 rounded-xl bg-bg border border-accent/40 space-y-3"
                >
                  <h4 className="text-xs font-semibold text-accent">New entry</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Work title *</label>
                      <input
                        type="text"
                        required
                        value={newCompName}
                        onChange={(e) => setNewCompName(e.target.value)}
                        placeholder="e.g. Tokyo Rain"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Photo *</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => newCompInputRef.current?.click()}
                          className="px-3 py-2.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-ink inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <Upload size={13} className="text-accent" />
                          <span>Crop</span>
                        </button>
                        <input
                          ref={newCompInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => openCropper(e, 'newComp')}
                        />
                        <input
                          type="text"
                          required
                          value={newCompPhoto}
                          onChange={(e) => setNewCompPhoto(e.target.value)}
                          placeholder="URL or /api/media/..."
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Description</label>
                    <input
                      type="text"
                      value={newCompDesc}
                      onChange={(e) => setNewCompDesc(e.target.value)}
                      placeholder="Optional note"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAddingCompetitor(false)}
                      className="px-3.5 py-2 rounded-xl bg-surface-2 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-xs font-semibold text-white cursor-pointer"
                    >
                      Save entry
                    </button>
                  </div>
                </form>
              )}

              {editingParticipant && (
                <div className="p-4 rounded-xl bg-bg border border-accent/50 space-y-3">
                  <h4 className="text-xs font-semibold text-accent">
                    Edit:{' '}
                    {editingParticipant.submission_data?.name ||
                      editingParticipant.profiles?.username ||
                      'Entry'}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Work title</label>
                      <input
                        type="text"
                        value={editPartName}
                        onChange={(e) => setEditPartName(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Photo</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => editPartInputRef.current?.click()}
                          className="px-3 py-2.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-ink inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <Upload size={13} className="text-accent" />
                          <span>Crop</span>
                        </button>
                        <input
                          ref={editPartInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => openCropper(e, 'editPart')}
                        />
                        <input
                          type="text"
                          value={editPartPhoto}
                          onChange={(e) => setEditPartPhoto(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Description</label>
                    <input
                      type="text"
                      value={editPartDesc}
                      onChange={(e) => setEditPartDesc(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingParticipant(null)}
                      className="px-3.5 py-2 rounded-xl bg-surface-2 text-xs font-semibold text-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveParticipantEdit}
                      className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-xs font-semibold text-white cursor-pointer"
                    >
                      Save entry
                    </button>
                  </div>
                </div>
              )}

              {loadingParticipants ? (
                <div className="py-8 text-center text-xs text-muted">Loading entries...</div>
              ) : participants.length === 0 ? (
                <div className="py-10 text-center rounded-xl bg-bg border border-line text-xs text-muted">
                  No entries yet.
                </div>
              ) : (
                <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-bg">
                  {participants.map((p) => {
                    const photo = p.submission_data?.photos?.[0];
                    const name =
                      p.submission_data?.name ||
                      p.profiles?.display_name ||
                      p.profiles?.username ||
                      'Entrant';
                    const author = p.profiles?.username ? `@${p.profiles.username}` : 'Creator';

                    return (
                      <div
                        key={p.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-surface shrink-0 border border-line">
                            {photo ? (
                              <LazyImage src={photo} alt={name} fill className="object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-faint">
                                <ImageIcon size={16} />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-ink truncate">{name}</h4>
                            <p className="text-xs text-muted truncate">
                              {author} ·{' '}
                              <span className="capitalize text-accent-soft">{p.status}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingParticipant(p);
                              setEditPartName(p.submission_data?.name || '');
                              setEditPartPhoto(photo || '');
                              setEditPartDesc(p.submission_data?.description || '');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-line border border-line text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 size={12} />
                            <span>Edit</span>
                          </button>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleResetVotes(p.id)}
                              title="Reset votes"
                              className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-line border border-line text-xs text-muted hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw size={12} />
                              <span>Reset</span>
                            </button>
                          )}
                          {p.status !== 'eliminated' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDisqualifyParticipant(p.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-danger/15 border border-line text-xs text-muted hover:text-danger cursor-pointer"
                            >
                              Disqualify
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleDeleteParticipant(p.id)}
                            aria-label="Delete entry"
                            className="w-8 h-8 rounded-lg bg-surface-2 hover:bg-danger/15 border border-line text-muted hover:text-danger flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SETTINGS (Status, Visibility, Analytics/Swiss, Danger) */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              {/* Phase Switcher */}
              {isSuperAdmin && (
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-muted">Status</div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {[
                      { id: 'draft' as ContestStatus, label: 'Draft' },
                      { id: 'registration' as ContestStatus, label: 'Registration' },
                      { id: 'active' as ContestStatus, label: 'Active' },
                      { id: 'paused' as ContestStatus, label: 'Paused' },
                      { id: 'completed' as ContestStatus, label: 'Completed' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        disabled={saving || status === st.id}
                        onClick={() => handleForceStatus(st.id)}
                        className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors border whitespace-nowrap cursor-pointer ${
                          status === st.id
                            ? 'border-accent bg-accent/15 text-accent-soft'
                            : 'bg-bg hover:bg-surface-2 text-muted hover:text-ink border-line'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Controls (Freeze & Visibility) */}
              <div className="divide-y divide-line border-y border-line">
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-ink">Voting freeze</div>
                    <p className="text-xs text-muted mt-0.5">
                      {isFrozen ? 'Voting is paused.' : 'Voting is open.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving || !isSuperAdmin}
                    onClick={handleToggleFreeze}
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                      isFrozen
                        ? 'bg-side-b/20 border-side-b/50 text-side-b'
                        : 'bg-surface-2 border-line text-muted hover:text-ink'
                    } disabled:opacity-50`}
                  >
                    {isFrozen ? <Play size={13} /> : <Snowflake size={13} />}
                    <span>{isFrozen ? 'Resume' : 'Freeze'}</span>
                  </button>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-ink">Catalog visibility</div>
                    <p className="text-xs text-muted mt-0.5">
                      {isHidden ? 'Hidden from public feed.' : 'Visible in catalog.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving || !isSuperAdmin}
                    onClick={handleToggleHide}
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                      isHidden
                        ? 'bg-accent/15 border-accent/50 text-accent-soft'
                        : 'bg-surface-2 border-line text-muted hover:text-ink'
                    } disabled:opacity-50`}
                  >
                    {isHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                    <span>{isHidden ? 'Make public' : 'Hide'}</span>
                  </button>
                </div>
              </div>

              {/* Collapsible Analytics & Swiss (Super Admin) */}
              {isSuperAdmin && (
                <div className="border-b border-line pb-4">
                  <button
                    type="button"
                    onClick={() => setAnalyticsOpen((v) => !v)}
                    aria-expanded={analyticsOpen}
                    className="w-full flex items-center justify-between gap-2 py-1 text-left group cursor-pointer"
                  >
                    <div>
                      <span className="text-sm font-semibold text-ink group-hover:text-accent transition-colors">
                        Analytics &amp; Swiss
                      </span>
                      <span className="block text-xs text-faint mt-0.5">
                        Research signals, hidden tags, pairing rounds
                      </span>
                    </div>
                    <ChevronDown
                      size={16}
                      className={`text-muted shrink-0 transition-transform duration-200 ${
                        analyticsOpen ? 'rotate-180 text-accent' : ''
                      }`}
                    />
                  </button>

                  {analyticsOpen && (
                    <form onSubmit={handleSaveAnalyticsAndSwiss} className="mt-4 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLASS}>Purpose</label>
                          <select
                            value={purpose}
                            onChange={(e) => setPurpose(e.target.value as ContestPurpose)}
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
                          className="h-4 w-4 accent-[#c4a574]"
                        />
                        <span>Collect consented preference signals (k ≥ 10)</span>
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLASS}>Signal dimension</label>
                          <input
                            type="text"
                            value={signalDimension}
                            onChange={(e) => setSignalDimension(e.target.value)}
                            placeholder="e.g. visual_tone"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Hidden tags</label>
                          <input
                            type="text"
                            value={hiddenDevTagsInput}
                            onChange={(e) => setHiddenDevTagsInput(e.target.value)}
                            placeholder="internal_q4, editorial_test"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Side A trait</label>
                          <input
                            type="text"
                            value={sideATrait}
                            onChange={(e) => setSideATrait(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Side B trait</label>
                          <input
                            type="text"
                            value={sideBTrait}
                            onChange={(e) => setSideBTrait(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>

                      {contest.type === 'standard' && (
                        <div className="pt-3 border-t border-line/70 space-y-3">
                          <label className="flex items-center gap-2.5 cursor-pointer text-sm text-ink">
                            <input
                              type="checkbox"
                              checked={swissEnabled}
                              onChange={(e) => setSwissEnabled(e.target.checked)}
                              className="h-4 w-4 accent-[#c4a574]"
                            />
                            <span>Enable Swiss system pairing (groups of 4)</span>
                          </label>
                          {swissEnabled && (
                            <div className="max-w-xs">
                              <label className={LABEL_CLASS}>Rounds</label>
                              <input
                                type="number"
                                min={1}
                                max={12}
                                value={swissRoundsTotal}
                                onChange={(e) => setSwissRoundsTotal(Number(e.target.value))}
                                className={INPUT_CLASS}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={saving}
                          className="h-10 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save size={14} />
                          <span>{saving ? 'Saving...' : 'Save configuration'}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Delete Contest (Super Admin) */}
              {isSuperAdmin && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-danger flex items-center gap-1.5">
                        <AlertTriangle size={15} />
                        <span>Delete contest</span>
                      </div>
                      <p className="text-xs text-muted mt-0.5">
                        Permanently removes this contest, all entries, and votes.
                      </p>
                    </div>
                    {!showDeleteConfirm ? (
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(true)}
                        className="h-9 px-4 rounded-xl bg-danger/15 hover:bg-danger text-danger hover:text-white text-xs font-semibold border border-danger/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Delete
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleDeleteContest}
                          className="h-9 px-4 rounded-xl bg-danger text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {saving ? 'Deleting...' : 'Confirm delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDeleteConfirm(false)}
                          className="h-9 px-3.5 rounded-xl bg-surface-2 text-xs font-semibold text-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  <details className="pt-2">
                    <summary className="text-xs text-faint hover:text-muted cursor-pointer">
                      Inspect raw payload
                    </summary>
                    <pre className="mt-2.5 p-3 rounded-xl bg-bg border border-line text-[11px] text-muted overflow-x-auto leading-relaxed">
                      {JSON.stringify(contest, null, 2)}
                    </pre>
                  </details>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
