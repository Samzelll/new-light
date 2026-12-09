'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Hash, Search, X } from 'lucide-react';
import type { Contest } from '@/services/contestService';
import { getSearchSuggestions } from '@/lib/contestSearch';

export interface ContestSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onSelectContest: (contestId: string) => void;
  onSelectTag?: (tag: string) => void;
  contests: Contest[];
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: React.RefObject<HTMLInputElement>;
  variant?: 'drawer' | 'inline';
  ariaLabel?: string;
}

type SuggestionOption =
  | { kind: 'tag'; key: string; tag: string }
  | {
      kind: 'contest';
      key: string;
      id: string;
      title: string;
      coverUrl: string | null;
      category: string;
      statusLabel: string;
      matchedTag?: string;
    }
  | { kind: 'submit'; key: string; query: string };

export function ContestSearchInput({
  value,
  onChange,
  onSubmit,
  onSelectContest,
  onSelectTag,
  contests,
  placeholder = 'Search by contest name or #tag...',
  autoFocus = false,
  inputRef: externalRef,
  variant = 'inline',
  ariaLabel = 'Search contests by name or tag',
}: ContestSearchInputProps) {
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef || internalRef;
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});

  const trimmed = value.trim();

  const suggestions = useMemo(
    () =>
      getSearchSuggestions(contests, value, {
        maxTags: 4,
        maxContests: 5,
      }),
    [contests, value]
  );

  const flatOptions = useMemo<SuggestionOption[]>(() => {
    if (!trimmed) return [];
    const items: SuggestionOption[] = [];

    suggestions.tags.forEach((tag) => {
      items.push({ kind: 'tag', key: `tag:${tag}`, tag });
    });

    suggestions.contests.forEach((c) => {
      items.push({
        kind: 'contest',
        key: `contest:${c.id}`,
        id: c.id,
        title: c.title,
        coverUrl: c.coverUrl,
        category: c.category,
        statusLabel: c.statusLabel,
        matchedTag: c.matchedTag,
      });
    });

    items.push({ kind: 'submit', key: 'submit-all', query: trimmed });
    return items;
  }, [suggestions, trimmed]);

  const showDropdown = isOpen && trimmed.length > 0;

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isOpen]);

  const handleTriggerSearch = (queryToRun: string) => {
    setIsOpen(false);
    setHighlightedIndex(-1);
    onSubmit(queryToRun.trim());
  };

  const handleTagClick = (tag: string) => {
    const formatted = `#${tag}`;
    onChange(formatted);
    setIsOpen(false);
    setHighlightedIndex(-1);
    if (onSelectTag) {
      onSelectTag(formatted);
    } else {
      onSubmit(formatted);
    }
  };

  const handleContestClick = (contestId: string) => {
    setIsOpen(false);
    setHighlightedIndex(-1);
    onSelectContest(contestId);
  };

  const handleClearText = () => {
    onChange('');
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
      return;
    }

    if (e.key === 'ArrowDown' && showDropdown && flatOptions.length > 0) {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % flatOptions.length);
      return;
    }

    if (e.key === 'ArrowUp' && showDropdown && flatOptions.length > 0) {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev <= 0 ? flatOptions.length - 1 : prev - 1
      );
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (showDropdown && highlightedIndex >= 0 && flatOptions[highlightedIndex]) {
        const chosen = flatOptions[highlightedIndex];
        if (chosen.kind === 'tag') {
          handleTagClick(chosen.tag);
        } else if (chosen.kind === 'contest') {
          handleContestClick(chosen.id);
        } else {
          handleTriggerSearch(chosen.query);
        }
        return;
      }
      handleTriggerSearch(value);
    }
  };

  const isDrawer = variant === 'drawer';

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`flex items-center w-full bg-surface border border-line focus-within:border-accent/70 transition-colors ${
          isDrawer
            ? 'h-11 rounded-xl pl-3.5 pr-1'
            : 'h-11 sm:h-12 rounded-2xl pl-4 pr-1.5'
        }`}
      >
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (value.trim().length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
        />

        {/* Clear input text button (keeps search field open) */}
        {value.length > 0 && (
          <button
            type="button"
            onClick={handleClearText}
            aria-label="Clear search text"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink transition-colors mr-1"
          >
            <X size={15} strokeWidth={2.3} />
          </button>
        )}

        {/* Explicit clickable Search (magnifying glass) button */}
        <button
          type="button"
          onClick={() => handleTriggerSearch(value)}
          aria-label="Search"
          className={`grid shrink-0 place-items-center bg-accent-solid hover:bg-accent-hover text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 ${
            isDrawer ? 'h-9 w-9 rounded-lg' : 'h-8 w-10 sm:h-9 sm:w-11 rounded-xl'
          }`}
        >
          <Search size={16} strokeWidth={2.3} />
        </button>
      </div>

      {/* Live Autocomplete Suggestions Dropdown */}
      {showDropdown && (
        <div
          role="listbox"
          aria-label="Search suggestions"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-[min(60dvh,380px)] overflow-y-auto rounded-2xl border border-line-strong bg-surface-2 shadow-2xl thin-scroll"
        >
          {/* Matching Tags */}
          {suggestions.tags.length > 0 && (
            <div className="px-3.5 pt-3 pb-2.5 border-b border-line">
              <p className="text-[11px] font-medium text-faint mb-2">Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.tags.map((tag) => {
                  const optionIdx = flatOptions.findIndex(
                    (o) => o.kind === 'tag' && o.tag === tag
                  );
                  const isActive = optionIdx === highlightedIndex;
                  return (
                    <button
                      key={tag}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleTagClick(tag)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-accent/20 text-accent-soft border border-accent/50'
                          : 'bg-surface text-ink/90 hover:text-accent-soft border border-line hover:border-accent/40'
                      }`}
                    >
                      <Hash size={12} className="text-accent shrink-0" />
                      <span>{tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Matching Contests */}
          {suggestions.contests.length > 0 ? (
            <div className="py-1.5">
              <p className="px-3.5 pt-1.5 pb-1 text-[11px] font-medium text-faint">
                Contests
              </p>
              {suggestions.contests.map((item) => {
                const optionIdx = flatOptions.findIndex(
                  (o) => o.kind === 'contest' && o.id === item.id
                );
                const isActive = optionIdx === highlightedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleContestClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2 text-left transition-colors ${
                      isActive ? 'bg-surface text-ink' : 'hover:bg-surface/80 text-ink'
                    }`}
                  >
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-surface border border-line flex items-center justify-center">
                      {item.coverUrl && !failedCovers[item.id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedCovers((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Search size={14} className="text-faint" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-semibold text-ink truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-muted truncate">
                        <span>{item.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{item.statusLabel}</span>
                        {item.matchedTag &&
                          item.matchedTag.toLowerCase() !== item.category.toLowerCase() && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-accent-soft">#{item.matchedTag}</span>
                            </>
                          )}
                      </p>
                    </div>
                    <ArrowUpRight size={15} className="shrink-0 text-faint" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="px-4 py-4 text-center text-xs text-muted">
              No direct title or tag matches for &ldquo;{trimmed}&rdquo;
            </div>
          )}

          {/* Submit full search row */}
          <div className="border-t border-line p-1.5">
            {(() => {
              const submitIdx = flatOptions.findIndex((o) => o.kind === 'submit');
              const isActive = submitIdx === highlightedIndex;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTriggerSearch(value)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-accent/15 text-accent-soft'
                      : 'text-accent-soft hover:bg-surface'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Search size={14} className="shrink-0 text-accent" />
                    <span className="truncate">
                      Search contests for &ldquo;{trimmed}&rdquo;
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-faint">
                    Enter
                  </span>
                </button>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
