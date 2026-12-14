"use client";

import React from 'react';
import Link from 'next/link';
import { FileText, Vote, Bookmark, ArrowRight } from 'lucide-react';
import { LazyImage } from '@/components/common/LazyImage';
import { PrivacyDemographicsPanel } from './PrivacyDemographicsPanel';
import { NotificationList } from '@/components/notifications/NotificationList';
import type { SystemNotification } from '@/services/notificationService';

export interface ApplicationItem {
  id: string;
  contestId: string;
  contestTitle: string;
  rankText?: string;
  status:
    | 'voting'
    | 'completed'
    | 'approved'
    | 'pending'
    | 'rejected'
    | 'waitlisted'
    | 'eliminated'
    | 'winner'
    | string;
  adminNote?: string | null;
  photoUrl?: string | null;
  placeholderColor?: string;
}

export interface VoteItem {
  id: string;
  contestId: string;
  contestTitle: string;
  dateText: string;
  photoUrl?: string | null;
}

export interface SubscriptionItem {
  id: string;
  contestId: string;
  contestTitle: string;
  metaText: string;
  statusText: string;
  statusType?: 'voting' | 'registration' | 'completed' | string;
  photoUrl?: string | null;
}

export type ProfileTabKey =
  | 'applications'
  | 'votes'
  | 'subscriptions'
  | 'notifications'
  | 'privacy';

export interface ProfileTabsProps {
  activeTab: ProfileTabKey;
  onTabChange: (tab: ProfileTabKey) => void;
  applications: ApplicationItem[];
  votes: VoteItem[];
  subscriptions: SubscriptionItem[];
  notifications?: SystemNotification[];
  unreadNotificationsCount?: number;
  onMarkNotificationRead?: (id: string) => void;
  onMarkAllNotificationsRead?: () => void;
  userId?: string;
}

