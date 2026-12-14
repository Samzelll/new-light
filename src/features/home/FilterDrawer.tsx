"use client";

import React from 'react';
import { Bookmark, Check, SlidersHorizontal, Star, X } from 'lucide-react';
import type { Contest } from '@/services/contestService';
import { ContestSearchInput } from '@/components/search/ContestSearchInput';
import {
  ALL_TAGS,
  CONTEST_STATUSES,
  CONTEST_TYPES,
  type SortMode,
} from './contestCatalogMappers';

export interface FilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onRunSearch: (query: string) => void;
  onSelectSuggestedContest: (contestId: string) => void;
  contests: Contest[];
  filterableContests: Contest[];
  subscriptions: string[];
  sortBy: SortMode;
  onSortByChange: (val: SortMode) => void;
  onlySubscribed: boolean;
  onToggleSubscribed: () => void;
  selectedContestId: string | null;
  onSelectContestId: (contestId: string | null) => void;
  onClearSelectedContest: () => void;
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  selectedTypes: string[];
  onToggleType: (typeId: string) => void;
  selectedStatuses: string[];
  onToggleStatus: (statusId: string) => void;
  onReset: () => void;
  onApply: () => void;
}

export function FilterDrawer({
  isOpen,
  onClose,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onRunSearch,
  onSelectSuggestedContest,
  contests,
  filterableContests,
  subscriptions,
  sortBy,
  onSortByChange,
  onlySubscribed,
  onToggleSubscribed,
  selectedContestId,
  onSelectContestId,
  onClearSelectedContest,
  selectedTags,
  onToggleTag,
  selectedTypes,
  onToggleType,
  selectedStatuses,
  onToggleStatus,
  onReset,
  onApply,
}: FilterDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-scrim backdrop-blur-[2px] flex justify-end animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg lg:max-w-none lg:w-[24rem] h-dvh bg-surface-2 border-l border-line flex flex-col shadow-2xl animate-fade-in pt-[env(safe-area-inset-top,0px)]"
        role="dialog"
        aria-modal="true"
        aria-label="Search and filters"
      >
        <div className="flex shrink-0 items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={17} className="text-accent" strokeWidth={2.2} />
            <h3 className="text-title font-display font-semibold text-ink">Filter &amp; Sort</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="w-10 h-10 -mr-1.5 rounded-full text-muted hover:bg-surface hover:text-ink flex items-center justify-center transition-colors"
          >
            <X size={18} strokeWidth={2.4} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 thin-scroll">
          <div>
            <label className="text-xs font-medium text-faint block mb-2">Keywords</label>
            <ContestSearchInput
              inputRef={searchInputRef}
              value={searchQuery}
              onChange={onSearchQueryChange}
              onSubmit={onRunSearch}
              onSelectTag={onRunSearch}
              onSelectContest={onSelectSuggestedContest}
              contests={contests}
              variant="drawer"
              placeholder="Search by contest name or #tag..."
            />
          </div>

          <div>
            <label className="text-xs font-medium text-faint block mb-2">Sort By</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
              {(
                [
                  { id: 'popular', label: 'Popular' },
                  { id: 'newest', label: 'Newest' },
                  { id: 'for_you', label: 'For You' },
                  { id: 'ending_soon', label: 'Ending Soon' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSortByChange(opt.id)}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors text-center whitespace-nowrap ${
                    sortBy === opt.id
                      ? 'border border-accent bg-accent/15 text-accent-soft'
                      : 'bg-surface text-muted hover:text-ink border border-line'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleSubscribed}
            role="switch"
            aria-checked={onlySubscribed}
            className="w-full flex items-center justify-between p-3.5 rounded-xl bg-surface border border-line text-left hover:border-line-strong transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <Star
                size={16}
                className={onlySubscribed ? 'text-accent fill-accent' : 'text-muted'}
              />
              <div>
                <div className="text-sm font-semibold text-ink">My Subscriptions</div>
                <div className="text-xs text-muted">
                  {subscriptions.length > 0
                    ? `${subscriptions.length} saved contest${subscriptions.length === 1 ? '' : 's'}`
                    : 'Only followed contests'}
                </div>
              </div>
            </div>
            <div
              className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                onlySubscribed ? 'bg-accent' : 'bg-surface-2 border border-line'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-ink transition-transform ${
                  onlySubscribed ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </div>
          </button>

          {filterableContests.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-faint">Vote in Contest</label>
                {selectedContestId && (
                  <button
                    type="button"
                    onClick={onClearSelectedContest}
                    className="text-[11px] font-semibold text-accent hover:text-accent-soft cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSelectContestId(null)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    !selectedContestId
                      ? 'border border-accent bg-accent/15 text-accent-soft'
                      : 'bg-surface text-muted hover:text-ink border border-line'
                  }`}
                >
                  All contests
                </button>

                {filterableContests.map((c) => {
                  const isChosen = selectedContestId === c.id;
                  const isSavedItem = subscriptions.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectContestId(isChosen ? null : c.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 max-w-full cursor-pointer ${
                        isChosen
                          ? 'border border-accent bg-accent/15 text-accent-soft'
                          : 'bg-surface text-muted hover:text-ink border border-line'
                      }`}
                    >
                      {isSavedItem && (
                        <Bookmark size={11} className="text-accent fill-accent shrink-0" />
                      )}
                      <span className="truncate">{c.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-faint block mb-2">Categories</label>
            <div className="flex flex-wrap gap-2">
              {ALL_TAGS.map((tag) => {
                const isSelected = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onToggleTag(tag)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border border-accent bg-accent/15 text-accent-soft'
                        : 'bg-surface text-muted hover:text-ink border border-line'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-faint block mb-2">Formats</label>
            <div className="grid grid-cols-2 gap-2">
              {CONTEST_TYPES.map((t) => {
                const isSelected = selectedTypes.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onToggleType(t.id)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold text-left flex items-center justify-between transition-colors ${
                      isSelected
                        ? 'border border-accent bg-accent/15 text-accent-soft'
                        : 'bg-surface text-muted border border-line hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{t.label}</span>
                    {isSelected && (
                      <Check size={14} strokeWidth={2.5} className="text-accent shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-faint block mb-2">Status</label>
            <div className="grid grid-cols-3 gap-2">
              {CONTEST_STATUSES.map((s) => {
                const isSelected = selectedStatuses.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onToggleStatus(s.id)}
                    className={`py-2.5 px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border border-accent bg-accent/15 text-accent-soft'
                        : 'bg-surface text-muted border border-line hover:text-ink'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="shrink-0 flex gap-2.5 px-5 py-4 border-t border-line bg-surface-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onReset}
            className="flex-1 h-11 px-4 rounded-xl bg-surface hover:bg-bg border border-line text-muted hover:text-ink font-semibold text-sm transition-colors"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onApply}
            className="flex-1 h-11 px-4 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm shadow-md transition-colors"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
