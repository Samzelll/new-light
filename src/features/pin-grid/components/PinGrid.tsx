// src/features/pin-grid/components/PinGrid.tsx
import React, { useEffect, useRef, useMemo } from 'react';
import { assign } from '../model/masonry';
import { useBatchGate } from '../hooks/useBatchGate';
import { PinCard } from './PinCard';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import type { PinItem, ColumnAssignment } from '../model/types';

export interface PinGridProps {
  pins: PinItem[];
  columns?: number;
  batchSize?: number;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  onFail?: 'placeholder' | 'hide';
  onPinClick?: (pin: PinItem) => void;
  className?: string;
}

export function PinGrid({
  pins,
  columns = 2,
  batchSize = 10,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  onFail = 'placeholder',
  onPinClick,
  className = '',
}: PinGridProps) {
  // 1. Synchronized batch gate hook
  const {
    pinStatus,
    revealedPins,
    stragglerPins,
    isBatchLoading,
    isInitialBatchPending,
    retry,
  } = useBatchGate(pins, { batchSize, onFail });

  // 2. Stable masonry assignment (cached across renders, never shifting existing pins)
  const assignmentRef = useRef<ColumnAssignment | null>(null);

  const columnAssignment = useMemo(() => {
    const updated = assign(pins, columns, assignmentRef.current);
    assignmentRef.current = updated;
    return updated;
  }, [pins, columns]);

  // 3. Early start sentinel (rootMargin 150% below grid bottom)
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onLoadMore || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && !isBatchLoading && !isLoadingMore) {
          onLoadMore();
        }
      },
      { rootMargin: '0px 0px 150% 0px', threshold: 0 }
    );

    const el = sentinelRef.current;
    if (el) observer.observe(el);

    return () => observer.disconnect();
  }, [onLoadMore, hasMore, isBatchLoading, isLoadingMore]);

  // 4. Mid-batch sentinel (~50% of the current batch)
  const midPinId = useMemo(() => {
    if (pins.length <= 4) return null;
    const midIndex = Math.max(0, pins.length - Math.floor(batchSize / 2));
    return pins[midIndex]?.id || null;
  }, [pins, batchSize]);

  useEffect(() => {
    if (!onLoadMore || !hasMore || !midPinId) return;

    const el = document.querySelector(`[data-pin-id="${midPinId}"]`);
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isBatchLoading && !isLoadingMore) {
          onLoadMore();
        }
      },
      { rootMargin: '0px 0px 50% 0px', threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [midPinId, onLoadMore, hasMore, isBatchLoading, isLoadingMore]);

  return (
    <div
      role="region"
      aria-label="Masonry Pins Grid"
      aria-busy={isBatchLoading}
      className={`relative w-full flex flex-col ${className}`}
    >
      {/* Clean centered spinner while the initial visible batch decodes together */}
      {isInitialBatchPending && (
        <div
          role="status"
          aria-live="polite"
          className="w-full min-h-[54vh] flex items-center justify-center py-16 animate-fade-in"
        >
          <LoadingSpinner size="lg" />
        </div>
      )}

      {/* ── Flex Columns Layout (revealed cohesively as a batch, never jagged boxes) ── */}
      <div
        className={`w-full flex card-gap items-start transition-opacity duration-300 ease-out ${
          isInitialBatchPending
            ? 'opacity-0 pointer-events-none h-0 overflow-hidden'
            : 'opacity-100'
        }`}
      >
        {columnAssignment.columns.map((columnPins, colIdx) => (
          <div
            key={`col-${colIdx}`}
            className="flex-1 flex flex-col card-gap min-w-0"
          >
            {columnPins.map((pin) => (
              <PinCard
                key={pin.id}
                pin={pin}
                status={pinStatus[pin.id] || 'pending'}
                isRevealed={revealedPins.has(pin.id)}
                isStraggler={stragglerPins.has(pin.id)}
                onRetry={retry}
                onFail={onFail}
                onClick={onPinClick}
              />
            ))}
          </div>
        ))}
      </div>

      {/* ── Clean Centered Spinner While Next Infinite-Scroll Batch Loads ── */}
      {!isInitialBatchPending && (isBatchLoading || isLoadingMore) && (
        <div
          role="status"
          aria-live="polite"
          className="w-full py-8 flex items-center justify-center animate-fade-in"
        >
          <LoadingSpinner size="sm" />
        </div>
      )}

      {/* ── Infinite Scroll Early-Start Sentinel ── */}
      <div
        ref={sentinelRef}
        className="w-full h-4 pointer-events-none opacity-0"
        aria-hidden="true"
      />
    </div>
  );
}
