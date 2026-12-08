"use client";

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { LazyImage } from '@/components/common/LazyImage';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import {
  Edit3,
  Snowflake,
  Play,
  Eye,
  EyeOff,
  ExternalLink,
  PlusCircle,
  Users,
  Shield,
  AlertTriangle,
  Layers,
  Lock,
  Trophy,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  isPlatformAdmin as checkIsPlatformAdmin,
  isCreator as checkIsCreator,
  canAccessAdminDashboard,
} from '@/constants/permissions';
import {
  getContests,
  toggleFreezeContest,
  toggleHideContest,
  getCategories,
  type Contest,
} from '@/services/contestService';
import {
  getPendingParticipantsForAdmin,
  updateParticipantStatus,
} from '@/services/participantService';
import {
  getUnreviewedFraudFlags,
  resolveFraudFlag,
} from '@/services/groupService';
import { getAllProfilesForAdmin, setUserRole } from '@/services/profileService';
import { PostProductionModal } from '@/components/admin/PostProductionModal';

export default function AdminPage() {
  const { profile, isInitialized, signInWithGoogle } = useAuth();

  const [activeTab, setActiveTab] = useState<'contests' | 'participants' | 'flags' | 'users'>('contests');
  const [contestFilter, setContestFilter] = useState<
    'all' | 'active' | 'registration' | 'frozen' | 'hidden' | 'completed'
  >('all');

  const [contests, setContests] = useState<Contest[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [pendingApplications, setPendingApplications] = useState<any[]>([]);
  const [fraudFlags, setFraudFlags] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);

  const [editingContest, setEditingContest] = useState<Contest | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [adminToast, setAdminToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setAdminToast(msg);
    setTimeout(() => setAdminToast(null), 3500);
  };

  const isSuperAdmin = useMemo(
    () => Boolean(profile && checkIsPlatformAdmin(profile.role)),
    [profile]
  );

  const isCreatorRole = useMemo(
    () => Boolean(profile && checkIsCreator(profile.role)),
    [profile]
  );

  const hasAccess = useMemo(
    () => Boolean(profile && canAccessAdminDashboard(profile.role)),
    [profile]
  );

  const loadAdminData = useCallback(async () => {
    if (!hasAccess) return;
    setLoading(true);
    try {
      const [catRes, cRes, pRes, fRes, uRes] = await Promise.all([
        getCategories(),
        getContests({ includePausedOrBlocked: true }),
        getPendingParticipantsForAdmin(),
        getUnreviewedFraudFlags(),
        getAllProfilesForAdmin(),
      ]);
      if (catRes.data) setCategories(catRes.data);
      if (cRes.data) setContests(cRes.data);
      if (pRes.data) setPendingApplications(pRes.data);
      if (fRes.data) setFraudFlags(fRes.data);
      if (uRes.data) setUsersList(uRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [hasAccess]);

  useEffect(() => {
    if (isInitialized && hasAccess) {
      loadAdminData();
    }
  }, [isInitialized, hasAccess, loadAdminData]);

  const handleToggleFreeze = async (c: Contest) => {
    if (!isSuperAdmin) {
      showToast('Only Super Administrators can freeze or unfreeze contests.');
      return;
    }
    setActionLoading(true);
    const isCurrentlyFrozen = c.status === 'paused';
    const { error, newStatus } = await toggleFreezeContest(c.id, isCurrentlyFrozen);
    if (!error) {
      showToast(newStatus === 'paused' ? 'Contest frozen (voting paused)' : 'Contest unfrozen');
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleToggleHide = async (c: Contest) => {
    if (!isSuperAdmin) {
      showToast('Only Super Administrators can hide or unhide contests.');
      return;
    }
    setActionLoading(true);
    const isCurrentlyHidden = c.visibility === 'private';
    const { error, newVisibility } = await toggleHideContest(c.id, isCurrentlyHidden);
    if (!error) {
      showToast(newVisibility === 'private' ? 'Contest hidden from public feed' : 'Contest is now public');
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleReviewApplication = async (participantId: string, status: 'approved' | 'rejected') => {
    setActionLoading(true);
    const { error } = await updateParticipantStatus(participantId, status);
    if (!error) {
      showToast(`Participant ${status === 'approved' ? 'approved' : 'rejected'}`);
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleResolveFlag = async (
    flagId: string,
    action: 'dismissed' | 'disqualified',
    participantId: string
  ) => {
    setActionLoading(true);
    try {
      const { error: flagErr } = await resolveFraudFlag(flagId, action);
      if (flagErr) throw new Error(flagErr);

      if (action === 'disqualified') {
        const { error: partErr } = await updateParticipantStatus(
          participantId,
          'eliminated',
          'Disqualified due to fraudulent activity.'
        );
        if (partErr) throw new Error(partErr);
      }

      showToast(`Flag resolved as ${action}`);
      loadAdminData();
    } catch (err: any) {
      showToast(err.message || 'Error resolving flag');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateRole = async (userId: string, role: any) => {
    if (!isSuperAdmin) {
      showToast('Only Super Administrators can modify user roles.');
      return;
    }
    setActionLoading(true);
    const { error } = await setUserRole(userId, role);
    if (!error) {
      showToast(`User role updated to ${role}`);
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const displayedContests = useMemo(() => {
    let list = [...contests];

    if (isCreatorRole && !isSuperAdmin) {
      const myContests = list.filter((c) => c.created_by === profile?.id);
      if (myContests.length > 0) {
        list = myContests;
      }
    }

    if (contestFilter === 'active') {
      return list.filter((c) => c.status === 'active' || (c.status as string) === 'voting');
    }
    if (contestFilter === 'registration') {
      return list.filter((c) => c.status === 'registration');
    }
    if (contestFilter === 'frozen') {
      return list.filter((c) => c.status === 'paused');
    }
    if (contestFilter === 'hidden') {
      return list.filter((c) => c.visibility === 'private');
    }
    if (contestFilter === 'completed') {
      return list.filter((c) => c.status === 'completed');
    }
    return list;
  }, [contests, contestFilter, isCreatorRole, isSuperAdmin, profile]);

  if (!isInitialized || (hasAccess && loading)) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title="Studio" backHref="/" />
        <PageShell size="wide" className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 card-gap">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-surface border border-line animate-pulse" />
            ))}
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-surface border border-line animate-pulse" />
            ))}
          </div>
        </PageShell>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Admin Studio" backHref="/" />
        <PageShell size="narrow" className="flex-1 flex flex-col items-center justify-center py-20 text-center">
          <div className="w-full rounded-2xl bg-surface border border-line p-8 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-line text-danger flex items-center justify-center mx-auto">
              <Lock size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">Access Restricted</h2>
            <p className="text-sm text-muted leading-relaxed">
              You need Admin or Contest Creator privileges to open the post-production studio.
            </p>
            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="w-full px-5 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm shadow-md transition-colors"
              >
                Sign in with Admin Account
              </button>
              <Link
                href="/"
                className="w-full px-5 py-3 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink font-semibold text-sm border border-line transition-colors"
              >
                Back to Contests
              </Link>
            </div>
          </div>
        </PageShell>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader
        title={isSuperAdmin ? 'Admin Studio' : 'Creator Studio'}
        backHref="/"
        actions={
          <Link
            href="/create"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <PlusCircle size={15} />
            <span className="hidden sm:inline">Create New</span>
          </Link>
        }
      />

      {adminToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 lg:top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-surface-2 border border-accent text-accent text-xs font-semibold shadow-2xl animate-fade-in pointer-events-none whitespace-nowrap"
        >
          {adminToast}
        </div>
      )}

      <PageShell size="wide" className="space-y-6">
        {/* Studio Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              {isSuperAdmin ? 'Super Admin Authority' : 'Creator Workspace'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1">
              {isSuperAdmin ? 'Post-Production Studio' : 'Contest Management'}
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-1">
              {isSuperAdmin
                ? 'Manage live contests, moderate applications, inspect anti-fraud flags, and assign roles.'
                : 'Review and update your active contests, submissions, and event timelines.'}
            </p>
          </div>
        </div>

        {/* Overview KPI Strip (2 cols mobile, 4 cols desktop) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 card-gap">
          <div className="rounded-2xl bg-surface border border-line p-4">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium">Total Contests</span>
              <Layers size={15} className="text-accent" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-ink mt-2 tabular-nums">
              {contests.length}
            </p>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-4">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium">Pending Entries</span>
              <Users size={15} className="text-accent" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-ink mt-2 tabular-nums">
              {pendingApplications.length}
            </p>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-4">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium">Fraud Flags</span>
              <AlertTriangle size={15} className={fraudFlags.length > 0 ? 'text-danger' : 'text-accent'} />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-ink mt-2 tabular-nums">
              {fraudFlags.length}
            </p>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-4">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium">Members</span>
              <Shield size={15} className="text-accent" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-ink mt-2 tabular-nums">
              {usersList.length}
            </p>
          </div>
        </div>

        {/* Tabs Menu */}
        <div className="flex border-b border-line overflow-x-auto scrollbar-none gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('contests')}
            className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'contests'
                ? 'border-accent text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <Layers size={15} />
            <span>Contests ({contests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('participants')}
            className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'participants'
                ? 'border-accent text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <Users size={15} />
            <span>Applications ({pendingApplications.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('flags')}
            className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'flags'
                ? 'border-accent text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <AlertTriangle size={15} />
            <span>Anti-Fraud ({fraudFlags.length})</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'users'
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Shield size={15} />
              <span>User Roles ({usersList.length})</span>
            </button>
          )}
        </div>

        {/* ── TAB 1: CONTESTS ── */}
        {activeTab === 'contests' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-1">
                {[
                  { id: 'all', label: 'All Contests' },
                  { id: 'active', label: 'Active Voting' },
                  { id: 'registration', label: 'Registration' },
                  { id: 'frozen', label: 'Frozen' },
                  { id: 'hidden', label: 'Hidden' },
                  { id: 'completed', label: 'Completed' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setContestFilter(f.id as any)}
                    className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap border ${
                      contestFilter === f.id
                        ? 'bg-accent text-on-accent border-accent'
                        : 'bg-surface hover:bg-surface-2 text-muted hover:text-ink border-line'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 card-gap">
              {displayedContests.length === 0 ? (
                <div className="p-10 text-center bg-surface rounded-2xl border border-line text-muted text-sm">
                  No contests matching the selected filter.
                </div>
              ) : (
                displayedContests.map((c) => {
                  const isFrozen = c.status === 'paused';
                  const isHidden = c.visibility === 'private';

                  return (
                    <div
                      key={c.id}
                      className="p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-line-strong transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        {c.cover_url && (
                          <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-bg shrink-0 border border-line">
                            <LazyImage src={c.cover_url} alt={c.title} fill className="object-cover" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider mb-1">
                            <span className="text-accent">{c.type}</span>
                            <span className="text-faint">·</span>
                            <span
                              className={
                                c.status === 'active' || (c.status as string) === 'voting'
                                  ? 'text-accent-soft'
                                  : c.status === 'registration'
                                  ? 'text-side-b'
                                  : 'text-muted'
                              }
                            >
                              {c.status}
                            </span>
                            {isFrozen && (
                              <>
                                <span className="text-faint">·</span>
                                <span className="text-side-b inline-flex items-center gap-1">
                                  <Snowflake size={11} />
                                  Frozen
                                </span>
                              </>
                            )}
                            {isHidden && (
                              <>
                                <span className="text-faint">·</span>
                                <span className="text-danger inline-flex items-center gap-1">
                                  <EyeOff size={11} />
                                  Hidden
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="font-display text-base sm:text-lg font-bold text-ink truncate">
                            {c.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-muted truncate mt-0.5">
                            {c.description || 'No description provided'}
                          </p>

                          <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-faint">
                            <span>
                              Deadline:{' '}
                              {c.voting_end ? new Date(c.voting_end).toLocaleDateString() : 'Ongoing'}
                            </span>
                            {c.prize && (
                              <span className="text-accent-soft font-semibold inline-flex items-center gap-1">
                                <Trophy size={12} />
                                {c.prize}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 self-end lg:self-center">
                        <button
                          type="button"
                          onClick={() => setEditingContest(c)}
                          className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-xs flex items-center gap-1.5 transition-all active:scale-95"
                        >
                          <Edit3 size={13} />
                          <span>Post-Production</span>
                        </button>

                        {isSuperAdmin && (
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleToggleFreeze(c)}
                            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                              isFrozen
                                ? 'bg-side-b/20 text-side-b border-side-b/50'
                                : 'bg-surface-2 hover:bg-line text-muted hover:text-ink border-line'
                            }`}
                          >
                            {isFrozen ? <Play size={13} /> : <Snowflake size={13} />}
                            <span>{isFrozen ? 'Unfreeze' : 'Freeze'}</span>
                          </button>
                        )}

                        {isSuperAdmin && (
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleToggleHide(c)}
                            aria-label={isHidden ? 'Make public' : 'Hide contest'}
                            className={`w-9 h-9 rounded-xl text-xs font-semibold flex items-center justify-center border transition-colors ${
                              isHidden
                                ? 'bg-accent/20 text-accent border-accent/50'
                                : 'bg-surface-2 hover:bg-line text-muted hover:text-ink border-line'
                            }`}
                            title={isHidden ? 'Make public' : 'Hide from feed'}
                          >
                            {isHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                          </button>
                        )}

                        <Link
                          href={`/contest/${c.id}`}
                          aria-label="Open contest page"
                          className="w-9 h-9 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink flex items-center justify-center transition-colors border border-line"
                          title="Open contest page"
                        >
                          <ExternalLink size={14} />
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ── TAB 2: PENDING APPLICATIONS ── */}
        {activeTab === 'participants' && (
          <div className="space-y-4">
            {pendingApplications.length === 0 ? (
              <div className="text-center py-12 bg-surface border border-line rounded-2xl">
                <p className="text-muted text-sm">No applications pending review.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 card-gap">
                {pendingApplications.map((app) => {
                  const name = app.profiles?.display_name || app.profiles?.username || 'Anonymous';
                  const image = app.submission_data?.photos?.[0];

                  return (
                    <div
                      key={app.id}
                      className="bg-surface border border-line p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row gap-4"
                    >
                      <div className="w-full sm:w-40 aspect-video sm:aspect-square bg-bg overflow-hidden rounded-xl border border-line relative shrink-0">
                        {image ? (
                          <LazyImage src={image} alt="Application" fill className="object-cover" />
                        ) : (
                          <div className="h-full flex items-center justify-center text-xs text-faint">
                            No media
                          </div>
                        )}
                      </div>

                      <div className="flex-1 flex flex-col justify-between min-w-0">
                        <div>
                          <h4 className="font-display font-bold text-ink text-base truncate">{name}</h4>
                          <span className="text-xs text-accent block mt-0.5 truncate">
                            {app.contests?.title}
                          </span>
                          {app.submission_data?.description && (
                            <p className="text-muted text-xs sm:text-sm mt-2 leading-relaxed line-clamp-3">
                              {app.submission_data.description}
                            </p>
                          )}
                        </div>

                        <div className="flex gap-2.5 mt-4 justify-end">
                          <button
                            type="button"
                            onClick={() => handleReviewApplication(app.id, 'rejected')}
                            className="px-4 py-2 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink text-xs font-semibold border border-line transition-colors"
                            disabled={actionLoading}
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewApplication(app.id, 'approved')}
                            className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold transition-colors"
                            disabled={actionLoading}
                          >
                            Approve
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 3: ANTI-FRAUD ── */}
        {activeTab === 'flags' && (
          <div className="space-y-4">
            {fraudFlags.length === 0 ? (
              <div className="text-center py-12 bg-surface border border-line rounded-2xl">
                <p className="text-muted text-sm">No suspicious activity reported.</p>
              </div>
            ) : (
              <div className="flex flex-col card-gap">
                {fraudFlags.map((flag) => {
                  const pName = flag.participants?.profiles?.username || 'Anonymous';
                  return (
                    <div
                      key={flag.id}
                      className="bg-surface border border-line p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
                    >
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-danger">
                          {flag.severity} Severity · <span className="text-muted">{flag.flag_type}</span>
                        </p>
                        <h4 className="font-display font-bold text-ink text-base mt-1">
                          Suspected Participant: @{pName}
                        </h4>
                      </div>

                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResolveFlag(flag.id, 'dismissed', flag.participant_id)}
                          className="px-4 py-2 rounded-xl bg-surface-2 hover:bg-line text-xs font-semibold text-ink border border-line"
                          disabled={actionLoading}
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveFlag(flag.id, 'disqualified', flag.participant_id)}
                          className="px-4 py-2 rounded-xl bg-danger/15 hover:bg-danger/25 text-xs font-semibold text-danger border border-danger/40"
                          disabled={actionLoading}
                        >
                          Disqualify
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 4: USER ROLES ── */}
        {activeTab === 'users' && isSuperAdmin && (
          <div className="grid grid-cols-1 md:grid-cols-2 card-gap">
            {usersList.map((u) => (
              <div
                key={u.id}
                className="bg-surface border border-line p-4 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3"
              >
                <div className="min-w-0">
                  <h4 className="font-display font-bold text-ink text-sm sm:text-base truncate">
                    {u.display_name || u.username || 'Anonymous User'}
                  </h4>
                  <span className="text-xs text-muted">
                    Role: <strong className="text-accent uppercase">{u.role}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {u.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateRole(u.id, 'admin')}
                      className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-xs font-semibold text-accent border border-line"
                      disabled={actionLoading}
                    >
                      Make Admin
                    </button>
                  )}
                  {u.role !== 'creator' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateRole(u.id, 'creator')}
                      className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-xs font-semibold text-side-b border border-line"
                      disabled={actionLoading}
                    >
                      Make Creator
                    </button>
                  )}
                  {u.role !== 'user' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateRole(u.id, 'user')}
                      className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-xs font-semibold text-muted hover:text-ink border border-line"
                      disabled={actionLoading}
                    >
                      Reset to User
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </PageShell>

      {editingContest && (
        <PostProductionModal
          isOpen={!!editingContest}
          onClose={() => setEditingContest(null)}
          contest={editingContest}
          categories={categories}
          isSuperAdmin={isSuperAdmin}
          isCreator={isCreatorRole}
          onSaved={() => {
            loadAdminData();
            const updated = contests.find((x) => x.id === editingContest.id);
            if (updated) setEditingContest(updated);
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}
