"use client";

import React from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { LazyImage } from '@/components/common/LazyImage';
import type { ContestType } from '@/constants/contestTypes';

interface ContestPreviewCardProps {
  selectedFormat: ContestType;
  activeCategoryName: string;
  title: string;
  description: string;
  coverUrl: string;
  redPhoto: string;
  redName: string;
  greenPhoto: string;
  greenName: string;
  maxParticipants: number | '';
  prize: string;
}

export function ContestPreviewCard({
  selectedFormat,
  activeCategoryName,
  title,
  description,
  coverUrl,
  redPhoto,
  redName,
  greenPhoto,
  greenName,
  maxParticipants,
  prize,
}: ContestPreviewCardProps) {
  return (
    <aside className="xl:col-span-4 xl:sticky xl:top-20">
      <div className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-muted">Preview</p>
          <span className="text-xs text-accent font-medium">{activeCategoryName}</span>
        </div>

        {selectedFormat === 'battle' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="relative aspect-[4/5] rounded-xl overflow-hidden bg-bg border border-side-a/40">
              {redPhoto ? (
                <LazyImage src={redPhoto} alt="Side A preview" fill className="object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-faint p-3 text-center gap-1.5">
                  <ImageIcon size={20} />
                  <span className="text-[11px]">Side A</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/90 to-transparent p-2.5">
                <p className="font-display text-xs font-bold text-ink truncate">
                  {redName || 'Contender 1'}
                </p>
              </div>
            </div>

            <div className="relative aspect-[4/5] rounded-xl overflow-hidden bg-bg border border-side-b/40">
              {greenPhoto ? (
                <LazyImage src={greenPhoto} alt="Side B preview" fill className="object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-faint p-3 text-center gap-1.5">
                  <ImageIcon size={20} />
                  <span className="text-[11px]">Side B</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#131110]/90 to-transparent p-2.5">
                <p className="font-display text-xs font-bold text-ink truncate">
                  {greenName || 'Contender 2'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-bg border border-line">
            {coverUrl ? (
              <LazyImage src={coverUrl} alt="Cover preview" fill className="object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-faint gap-2 p-6 text-center">
                <ImageIcon size={24} strokeWidth={1.6} />
                <span className="text-xs text-muted">Cover preview</span>
              </div>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-bold text-ink leading-snug">
            {title.trim() || 'Untitled'}
          </h3>
          {description.trim() && (
            <p className="text-xs text-muted line-clamp-2">{description.trim()}</p>
          )}
          <div className="pt-2 border-t border-line flex items-center justify-between text-xs text-faint tabular-nums">
            <span>
              {selectedFormat === 'battle'
                ? '1v1 Battle'
                : maxParticipants
                ? `Up to ${maxParticipants} spots`
                : 'Open capacity'}
            </span>
            <span>
              {prize.trim() || (selectedFormat === 'eternal' ? 'Evergreen' : 'Community vote')}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
