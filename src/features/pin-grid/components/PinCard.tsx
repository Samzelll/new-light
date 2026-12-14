// src/features/pin-grid/components/PinCard.tsx
'use client';

import React, { memo, useState, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { photoLoader } from '@/perf/imageUrls';
import { RotateCcw, ImageOff, Star } from 'lucide-react';
import { startNavigationProgress } from '@/components/navigation/NavigationProgress';
import { prefetchContestById } from '@/services/contestService';
import { warmImageUrls } from '@/hooks/useCohesiveImageGroup';
import type { PinItem, PinStatus } from '../model/types';

export interface PinCardProps {
  pin: PinItem;
  status: PinStatus;
  isRevealed: boolean;
  isStraggler?: boolean;
  onRetry?: (pinId: string) => void;
  onFail?: 'placeholder' | 'hide';
  onClick?: (pin: PinItem) => void;
}

export const PinCard = memo(function PinCard({
  pin,
  status,
  isRevealed,
  isStraggler,
  onRetry,
  onFail = 'placeholder',
  onClick,
}: PinCardProps) {
  const router = useRouter();
  const [isOpening, setIsOpening] = useState(false);
  const prefetchedRef = useRef(false);

  const warmRouteAndData = useCallback(() => {
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;

    if (pin.href) {
      router.prefetch(pin.href);
    }
    if (pin.id) {
      void prefetchContestById(pin.id);
    }
    if (pin.photo) {
      warmImageUrls([pin.photo]);
    }
  }, [pin.href, pin.id, pin.photo, router]);

  // If failed and hide requested, hide card completely
  if (status === 'failed' && onFail === 'hide') {
    return null;
  }

  // Exact aspect ratio from stored metadata or 4/5 fallback
  const hasDimensions = pin.width && pin.height && pin.width > 0 && pin.height > 0;
  const aspectRatio = hasDimensions ? `${pin.width} / ${pin.height}` : '4 / 5';

  const isFailed = status === 'failed';
  const transitionDurationClass = isStraggler ? 'duration-[180ms]' : 'duration-[260ms]';

  const handleCardPress = () => {
    if (!isRevealed) return;
    if (onClick) {
      onClick(pin);
      return;
    }
    if (pin.href) {
      startNavigationProgress();
      setIsOpening(true);
    }
  };

  const cardContent = (
    <article
      data-pin-id={pin.id}
      aria-hidden={!isRevealed}
      className={`group relative w-full rounded-2xl md:rounded-[22px] overflow-hidden border border-line/80 bg-surface select-none [content-visibility:auto] [contain-intrinsic-size:auto_340px] transition-all duration-200 ${
        isRevealed ? 'hover:border-accent/60 active:scale-[0.985]' : ''
      } ${isOpening ? 'border-accent/70 ring-1 ring-accent/50' : ''}`}
      style={{
        backgroundColor: pin.dominantColor || '#1c1917',
      }}
      onClick={handleCardPress}
    >
      {/* ── Frame Layer (Aspect Ratio Reserved Container) ── */}
      <div className="relative w-full overflow-hidden" style={{ aspectRatio }}>
        {/* ── Failure Placeholder State ── */}
        {isFailed && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-3 text-center bg-surface/90 backdrop-blur-xs">
            <ImageOff size={22} className="text-muted mb-1.5" />
            <span className="text-xs font-medium text-muted mb-2">Failed to load</span>
            {onRetry && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onRetry(pin.id);
                }}
                className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-line text-ink font-semibold text-xs flex items-center gap-1.5 border border-line transition-colors active:scale-95 cursor-pointer"
              >
                <RotateCcw size={12} className="text-accent" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* ── Synchronized Revealed Content Layer ── */}
        <div
          className={`absolute inset-0 flex flex-col justify-between transition-opacity ${transitionDurationClass} ease-out ${
            isRevealed ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Main Photo with smooth subtle scale effect */}
          {pin.photo && (
            <Image
              src={pin.photo}
              alt={pin.title}
              fill
              loader={photoLoader}
              sizes="(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 25vw"
              placeholder={pin.blurDataURL ? 'blur' : 'empty'}
              blurDataURL={pin.blurDataURL}
              referrerPolicy="no-referrer"
              className={`object-cover object-center transition-transform ${transitionDurationClass} ease-out ${
                isRevealed ? 'scale-100' : 'scale-[1.012]'
              } group-hover:scale-[1.04]`}
            />
          )}

          {/* Top Status Row (Translucent glass chips, no pulsing noise) */}
          <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
            <div className="flex items-center gap-1.5">
              {pin.isLive ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide bg-[#131110]/70 text-accent-soft border border-accent/40 backdrop-blur-md">
                  Live
                </span>
              ) : pin.badge ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide bg-[#131110]/65 text-ink/90 border border-white/10 backdrop-blur-md">
                  {pin.badge}
                </span>
              ) : null}
            </div>

            {pin.isSubscribed || pin.tag?.toLowerCase().includes('follow') ? (
              <span
                className="w-7 h-7 rounded-full bg-[#131110]/70 border border-accent/45 flex items-center justify-center text-accent backdrop-blur-md shrink-0 ml-auto"
                title="Following"
                aria-label="Following"
              >
                <Star size={12} className="fill-accent text-accent" />
              </span>
            ) : pin.tag ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-[#131110]/65 text-ink/85 border border-white/10 shrink-0 ml-auto backdrop-blur-md">
                {pin.tag}
              </span>
            ) : null}
          </div>

          {/* Instant tap opening indicator */}
          {isOpening && (
            <div className="absolute inset-0 z-20 bg-[#131110]/45 backdrop-blur-[1px] flex items-center justify-center animate-fade-in">
              <span className="w-7 h-7 rounded-full border-2 border-line-strong border-t-accent animate-spin [animation-duration:700ms]" />
            </div>
          )}

          {/* Spacer */}
          <div className="flex-1" />

          {/* Bottom Editorial Caption */}
          <div className="relative z-10 bg-gradient-to-t from-[#131110]/85 via-[#131110]/52 to-transparent pt-10 px-3 pb-2.5 sm:px-3.5 sm:pb-3.5 pointer-events-none">
            <h3
              className="font-display text-[15px] sm:text-[16px] lg:text-[17px] font-semibold text-ink leading-[1.25] line-clamp-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)]"
              title={pin.title}
            >
              {pin.title}
            </h3>
            {pin.subtitle && (
              <p className="text-xs sm:text-[13px] text-ink/80 font-medium truncate mt-1 drop-shadow-[0_1px_3px_rgba(0,0,0,0.7)]">
                {pin.subtitle}
              </p>
            )}
            {pin.metaLine && (
              <p className="text-[11px] text-ink/70 font-medium tabular-nums truncate mt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]">
                {pin.metaLine}
              </p>
            )}
          </div>
        </div>
      </div>
    </article>
  );

  // If pin has an href and no custom onClick, wrap in Link with hover/touch/focus route + data prefetch
  if (pin.href && !onClick) {
    return (
      <Link
        href={pin.href}
        prefetch={true}
        onMouseEnter={warmRouteAndData}
        onTouchStart={warmRouteAndData}
        onFocus={warmRouteAndData}
        className="block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl md:rounded-[22px]"
      >
        {cardContent}
      </Link>
    );
  }

  return cardContent;
});
