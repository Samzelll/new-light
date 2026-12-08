"use client";

import React from 'react';
import Link from 'next/link';
import { FileText, Vote, Bookmark, ArrowRight } from 'lucide-react';
import { LazyImage } from '@/components/common/LazyImage';

export interface ApplicationItem {
  id: string;
  contestId: string;
  contestTitle: string;
  votesCount?: number;
  rankText?: string;
  status: 'voting' | 'completed' | 'approved' | 'pending' | 'rejected' | string;
  photoUrl?: string | null;
  placeholderColor?: string;
}

export interface VoteItem {
  id: string;
  contestId: string;
  contestTitle: string;
  trustWeight?: number;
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

export interface ProfileTabsProps {
  activeTab: 'applications' | 'votes' | 'subscriptions';
  onTabChange: (tab: 'applications' | 'votes' | 'subscriptions') => void;
  applications: ApplicationItem[];
  votes: VoteItem[];
  subscriptions: SubscriptionItem[];
}

export function ProfileTabs({
  activeTab,
  onTabChange,
  applications,
  votes,
  subscriptions,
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
      {/* Tabs Navigation Bar */}
      <div className="flex border-b border-line mb-4" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'applications'}
          onClick={() => onTabChange('applications')}
          className={`flex-1 lg:flex-none lg:px-6 text-center py-3 font-semibold text-sm sm:text-base transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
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
          className={`flex-1 lg:flex-none lg:px-6 text-center py-3 font-semibold text-sm sm:text-base transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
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
          className={`flex-1 lg:flex-none lg:px-6 text-center py-3 font-semibold text-sm sm:text-base transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'subscriptions'
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          Saved ({subscriptions.length})
        </button>
      </div>

      {/* Tab Panels — 1 col on mobile, 2 cols on md+/desktop */}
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
                    <p className="text-xs text-muted truncate mt-0.5 tabular-nums">
                      {item.votesCount !== undefined
                        ? `${item.votesCount.toLocaleString('en-US')} votes`
                        : ''}
                      {item.votesCount !== undefined && item.rankText ? ' · ' : ''}
                      {item.rankText || ''}
                    </p>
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
                No votes cast yet. Vote in battles to build your Trust Index.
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
                    <p className="text-xs text-muted truncate mt-0.5 tabular-nums">
                      {vote.dateText}
                      {vote.trustWeight ? ` · Weight ×${vote.trustWeight}` : ''}
                    </p>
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
              <p className="text-sm text-muted">
                No saved battles or contests yet.
              </p>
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
                    <p className="text-xs text-muted truncate mt-0.5">
                      {sub.metaText}
                    </p>
                  </div>

                  {renderStatusLabel(sub.statusText)}
                </Link>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}

export default ProfileTabs;
