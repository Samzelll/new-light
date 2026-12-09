'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useChrome } from '@/components/navigation/ChromeContext';
import { AvatarButton, BrandMark } from './HeaderParts';
import type { MainTab } from './AppHeader';

export interface PageHeaderProps {
  title?: string;
  backHref?: string;
  onBack?: () => void;
  actions?: ReactNode;
  overlay?: boolean;
  showDesktopNav?: boolean;
  activeTab?: MainTab | null;
}

const NAV_TABS: { id: MainTab; label: string; href: string }[] = [
  { id: 'contests', label: 'Contests', href: '/' },
  { id: 'feed', label: 'Feed', href: '/?tab=feed' },
  { id: 'battles', label: 'Battles', href: '/?tab=battles' },
];

export function PageHeader({
  title,
  backHref,
  onBack,
  actions,
  overlay = false,
  showDesktopNav = true,
  activeTab = 'contests',
}: PageHeaderProps) {
  const { openDrawer, goBack } = useChrome();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    goBack(backHref || '/');
  };

  const activeIndex = activeTab
    ? Math.max(0, NAV_TABS.findIndex((t) => t.id === activeTab))
    : -1;

  const wrapperClass = overlay
    ? 'absolute inset-x-0 top-0 z-40 select-none bg-gradient-to-b from-bg/75 to-transparent pt-[env(safe-area-inset-top)] sm:sticky sm:border-b sm:border-line sm:bg-none sm:bg-bg/92 sm:backdrop-blur-md'
    : 'sticky top-0 z-40 w-full select-none border-b border-line bg-bg/92 pt-[env(safe-area-inset-top)] backdrop-blur-md';

  const backBtnClass = overlay
    ? 'grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line/60 bg-bg/70 text-ink backdrop-blur-md transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:border-transparent sm:bg-transparent sm:backdrop-blur-none'
    : 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

  return (
    <header className={wrapperClass}>
      <div className="mx-auto grid h-14 w-full max-w-[1600px] grid-cols-[44px_1fr_auto] items-center gap-2 page-edge-pad sm:grid-cols-[1fr_auto_1fr] lg:h-16">
        {/* Left: Back button (replaces Filter on mobile) + Desktop/Tablet Brand */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back to contests"
            className={backBtnClass}
          >
            <ArrowLeft size={20} strokeWidth={2.2} />
          </button>
          <BrandMark className="hidden sm:flex" />
        </div>

        {/* Center: Identical 3-Tab Segmented Nav (Contests | Feed | Battles) on Mobile & Desktop */}
        <div className="min-w-0 flex justify-center h-full items-center">
          {showDesktopNav ? (
            <nav
              aria-label="Main sections"
              className="relative mx-auto grid h-9 w-full max-w-[264px] grid-cols-3 rounded-full border border-line bg-surface p-1 text-center sm:h-10 sm:w-[276px] sm:max-w-none lg:w-[324px]"
            >
              {/* Unified sliding pill indicator on all viewports */}
              {activeIndex >= 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full border border-accent/30 bg-accent/15 transition-transform duration-200 ease-out motion-reduce:transition-none"
                  style={{ transform: `translateX(${activeIndex * 100}%)` }}
                />
              )}

              {NAV_TABS.map((t) => {
                const isActive = t.id === activeTab;
                return (
                  <Link
                    key={t.id}
                    href={t.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative z-10 flex items-center justify-center whitespace-nowrap rounded-full text-[12.5px] sm:text-tab font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                      isActive
                        ? 'text-accent-soft'
                        : 'text-faint hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </Link>
                );
              })}
            </nav>
          ) : (
            title && (
              <h1 className="truncate font-display text-title font-semibold text-ink">
                {title}
              </h1>
            )
          )}
        </div>

        {/* Right: Optional Contextual Actions + Drawer Avatar Trigger */}
        <div className="flex items-center justify-end gap-1.5">
          {actions}
          <AvatarButton onClick={openDrawer} />
        </div>
      </div>
    </header>
  );
}

export default PageHeader;
