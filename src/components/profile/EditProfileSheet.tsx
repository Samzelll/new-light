"use client";

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { X, User, AlertTriangle } from 'lucide-react';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { ImageCropUploadModal } from '@/components/common/ImageCropUploadModal';

export interface EditProfileSavePayload {
  displayName: string;
  bio: string;
  showParticipations: boolean;
  avatarFile?: File | null;
}

export interface EditProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialData: {
    displayName: string;
    bio: string;
    showParticipations: boolean;
    avatarUrl?: string | null;
  };
  onSave: (data: EditProfileSavePayload) => Promise<{ error?: string | null } | void>;
  onLogout: () => void;
  isSaving?: boolean;
}

export function EditProfileSheet({
  isOpen,
  onClose,
  initialData,
  onSave,
  onLogout,
  isSaving = false,
}: EditProfileSheetProps) {
  const [displayName, setDisplayName] = useState(initialData.displayName || '');
  const [bio, setBio] = useState(initialData.bio || '');
  const [showParticipations, setShowParticipations] = useState(initialData.showParticipations ?? true);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<string | null>(null);
  const [cropSourceFile, setCropSourceFile] = useState<File | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  const clearPendingAvatar = () => {
    setPendingAvatarPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPendingAvatarFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setDisplayName(initialData.displayName || '');
      setBio(initialData.bio || '');
      setShowParticipations(initialData.showParticipations ?? true);
      setSaveError(null);
      setShowLogoutConfirm(false);
      setCropSourceFile(null);
      setPendingAvatarFile(null);
      setPendingAvatarPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    } else if (!isOpen && wasOpenRef.current) {
      setCropSourceFile(null);
      setPendingAvatarFile(null);
      setPendingAvatarPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialData]);

  useEffect(() => {
    return () => {
      if (pendingAvatarPreview) {
        URL.revokeObjectURL(pendingAvatarPreview);
      }
    };
  }, [pendingAvatarPreview]);

  const hasChanged =
    Boolean(pendingAvatarFile) ||
    displayName.trim() !== (initialData.displayName || '').trim() ||
    bio.trim() !== (initialData.bio || '').trim() ||
    showParticipations !== (initialData.showParticipations ?? true);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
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
  }, [isOpen, isSaving, showLogoutConfirm, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setSaveError('Please select a valid image file.');
      return;
    }

    setSaveError(null);
    setCropSourceFile(file);
  };

  const handleAvatarCropped = ({ file }: { file: File }) => {
    const previewUrl = URL.createObjectURL(file);
    setPendingAvatarPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return previewUrl;
    });
    setPendingAvatarFile(file);
    setCropSourceFile(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasChanged || isSaving) return;

    setSaveError(null);
    const result = await onSave({
      displayName: displayName.trim(),
      bio: bio.trim(),
      showParticipations,
      avatarFile: pendingAvatarFile,
    });

    if (result && result.error) {
      setSaveError(result.error);
      return;
    }

    clearPendingAvatar();
    onClose();
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    clearPendingAvatar();
    onClose();
    onLogout();
  };

  const resolvedSavedAvatar = initialData.avatarUrl
    ? resolveImageUrl(initialData.avatarUrl, 'avatars')
    : null;
  const displayedAvatar = pendingAvatarPreview || resolvedSavedAvatar;
  const isValidAvatar =
    Boolean(displayedAvatar) &&
    (displayedAvatar!.startsWith('blob:') ||
      displayedAvatar!.startsWith('http://') ||
      displayedAvatar!.startsWith('https://') ||
      displayedAvatar!.startsWith('data:') ||
      displayedAvatar!.startsWith('/'));

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-title"
      className="fixed inset-0 z-50 bg-bg md:bg-scrim md:backdrop-blur-xs text-ink flex flex-col items-center md:justify-center md:p-4 overflow-y-auto animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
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
              disabled={isSaving}
              aria-label="Close"
              className="w-9 h-9 rounded-full bg-surface-2 border border-line text-muted hover:text-ink flex items-center justify-center transition-colors disabled:opacity-50"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>

          {/* Avatar Block */}
          <div className="flex flex-col items-center mb-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSaving}
              aria-label="Choose profile photo"
              className="relative w-20 h-20 rounded-full ring-2 ring-accent ring-offset-2 ring-offset-bg overflow-hidden bg-surface-2 flex items-center justify-center shadow-md cursor-pointer group disabled:cursor-not-allowed"
            >
              {isValidAvatar && displayedAvatar ? (
                <Image
                  src={displayedAvatar}
                  alt={displayName || 'Avatar'}
                  fill
                  unoptimized={displayedAvatar.startsWith('blob:') || shouldBeUnoptimized(displayedAvatar)}
                  className="object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-surface-2 text-accent">
                  <User size={42} strokeWidth={2} className="translate-y-1" />
                </div>
              )}

              {isSaving && pendingAvatarFile && (
                <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs font-bold text-ink">
                  ...
                </div>
              )}
            </button>

            <div className="flex items-center gap-3 mt-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSaving}
                className="text-accent hover:text-accent-soft font-semibold text-sm transition-colors rounded px-2 py-0.5 cursor-pointer disabled:opacity-50"
              >
                {pendingAvatarFile ? 'Choose another' : 'Change photo'}
              </button>

              {pendingAvatarFile && !isSaving && (
                <button
                  type="button"
                  onClick={clearPendingAvatar}
                  className="text-muted hover:text-ink text-xs font-medium transition-colors rounded px-1.5 py-0.5 cursor-pointer"
                >
                  Revert
                </button>
              )}
            </div>

            {pendingAvatarFile && (
              <p className="text-[11px] text-muted mt-1">
                New photo will be saved when you tap Save Changes
              </p>
            )}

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
                className="block text-muted text-xs font-medium mb-1.5"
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
                  className="text-muted text-xs font-medium"
                >
                  Bio
                </label>
                <span className="text-xs font-medium text-faint tabular-nums">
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

            {saveError && (
              <p className="text-xs text-danger font-medium px-1" role="alert">
                {saveError}
              </p>
            )}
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
            {isSaving ? (pendingAvatarFile ? 'Uploading & Saving...' : 'Saving...') : 'Save Changes'}
          </button>

          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            disabled={isSaving}
            className="text-muted hover:text-danger text-sm font-semibold py-2 transition-colors cursor-pointer rounded px-3 disabled:opacity-50"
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
      <ImageCropUploadModal
        isOpen={Boolean(cropSourceFile)}
        file={cropSourceFile}
        title="Crop profile photo"
        defaultAspect="1:1"
        lockAspect
        circularGuide
        deferUpload
        uploadKind="avatar"
        onClose={() => setCropSourceFile(null)}
        onCropped={handleAvatarCropped}
      />
    </div>
  );
}

export default EditProfileSheet;
