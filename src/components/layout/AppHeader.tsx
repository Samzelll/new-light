'use client';

import { useEffect } from 'react';
import { useChrome } from '@/components/navigation/ChromeContext';
import { AvatarButton, BrandMark, FilterButton, NotificationBell } from './HeaderParts';

export type MainTab = 'contests' | 'feed' | 'battles';

const TABS: { id: MainTab; label: string }[] = [
  { id: 'contests', label: 'Contests' },
  { id: 'feed', label: 'Feed' },
  { id: 'battles', label: 'Battles' },
];

export function AppHeader({
  mainTab,
  onTabChange,
}: {
  mainTab: MainTab;
  onTabChange: (t: MainTab) => void;
}) {
  const { openDrawer, openFilters, activeFilterCount } = useChrome();
  const index = Math.max(
    0,
    TABS.findIndex((t) => t.id === mainTab)
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing =
        el?.tagName === 'INPUT' ||
        el?.tagName === 'TEXTAREA' ||
        Boolean(el?.isContentEditable);
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        openFilters();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openFilters]);

  return (
    <header className="sticky top-0 z-40 w-full select-none border-b border-line bg-bg/92 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto grid h-14 w-full max-w-[1600px] grid-cols-[44px_1fr_44px] items-center gap-2 page-edge-pad sm:grid-cols-[1fr_auto_1fr] lg:h-16">
        <div className="flex items-center justify-start">
          <FilterButton
            className="grid sm:hidden"
            count={activeFilterCount}
            onClick={openFilters}
          />
          <BrandMark className="hidden sm:flex" />
        </div>

        <nav
          aria-label="Main sections"
          className="relative mx-auto grid h-9 w-full max-w-[264px] grid-cols-3 rounded-full border border-line bg-surface p-1 text-center sm:h-10 sm:w-[276px] sm:max-w-none lg:w-[324px]"
        >
          {/* Unified sliding pill indicator on all viewports */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full border border-accent/30 bg-accent/15 transition-transform duration-200 ease-out motion-reduce:transition-none"
            style={{ transform: `translateX(${index * 100}%)` }}
          />

          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              aria-current={t.id === mainTab ? 'page' : undefined}
              className={`relative z-10 flex items-center justify-center whitespace-nowrap rounded-full text-[12.5px] sm:text-tab font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 motion-reduce:transition-none ${
                t.id === mainTab
                  ? 'text-accent-soft'
                  : 'text-faint hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center justify-end gap-1.5">
          <FilterButton
            className="hidden sm:grid"
            count={activeFilterCount}
            onClick={openFilters}
          />

          <NotificationBell className="hidden sm:grid" />

          <AvatarButton onClick={openDrawer} />
        </div>
      </div>
    </header>
  );
}

export default AppHeader;
