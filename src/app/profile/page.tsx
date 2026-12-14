"use client";

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Pencil, Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTrust } from '@/hooks/useTrust';
import { getMyProfile, updateProfile, type Profile } from '@/services/profileService';
import { getMyApplications } from '@/services/participantService';
import { getMyVoteHistory } from '@/services/voteService';
import { getMySubscriptions, getContestById } from '@/services/contestService';
import {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type SystemNotification,
} from '@/services/notificationService';
import { uploadAvatar, getPublicUrl } from '@/services/storageService';
import { formatDate } from '@/utils/formatters';

import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { StatsRow } from '@/components/profile/StatsRow';
import { AdminTools } from '@/components/profile/AdminTools';
import {
  ProfileTabs,
  type ApplicationItem,
  type VoteItem,
  type SubscriptionItem,
  type ProfileTabKey,
} from '@/components/profile/ProfileTabs';
import { EditProfileSheet, type EditProfileSavePayload } from '@/components/profile/EditProfileSheet';
import { ProfilePageSkeleton } from '@/components/common/Skeletons';

function resolveTabParam(raw: string | null): ProfileTabKey {
  if (raw === 'votes') return 'votes';
  if (raw === 'following' || raw === 'subscriptions' || raw === 'favorites') return 'subscriptions';
  if (raw === 'notifications' || raw === 'inbox') return 'notifications';
  if (raw === 'privacy' || raw === 'data') return 'privacy';
  return 'applications';
}

function ProfilePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile: reduxProfile, isAuthenticated, isInitialized, syncProfile, logout } = useAuth();
  const { trustData, loading: trustLoading } = useTrust();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [activeTab, setActiveTab] = useState<ProfileTabKey>(() =>
    resolveTabParam(searchParams.get('tab'))
  );
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [votes, setVotes] = useState<VoteItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (param) {
      setActiveTab(resolveTabParam(param));
    }
  }, [searchParams]);

  const loadData = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const { data: prof } = await getMyProfile();
      if (prof) {
        setProfile(prof);
      } else if (reduxProfile) {
        setProfile(reduxProfile as Profile);
      }

      const { data: appData } = await getMyApplications();
      const formattedApps: ApplicationItem[] = (appData || []).map((item: any, idx: number) => {
        const contestTitle =
          item.contests?.title || item.submission_data?.name || `Contest #${idx + 1}`;
        const rawStatus = String(item.status || 'pending').toLowerCase();
        const contestStatus = String(item.contests?.status || '').toLowerCase();
        const isWinner =
          rawStatus === 'approved' &&
          Boolean(item.admin_note?.toLowerCase().includes('winner'));

        let displayStatus: string = rawStatus;
        let rankText = 'Contest entry';

        if (rawStatus === 'rejected') {
          displayStatus = 'rejected';
          rankText = 'Removed during review';
        } else if (rawStatus === 'waitlisted') {
          displayStatus = 'waitlisted';
          rankText = 'Priority waitlist';
        } else if (rawStatus === 'eliminated') {
          displayStatus = 'eliminated';
          rankText = 'Eliminated';
        } else if (rawStatus === 'pending') {
          displayStatus = 'pending';
          rankText = 'Under review';
        } else if (isWinner) {
          displayStatus = 'winner';
          rankText = 'Winner';
        } else if (contestStatus === 'completed') {
          displayStatus = 'completed';
          rankText = 'Finalist';
        } else if (contestStatus === 'voting' || contestStatus === 'active') {
          displayStatus = 'voting';
          rankText = 'Active entry';
        } else {
          displayStatus = 'approved';
          rankText = 'Approved entry';
        }

        return {
          id: item.id,
          contestId: item.contest_id,
          contestTitle,
          rankText,
          status: displayStatus,
          adminNote: item.admin_note || null,
          photoUrl: item.submission_data?.photos?.[0] || null,
          placeholderColor: 'bg-surface-2',
        };
      });
      setApplications(formattedApps);

      const { data: vHist } = await getMyVoteHistory();
      const formattedVotes: VoteItem[] = (vHist || []).map((v: any) => ({
        id: v.id,
        contestId: v.contest_id,
        contestTitle: v.contests?.title || 'Opinion Battle',
        dateText: formatDate(v.created_at),
        photoUrl: v.participants?.submission_data?.photos?.[0] || null,
      }));
      setVotes(formattedVotes);

      const { data: subIds } = await getMySubscriptions();
      let formattedSubs: SubscriptionItem[] = [];
      if (subIds && subIds.length > 0) {
        const details = await Promise.all(
          subIds.map(async (id: string) => {
            const { data } = await getContestById(id);
            return data;
          })
        );
        formattedSubs = details.filter(Boolean).map((c: any) => ({
          id: c.id,
          contestId: c.id,
          contestTitle: c.title,
          metaText: c.categories?.name ? `Category: ${c.categories.name}` : 'Followed contest',
          statusText:
            c.status === 'voting' || c.status === 'active'
              ? 'Voting'
              : c.status === 'registration'
              ? 'Registration'
              : 'Completed',
          photoUrl: c.cover_url || null,
        }));
      }
      setSubscriptions(formattedSubs);

      const notifRes = await getMyNotifications(50);
      setNotifications(notifRes.notifications);
      setUnreadNotificationsCount(notifRes.unreadCount);
    } catch (err) {
      console.warn('Error loading profile page data:', err);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, reduxProfile]);

  useEffect(() => {
    if (isInitialized) {
      if (isAuthenticated) {
        loadData();
      } else {
        setLoading(false);
      }
    }
  }, [isInitialized, isAuthenticated, loadData]);

  const handleSaveProfile = async (
    updates: EditProfileSavePayload
  ): Promise<{ error?: string | null }> => {
    setIsSaving(true);
    try {
      let uploadedAvatarPath: string | undefined;

      if (updates.avatarFile) {
        const targetId = profile?.id || user?.id || 'me';
        const { path, error: uploadErr } = await uploadAvatar(targetId, updates.avatarFile);
        if (uploadErr || !path) {
          return { error: uploadErr || 'Could not upload photo. Please try again.' };
        }
        uploadedAvatarPath = path;
      }

      const { data, error } = await updateProfile({
        display_name: updates.displayName,
        bio: updates.bio,
        show_participations: updates.showParticipations,
        ...(uploadedAvatarPath ? { avatar_url: uploadedAvatarPath } : {}),
      });

      if (error) {
        return { error };
      }

      if (data) {
        const nextAvatarUrl = uploadedAvatarPath ?? data.avatar_url ?? profile?.avatar_url ?? null;
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                display_name: updates.displayName,
                bio: updates.bio,
                show_participations: updates.showParticipations,
                avatar_url: nextAvatarUrl,
              }
            : data
        );
        syncProfile({
          display_name: updates.displayName,
          bio: updates.bio,
          show_participations: updates.showParticipations,
          avatar_url: nextAvatarUrl,
        });
      }

      return { error: null };
    } catch (err) {
      console.error('Failed to update profile:', err);
      return { error: 'Could not save profile changes. Please try again.' };
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  const handleMarkNotificationRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    setUnreadNotificationsCount((prev) => Math.max(0, prev - 1));
    await markNotificationRead(id);
  };

  const handleMarkAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadNotificationsCount(0);
    await markAllNotificationsRead();
  };

  if (loading || (isInitialized && isAuthenticated && trustLoading)) {
    return (
      <div className="min-h-screen bg-bg text-ink">
        <PageHeader title="Profile" backHref="/" />
        <div className="flex justify-center">
          <ProfilePageSkeleton />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Profile" backHref="/" />
        <PageShell
          size="narrow"
          className="flex-1 flex flex-col items-center justify-center text-center py-20"
        >
          <div className="w-16 h-16 rounded-2xl bg-surface border border-line flex items-center justify-center text-accent mb-5">
            <Lock size={26} />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink mb-2">
            Sign in to view your profile
          </h1>
          <p className="text-sm text-muted max-w-xs mb-6 leading-relaxed">
            Track your Trust Tier, contest entries, voting history, and privacy preferences.
          </p>
          <Link
            href="/auth"
            className="w-full max-w-xs py-3.5 px-6 rounded-xl font-semibold text-sm bg-accent-solid hover:bg-accent-hover text-white shadow-lg transition-all text-center"
          >
            Sign In
          </Link>
        </PageShell>
      </div>
    );
  }

  const avatarUrl = profile?.avatar_url
    ? profile.avatar_url.startsWith('http')
      ? profile.avatar_url
      : getPublicUrl('avatars', profile.avatar_url, { width: 144, quality: 85 })
    : null;

  const trustScore = trustData?.score ?? 1;
  const trustLevel = trustData?.level ?? 'new';
  const userRole = profile?.role || reduxProfile?.role || 'user';
  const subscriptionTier = profile?.subscription_tier || 'free';
  const votesCount = Math.max(votes.length, trustData?.contests_voted || 0);
  const applicationsCount = applications.length;
  const winsCount = applications.filter((a) => a.status === 'winner').length;
  const displayName =
    profile?.display_name || user?.displayName || user?.email?.split('@')[0] || 'Member';
  const username = profile?.username || user?.email?.split('@')[0] || 'member';

  return (
    <div className="min-h-screen bg-bg text-ink selection:bg-accent/30">
      <PageHeader
        title="Profile"
        backHref="/"
        actions={
          <button
            type="button"
            onClick={() => setIsEditOpen(true)}
            aria-label="Edit Profile"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-surface text-accent hover:bg-surface-2 transition-colors"
          >
            <Pencil size={17} strokeWidth={2.2} />
          </button>
        }
      />

      {/* Dual-Mode Layout: Stacked on Mobile → Sticky Sidebar + 2-Col Activity Grid on Desktop */}
      <PageShell size="wide">
        <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-8 items-start">
          {/* Left Identity & Trust Sidebar */}
          <aside className="lg:col-span-4 lg-sticky flex flex-col card-gap">
            <div className="lg:rounded-2xl lg:bg-surface lg:border lg:border-line lg:p-6">
              <ProfileHeader
                displayName={displayName}
                username={username}
                role={userRole}
                subscriptionTier={subscriptionTier}
                avatarUrl={avatarUrl}
                bio={profile?.bio ?? undefined}
                trustScore={trustScore}
                trustLevel={trustLevel}
                onEditClick={() => setIsEditOpen(true)}
                backHref="/"
                hideTopBar
              />

              <StatsRow
                votesCount={votesCount}
                applicationsCount={applicationsCount}
                winsCount={winsCount}
              />
            </div>

            <AdminTools role={userRole} />
          </aside>

          {/* Right Activity & Privacy Tabs */}
          <section className="lg:col-span-8">
            <ProfileTabs
              activeTab={activeTab}
              onTabChange={setActiveTab}
              applications={applications}
              votes={votes}
              subscriptions={subscriptions}
              notifications={notifications}
              unreadNotificationsCount={unreadNotificationsCount}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              userId={user?.id}
            />
          </section>
        </div>
      </PageShell>

      <EditProfileSheet
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        initialData={{
          displayName,
          bio: profile?.bio || '',
          showParticipations: profile?.show_participations ?? true,
          avatarUrl,
        }}
        onSave={handleSaveProfile}
        onLogout={handleLogout}
        isSaving={isSaving}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-bg text-ink flex justify-center pt-16">
          <ProfilePageSkeleton />
        </div>
      }
    >
      <ProfilePageContent />
    </Suspense>
  );
}
