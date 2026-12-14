"use client";

import { Suspense, useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import {
  PlusCircle,
  Users,
  Shield,
  AlertTriangle,
  Layers,
  Lock,
  Shuffle,
  BarChart3,
  ScrollText,
  Bell,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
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
  duplicateContest,
  toggleFreezeContest,
  toggleHideContest,
  getCategories,
  type Contest,
} from '@/services/contestService';
import {
  getPendingParticipantsForAdmin,
  moderateParticipant,
  updateParticipantStatus,
  type Participant,
} from '@/services/participantService';
import {
  getUnreviewedFraudFlags,
  resolveFraudFlag,
} from '@/services/groupService';
import { getAllProfilesForAdmin, setUserRole, type Profile } from '@/services/profileService';
import {
  getAdminSystemNotifications,
  sendSystemNotification,
  type SystemNotification,
} from '@/services/notificationService';
import {
  fetchAdminAuditLogs,
  getAdminAuditLogs,
  logAdminAction,
  setUserSubscriptionTier,
} from '@/services/analyticsService';
import type { AdminAuditEntry } from '@/types/analytics';
import { PostProductionModal } from '@/components/admin/PostProductionModal';
import { SwissRoundController } from '@/components/admin/SwissRoundController';
import { AnalyticsInsightsPanel } from '@/components/admin/AnalyticsInsightsPanel';
import {
  ModerationActionModal,
  type ModerationConfirmPayload,
  type ModerationPresetKey,
} from '@/components/admin/ModerationActionModal';
import { AdminContestsTab } from '@/components/admin/AdminContestsTab';
import {
  AdminFlagsTab,
  AdminNotificationsTab,
  AdminParticipantsTab,
} from '@/components/admin/AdminModerationTabs';
import { AdminAuditTab, AdminUsersTab } from '@/components/admin/AdminUsersAndAuditTabs';

type StudioTab =
  | 'contests'
  | 'swiss'
  | 'analytics'
  | 'participants'
  | 'notifications'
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
  const [contestSearch, setContestSearch] = useState('');

  const [contests, setContests] = useState<Contest[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [pendingApplications, setPendingApplications] = useState<Participant[]>([]);
  const [systemNotifications, setSystemNotifications] = useState<SystemNotification[]>([]);
  const [fraudFlags, setFraudFlags] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<Profile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEntry[]>([]);

  const [editingContest, setEditingContest] = useState<Contest | null>(null);
  const [moderationTarget, setModerationTarget] = useState<{
    participant: Participant;
    preset: ModerationPresetKey;
  } | null>(null);
  const [noticeRecipient, setNoticeRecipient] = useState('');
  const [noticeContestId, setNoticeContestId] = useState('');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeTrustDelta, setNoticeTrustDelta] = useState<number>(0);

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
      [
        'contests',
        'swiss',
        'analytics',
        'participants',
        'notifications',
        'flags',
        'users',
        'audit',
      ].includes(raw)
    ) {
      setActiveTab(raw);
    }
  }, [searchParams, isBizPartner]);

  const loadAdminData = useCallback(async () => {
    if (!hasAccess) return;
    setLoading(true);
    try {
      const [catRes, cRes, pRes, nRes, fRes, uRes, logsRes] = await Promise.all([
        getCategories(),
        getContests({ includePausedOrBlocked: true }),
        canModerate ? getPendingParticipantsForAdmin(true) : Promise.resolve({ data: [] }),
        canModerate ? getAdminSystemNotifications(60) : Promise.resolve({ notifications: [] }),
        canModerate ? getUnreviewedFraudFlags() : Promise.resolve({ data: [] }),
        isSuperAdmin ? getAllProfilesForAdmin() : Promise.resolve({ data: [] }),
        isSuperAdmin ? fetchAdminAuditLogs() : Promise.resolve(getAdminAuditLogs()),
      ]);
      if (catRes.data) setCategories(catRes.data);
      if (cRes.data) setContests(cRes.data);
      if (pRes.data) setPendingApplications(pRes.data);
      if (nRes.notifications) setSystemNotifications(nRes.notifications);
      if (fRes.data) setFraudFlags(fRes.data);
      if (uRes.data) setUsersList(uRes.data);
      setAuditLogs(logsRes);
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
      showToast(
        newVisibility === 'private' ? 'Contest hidden from public feed' : 'Contest is now public'
      );
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleDuplicateContest = async (c: Contest) => {
    setActionLoading(true);
    const { data, error } = await duplicateContest(c.id);
    if (!error && data) {
      showToast(`Cloned "${data.title}" as private draft.`);
      loadAdminData();
    } else {
      showToast(error || 'Failed to duplicate contest.');
    }
    setActionLoading(false);
  };

  const handleConfirmModeration = async (payload: ModerationConfirmPayload) => {
    if (!moderationTarget) return;
    const target = moderationTarget.participant;
    setActionLoading(true);
    const { error } = await moderateParticipant({
      id: target.id,
      status: payload.status,
      adminNote: payload.adminNote,
      trustDelta: payload.trustDelta,
      notify: payload.notify,
    });
    if (!error) {
      logAdminAction({
        actor_id: user?.id || 'studio',
        actor_role: profile?.role || 'moderator',
        action: `application_${payload.status}`,
        target_type: 'participant',
        target_id: target.id,
        details: {
          trustDelta: payload.trustDelta,
          notified: Boolean(payload.notify),
        },
      });
      showToast(
        payload.status === 'approved'
          ? 'Entry approved and participant notified.'
          : payload.status === 'waitlisted'
          ? 'Moved to priority waitlist and notified.'
          : 'Entry removed and notification sent.'
      );
      setModerationTarget(null);
      loadAdminData();
    } else {
      showToast(error);
    }
    setActionLoading(false);
  };

  const handleSendCustomNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRecipient = noticeRecipient.trim().replace(/^@/, '');
    if (!cleanRecipient || !noticeTitle.trim() || !noticeBody.trim()) {
      showToast('Enter recipient @username, title, and message.');
      return;
    }
    setActionLoading(true);
    const { error } = await sendSystemNotification({
      recipientUsername: cleanRecipient,
      type: noticeTrustDelta < 0 ? 'trust_adjusted' : 'system',
      title: noticeTitle.trim(),
      body: noticeBody.trim(),
      contestId: noticeContestId || null,
      trustDelta: noticeTrustDelta !== 0 ? noticeTrustDelta : undefined,
    });
    if (!error) {
      showToast(`System notification delivered to @${cleanRecipient}.`);
      setNoticeRecipient('');
      setNoticeTitle('');
      setNoticeBody('');
      setNoticeTrustDelta(0);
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

    const q = contestSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        const hay = `${c.title} ${c.description || ''} ${c.categories?.name || ''} ${(c.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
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
  }, [contests, contestFilter, contestSearch, isPartnerRole, isSuperAdmin, profile]);

  if (!isInitialized || (hasAccess && loading)) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Studio" backHref="/" />
        <div className="flex-1 flex items-center justify-center py-24">
          <LoadingSpinner size="lg" />
        </div>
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
              <Link
                href="/auth"
                className="w-full px-5 py-3 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm shadow-md transition-colors text-center"
              >
                Sign in with Authorized Account
              </Link>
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
              onClick={() => setActiveTab('notifications')}
              className={`py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'notifications'
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Bell size={15} />
              <span>Notifications ({systemNotifications.length})</span>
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

        {activeTab === 'contests' && !isBizPartner && (
          <AdminContestsTab
            contests={displayedContests}
            contestFilter={contestFilter}
            onFilterChange={setContestFilter}
            contestSearch={contestSearch}
            onSearchChange={setContestSearch}
            isSuperAdmin={isSuperAdmin}
            actionLoading={actionLoading}
            onEdit={setEditingContest}
            onDuplicate={handleDuplicateContest}
            onToggleFreeze={handleToggleFreeze}
            onToggleHide={handleToggleHide}
          />
        )}

        {activeTab === 'swiss' && canSwiss && (
          <SwissRoundController
            contests={contests}
            actorId={user?.id || 'studio'}
            actorRole={profile?.role || 'admin'}
            showToast={showToast}
            onRefreshContests={loadAdminData}
          />
        )}

        {activeTab === 'analytics' && canAnalytics && (
          <AnalyticsInsightsPanel viewerRole={profile?.role} />
        )}

        {activeTab === 'participants' && canModerate && (
          <AdminParticipantsTab
            pendingApplications={pendingApplications}
            actionLoading={actionLoading}
            onSelectTarget={setModerationTarget}
          />
        )}

        {activeTab === 'notifications' && canModerate && (
          <AdminNotificationsTab
            contests={contests}
            systemNotifications={systemNotifications}
            noticeRecipient={noticeRecipient}
            onRecipientChange={setNoticeRecipient}
            noticeContestId={noticeContestId}
            onContestIdChange={setNoticeContestId}
            noticeTrustDelta={noticeTrustDelta}
            onTrustDeltaChange={setNoticeTrustDelta}
            noticeTitle={noticeTitle}
            onTitleChange={setNoticeTitle}
            noticeBody={noticeBody}
            onBodyChange={setNoticeBody}
            actionLoading={actionLoading}
            onSubmit={handleSendCustomNotice}
          />
        )}

        {activeTab === 'flags' && canModerate && (
          <AdminFlagsTab
            fraudFlags={fraudFlags}
            actionLoading={actionLoading}
            onResolveFlag={handleResolveFlag}
          />
        )}

        {activeTab === 'users' && isSuperAdmin && (
          <AdminUsersTab
            usersList={usersList}
            viewerRole={profile?.role}
            actionLoading={actionLoading}
            onUpdateRole={handleUpdateRole}
            onUpdateSubscriptionTier={handleUpdateSubscriptionTier}
          />
        )}

        {activeTab === 'audit' && isSuperAdmin && <AdminAuditTab auditLogs={auditLogs} />}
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

      <ModerationActionModal
        participant={moderationTarget?.participant ?? null}
        initialPreset={moderationTarget?.preset ?? 'approve_entry'}
        submitting={actionLoading}
        onClose={() => setModerationTarget(null)}
        onConfirm={handleConfirmModeration}
      />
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