export function ProfileTabs({
  activeTab,
  onTabChange,
  applications,
  votes,
  subscriptions,
  notifications = [],
  unreadNotificationsCount = 0,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  userId,
}: ProfileTabsProps) {
  const renderStatusLabel = (status: string) => {
    switch (status.toLowerCase()) {
      case 'voting':
      case 'active':
        return (
          <span className="shrink-0 text-xs font-semibold text-accent whitespace-nowrap">
            Voting
          </span>
        );
      case 'winner':
      case 'victory':
        return (
          <span className="shrink-0 text-xs font-bold text-accent-soft whitespace-nowrap">
            Winner
          </span>
        );
      case 'approved':
        return (
          <span className="shrink-0 text-xs font-semibold text-accent-soft whitespace-nowrap">
            Approved
          </span>
        );
      case 'registration':
        return (
          <span className="shrink-0 text-xs font-semibold text-side-b whitespace-nowrap">
            Registration
          </span>
        );
      case 'waitlisted':
        return (
          <span className="shrink-0 text-xs font-semibold text-side-b whitespace-nowrap">
            Waitlist
          </span>
        );
      case 'rejected':
        return (
          <span className="shrink-0 text-xs font-semibold text-danger whitespace-nowrap">
            Removed
          </span>
        );
      case 'eliminated':
        return (
          <span className="shrink-0 text-xs font-medium text-muted whitespace-nowrap">
            Eliminated
          </span>
        );
      case 'pending':
        return (
          <span className="shrink-0 text-xs font-medium text-muted whitespace-nowrap">
            Under review
          </span>
        );
      default:
        return (
          <span className="shrink-0 text-xs font-medium text-muted capitalize whitespace-nowrap">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="w-full flex flex-col">
      {/* Tabs Navigation Bar — horizontally scrollable on narrow phones */}
      <div
        className="flex border-b border-line mb-4 overflow-x-auto no-scrollbar"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'applications'}
          onClick={() => onTabChange('applications')}
          className={`shrink-0 px-3.5 sm:px-5 lg:px-6 text-center py-3 font-semibold text-sm sm:text-[15px] transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'applications'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          Entries ({applications.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'votes'}
          onClick={() => onTabChange('votes')}
          className={`shrink-0 px-3.5 sm:px-5 lg:px-6 text-center py-3 font-semibold text-sm sm:text-[15px] transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'votes'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          Votes ({votes.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'subscriptions'}
          onClick={() => onTabChange('subscriptions')}
          className={`shrink-0 px-3.5 sm:px-5 lg:px-6 text-center py-3 font-semibold text-sm sm:text-[15px] transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'subscriptions'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          Saved ({subscriptions.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'notifications'}
          onClick={() => onTabChange('notifications')}
          className={`shrink-0 px-3.5 sm:px-5 lg:px-6 text-center py-3 font-semibold text-sm sm:text-[15px] transition-colors border-b-2 cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeTab === 'notifications'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          <span>Inbox</span>
          {unreadNotificationsCount > 0 ? (
            <span className="text-xs font-bold text-accent tabular-nums">
              ({unreadNotificationsCount})
            </span>
          ) : notifications.length > 0 ? (
            <span className="text-xs text-muted tabular-nums">
              ({notifications.length})
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'privacy'}
          onClick={() => onTabChange('privacy')}
          className={`shrink-0 px-3.5 sm:px-5 lg:px-6 text-center py-3 font-semibold text-sm sm:text-[15px] transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'privacy'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          Privacy &amp; Data
        </button>
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'applications' &&
          (applications.length === 0 ? (
            <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto text-muted">
                <FileText size={20} />
              </div>
              <p className="text-sm text-muted">
                No entries yet. Submit an application in open contests.
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-soft transition-colors"
              >
                <span>Browse contests</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 card-gap">
              {applications.map((item) => (
                <Link
                  key={item.id}
                  href={`/contest/${item.contestId}`}
                  className="bg-surface border border-line hover:border-line-strong rounded-2xl p-3.5 flex items-center justify-between gap-3.5 transition-all active:scale-[0.99] group"
                >
                  <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 border border-line bg-surface-2 flex items-center justify-center">
                    <LazyImage
                      src={item.photoUrl}
                      alt={item.contestTitle}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform"
                      fallbackText={item.contestTitle}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm sm:text-[15px] font-bold text-ink font-display truncate leading-snug">
                      {item.contestTitle}
                    </h2>
                    {item.rankText && (
                      <p className="text-xs text-muted truncate mt-0.5">{item.rankText}</p>
                    )}
                    {item.adminNote &&
                      (item.status === 'rejected' || item.status === 'waitlisted') && (
                        <p
                          className={`text-[11px] line-clamp-2 mt-1 leading-snug ${
                            item.status === 'rejected' ? 'text-danger/90' : 'text-side-b'
                          }`}
                        >
                          {item.adminNote}
                        </p>
                      )}
                  </div>

                  {renderStatusLabel(item.status)}
                </Link>
              ))}
            </div>
          ))}

        {activeTab === 'votes' &&
          (votes.length === 0 ? (
            <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto text-muted">
                <Vote size={20} />
              </div>
              <p className="text-sm text-muted">
                No votes cast yet. Vote in battles to strengthen your Trust Tier.
              </p>
              <Link
                href="/?tab=battles"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-soft transition-colors"
              >
                <span>Vote in battles</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 card-gap">
              {votes.map((vote) => (
                <Link
                  key={vote.id}
                  href={`/contest/${vote.contestId}`}
                  className="bg-surface border border-line hover:border-line-strong rounded-2xl p-3.5 flex items-center justify-between gap-3.5 transition-all active:scale-[0.99] group"
                >
                  <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 border border-line bg-surface-2 flex items-center justify-center">
                    <LazyImage
                      src={vote.photoUrl}
                      alt={vote.contestTitle}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform"
                      fallbackText={vote.contestTitle}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm sm:text-[15px] font-bold text-ink font-display truncate leading-snug">
                      {vote.contestTitle}
                    </h2>
                    <p className="text-xs text-muted truncate mt-0.5">{vote.dateText}</p>
                  </div>

                  <span className="shrink-0 text-xs font-semibold text-accent whitespace-nowrap">
                    Voted
                  </span>
                </Link>
              ))}
            </div>
          ))}

        {activeTab === 'subscriptions' &&
          (subscriptions.length === 0 ? (
            <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto text-muted">
                <Bookmark size={20} />
              </div>
              <p className="text-sm text-muted">No saved battles or contests yet.</p>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-soft transition-colors"
              >
                <span>Find contests</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 card-gap">
              {subscriptions.map((sub) => (
                <Link
                  key={sub.id}
                  href={`/contest/${sub.contestId}`}
                  className="bg-surface border border-line hover:border-line-strong rounded-2xl p-3.5 flex items-center justify-between gap-3.5 transition-all active:scale-[0.99] group"
                >
                  <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 border border-line bg-surface-2 flex items-center justify-center">
                    <LazyImage
                      src={sub.photoUrl}
                      alt={sub.contestTitle}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform"
                      fallbackText={sub.contestTitle}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm sm:text-[15px] font-bold text-ink font-display truncate leading-snug">
                      {sub.contestTitle}
                    </h2>
                    <p className="text-xs text-muted truncate mt-0.5">{sub.metaText}</p>
                  </div>

                  {renderStatusLabel(sub.statusText)}
                </Link>
              ))}
            </div>
          ))}

        {activeTab === 'notifications' && (
          <NotificationList
            notifications={notifications}
            unreadCount={unreadNotificationsCount}
            onMarkRead={onMarkNotificationRead}
            onMarkAllRead={onMarkAllNotificationsRead}
          />
        )}

        {activeTab === 'privacy' && userId && (
          <PrivacyDemographicsPanel userId={userId} />
        )}
      </div>
    </div>
  );
}

export default ProfileTabs;
