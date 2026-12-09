"use client";

import { Suspense, useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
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
  Shuffle,
  BarChart3,
  ScrollText,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  ALL_ROLES,
  ALL_SUBSCRIPTION_TIERS,
  ROLE_META,
  SUBSCRIPTION_META,
  canAccessAdminDashboard,
  canAccessAnalyticsPortal,
  canAssignRole,
  canCreateContest,
  canModerateContests,
  canRunSwissRounds,
  getRoleDisplayLabel,
  isBusinessPartner,
  isDeveloper,
  isPartner,
  isPlatformAdmin as checkIsPlatformAdmin,
  type SubscriptionTier,
  type UserRole,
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
import { getAllProfilesForAdmin, setUserRole, type Profile } from '@/services/profileService';
import {
  getAdminAuditLogs,
  logAdminAction,
  setUserSubscriptionTier,
} from '@/services/analyticsService';
import type { AdminAuditEntry } from '@/types/analytics';
import { PostProductionModal } from '@/components/admin/PostProductionModal';
import { SwissRoundController } from '@/components/admin/SwissRoundController';
import { AnalyticsInsightsPanel } from '@/components/admin/AnalyticsInsightsPanel';
import { formatDate } from '@/utils/formatters';

type StudioTab =
  | 'contests'
  | 'swiss'
  | 'analytics'
  | 'participants'
  | 'flags'
  | 'users'
  | 'audit';

function AdminPageContent() {
  const searchParams = useSearchParams();
  const { user, profile, isInitialized, signInWithGoogle } = useAuth();

  const isDev = useMemo(() => Boolean(profile && isDeveloper(profile.role)), [profile]);
  const isSuperAdmin = useMemo(
    () => Boolean(profile && checkIsPlatformAdmin(profile.role)),
    [profile]
  );
  const isPartnerRole = useMemo(
    () => Boolean(profile && isPartner(profile.role)),
    [profile]
  );
  const isBizPartner = useMemo(
    () => Boolean(profile && isBusinessPartner(profile.role)),
    [profile]
  );
  const canModerate = useMemo(
    () => Boolean(profile && canModerateContests(profile.role)),
    [profile]
  );
  const canSwiss = useMemo(
    () => Boolean(profile && canRunSwissRounds(profile.role)),
    [profile]
  );
  const canAnalytics = useMemo(
    () => Boolean(profile && canAccessAnalyticsPortal(profile.role)),
    [profile]
  );
  const hasAccess = useMemo(
    () => Boolean(profile && canAccessAdminDashboard(profile.role)),
    [profile]
  );

  const [activeTab, setActiveTab] = useState<StudioTab>('contests');
  const [contestFilter, setContestFilter] = useState<
    'all' | 'active' | 'registration' | 'frozen' | 'hidden' | 'completed'
  >('all');

  const [contests, setContests] = useState<Contest[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [pendingApplications, setPendingApplications] = useState<any[]>([]);
  const [fraudFlags, setFraudFlags] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<Profile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEntry[]>([]);

  const [editingContest, setEditingContest] = useState<Contest | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [adminToast, setAdminToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setAdminToast(msg);
    setTimeout(() => setAdminToast(null), 3500);
  };

  // Respect ?tab= query param and default Business Partners directly to Analytics
  useEffect(() => {
    const raw = searchParams.get('tab') as StudioTab | null;
    if (isBizPartner) {
      setActiveTab('analytics');
      return;
    }
    if (
      raw &&
      ['contests', 'swiss', 'analytics', 'participants', 'flags', 'users', 'audit'].includes(raw)
    ) {
      setActiveTab(raw);
    }
  }, [searchParams, isBizPartner]);

  const loadAdminData = useCallback(async () => {
    if (!hasAccess) return;
    setLoading(true);
    try {
      const [catRes, cRes, pRes, fRes, uRes] = await Promise.all([
        getCategories(),
        getContests({ includePausedOrBlocked: true }),
        canModerate ? getPendingParticipantsForAdmin() : Promise.resolve({ data: [] }),
        canModerate ? getUnreviewedFraudFlags() : Promise.resolve({ data: [] }),
        isSuperAdmin ? getAllProfilesForAdmin() : Promise.resolve({ data: [] }),
      ]);
      if (catRes.data) setCategories(catRes.data);
      if (cRes.data) setContests(cRes.data);
      if (pRes.data) setPendingApplications(pRes.data);
      if (fRes.data) setFraudFlags(fRes.data);
      if (uRes.data) setUsersList(uRes.data);
      setAuditLogs(getAdminAuditLogs());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [hasAccess, canModerate, isSuperAdmin]);

  useEffect(() => {
    if (isInitialized && hasAccess) {
      loadAdminData();
    }
  }, [isInitialized, hasAccess, loadAdminData]);

  const handleToggleFreeze = async (c: Contest) => {
    if (!isSuperAdmin) {
      showToast('Only Administrators can freeze or unfreeze contests.');
      return;
    }
    setActionLoading(true);
    const isCurrentlyFrozen = c.status === 'paused';
    const { error, newStatus } = await toggleFreezeContest(c.id, isCurrentlyFrozen);
    if (!error) {
      logAdminAction({
        actor_id: user?.id || 'studio',
        actor_role: profile?.role || 'admin',
        action: newStatus === 'paused' ? 'freeze_contest' : 'unfreeze_contest',
        target_type: 'contest',
        target_id: c.id,
        details: { title: c.title },
      });
      showToast(newStatus === 'paused' ? 'Contest frozen (voting paused)' : 'Contest unfrozen');
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleToggleHide = async (c: Contest) => {
    if (!isSuperAdmin) {
      showToast('Only Administrators can hide or unhide contests.');
      return;
    }
    setActionLoading(true);
    const isCurrentlyHidden = c.visibility === 'private';
    const { error, newVisibility } = await toggleHideContest(c.id, isCurrentlyHidden);
    if (!error) {
      logAdminAction({
        actor_id: user?.id || 'studio',
        actor_role: profile?.role || 'admin',
        action: newVisibility === 'private' ? 'hide_contest' : 'publish_contest',
        target_type: 'contest',
        target_id: c.id,
        details: { title: c.title },
      });
      showToast(
        newVisibility === 'private' ? 'Contest hidden from public feed' : 'Contest is now public'
      );
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleReviewApplication = async (
    participantId: string,
    status: 'approved' | 'rejected'
  ) => {
    setActionLoading(true);
    const { error } = await updateParticipantStatus(participantId, status);
    if (!error) {
      logAdminAction({
        actor_id: user?.id || 'studio',
        actor_role: profile?.role || 'moderator',
        action: `application_${status}`,
        target_type: 'participant',
        target_id: participantId,
      });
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

      logAdminAction({
        actor_id: user?.id || 'studio',
        actor_role: profile?.role || 'moderator',
        action: `fraud_flag_${action}`,
        target_type: 'fraud_flag',
        target_id: flagId,
        details: { participantId },
      });
      showToast(`Flag resolved as ${action}`);
      loadAdminData();
    } catch (err: any) {
      showToast(err.message || 'Error resolving flag');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateRole = async (targetUser: Profile, nextRole: UserRole) => {
    if (!canAssignRole(profile?.role, nextRole)) {
      showToast('Your role does not permit assigning that privilege level.');
      return;
    }
    setActionLoading(true);
    const { error } = await setUserRole(targetUser.id, nextRole);
    if (!error) {
      logAdminAction({
        actor_id: user?.id || 'studio',
        actor_role: profile?.role || 'admin',
        action: 'assign_user_role',
        target_type: 'user',
        target_id: targetUser.id,
        details: {
          username: targetUser.username,
          previousRole: targetUser.role,
          nextRole,
        },
      });
      showToast(`Updated @${targetUser.username || 'user'} to ${getRoleDisplayLabel(nextRole)}`);
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleUpdateSubscriptionTier = (targetUser: Profile, tier: SubscriptionTier) => {
    if (!isSuperAdmin) return;
    setUserSubscriptionTier(targetUser.id, tier);
    logAdminAction({
      actor_id: user?.id || 'studio',
      actor_role: profile?.role || 'admin',
      action: 'assign_subscription_tier',
      target_type: 'user',
      target_id: targetUser.id,
      details: { username: targetUser.username, subscriptionTier: tier },
    });
    showToast(
      `Updated @${targetUser.username || 'user'} subscription to ${SUBSCRIPTION_META[tier].label}`
    );
    loadAdminData();
  };

  const displayedContests = useMemo(() => {
    let list = [...contests];

    if (isPartnerRole && !isSuperAdmin) {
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
  }, [contests, contestFilter, isPartnerRole, isSuperAdmin, profile]);

  if (!isInitialized || (hasAccess && loading)) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title="Studio" backHref="/" />
        <PageShell size="wide" className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 card-gap">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-surface border border-line animate-pulse"
              />
            ))}
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-2xl bg-surface border border-line animate-pulse"
              />
            ))}
          </div>
        </PageShell>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Studio" backHref="/" />
        <PageShell
          size="narrow"
          className="flex-1 flex flex-col items-center justify-center py-20 text-center"
        >
          <div className="w-full rounded-2xl bg-surface border border-line p-8 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-line text-danger flex items-center justify-center mx-auto">
              <Lock size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">Access Restricted</h2>
            <p className="text-sm text-muted leading-relaxed">
              You need Partner, Business Partner, Moderator, Admin, or Developer privileges to open
              the studio.
            </p>
            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="w-full px-5 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm shadow-md transition-colors"
              >
                Sign in with Authorized Account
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

  const studioTitle = isDev
    ? 'Developer Studio'
    : isBizPartner
    ? 'Analytics Portal'
    : isSuperAdmin
    ? 'Admin Studio'
    : 'Partner Studio';

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader
        title={studioTitle}
        backHref="/"
        actions={
          canCreateContest(profile?.role) ? (
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <PlusCircle size={15} />
              <span className="hidden sm:inline">Create New</span>
            </Link>
          ) : undefined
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
              {getRoleDisplayLabel(profile?.role)} Authority
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1">
              {isDev
                ? 'God-Mode Control & Research Studio'
                : isBizPartner
                ? 'Anonymized Cohort Intelligence'
                : isSuperAdmin
                ? 'Operations & Moderation Studio'
                : 'Contest Management'}
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-1">
              {isDev
                ? 'Unrestricted lifecycle control, 4-player Swiss pairing engine, hidden research tags, 7-role RBAC, and immutable audit trail.'
                : isBizPartner
                ? 'Explore k-anonymous (k ≥ 10) preference cohorts across age, gender, and region.'
                : isSuperAdmin
                ? 'Manage live contests, Swiss rounds, applications, fraud flags, and team roles.'
                : 'Manage your active contests, submissions, and schedules.'}
            </p>
          </div>
        </div>

        {/* Overview KPI Strip (Hidden for Business Partner to keep Analytics clean) */}
        {!isBizPartner && (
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
                <AlertTriangle
                  size={15}
                  className={fraudFlags.length > 0 ? 'text-danger' : 'text-accent'}
                />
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
        )}

        {/* Tabs Menu — horizontally scrollable on mobile */}
        <div className="flex border-b border-line overflow-x-auto no-scrollbar gap-1 sm:gap-2">
          {!isBizPartner && (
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
          )}

          {canSwiss && (
            <button
              type="button"
              onClick={() => setActiveTab('swiss')}
              className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'swiss'
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Shuffle size={15} />
              <span>Swiss Engine</span>
            </button>
          )}

          {canAnalytics && (
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'analytics'
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <BarChart3 size={15} />
              <span>Analytics</span>
            </button>
          )}

          {canModerate && (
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
          )}

          {canModerate && (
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
          )}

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
              <span>Roles &amp; Plans ({usersList.length})</span>
            </button>
          )}

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                setAuditLogs(getAdminAuditLogs());
                setActiveTab('audit');
              }}
              className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'audit'
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <ScrollText size={15} />
              <span>Audit Log ({auditLogs.length})</span>
            </button>
          )}
        </div>

        {/* ── TAB 1: CONTESTS ── */}
        {activeTab === 'contests' && !isBizPartner && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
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
                            <LazyImage
                              src={c.cover_url}
                              alt={c.title}
                              fill
                              className="object-cover"
                            />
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
                            {c.swiss_enabled && c.type === 'standard' && (
                              <>
                                <span className="text-faint">·</span>
                                <span className="text-accent-soft">Swiss 4-Group</span>
                              </>
                            )}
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

        {/* ── TAB 2: SWISS ENGINE ── */}
        {activeTab === 'swiss' && canSwiss && (
          <SwissRoundController
            contests={contests}
            actorId={user?.id || 'studio'}
            actorRole={profile?.role || 'admin'}
            showToast={showToast}
            onRefreshContests={loadAdminData}
          />
        )}

        {/* ── TAB 3: ANALYTICS PORTAL ── */}
        {activeTab === 'analytics' && canAnalytics && (
          <AnalyticsInsightsPanel viewerRole={profile?.role} />
        )}

        {/* ── TAB 4: PENDING APPLICATIONS ── */}
        {activeTab === 'participants' && canModerate && (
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
                          <h4 className="font-display font-bold text-ink text-base truncate">
                            {name}
                          </h4>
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

        {/* ── TAB 5: ANTI-FRAUD ── */}
        {activeTab === 'flags' && canModerate && (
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
                          {flag.severity} Severity ·{' '}
                          <span className="text-muted">{flag.flag_type}</span>
                        </p>
                        <h4 className="font-display font-bold text-ink text-base mt-1">
                          Suspected Participant: @{pName}
                        </h4>
                      </div>

                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleResolveFlag(flag.id, 'dismissed', flag.participant_id)
                          }
                          className="px-4 py-2 rounded-xl bg-surface-2 hover:bg-line text-xs font-semibold text-ink border border-line"
                          disabled={actionLoading}
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleResolveFlag(flag.id, 'disqualified', flag.participant_id)
                          }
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

        {/* ── TAB 6: 7-ROLE RBAC & ORTHOGONAL SUBSCRIPTION PLANS ── */}
        {activeTab === 'users' && isSuperAdmin && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-surface border border-line p-4 text-xs text-muted leading-relaxed">
              Assign platform <strong className="text-ink">Role</strong> and orthogonal{' '}
              <strong className="text-ink">Subscription Tier</strong> independently. Only Developers
              can assign Admin or Developer roles.
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 card-gap">
              {usersList.map((u) => {
                const effectiveRole = u.role === 'creator' ? 'partner' : u.role;
                const currentTier: SubscriptionTier = u.subscription_tier || 'free';
                return (
                  <div
                    key={u.id}
                    className="bg-surface border border-line p-4 rounded-2xl flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <h4 className="font-display font-bold text-ink text-sm sm:text-base truncate">
                          {u.display_name || u.username || 'Member'}
                        </h4>
                        <p className="text-xs text-muted truncate">
                          @{u.username || u.id.slice(0, 8)} ·{' '}
                          <span className="text-accent-soft font-semibold">
                            {getRoleDisplayLabel(effectiveRole)}
                          </span>
                          {currentTier !== 'free' && (
                            <>
                              {' · '}
                              <span className="text-ink font-semibold">
                                {SUBSCRIPTION_META[currentTier].label}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-line">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-semibold text-muted mb-1">
                          Role (7-Tier RBAC)
                        </label>
                        <select
                          value={effectiveRole}
                          disabled={actionLoading}
                          onChange={(e) => handleUpdateRole(u, e.target.value as UserRole)}
                          className="w-full h-10 px-3 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-ink focus:outline-none focus:border-accent"
                        >
                          {ALL_ROLES.map((r) => (
                            <option
                              key={r}
                              value={r}
                              disabled={!canAssignRole(profile?.role, r)}
                            >
                              {ROLE_META[r].label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-semibold text-muted mb-1">
                          Subscription Tier
                        </label>
                        <select
                          value={currentTier}
                          disabled={actionLoading}
                          onChange={(e) =>
                            handleUpdateSubscriptionTier(u, e.target.value as SubscriptionTier)
                          }
                          className="w-full h-10 px-3 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-ink focus:outline-none focus:border-accent"
                        >
                          {ALL_SUBSCRIPTION_TIERS.map((tier) => (
                            <option key={tier} value={tier}>
                              {SUBSCRIPTION_META[tier].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── TAB 7: IMMUTABLE AUDIT LOG ── */}
        {activeTab === 'audit' && isSuperAdmin && (
          <div className="rounded-2xl bg-surface border border-line overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-ink">
                Studio Audit Log
              </h3>
              <span className="text-xs text-muted">{auditLogs.length} entries</span>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted">
                No studio actions recorded yet in this session.
              </div>
            ) : (
              <div className="divide-y divide-line">
                {auditLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-ink">
                        <span className="font-mono text-accent">{entry.action}</span>{' '}
                        <span className="text-muted">on</span>{' '}
                        <span className="font-mono text-ink">
                          {entry.target_type}:{entry.target_id}
                        </span>
                      </p>
                      <p className="text-muted">
                        Actor: {entry.actor_role} ({entry.actor_id.slice(0, 10)})
                      </p>
                    </div>
                    <span className="text-faint shrink-0">{formatDate(entry.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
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
          isCreator={isPartnerRole}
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

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-bg text-ink">
          <PageHeader title="Studio" backHref="/" />
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  );
}
