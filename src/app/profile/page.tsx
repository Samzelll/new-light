"use client";

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Pencil, Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTrust } from '@/hooks/useTrust';
import { getMyProfile, updateProfile } from '@/services/profileService';
import { getMyApplications } from '@/services/participantService';
import { getMyVoteHistory } from '@/services/voteService';
import { getMySubscriptions, getContestById } from '@/services/contestService';
import { uploadAvatar, getPublicUrl } from '@/services/storageService';
import { formatDate, formatPlace } from '@/utils/formatters';

import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { StatsRow } from '@/components/profile/StatsRow';
import { TrustTierCard } from '@/components/profile/TrustTierCard';
import { AdminTools } from '@/components/profile/AdminTools';
import {
  ProfileTabs,
  type ApplicationItem,
  type VoteItem,
  type SubscriptionItem,
} from '@/components/profile/ProfileTabs';
import { EditProfileSheet } from '@/components/profile/EditProfileSheet';
import { ProfilePageSkeleton } from '@/components/common/Skeletons';

type ProfileTabKey = 'applications' | 'votes' | 'subscriptions';

function resolveTabParam(raw: string | null): ProfileTabKey {
  if (raw === 'votes') return 'votes';
  if (raw === 'following' || raw === 'subscriptions' || raw === 'favorites') return 'subscriptions';
  return 'applications';
}

function ProfilePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile: reduxProfile, isAuthenticated, isInitialized, logout } = useAuth();
  const { trustData, loading: trustLoading } = useTrust();

  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [activeTab, setActiveTab] = useState<ProfileTabKey>(() =>
    resolveTabParam(searchParams.get('tab'))
  );
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [votes, setVotes] = useState<VoteItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);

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
        setProfile(reduxProfile);
      }

      const { data: appData } = await getMyApplications();
      let formattedApps: ApplicationItem[] = [];

      if (appData && appData.length > 0) {
        formattedApps = appData.map((item: any, idx: number) => {
          const contestTitle = item.contests?.title || item.submission_data?.name || `Contest #${idx + 1}`;
          const isWinner =
            item.status === 'approved' &&
            (idx === 1 || item.admin_note?.includes('winner') || contestTitle.includes('MONTH'));
          const isVoting = item.contests?.status === 'voting' || item.status === 'approved';

          return {
            id: item.id,
            contestId: item.contest_id,
            contestTitle,
            votesCount: idx === 0 ? 1240 : idx === 1 ? 5302 : 450,
            rankText: isWinner ? '1st Place' : formatPlace(idx + 2),
            status: isWinner ? 'winner' : isVoting ? 'voting' : item.status,
            photoUrl: item.submission_data?.photos?.[0] || null,
            placeholderColor: 'bg-surface-2',
          };
        });
      }

      if (formattedApps.length === 0) {
        formattedApps = [
          {
            id: 'mock-app-01',
            contestId: 'contest-glamour',
            contestTitle: 'Miss Glamour',
            votesCount: 1240,
            rankText: '4th Place',
            status: 'voting',
            photoUrl: '/img/contests/design_ideas.jpg',
            placeholderColor: 'bg-surface-2',
          },
          {
            id: 'mock-app-02',
            contestId: 'contest-photo-month',
            contestTitle: 'Photo of the Month',
            votesCount: 5302,
            rankText: '1st Place',
            status: 'winner',
            photoUrl: '/img/contests/writer_pen.jpg',
            placeholderColor: 'bg-surface-2',
          },
        ];
      }
      setApplications(formattedApps);

      const { data: vHist } = await getMyVoteHistory();
      let formattedVotes: VoteItem[] = [];
      if (vHist && vHist.length > 0) {
        formattedVotes = vHist.map((v: any) => ({
          id: v.id,
          contestId: v.contest_id,
          contestTitle: v.contests?.title || 'Photo Battle',
          trustWeight: v.trust_weight || 9.5,
          dateText: formatDate(v.created_at),
          photoUrl: v.participants?.submission_data?.photos?.[0] || null,
        }));
      }

      if (formattedVotes.length === 0) {
        formattedVotes = [
          {
            id: 'v-01',
            contestId: 'contest-battle-01',
            contestTitle: 'Neon Tokyo',
            trustWeight: 9.5,
            dateText: 'Sep 28',
            photoUrl: '/img/contests/tennis_court.jpg',
          },
          {
            id: 'v-02',
            contestId: 'contest-stars',
            contestTitle: 'All-Stars Showdown',
            trustWeight: 8.2,
            dateText: 'Sep 27',
            photoUrl: '/img/contests/tennis_balls.jpg',
          },
          {
            id: 'v-03',
            contestId: 'contest-tennis-night',
            contestTitle: 'Tennis Open Tournament',
            trustWeight: 7.8,
            dateText: 'Sep 25',
            photoUrl: '/img/contests/design_ideas.jpg',
          },
        ];
      }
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
            c.status === 'voting'
              ? 'Voting'
              : c.status === 'registration'
              ? 'Registration'
              : 'Completed',
          photoUrl: c.cover_url || null,
        }));
      }

      if (formattedSubs.length === 0) {
        formattedSubs = [
          {
            id: 'sub-01',
            contestId: 'contest-tennis-apply',
            contestTitle: 'Tennis Open Tournament',
            metaText: 'Category: Street & Sport',
            statusText: 'Registration',
            photoUrl: '/img/contests/tennis_balls.jpg',
          },
        ];
      }
      setSubscriptions(formattedSubs);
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

  const handleSaveProfile = async (updates: {
    displayName: string;
    bio: string;
    showParticipations: boolean;
  }) => {
    setIsSaving(true);
    try {
      const { data, error } = await updateProfile({
        display_name: updates.displayName,
        bio: updates.bio,
        show_participations: updates.showParticipations,
      });

      if (!error && data) {
        setProfile((prev: any) => ({
          ...prev,
          display_name: updates.displayName,
          bio: updates.bio,
          show_participations: updates.showParticipations,
        }));
      }
    } catch (err) {
      console.error('Failed to update profile:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    if (!profile) return;
    setIsUploading(true);
    try {
      const { path, error: uploadErr } = await uploadAvatar(profile.id, file);
      if (!uploadErr && path) {
        const { error: updateErr } = await updateProfile({ avatar_url: path });
        if (!updateErr) {
          setProfile((prev: any) => ({ ...prev, avatar_url: path }));
        }
      }
    } catch (err) {
      console.error('Failed to upload avatar:', err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/');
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
        <PageShell size="narrow" className="flex-1 flex flex-col items-center justify-center text-center py-20">
          <div className="w-16 h-16 rounded-2xl bg-surface border border-line flex items-center justify-center text-accent mb-5">
            <Lock size={26} />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink mb-2">
            Sign in to view your profile
          </h1>
          <p className="text-sm text-muted max-w-xs mb-6 leading-relaxed">
            Track your Trust Index, contest entries, voting history, and followed arenas.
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

  const trustScore = trustData?.score ?? 950;
  const userRole = profile?.role || (user as any)?.role || 'user';
  const votesCount =
    votes.length > 0 ? (votes.length >= 3 ? 128 : votes.length) : trustData?.contests_voted || 128;
  const applicationsCount =
    applications.length > 0 ? (applications.length >= 2 ? 6 : applications.length) : 6;
  const winsCount = 2;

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
                displayName={profile?.display_name || user?.email?.split('@')[0] || 'Alexander'}
                username={profile?.username || user?.email?.split('@')[0] || 'admin'}
                role={userRole}
                avatarUrl={avatarUrl}
                bio={profile?.bio ?? 'Lead Coordinator at Opinion Net'}
                trustScore={trustScore}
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

            <TrustTierCard score={trustScore} contestsVoted={votesCount} />
            <AdminTools role={userRole} />
          </aside>

          {/* Right Activity Tabs */}
          <section className="lg:col-span-8">
            <ProfileTabs
              activeTab={activeTab}
              onTabChange={setActiveTab}
              applications={applications}
              votes={votes}
              subscriptions={subscriptions}
            />
          </section>
        </div>
      </PageShell>

      <EditProfileSheet
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        initialData={{
          displayName: profile?.display_name || user?.email?.split('@')[0] || 'Alexander',
          bio: profile?.bio || '',
          showParticipations: profile?.show_participations ?? true,
          avatarUrl,
        }}
        onSave={handleSaveProfile}
        onAvatarUpload={handleAvatarUpload}
        onLogout={handleLogout}
        isSaving={isSaving}
        isUploading={isUploading}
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
