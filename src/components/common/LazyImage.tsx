"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image';
import { ImageOff, Camera } from 'lucide-react';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { isImageWarmed, markImageWarmed } from '@/hooks/useCohesiveImageGroup';

export interface LazyImageProps {
  src?: string | null;
  alt: string;
  fill?: boolean;
  width?: number;
  height?: number;
  className?: string;
  containerClassName?: string;
  /** Mark above-the-fold images as priority so they are eagerly fetched */
  priority?: boolean;
  /** External synchronization gate so sibling photos fade in together */
  revealReady?: boolean;
  unoptimized?: boolean;
  sizes?: string;
  quality?: number;
  fallbackText?: string;
  onClick?: () => void;
  onLoad?: () => void;
}

/**
 * LazyImage — cohesive editorial image component.
 *
 * - Respects optional `revealReady` group gate so sibling photos reveal together.
 * - Eliminates flashing dual pulse/shimmer boxes in favor of a calm dark backdrop.
 * - Immediately reveals already-cached/warmed images with zero flash.
 */
export function LazyImage({
  src,
  alt,
  fill = false,
  width,
  height,
  className = '',
  containerClassName = '',
  priority = false,
  revealReady = true,
  unoptimized,
  sizes,
  quality = 82,
  fallbackText,
  onClick,
  onLoad,
}: LazyImageProps) {
  const resolvedSrc = src ? resolveImageUrl(src, 'submissions') : '';
  const initiallyWarmed = isImageWarmed(resolvedSrc);

  const [isLoaded, setIsLoaded] = useState(initiallyWarmed);
  const [hasError, setHasError] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(priority || initiallyWarmed);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const warmed = isImageWarmed(resolvedSrc);
    setIsLoaded(warmed);
    setHasError(false);
    setShouldLoad(priority || warmed);
  }, [resolvedSrc, priority]);

  // IntersectionObserver — preload 280px before entering viewport
  useEffect(() => {
    if (priority || shouldLoad) return;

    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '280px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [priority, shouldLoad]);

  const handleLoad = useCallback(() => {
    markImageWarmed(resolvedSrc);
    setIsLoaded(true);
    onLoad?.();
  }, [onLoad, resolvedSrc]);

  const handleError = useCallback(() => {
    setHasError(true);
    setIsLoaded(true);
  }, []);

  const hasValidSrc = Boolean(
    resolvedSrc &&
      typeof resolvedSrc === 'string' &&
      resolvedSrc.trim().length > 0 &&
      (resolvedSrc.startsWith('http://') ||
        resolvedSrc.startsWith('https://') ||
        resolvedSrc.startsWith('data:') ||
        resolvedSrc.startsWith('/'))
  );

  const baseContainerStyle = fill
    ? `relative w-full h-full overflow-hidden bg-surface ${containerClassName}`
    : `relative inline-block overflow-hidden bg-surface ${containerClassName}`;

  if (!hasValidSrc || hasError) {
    return (
      <div
        ref={containerRef}
        className={`${baseContainerStyle} bg-gradient-to-br from-surface via-surface-2 to-bg flex flex-col items-center justify-center p-3 text-faint`}
        onClick={onClick}
      >
        <div className="w-9 h-9 rounded-full bg-surface-2 border border-line flex items-center justify-center text-muted mb-1.5 shadow-inner">
          {hasError ? <ImageOff size={16} /> : <Camera size={16} />}
        </div>
        {(fallbackText || alt) && (
          <span className="text-[11px] text-center font-medium text-muted line-clamp-2 px-2">
            {fallbackText ?? alt}
          </span>
        )}
      </div>
    );
  }

  const defaultSizes = fill
    ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
    : undefined;

  const isVisible = isLoaded && revealReady;

  return (
    <div ref={containerRef} className={baseContainerStyle} onClick={onClick}>
      {shouldLoad && hasValidSrc && (
        <Image
          src={resolvedSrc}
          alt={alt}
          fill={fill}
          width={!fill ? width ?? 400 : undefined}
          height={!fill ? height ?? 400 : undefined}
          priority={priority}
          unoptimized={unoptimized ?? shouldBeUnoptimized(resolvedSrc)}
          loading={priority ? 'eager' : 'lazy'}
          sizes={sizes ?? defaultSizes}
          quality={quality}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          className={`${className} transition-opacity duration-300 ease-out ${
            isVisible ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}

export default LazyImage;
