"use client";

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { X, User, AlertTriangle } from 'lucide-react';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';

export interface EditProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialData: {
    displayName: string;
    bio: string;
    showParticipations: boolean;
    avatarUrl?: string | null;
  };
  onSave: (data: { displayName: string; bio: string; showParticipations: boolean }) => Promise<void>;
  onAvatarUpload: (file: File) => Promise<void>;
  onLogout: () => void;
  isSaving?: boolean;
  isUploading?: boolean;
}

export function EditProfileSheet({
  isOpen,
  onClose,
  initialData,
  onSave,
  onAvatarUpload,
  onLogout,
  isSaving = false,
  isUploading = false,
}: EditProfileSheetProps) {
  const [displayName, setDisplayName] = useState(initialData.displayName || '');
  const [bio, setBio] = useState(initialData.bio || '');
  const [showParticipations, setShowParticipations] = useState(initialData.showParticipations ?? true);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setDisplayName(initialData.displayName || '');
      setBio(initialData.bio || '');
      setShowParticipations(initialData.showParticipations ?? true);
      setShowLogoutConfirm(false);
    }
  }, [isOpen, initialData]);

  const hasChanged =
    displayName.trim() !== (initialData.displayName || '').trim() ||
    bio.trim() !== (initialData.bio || '').trim() ||
    showParticipations !== (initialData.showParticipations ?? true);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showLogoutConfirm) {
          setShowLogoutConfirm(false);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, showLogoutConfirm, onClose]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onAvatarUpload(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasChanged || isSaving) return;

    await onSave({
      displayName: displayName.trim(),
      bio: bio.trim(),
      showParticipations,
    });
    onClose();
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    onClose();
    onLogout();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-title"
      className="fixed inset-0 z-50 bg-bg md:bg-scrim md:backdrop-blur-xs text-ink flex flex-col items-center md:justify-center md:p-4 overflow-y-auto animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Full-screen on mobile, crisp centered modal card on desktop */}
      <div className="w-full max-w-lg min-h-screen md:min-h-0 flex flex-col px-5 py-4 md:p-6 justify-between relative bg-bg md:bg-surface md:border md:border-line md:rounded-2xl md:shadow-2xl">
        <div>
          <div className="flex items-center justify-between py-2 border-b border-line mb-6">
            <h1 id="edit-profile-title" className="font-display text-xl font-bold tracking-tight text-ink">
              Edit Profile
            </h1>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-full bg-surface-2 border border-line text-muted hover:text-ink flex items-center justify-center transition-colors"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>

          {/* Avatar Block */}
          <div className="flex flex-col items-center mb-6">
            <div className="relative w-20 h-20 rounded-full ring-2 ring-accent ring-offset-2 ring-offset-bg overflow-hidden bg-surface-2 flex items-center justify-center shadow-md">
              {(() => {
                const resolved = initialData.avatarUrl
                  ? resolveImageUrl(initialData.avatarUrl, 'avatars')
                  : null;
                const isValid =
                  resolved &&
                  (resolved.startsWith('http://') ||
                    resolved.startsWith('https://') ||
                    resolved.startsWith('data:') ||
                    resolved.startsWith('/'));
                return isValid ? (
                  <Image
                    src={resolved}
                    alt={displayName || 'Avatar'}
                    fill
                    unoptimized={shouldBeUnoptimized(resolved)}
                    className="object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-surface-2 text-accent">
                    <User size={42} strokeWidth={2} className="translate-y-1" />
                  </div>
                );
              })()}

              {isUploading && (
                <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs font-bold text-ink">
                  ...
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="text-accent hover:text-accent-soft font-semibold text-sm mt-2.5 transition-colors rounded px-2 py-0.5 cursor-pointer"
            >
              {isUploading ? 'Uploading...' : 'Change photo'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          <form id="edit-profile-form" onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="field-display-name"
                className="block text-faint uppercase text-[11px] font-semibold tracking-wider mb-1.5"
              >
                Name
              </label>
              <input
                id="field-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                required
                className="w-full bg-surface md:bg-bg border border-line rounded-xl px-4 py-3 text-ink text-sm font-medium focus:border-accent focus:outline-none transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="field-bio"
                  className="text-faint uppercase text-[11px] font-semibold tracking-wider"
                >
                  Bio
                </label>
                <span className="text-xs font-medium text-muted tabular-nums">
                  {bio.length} / 120
                </span>
              </div>
              <textarea
                id="field-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value.slice(0, 120))}
                maxLength={120}
                rows={3}
                placeholder="Tell about yourself..."
                className="w-full bg-surface md:bg-bg border border-line rounded-xl px-4 py-3 text-ink text-sm font-medium focus:border-accent focus:outline-none transition-colors resize-none leading-relaxed"
              />
            </div>

            <div
              className="bg-surface md:bg-bg border border-line rounded-xl p-4 flex items-center justify-between cursor-pointer transition-colors hover:border-line-strong"
              onClick={() => setShowParticipations((prev) => !prev)}
            >
              <div className="pr-3">
                <div className="text-sm font-semibold text-ink">Show participations</div>
                <div className="text-xs text-muted mt-0.5 leading-snug">
                  Your contest entries are visible on your public profile
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={showParticipations}
                aria-label="Show participations on public profile"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowParticipations((prev) => !prev);
                }}
                className={`w-12 h-7 rounded-full p-1 transition-colors relative shrink-0 ${
                  showParticipations ? 'bg-accent' : 'bg-surface-2 border border-line'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-ink transition-transform shadow-md ${
                    showParticipations ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </form>
        </div>

        <div className="pt-6 pb-2 flex flex-col items-center space-y-3">
          <button
            type="submit"
            form="edit-profile-form"
            disabled={!hasChanged || isSaving}
            className={`w-full py-3.5 px-6 rounded-xl font-semibold text-sm transition-all text-center ${
              hasChanged && !isSaving
                ? 'bg-accent-solid hover:bg-accent-hover text-white shadow-md active:scale-[0.99] cursor-pointer'
                : 'bg-surface-2 text-faint cursor-not-allowed border border-line'
            }`}
          >
            {isSaving ? 'Saving...' : 'Save Changes'}
          </button>

          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            className="text-muted hover:text-danger text-sm font-semibold py-2 transition-colors cursor-pointer rounded px-3"
          >
            Sign Out
          </button>
        </div>
      </div>

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[60] bg-scrim backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            aria-describedby="logout-confirm-desc"
            className="bg-surface border border-line rounded-2xl p-6 max-w-sm w-full shadow-2xl text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-full bg-danger/15 border border-danger/30 text-danger flex items-center justify-center mx-auto">
              <AlertTriangle size={22} />
            </div>
            <div>
              <h2 id="logout-confirm-title" className="text-lg font-bold text-ink font-display">
                Sign out of your account?
              </h2>
              <p id="logout-confirm-desc" className="text-xs text-muted mt-1 leading-relaxed">
                You will need to sign in again to submit entries and vote.
              </p>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-surface-2 hover:bg-line text-muted hover:text-ink text-sm font-semibold border border-line transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="flex-1 py-2.5 px-4 rounded-xl bg-danger hover:opacity-90 text-white text-sm font-semibold shadow-md transition-colors"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EditProfileSheet;
