"use client";

import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Check, Crop as CropIcon } from 'lucide-react';
import {
  uploadAvatar,
  uploadContestCover,
  uploadSubmissionPhoto,
} from '@/services/storageService';
import {
  cropAndCompressImage,
  type CropAreaNormalized,
} from '@/utils/imageCompression';

export type CropAspectKey = '4:5' | '1:1' | '4:3' | '16:9';

const ASPECT_OPTIONS: Array<{ key: CropAspectKey; label: string; ratio: number }> = [
  { key: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
  { key: '1:1', label: '1:1 Square', ratio: 1 },
  { key: '4:3', label: '4:3 Frame', ratio: 4 / 3 },
  { key: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
];

export interface ImageCropUploadModalProps {
  isOpen: boolean;
  file: File | null;
  title?: string;
  defaultAspect?: CropAspectKey;
  lockAspect?: boolean;
  circularGuide?: boolean;
  deferUpload?: boolean;
  uploadKind?: 'submission' | 'cover' | 'avatar';
  contestId?: string;
  onClose: () => void;
  onUploaded?: (result: {
    url: string;
    byteSize?: number;
    width?: number;
    height?: number;
  }) => void;
  onCropped?: (result: {
    file: File;
    byteSize: number;
    width: number;
    height: number;
  }) => void;
}

export function ImageCropUploadModal({
  isOpen,
  file,
  title = 'Frame & optimize photo',
  defaultAspect = '4:5',
  lockAspect = false,
  circularGuide = false,
  deferUpload = false,
  uploadKind = 'submission',
  contestId = 'studio',
  onClose,
  onUploaded,
  onCropped,
}: ImageCropUploadModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [aspectKey, setAspectKey] = useState<CropAspectKey>(defaultAspect);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAspectKey(defaultAspect);
  }, [defaultAspect, isOpen]);

  useEffect(() => {
    if (!isOpen || !file) {
      setObjectUrl(null);
      setNaturalSize(null);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setError(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setError(null);

    const img = new Image();
    img.onload = () => {
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      setError('Could not read image dimensions. Try another file.');
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [isOpen, file]);

  if (!isOpen || !file) return null;

  const activeAspect =
    ASPECT_OPTIONS.find((opt) => opt.key === aspectKey) || ASPECT_OPTIONS[0];

  // Calculate base rendered image dimensions inside the crop box (cover fit at zoom=1)
  const getCoverGeometry = (frameW: number, frameH: number) => {
    if (!naturalSize || naturalSize.w <= 0 || naturalSize.h <= 0) {
      return { baseW: frameW, baseH: frameH, maxPanX: 0, maxPanY: 0 };
    }
    const imgRatio = naturalSize.w / naturalSize.h;
    const frameRatio = frameW / frameH;
    let baseW: number;
    let baseH: number;
    if (imgRatio > frameRatio) {
      baseH = frameH;
      baseW = frameH * imgRatio;
    } else {
      baseW = frameW;
      baseH = frameW / imgRatio;
    }
    const scaledW = baseW * zoom;
    const scaledH = baseH * zoom;
    const maxPanX = Math.max(0, (scaledW - frameW) / 2);
    const maxPanY = Math.max(0, (scaledH - frameH) / 2);
    return { baseW, baseH, maxPanX, maxPanY };
  };

  const clampPan = (x: number, y: number, nextZoom = zoom) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || !naturalSize) return { x, y };
    const imgRatio = naturalSize.w / naturalSize.h;
    const frameRatio = rect.width / rect.height;
    const baseW = imgRatio > frameRatio ? rect.height * imgRatio : rect.width;
    const baseH = imgRatio > frameRatio ? rect.height : rect.width / imgRatio;
    const maxPanX = Math.max(0, (baseW * nextZoom - rect.width) / 2);
    const maxPanY = Math.max(0, (baseH * nextZoom - rect.height) / 2);
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, x)),
      y: Math.max(-maxPanY, Math.min(maxPanY, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleZoomChange = (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(3, nextZoom));
    setZoom(clamped);
    setPan((prev) => clampPan(prev.x, prev.y, clamped));
  };

  const computeNormalizedCrop = (): CropAreaNormalized | undefined => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || !naturalSize || rect.width <= 0 || rect.height <= 0) return undefined;

    const { baseW, baseH } = getCoverGeometry(rect.width, rect.height);
    const scaledW = baseW * zoom;
    const scaledH = baseH * zoom;

    const imgLeft = (rect.width - scaledW) / 2 + pan.x;
    const imgTop = (rect.height - scaledH) / 2 + pan.y;

    const normX = Math.max(0, Math.min(1, -imgLeft / scaledW));
    const normY = Math.max(0, Math.min(1, -imgTop / scaledH));
    const normW = Math.max(0.05, Math.min(1 - normX, rect.width / scaledW));
    const normH = Math.max(0.05, Math.min(1 - normY, rect.height / scaledH));

    return { x: normX, y: normY, width: normW, height: normH };
  };

  const handleConfirm = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const crop = computeNormalizedCrop();

      if (deferUpload && onCropped) {
        const compressed = await cropAndCompressImage(
          file,
          crop ?? { x: 0, y: 0, width: 1, height: 1 },
          uploadKind === 'avatar'
            ? { maxWidth: 400, maxHeight: 400, maxSizeBytes: 80 * 1024, mimeType: 'image/webp' }
            : { maxWidth: 1080, maxHeight: 1080, maxSizeBytes: 140 * 1024, mimeType: 'image/webp' }
        );
        onCropped({
          file: compressed.file,
          byteSize: compressed.compressedSize,
          width: compressed.width,
          height: compressed.height,
        });
        onClose();
        return;
      }

      const res =
        uploadKind === 'cover'
          ? await uploadContestCover(contestId, file, crop)
          : uploadKind === 'avatar'
          ? await uploadAvatar('me', file, crop)
          : await uploadSubmissionPhoto(contestId, `p_${Date.now()}`, 0, file, crop);

      if (res.error || !res.path) {
        setError(res.error || 'Could not upload photo. Make sure you are signed in.');
        setUploading(false);
        return;
      }

      onUploaded?.({
        url: res.path,
        byteSize: res.byteSize,
        width: res.width,
        height: res.height,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const previewImgStyle: React.CSSProperties | undefined = (() => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!naturalSize) return undefined;
    const frameW = rect?.width || 360;
    const frameH = frameW / activeAspect.ratio;
    const { baseW, baseH } = getCoverGeometry(frameW, frameH);
    const widthPct = (baseW / frameW) * 100 * zoom;
    const heightPct = (baseH / frameH) * 100 * zoom;
    return {
      width: `${widthPct}%`,
      height: `${heightPct}%`,
      transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
    };
  })();

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-scrim/90 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={uploading ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <div className="flex items-center gap-2.5 min-w-0">
            <CropIcon size={17} className="text-accent shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-ink truncate">{title}</h3>
              <p className="text-xs text-muted">
                {deferUpload
                  ? 'Drag and zoom to frame · Saved when you tap Save Changes'
                  : 'Drag to reframe · Auto-compressed to WebP ≤ 140 KB'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="Close cropper"
            className="w-9 h-9 rounded-full text-muted hover:text-ink hover:bg-surface-2 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        {/* Aspect Presets */}
        <div className="px-5 pt-4 flex items-center justify-between gap-2 flex-wrap">
          {lockAspect ? (
            <span className="text-xs font-medium text-muted">
              {activeAspect.label}
            </span>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  disabled={uploading}
                  onClick={() => {
                    setAspectKey(opt.key);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    aspectKey === opt.key
                      ? 'border-accent bg-accent/15 text-accent-soft'
                      : 'border-line bg-bg text-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="text-xs text-muted hover:text-ink inline-flex items-center gap-1 px-2 py-1"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        </div>

        {/* Interactive Crop Viewport */}
        <div className="px-5 py-4 flex justify-center">
          <div
            ref={frameRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ aspectRatio: `${activeAspect.ratio}` }}
            className={`relative w-full max-w-[360px] max-h-[380px] rounded-xl overflow-hidden bg-bg border border-accent/45 select-none touch-none ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            {objectUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={objectUrl}
                alt="Crop preview"
                draggable={false}
                style={previewImgStyle}
                className="absolute left-1/2 top-1/2 max-w-none pointer-events-none select-none"
              />
            )}

            {circularGuide ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="w-full h-full rounded-full border-2 border-accent/80 shadow-[0_0_0_9999px_rgba(19,17,16,0.55)]" />
              </div>
            ) : (
              /* Subtle rule-of-thirds overlay */
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-white/15" />
                <div className="border-r border-b border-white/15" />
                <div className="border-b border-white/15" />
                <div className="border-r border-b border-white/15" />
                <div className="border-r border-b border-white/15" />
                <div className="border-b border-white/15" />
                <div className="border-r border-white/15" />
                <div className="border-r border-white/15" />
                <div />
              </div>
            )}
          </div>
        </div>

        {/* Zoom Slider */}
        <div className="px-5 pb-4 flex items-center gap-3">
          <button
            type="button"
            disabled={uploading || zoom <= 1}
            onClick={() => handleZoomChange(zoom - 0.15)}
            aria-label="Zoom out"
            className="w-8 h-8 rounded-lg bg-bg border border-line text-muted hover:text-ink flex items-center justify-center disabled:opacity-40"
          >
            <ZoomOut size={15} />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            disabled={uploading}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            aria-label="Zoom level"
            className="flex-1 accent-[#c4a574] cursor-pointer"
          />
          <button
            type="button"
            disabled={uploading || zoom >= 3}
            onClick={() => handleZoomChange(zoom + 0.15)}
            aria-label="Zoom in"
            className="w-8 h-8 rounded-lg bg-bg border border-line text-muted hover:text-ink flex items-center justify-center disabled:opacity-40"
          >
            <ZoomIn size={15} />
          </button>
          <span className="text-xs text-muted tabular-nums w-10 text-right">
            {zoom.toFixed(1)}×
          </span>
        </div>

        {error && (
          <div className="mx-5 mb-4 p-3 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-4 border-t border-line bg-bg/60 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-muted hover:text-ink transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Check size={14} />
            <span>
              {uploading
                ? deferUpload
                  ? 'Applying crop...'
                  : 'Optimizing & saving...'
                : deferUpload
                ? 'Use photo'
                : 'Save framed photo'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
