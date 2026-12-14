import { apiFetch } from '@/lib/apiClient';
import {
  compressImageFile,
  cropAndCompressImage,
  type CompressImageOptions,
  type CropAreaNormalized,
} from '@/utils/imageCompression';

export const MAX_PHOTOS_PER_ENTRY = 4;

function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image data'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export interface UploadedMediaResult {
  path: string | null;
  byteSize?: number;
  width?: number;
  height?: number;
  error: string | null;
}

/**
 * Compresses an image to WebP <= 140 KB and stores it in PostgreSQL media_assets
 * via POST /api/media, returning a lightweight cacheable URL (/api/media/<id>).
 */
async function compressAndStoreMedia(
  file: File,
  options: CompressImageOptions,
  crop?: CropAreaNormalized
): Promise<UploadedMediaResult> {
  try {
    const result = crop
      ? await cropAndCompressImage(file, crop, options)
      : await compressImageFile(file, options);

    const dataUrl = await fileToDataUrl(result.file);
    const res = await apiFetch<{
      id: string;
      url: string;
      byteSize: number;
      width: number;
      height: number;
    }>('/api/media', {
      method: 'POST',
      body: {
        dataUrl,
        width: result.width,
        height: result.height,
      },
      requireAuth: true,
    });

    if (res.error || !res.data?.url) {
      return {
        path: null,
        error: res.error || 'Could not upload photo. Please sign in and try again.',
      };
    }

    return {
      path: res.data.url,
      byteSize: res.data.byteSize,
      width: res.data.width,
      height: res.data.height,
      error: null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An error occurred preparing photo';
    return { path: null, error: message };
  }
}

export async function uploadAvatar(
  _userId: string,
  file: File,
  crop?: CropAreaNormalized
): Promise<UploadedMediaResult> {
  return compressAndStoreMedia(
    file,
    { maxWidth: 400, maxHeight: 400, maxSizeBytes: 80 * 1024, mimeType: 'image/webp' },
    crop
  );
}

export async function uploadSubmissionPhoto(
  _contestId: string,
  _participantId: string,
  _index: number,
  file: File,
  crop?: CropAreaNormalized
): Promise<UploadedMediaResult> {
  return compressAndStoreMedia(
    file,
    { maxWidth: 1080, maxHeight: 1080, maxSizeBytes: 140 * 1024, mimeType: 'image/webp' },
    crop
  );
}

export async function uploadContestCover(
  _contestId: string,
  file: File,
  crop?: CropAreaNormalized
): Promise<UploadedMediaResult> {
  return compressAndStoreMedia(
    file,
    { maxWidth: 1080, maxHeight: 1080, maxSizeBytes: 140 * 1024, mimeType: 'image/webp' },
    crop
  );
}

export function isSafeMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getPublicUrl(
  _bucketName: 'avatars' | 'submissions' | 'contests',
  path: string,
  _options?: {
    width?: number;
    height?: number;
    quality?: number;
    resize?: 'origin' | 'cover' | 'fill' | 'inside' | 'outside';
  }
): string {
  if (!path) return '';
  if (isSafeMediaUrl(path)) {
    return path.trim();
  }
  return '';
}

export function resolveImageUrl(
  path?: string | null,
  _bucket: 'avatars' | 'submissions' | 'contests' = 'avatars',
  fallback: string = ''
): string {
  if (!path || typeof path !== 'string') return fallback;
  const trimmed = path.trim();
  if (!trimmed) return fallback;

  if (isSafeMediaUrl(trimmed)) {
    return trimmed;
  }

  return fallback || '/img/contests/tennis_court.jpg';
}

const OPTIMIZED_HOST_SUFFIXES = [
  'images.unsplash.com',
  'plus.unsplash.com',
  'picsum.photos',
  'elements-resized.envatousercontent.com',
  '.envatousercontent.com',
  '.envato.com',
  'images.pexels.com',
  'cdn.pixabay.com',
  '.googleusercontent.com',
  '.githubusercontent.com',
  '.cloudinary.com',
  '.imgur.com',
  '.firebasestorage.app',
  'firebasestorage.googleapis.com',
];

export function shouldBeUnoptimized(src?: string | null): boolean {
  if (!src || typeof src !== 'string') return false;
  if (src.startsWith('/api/media/') || src.startsWith('data:')) return true;
  if (src.startsWith('/')) return false;
  try {
    const url = new URL(src);
    const host = url.hostname.toLowerCase();
    const isConfigured = OPTIMIZED_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(suffix)
    );
    return !isConfigured;
  } catch {
    return true;
  }
}

export const imgUrl = {
  avatar: (path: string) => getPublicUrl('avatars', path, { width: 128, height: 128, resize: 'cover' }),
  avatarLarge: (path: string) => getPublicUrl('avatars', path, { width: 256, height: 256, resize: 'cover' }),
  contestCover: (path: string, width = 640) => getPublicUrl('contests', path, { width, resize: 'cover', quality: 85 }),
  submission: (path: string, width = 800) => getPublicUrl('submissions', path, { width, resize: 'cover', quality: 85 }),
  submissionThumb: (path: string) => getPublicUrl('submissions', path, { width: 400, height: 400, resize: 'cover', quality: 75 }),
};
