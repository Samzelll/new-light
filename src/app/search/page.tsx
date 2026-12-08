"use client";

export const dynamic = 'force-dynamic';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Search, X, Star, PlusCircle, Compass } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { SearchResultsSkeleton } from '@/components/common/Skeletons';
import { LazyImage } from '@/components/common/LazyImage';
import type { Contest } from '@/services/contestService';

const FORMAT_FILTERS = [
  { id: 'all', label: 'All Formats' },
  { id: 'battle', label: '1v1 Battle' },
  { id: 'race', label: 'Live Race' },
  { id: 'standard', label: 'Standard' },
  { id: 'eternal', label: 'Hall of Fame' },
] as const;

const TYPE_LABELS: Record<string, string> = {
  battle: '1v1 Battle',
  race: 'Live Race',
  eternal: 'Hall of Fame',
  standard: 'Standard',
};

function SearchPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const { profile } = useAuth();

  const [query, setQuery] = useState(initialQuery);
  const [selectedType, setSelectedType] = useState<string>('all');
  const [catalog, setCatalog] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);

  const canCreate =
    profile && ['admin', 'developer', 'creator'].includes(profile.role);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      setLoading(true);
      try {
        const { getContests } = await import('@/services/contestService');
        const { data } = await getContests({ includePausedOrBlocked: true });
        if (active) setCatalog(data || []);
      } catch {
        if (active) setCatalog([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  const filteredResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((c) => {
      const matchesType = selectedType === 'all' || c.type === selectedType;
      if (!matchesType) return false;
      if (!q) return true;
      return (
        c.title?.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.categories?.name?.toLowerCase().includes(q) ||
        c.type?.toLowerCase().includes(q)
      );
    });
  }, [catalog, query, selectedType]);

  const handleClear = () => {
    setQuery('');
    router.replace('/search', { scroll: false });
  };

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader
        title="Search"
        backHref="/"
        actions={
          canCreate ? (
            <Link
              href="/create"
              aria-label="Create contest"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-solid hover:bg-accent-hover text-white transition-colors"
            >
              <PlusCircle size={18} strokeWidth={2.2} />
            </Link>
          ) : undefined
        }
      />

      <PageShell size="wide">
        {/* Search Header + Input */}
        <div className="max-w-3xl space-y-4 mb-6 lg:mb-8">
          <div className="hidden lg:block">
            <h1 className="font-display text-3xl font-bold text-ink tracking-tight">
              Search Contests &amp; Battles
            </h1>
            <p className="text-sm text-muted mt-1">
              Explore live photography contests, 1v1 duels, and archived winners.
            </p>
          </div>

          <div className="relative">
            <Search
              size={18}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              id="search-input"
              type="search"
              placeholder="Search by title, category, or description..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
              className="w-full h-12 sm:h-13 rounded-2xl bg-surface border border-line pl-11 pr-11 text-sm sm:text-base text-ink placeholder:text-faint focus:outline-none focus:border-accent transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-surface-2 hover:bg-line text-muted hover:text-ink flex items-center justify-center transition-colors"
              >
                <X size={14} strokeWidth={2.4} />
              </button>
            )}
          </div>

          {/* Interactive Format Filters */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {FORMAT_FILTERS.map((fmt) => {
              const isActive = selectedType === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setSelectedType(fmt.id)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-surface border-line text-muted hover:text-ink hover:border-line-strong'
                  }`}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Meta */}
        {!loading && (
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-medium text-muted">
              {query.trim()
                ? `${filteredResults.length} results for "${query.trim()}"`
                : `Browsing ${filteredResults.length} contests`}
            </p>
          </div>
        )}

        {/* Results Grid */}
        {loading ? (
          <SearchResultsSkeleton count={6} />
        ) : filteredResults.length === 0 ? (
          <div className="py-16 px-6 text-center rounded-2xl bg-surface border border-line max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-4 text-accent">
              <Compass size={22} />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">
              No matching contests found
            </h2>
            <p className="text-sm text-muted mt-1.5">
              Try a broader keyword or switch the format filter to All Formats.
            </p>
            {(query || selectedType !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  handleClear();
                  setSelectedType('all');
                }}
                className="mt-5 px-5 py-2.5 rounded-full bg-surface-2 hover:bg-line text-xs font-semibold text-ink border border-line transition-colors"
              >
                Reset search &amp; filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 card-gap">
            {filteredResults.map((contest) => (
              <Link
                key={contest.id}
                href={`/contest/${contest.id}`}
                className="group rounded-2xl bg-surface border border-line hover:border-line-strong overflow-hidden flex flex-col transition-all"
              >
                <div className="relative aspect-[16/10] w-full bg-surface-2 overflow-hidden">
                  {contest.cover_url ? (
                    <LazyImage
                      src={contest.cover_url}
                      alt={contest.title}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 420px"
                      className="object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      fallbackText={contest.title}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-accent/60">
                      <Star size={28} strokeWidth={1.6} />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-bg/70 via-transparent to-transparent pointer-events-none" />
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
                      {TYPE_LABELS[contest.type] || contest.type}
                      {contest.categories?.name && (
                        <span className="text-muted font-medium">
                          {' '}
                          · {contest.categories.name}
                        </span>
                      )}
                    </p>
                    <h3 className="font-display text-base sm:text-lg font-bold text-ink mt-1 line-clamp-2 group-hover:text-accent-soft transition-colors">
                      {contest.title}
                    </h3>
                    {contest.description && (
                      <p className="text-xs sm:text-sm text-muted mt-1 line-clamp-2 leading-relaxed">
                        {contest.description}
                      </p>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </PageShell>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-bg text-ink p-6">
          <SearchResultsSkeleton count={6} />
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
