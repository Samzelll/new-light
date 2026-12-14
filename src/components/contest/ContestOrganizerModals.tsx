"use client";

import React from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { ContestStatus } from '@/constants/contestTypes';

interface ContestStatusSheetProps {
  isOpen: boolean;
  currentStatus: string;
  onClose: () => void;
  onSelectStatus: (status: ContestStatus) => void;
  onOpenAddModal: () => void;
}

export function ContestStatusSheet({
  isOpen,
  currentStatus,
  onClose,
  onSelectStatus,
  onOpenAddModal,
}: ContestStatusSheetProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4">
      <div
        className="absolute inset-0 bg-scrim backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-full max-w-lg bg-surface-2 border-t md:border border-line rounded-t-[24px] md:rounded-[24px] p-6 space-y-4 z-10 animate-fade-in pb-safe md:pb-6 text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h3 className="text-base font-bold text-ink font-display">Contest status</h3>
            <p className="text-xs text-muted mt-0.5">Organizer management controls</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-surface hover:bg-surface-2 border border-line flex items-center justify-center text-muted hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-2">
          {(
            [
              {
                key: 'active',
                label: 'Active (Voting)',
                desc: 'Open for live community voting',
              },
              {
                key: 'registration',
                label: 'Registration open',
                desc: 'Open for entry submissions',
              },
              {
                key: 'paused',
                label: 'Paused',
                desc: 'Temporarily on hold',
              },
              {
                key: 'completed',
                label: 'Completed',
                desc: 'Finalized with Top 10 podium',
              },
            ] as const
          ).map((opt) => {
            const isCurrent = currentStatus === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  onSelectStatus(opt.key);
                  onClose();
                }}
                className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between transition-colors ${
                  isCurrent
                    ? 'border-accent bg-accent/15'
                    : 'border-line bg-surface hover:bg-surface-2'
                }`}
              >
                <div>
                  <div
                    className={`text-sm font-bold ${
                      isCurrent ? 'text-accent font-display' : 'text-ink'
                    }`}
                  >
                    {opt.label}
                  </div>
                  <div className="text-xs text-muted mt-0.5">{opt.desc}</div>
                </div>
                {isCurrent && (
                  <span className="w-6 h-6 rounded-full bg-accent text-on-accent flex items-center justify-center shrink-0">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-line">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAddModal();
            }}
            className="w-full py-3 rounded-xl bg-surface hover:bg-surface-2 border border-line-strong text-xs font-semibold text-ink transition-colors flex items-center justify-center gap-2"
          >
            <Plus size={14} />
            <span>Directly add competitor</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface AddCompetitorModalProps {
  isOpen: boolean;
  name: string;
  photo: string;
  desc: string;
  submitting: boolean;
  onNameChange: (v: string) => void;
  onPhotoChange: (v: string) => void;
  onDescChange: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function AddCompetitorModal({
  isOpen,
  name,
  photo,
  desc,
  submitting,
  onNameChange,
  onPhotoChange,
  onDescChange,
  onClose,
  onSubmit,
}: AddCompetitorModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-scrim backdrop-blur-xs" onClick={onClose} />
      <form
        onSubmit={onSubmit}
        className="relative w-full max-w-md bg-surface-2 border border-line rounded-2xl p-6 space-y-4 z-10 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h3 className="text-base font-bold text-ink font-display">Add competitor</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-surface border border-line flex items-center justify-center text-muted hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Entry title</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="e.g. Dusk Horizon"
              className="w-full rounded-xl bg-surface border border-line px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">Photo URL</label>
            <input
              type="url"
              required
              value={photo}
              onChange={(e) => onPhotoChange(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl bg-surface border border-line px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">
              Description (optional)
            </label>
            <textarea
              rows={2}
              value={desc}
              onChange={(e) => onDescChange(e.target.value)}
              placeholder="Short caption..."
              className="w-full rounded-xl bg-surface border border-line px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent resize-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-surface border border-line text-sm font-semibold text-muted hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold disabled:opacity-60"
          >
            {submitting ? 'Adding...' : 'Add entry'}
          </button>
        </div>
      </form>
    </div>
  );
}
