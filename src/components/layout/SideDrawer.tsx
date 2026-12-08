'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  X,
  User,
  Award,
  PlusCircle,
  Shield,
  LogIn,
  LogOut,
  Swords,
  Flame,
  LayoutGrid,
} from 'lucide-react';
import type { Profile } from '@/services/types';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { useChrome } from '@/components/navigation/ChromeContext';
import { useOverlay } from '@/hooks/useOverlay';
import { useAuth } from '@/hooks/useAuth';

export interface SideDrawerProps {
  isOpen?: boolean;
  onClose?: () => void;
  profile?: Profile | null;
  onSwitchUser?: (
    kind: 'guest' | 'user' | 'entrant' | 'moderator' | 'admin' | 'creator'
  ) => void;
  onAdvanceCycle?: () => void;
}

function isActive(href: string, pathname: string, tab: string | null) {
  const [path, query] = href.split('?');
  if (path === '/') {
    return (
      pathname === '/' &&
      (tab ?? 'contests') === (new URLSearchParams(query).get('tab') ?? 'contests')
    );
  }
  if (pathname !== path && !pathname.startsWith(path + '/')) return false;
  return query ? new URLSearchParams(query).get('tab') === tab : tab === null;
}

export function SideDrawer({
  isOpen: propIsOpen,
  onClose: propOnClose,
  profile: propProfile,
  onSwitchUser: propOnSwitchUser,
}: SideDrawerProps = {}) {
  const { drawerOpen, closeDrawer } = useChrome();
  const { profile: authProfile, signInWithGoogle, logout } = useAuth();
  const pathname = usePathname() || '/';
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab');
  const searchParamsKey = searchParams.toString();

  const isOpen = propIsOpen !== undefined ? propIsOpen : drawerOpen;
  const onClose = propOnClose ?? closeDrawer;

  const drawerRef = useRef<HTMLElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useOverlay(isOpen, drawerRef, onClose);

  // Close drawer automatically on route / tab changes
  const prevRouteRef = useRef(`${pathname}?${searchParamsKey}`);
  useEffect(() => {
    const nextRoute = `${pathname}?${searchParamsKey}`;
    if (prevRouteRef.current !== nextRoute) {
      prevRouteRef.current = nextRoute;
      closeDrawer();
    }
  }, [pathname, searchParamsKey, closeDrawer]);

  const rawProfile = propProfile !== undefined ? propProfile : authProfile;
  const activeProfile = mounted ? (rawProfile as Profile | null) : null;
  const isAdminOrMod =
    activeProfile &&
    (activeProfile.role === 'admin' || activeProfile.role === 'moderator');
  const canManage = isAdminOrMod || activeProfile?.role === 'creator';

  const handleAuthAction = async () => {
    if (propOnSwitchUser) {
      propOnSwitchUser(activeProfile ? 'guest' : 'user');
      onClose();
      return;
    }
    if (activeProfile) {
      await logout();
      onClose();
    } else {
      await signInWithGoogle();
      onClose();
    }
  };

  const navLinkClass = (href: string) => {
    const active = isActive(href, pathname, currentTab);
    return `relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 motion-reduce:transition-none whitespace-nowrap ${
      active
        ? 'bg-surface text-ink border border-line'
        : 'text-muted hover:bg-surface/60 hover:text-ink border border-transparent'
    }`;
  };

  const iconClass = (href: string) =>
    isActive(href, pathname, currentTab) ? 'text-accent shrink-0' : 'text-muted shrink-0';

  return (
    <>
      {/* Backdrop Scrim */}
      <div
        className={`fixed inset-0 z-[59] bg-scrim backdrop-blur-[2px] transition-opacity duration-200 ease-out motion-reduce:transition-none ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right Navigation Drawer */}
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Opinion Net menu"
        tabIndex={-1}
        className={`fixed inset-y-0 right-0 z-[60] flex w-[min(21rem,calc(100vw-1.5rem))] flex-col border-l border-line bg-surface-2 overlay-panel pt-[env(safe-area-inset-top)] shadow-[-24px_0_80px_rgba(0,0,0,0.55)] transition-transform duration-200 ease-out motion-reduce:transition-none lg:w-[22.5rem] ${
          isOpen
            ? 'translate-x-0'
            : 'pointer-events-none translate-x-full'
        }`}
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-4">
          <span className="font-display text-title font-semibold text-ink tracking-tight">
            Opinion Net
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid h-10 w-10 -mr-1.5 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <X size={18} strokeWidth={2.4} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 thin-scroll">
          {/* Account Card (Signed-in profile preview or concise guest prompt) */}
          {activeProfile ? (
            <Link
              href="/profile"
              onClick={onClose}
              className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <div className="relative h-11 w-11 flex-none overflow-hidden rounded-full bg-surface-2 ring-2 ring-accent/80">
                {(() => {
                  const raw =
                    (activeProfile as { avatar_url?: string | null; avatarUrl?: string | null })
                      ?.avatar_url ||
                    (activeProfile as { avatarUrl?: string | null })?.avatarUrl;
                  const resolved = raw ? resolveImageUrl(raw, 'avatars') : null;
                  const isValid =
                    resolved &&
                    (resolved.startsWith('http://') ||
                      resolved.startsWith('https://') ||
                      resolved.startsWith('data:') ||
                      resolved.startsWith('/'));
                  return isValid ? (
                    <Image
                      src={resolved}
                      alt={
                        (activeProfile as { display_name?: string; displayName?: string })
                          ?.display_name ||
                        (activeProfile as { displayName?: string })?.displayName ||
                        activeProfile?.username ||
                        'User'
                      }
                      fill
                      unoptimized={shouldBeUnoptimized(resolved)}
                      className="object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-surface-2 text-accent">
                      <User size={20} strokeWidth={2} />
                    </div>
                  );
                })()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                  {(activeProfile as { display_name?: string; displayName?: string })
                    .display_name ||
                    (activeProfile as { displayName?: string }).displayName ||
                    activeProfile.username}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  <span className="truncate">@{activeProfile.username}</span>
                  {isAdminOrMod && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-accent-soft font-medium">
                        {activeProfile.role === 'admin' ? 'Admin' : 'Moderator'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </Link>
          ) : (
            <div className="rounded-xl border border-line bg-surface p-4 space-y-1.5">
              <p className="text-sm font-semibold text-ink">Guest Mode</p>
              <p className="text-xs text-muted leading-relaxed">
                Sign in to vote in tournaments, submit entries, and build your Trust Index.
              </p>
            </div>
          )}

          {/* Primary Sections */}
          <nav className="space-y-1" aria-label="Main navigation">
            <p className="px-3.5 pb-1.5 text-xs font-medium text-faint">
              Explore
            </p>
            <Link
              href="/"
              onClick={onClose}
              aria-current={isActive('/', pathname, currentTab) ? 'page' : undefined}
              className={navLinkClass('/')}
            >
              <LayoutGrid size={17} className={iconClass('/')} strokeWidth={2} />
              <span>Contests</span>
            </Link>

            <Link
              href="/?tab=feed"
              onClick={onClose}
              aria-current={
                isActive('/?tab=feed', pathname, currentTab) ? 'page' : undefined
              }
              className={navLinkClass('/?tab=feed')}
            >
              <Flame size={17} className={iconClass('/?tab=feed')} strokeWidth={2} />
              <span>Media Feed</span>
            </Link>

            <Link
              href="/?tab=battles"
              onClick={onClose}
              aria-current={
                isActive('/?tab=battles', pathname, currentTab) ? 'page' : undefined
              }
              className={navLinkClass('/?tab=battles')}
            >
              <Swords
                size={17}
                className={iconClass('/?tab=battles')}
                strokeWidth={2}
              />
              <span>Live Battles</span>
            </Link>
          </nav>

          {/* Personal & Platform Info */}
          <nav className="space-y-1 border-t border-line pt-4" aria-label="Account and platform">
            {activeProfile && (
              <Link
                href="/profile"
                onClick={onClose}
                aria-current={
                  isActive('/profile', pathname, currentTab) ? 'page' : undefined
                }
                className={navLinkClass('/profile')}
              >
                <User size={17} className={iconClass('/profile')} strokeWidth={2} />
                <span>My Profile</span>
              </Link>
            )}

            <Link
              href="/rules"
              onClick={onClose}
              aria-current={isActive('/rules', pathname, currentTab) ? 'page' : undefined}
              className={navLinkClass('/rules')}
            >
              <Award size={17} className={iconClass('/rules')} strokeWidth={2} />
              <span>Rules &amp; Prizes</span>
            </Link>
          </nav>

          {/* Studio / Moderation Tools (Authorized Roles Only) */}
          {canManage && (
            <nav className="space-y-1 border-t border-line pt-4" aria-label="Studio tools">
              <p className="px-3.5 pb-1.5 text-xs font-medium text-faint">
                Studio
              </p>
              <Link
                href="/create"
                onClick={onClose}
                aria-current={
                  isActive('/create', pathname, currentTab) ? 'page' : undefined
                }
                className={navLinkClass('/create')}
              >
                <PlusCircle
                  size={17}
                  strokeWidth={2}
                  className={
                    isActive('/create', pathname, currentTab)
                      ? 'text-accent shrink-0'
                      : 'text-accent-soft shrink-0'
                  }
                />
                <span>Create Contest</span>
              </Link>
              <Link
                href="/admin"
                onClick={onClose}
                aria-current={
                  isActive('/admin', pathname, currentTab) ? 'page' : undefined
                }
                className={navLinkClass('/admin')}
              >
                <Shield
                  size={17}
                  strokeWidth={2}
                  className={
                    isActive('/admin', pathname, currentTab)
                      ? 'text-accent shrink-0'
                      : 'text-accent-soft shrink-0'
                  }
                />
                <span>
                  {activeProfile?.role === 'creator'
                    ? 'Creator Studio'
                    : 'Admin Studio'}
                </span>
              </Link>
            </nav>
          )}
        </div>

        {/* Pinned Footer — Single clear account action */}
        <div className="shrink-0 border-t border-line bg-surface-2 px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {activeProfile ? (
            <button
              type="button"
              onClick={handleAuthAction}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-muted transition-colors hover:border-danger/50 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAuthAction}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <LogIn size={15} />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}

export default SideDrawer;
