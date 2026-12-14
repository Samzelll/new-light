"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  X,
  Check,
  Camera,
  Send,
  Share2,
  ExternalLink,
  Calendar,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { HAPTIC, haptic } from '@/perf/haptics';

export interface ContestParticipantModalProps {
  isOpen: boolean;
  onClose: () => void;
  photoUrl: string;
  photos?: string[];
  title: string;
  rank?: number;
  totalParticipants?: number;
  contestTitle?: string;
  percentage?: number | string;
  votesCount?: number;
  author?: string;
  authorAvatar?: string;
  authorBio?: string;
  submissionDate?: string;
  rulesVerified?: boolean;
  socialLinks?: {
    instagram?: string;
    telegram?: string;
    website?: string;
    twitter?: string;
  };
  isSelected?: boolean;
  onVote?: () => void;
}

export function ContestParticipantModal({
  isOpen,
  onClose,
  photoUrl,
  photos,
  title,
  rank,
  totalParticipants,
  contestTitle,
  percentage,
  author,
  authorAvatar,
  authorBio,
  submissionDate,
  socialLinks,
  isSelected,
  onVote,
}: ContestParticipantModalProps) {
  const allPhotos = useMemo(() => {
    const list = photos && photos.length > 0 ? photos : photoUrl ? [photoUrl] : [];
    return list.map((p) => resolveImageUrl(p, 'submissions'));
  }, [photos, photoUrl]);

  const hasMultiple = allPhotos.length > 1;

  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomLevel, setZoomLevel] = useState<1 | 1.5 | 2.5>(1);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const isHorizontalRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveIndex(0);
      setZoomLevel(1);
      setDragOffset(0);
      setIsDragging(false);
    }
  }, [isOpen, photoUrl, photos]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const resolvedAvatar = useMemo(() => {
    return authorAvatar ? resolveImageUrl(authorAvatar, 'avatars') : null;
  }, [authorAvatar]);

  const displayTags = useMemo(() => {
    const list: string[] = [];
    if (contestTitle) {
      contestTitle
        .split('·')
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((part) => list.push(part));
    }
    if (rank !== undefined) {
      list.push(totalParticipants ? `Rank #${rank} of ${totalParticipants}` : `Rank #${rank}`);
    }
    return list;
  }, [contestTitle, rank, totalParticipants]);

  const goToPrev = useCallback(() => {
    setActiveIndex((prev) => {
      haptic(HAPTIC.vote);
      return prev > 0 ? prev - 1 : allPhotos.length - 1;
    });
    setZoomLevel(1);
  }, [allPhotos.length]);

  const goToNext = useCallback(() => {
    setActiveIndex((prev) => {
      haptic(HAPTIC.vote);
      return prev < allPhotos.length - 1 ? prev + 1 : 0;
    });
    setZoomLevel(1);
  }, [allPhotos.length]);

  const cycleZoom = useCallback(() => {
    setZoomLevel((z) => (z === 1 ? 1.5 : z === 1.5 ? 2.5 : 1));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        e.preventDefault();
        goToPrev();
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        e.preventDefault();
        goToNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, hasMultiple, goToPrev, goToNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!hasMultiple || zoomLevel > 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    isHorizontalRef.current = null;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (
      !hasMultiple ||
      zoomLevel > 1 ||
      touchStartXRef.current === null ||
      touchStartYRef.current === null
    ) {
      return;
    }
    const diffX = e.touches[0].clientX - touchStartXRef.current;
    const diffY = e.touches[0].clientY - touchStartYRef.current;

    if (isHorizontalRef.current === null && (Math.abs(diffX) > 8 || Math.abs(diffY) > 8)) {
      isHorizontalRef.current = Math.abs(diffX) > Math.abs(diffY);
    }
    if (isHorizontalRef.current) {
      setDragOffset(diffX * 0.4);
    }
  };

  const handleTouchEnd = () => {
    if (!hasMultiple || zoomLevel > 1) return;
    setIsDragging(false);
    if (isHorizontalRef.current && Math.abs(dragOffset) > 40) {
      if (dragOffset > 40) goToPrev();
      else if (dragOffset < -40) goToNext();
    }
    setDragOffset(0);
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalRef.current = null;
  };

  if (!isOpen || allPhotos.length === 0) return null;

  const currentPhoto = allPhotos[activeIndex] || allPhotos[0];
  const hasSocials = Boolean(socialLinks && Object.values(socialLinks).some(Boolean));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Contest entry details: ${title}`}
      className="fixed inset-0 z-[100] bg-[#0d0c0b]/96 backdrop-blur-xl flex flex-col md:flex-row w-full h-dvh overflow-y-auto md:overflow-hidden animate-fade-in font-sans text-ink select-none"
    >
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* LEFT STAGE: DIRECT FULL-RESOLUTION UNCROPPED PHOTO VIEWER           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div
        className="relative w-full md:flex-1 min-w-0 min-h-[58dvh] max-h-[70dvh] md:min-h-0 md:max-h-none md:h-full bg-[#0d0c0b] flex items-center justify-center overflow-hidden shrink-0"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-30 flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              cycleZoom();
            }}
            title="Zoom"
            aria-label={`Zoom ${zoomLevel}x`}
            className="h-9 px-3 rounded-full bg-[#131110]/72 hover:bg-surface-2 text-xs font-semibold text-ink flex items-center gap-1.5 backdrop-blur-md border border-white/12 hover:border-line-strong transition-colors cursor-pointer tabular-nums"
          >
            {zoomLevel === 1 ? <ZoomIn size={14} /> : <ZoomOut size={14} />}
            <span>{zoomLevel}x</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="md:hidden w-9 h-9 rounded-full bg-[#131110]/72 hover:bg-surface-2 text-ink flex items-center justify-center backdrop-blur-md border border-white/12 transition-transform active:scale-90 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {hasMultiple && zoomLevel === 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goToPrev();
              }}
              aria-label="Previous photo"
              className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-[#131110]/70 hover:bg-surface-2 text-ink items-center justify-center backdrop-blur-md border border-white/12 hover:border-line-strong shadow-xl transition-transform active:scale-95 cursor-pointer"
            >
              <ChevronLeft size={20} strokeWidth={2.4} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goToNext();
              }}
              aria-label="Next photo"
              className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-[#131110]/70 hover:bg-surface-2 text-ink items-center justify-center backdrop-blur-md border border-white/12 hover:border-line-strong shadow-xl transition-transform active:scale-95 cursor-pointer"
            >
              <ChevronRight size={20} strokeWidth={2.4} />
            </button>
          </>
        )}

        <div
          className={`w-full h-full flex items-center justify-center p-3 sm:p-5 md:p-8 lg:p-10 ${
            zoomLevel > 1 ? 'overflow-auto cursor-zoom-out' : 'cursor-zoom-in'
          }`}
          onClick={cycleZoom}
        >
          <div
            className="relative w-full h-full flex items-center justify-center"
            style={{
              transform: `translateX(${dragOffset}px) scale(${zoomLevel})`,
              transition: isDragging ? 'none' : 'transform 0.24s cubic-bezier(0.2, 0.9, 0.3, 1)',
            }}
          >
            <Image
              key={currentPhoto}
              src={currentPhoto}
              alt={title}
              fill
              priority
              unoptimized={shouldBeUnoptimized(currentPhoto)}
              sizes="(max-width: 767px) 100vw, 75vw"
              className="object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        {hasMultiple && (
          <div className="absolute bottom-3.5 inset-x-0 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
            <div className="px-3 py-1 rounded-full bg-[#131110]/75 border border-white/12 backdrop-blur-md text-[11px] font-semibold tabular-nums text-ink/90">
              {activeIndex + 1} / {allPhotos.length}
            </div>
            <div className="flex items-center gap-1.5">
              {allPhotos.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    idx === activeIndex ? 'w-5 bg-accent' : 'w-1.5 bg-white/30'
                  }`}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* RIGHT SIDEBAR: AUTHOR HEADER ABOVE HASHTAGS + ENTRY DETAILS & VOTE  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <aside className="w-full md:w-[340px] lg:w-[376px] xl:w-[400px] shrink-0 md:h-full bg-surface border-t md:border-t-0 md:border-l border-line flex flex-col justify-between md:overflow-y-auto select-text">
        <div className="p-5 sm:p-6 space-y-5">
          {/* 1. Author Identity at the Very Top (Above Hashtags) + Desktop Close Button */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-line/80">
            <div className="flex items-center gap-3 min-w-0">
              {resolvedAvatar ? (
                <div className="relative w-10 h-10 rounded-full overflow-hidden ring-2 ring-accent/70 shrink-0 bg-surface-2">
                  <Image
                    src={resolvedAvatar}
                    alt={author || title}
                    fill
                    unoptimized={shouldBeUnoptimized(resolvedAvatar)}
                    className="object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full bg-surface-2 border border-line-strong flex items-center justify-center text-sm font-bold text-ink font-display shrink-0">
                  {author
                    ? author.replace('@', '').charAt(0).toUpperCase()
                    : title.charAt(0).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-[17px] font-bold text-ink truncate leading-snug">
                  {title}
                </h2>
                {author && (
                  <Link
                    href={`/u/${encodeURIComponent(author.replace(/^@/, ''))}`}
                    onClick={onClose}
                    className="inline-block text-xs text-muted hover:text-accent transition-colors truncate mt-0.5 max-w-full"
                  >
                    {author}
                  </Link>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="hidden md:flex w-8 h-8 rounded-full bg-surface-2 hover:bg-line/80 border border-line text-muted hover:text-ink items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* 2. Tags Directly Under Author Header */}
          {displayTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {displayTags.map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 rounded-md bg-surface-2 text-[11px] font-medium text-muted border border-line"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* 3. Standing Readout (if available) */}
          {percentage !== undefined && (
            <div className="flex items-baseline justify-between py-2.5 border-y border-line/80">
              <span className="text-xs font-medium text-muted">Community share</span>
              <span className="font-display text-xl font-bold text-accent tabular-nums">
                {percentage}%
              </span>
            </div>
          )}

          {/* 4. About Entry & Creator */}
          <div>
            <h3 className="text-xs font-bold text-muted mb-1.5">
              About entry &amp; creator
            </h3>
            <p className="text-xs sm:text-[13px] text-ink/90 leading-relaxed">
              {authorBio ||
                'Official contest entry. Evaluate composition, lighting, and storytelling.'}
            </p>
            {submissionDate && (
              <div className="flex items-center gap-1.5 text-[11px] text-faint mt-2.5">
                <Calendar size={12} />
                <span>Submitted {submissionDate}</span>
              </div>
            )}
          </div>

          {/* 5. Contacts & Portfolio Links */}
          {hasSocials && socialLinks && (
            <div className="space-y-2 pt-0.5">
              <h3 className="text-xs font-bold text-muted">Contacts &amp; portfolio</h3>
              <div className="flex flex-wrap gap-2 text-xs">
                {socialLinks.instagram && (
                  <a
                    href={
                      socialLinks.instagram.startsWith('http')
                        ? socialLinks.instagram
                        : `https://instagram.com/${socialLinks.instagram.replace('@', '')}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-ink border border-line transition-colors flex items-center gap-1.5"
                  >
                    <Camera size={12} className="text-accent" />
                    <span>Instagram</span>
                  </a>
                )}
                {socialLinks.telegram && (
                  <a
                    href={
                      socialLinks.telegram.startsWith('http')
                        ? socialLinks.telegram
                        : `https://t.me/${socialLinks.telegram.replace('@', '')}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-ink border border-line transition-colors flex items-center gap-1.5"
                  >
                    <Send size={12} className="text-side-b" />
                    <span>Telegram</span>
                  </a>
                )}
                {socialLinks.twitter && (
                  <a
                    href={
                      socialLinks.twitter.startsWith('http')
                        ? socialLinks.twitter
                        : `https://x.com/${socialLinks.twitter.replace('@', '')}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-ink border border-line transition-colors flex items-center gap-1.5"
                  >
                    <Share2 size={12} className="text-accent" />
                    <span>X</span>
                  </a>
                )}
                {socialLinks.website && (
                  <a
                    href={socialLinks.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-line text-ink border border-line transition-colors flex items-center gap-1.5"
                  >
                    <ExternalLink size={12} className="text-accent" />
                    <span>Portfolio</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 6. Contest Vote Action */}
        {onVote && (
          <div className="p-5 sm:p-6 pt-3 border-t border-line/70 bg-surface sticky bottom-0 md:static pb-safe md:pb-6">
            <button
              type="button"
              onClick={() => {
                haptic(isSelected ? HAPTIC.unvote : HAPTIC.vote);
                onVote();
                onClose();
              }}
              className={`w-full py-3 px-4 rounded-full font-bold text-xs sm:text-sm uppercase tracking-wide flex items-center justify-center gap-2 transition-all active:scale-98 shadow-md cursor-pointer ${
                isSelected
                  ? 'bg-surface-2 hover:bg-surface text-danger border border-danger/40'
                  : 'bg-accent text-on-accent hover:opacity-90'
              }`}
            >
              {isSelected ? (
                <>
                  <X size={16} strokeWidth={2.5} className="text-danger" />
                  <span>Cancel vote</span>
                </>
              ) : (
                <>
                  <Check size={16} strokeWidth={2.5} />
                  <span>Vote for this entry</span>
                </>
              )}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

export default ContestParticipantModal;
