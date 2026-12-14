"use client";

import React from 'react';
import Link from 'next/link';
import {
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Play,
  Search,
  Snowflake,
} from 'lucide-react';
import { LazyImage } from '@/components/common/LazyImage';
import type { Contest } from '@/services/contestService';

export type ContestFilterMode =
  | 'all'
  | 'active'
  | 'registration'
  | 'frozen'
  | 'hidden'
  | 'completed';

interface AdminContestsTabProps {
  contests: Contest[];
  contestFilter: ContestFilterMode;
  onFilterChange: (mode: ContestFilterMode) => void;
  contestSearch: string;
  onSearchChange: (q: string) => void;
  isSuperAdmin: boolean;
  actionLoading: boolean;
  onEdit: (contest: Contest) => void;
  onDuplicate: (contest: Contest) => void;
  onToggleFreeze: (contest: Contest) => void;
  onToggleHide: (contest: Contest) => void;
}

const FILTERS: Array<{ id: ContestFilterMode; label: string }> = [
  { id: 'all', label: 'All Contests' },
  { id: 'active', label: 'Active Voting' },
  { id: 'registration', label: 'Registration' },
  { id: 'frozen', label: 'Frozen' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'completed', label: 'Completed' },
];

export function AdminContestsTab({
  contests,
  contestFilter,
  onFilterChange,
  contestSearch,
  onSearchChange,
  isSuperAdmin,
  actionLoading,
  onEdit,
  onDuplicate,
  onToggleFreeze,
  onToggleHide,
}: AdminContestsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onFilterChange(f.id)}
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

        <div className="relative w-full md:w-64 shrink-0">
          <Search
            size={14}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
          />
          <input
            type="search"
            value={contestSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search studio contests..."
            className="w-full rounded-xl bg-surface border border-line pl-9 pr-3.5 py-2 text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 card-gap">
        {contests.length === 0 ? (
          <div className="p-10 text-center bg-surface rounded-2xl border border-line text-muted text-sm">
            No contests matching the selected filter.
          </div>
        ) : (
          contests.map((c) => {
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

                    <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-faint tabular-nums">
                      <span>
                        {c.participants_count ?? 0}
                        {c.max_participants ? ` / ${c.max_participants}` : ''} entries
                      </span>
                      <span>·</span>
                      <span>{c.votes_count ?? 0} votes</span>
                      <span>·</span>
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
                    onClick={() => onEdit(c)}
                    className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-xs flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                  >
                    <Edit3 size={13} />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => onDuplicate(c)}
                    aria-label="Duplicate contest"
                    title="Duplicate as private draft"
                    className="w-9 h-9 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink flex items-center justify-center transition-colors border border-line"
                  >
                    <Copy size={14} />
                  </button>

                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => onToggleFreeze(c)}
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
                      onClick={() => onToggleHide(c)}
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
  );
}
