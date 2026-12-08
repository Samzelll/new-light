'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useChrome } from '@/components/navigation/ChromeContext';
import { AvatarButton, BrandMark } from './HeaderParts';

export interface PageHeaderProps {
  title?: string;
  backHref?: string;
  onBack?: () => void;
  actions?: ReactNode;
  overlay?: boolean;
  showDesktopNav?: boolean;
}

export function PageHeader({
  title,
  backHref,
  onBack,
  actions,
  overlay = false,
  showDesktopNav = true,
}: PageHeaderProps) {
  const router = useRouter();
  const { openDrawer } = useChrome();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (backHref) {
      router.push(backHref);
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }
    router.push('/');
  };

  const wrapperClass = overlay
    ? 'absolute inset-x-0 top-0 z-40 select-none bg-gradient-to-b from-bg/75 to-transparent pt-[env(safe-area-inset-top)] lg:sticky lg:border-b lg:border-line lg:bg-none lg:bg-bg/92 lg:backdrop-blur-md'
    : 'sticky top-0 z-40 w-full select-none border-b border-line bg-bg/92 pt-[env(safe-area-inset-top)] backdrop-blur-md';

  const backBtnClass = overlay
    ? 'grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line/60 bg-bg/70 text-ink backdrop-blur-md transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:border-transparent lg:bg-transparent lg:backdrop-blur-none'
    : 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

  return (
    <header className={wrapperClass}>
      <div className="mx-auto grid h-14 w-full max-w-[1600px] grid-cols-[auto_1fr_auto] items-center gap-2 page-edge-pad lg:h-16 lg:grid-cols-[1fr_auto_1fr]">
        {/* Left: Back button + Desktop Brand */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            className={backBtnClass}
          >
            <ArrowLeft size={20} strokeWidth={2.2} />
          </button>
          <BrandMark className="hidden lg:flex" />
        </div>

        {/* Center: Mobile Title / Desktop Nav or Title */}
        <div className="min-w-0 text-center">
          {showDesktopNav ? (
            <>
              {title && (
                <h1 className="truncate font-display text-title font-semibold text-ink lg:hidden">
                  {title}
                </h1>
              )}
              <nav
                aria-label="Primary sections"
                className="hidden lg:flex items-center justify-center gap-7 text-sm font-medium text-muted"
              >
                <Link
                  href="/"
                  className="hover:text-ink transition-colors whitespace-nowrap"
                >
                  Contests
                </Link>
                <Link
                  href="/?tab=feed"
                  className="hover:text-ink transition-colors whitespace-nowrap"
                >
                  Feed
                </Link>
                <Link
                  href="/?tab=battles"
                  className="hover:text-ink transition-colors whitespace-nowrap"
                >
                  Battles
                </Link>
                <Link
                  href="/rules"
                  className="hover:text-ink transition-colors whitespace-nowrap"
                >
                  Rules &amp; Prizes
                </Link>
              </nav>
            </>
          ) : (
            title && (
              <h1 className="truncate font-display text-title font-semibold text-ink">
                {title}
              </h1>
            )
          )}
        </div>

        {/* Right: Contextual Actions + Drawer Avatar Trigger */}
        <div className="flex items-center justify-end gap-1.5">
          {actions}
          <AvatarButton onClick={openDrawer} />
        </div>
      </div>
    </header>
  );
}

export default PageHeader;
