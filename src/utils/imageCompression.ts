// Pure client-side image resize, crop & WebP compression with iterative quality fallback.
// Zero external dependencies — uses Canvas + Blob APIs only.

export interface CompressImageOptions {
  maxWidth?: number; // default: 1080
  maxHeight?: number; // default: 1080
  maxSizeBytes?: number; // default: 140 * 1024 (140 KB Free-Tier target)
  initialQuality?: number; // default: 0.82
  minQuality?: number; // default: 0.45
  mimeType?: 'image/webp' | 'image/jpeg'; // default: 'image/webp'
}

export interface CropAreaNormalized {
  /** Normalized top-left X (0..1 of natural image width) */
  x: number;
  /** Normalized top-left Y (0..1 of natural image height) */
  y: number;
  /** Normalized width (0..1 of natural image width) */
  width: number;
  /** Normalized height (0..1 of natural image height) */
  height: number;
}

export interface CompressImageResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  wasCompressed: boolean;
}

const DEFAULTS = {
  maxWidth: 1080,
  maxHeight: 1080,
  maxSizeBytes: 140 * 1024,
  initialQuality: 0.82,
  minQuality: 0.45,
  mimeType: 'image/webp' as const,
};

/** Load a File/Blob into an HTMLImageElement via object URL. */
export function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode image file.'));
    };
    img.src = url;
  });
}

function computeDimensions(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function drawRegionScaled(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetW: number,
  targetH: number,
  mimeType: string
): HTMLCanvasElement {
  // First extract crop region onto a clean source canvas when cropping
  let source: CanvasImageSource = img;
  let currentW = sw;
  let currentH = sh;

  if (sx !== 0 || sy !== 0 || sw !== img.naturalWidth || sh !== img.naturalHeight) {
    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cropCtx = cropCanvas.getContext('2d');
    if (cropCtx) {
      cropCtx.imageSmoothingEnabled = true;
      cropCtx.imageSmoothingQuality = 'high';
      cropCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      source = cropCanvas;
    }
  }

  // Progressive halving reduces aliasing vs one-shot downscale
  while (currentW / 2 >= targetW && currentH / 2 >= targetH) {
    const half = document.createElement('canvas');
    half.width = Math.round(currentW / 2);
    half.height = Math.round(currentH / 2);
    const ctx = half.getContext('2d');
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, half.width, half.height);
    source = half;
    currentW = half.width;
    currentH = half.height;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#131110';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas toBlob failed.'))),
      type,
      quality
    );
  });
}

function detectSupportedMime(preferred: 'image/webp' | 'image/jpeg'): 'image/webp' | 'image/jpeg' {
  if (preferred !== 'image/webp') return preferred;
  const testCanvas = document.createElement('canvas');
  testCanvas.width = 1;
  testCanvas.height = 1;
  return testCanvas.toDataURL('image/webp').startsWith('data:image/webp')
    ? 'image/webp'
    : 'image/jpeg';
}

function buildFileName(originalName: string, mimeType: string): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'image';
  const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${base}-opt.${ext}`;
}

/**
 * Crops (optional) and compresses an image into a <=140 KB WebP file.
 */
export async function cropAndCompressImage(
  file: File,
  crop?: CropAreaNormalized,
  options?: CompressImageOptions
): Promise<CompressImageResult> {
  const opts = { ...DEFAULTS, ...options };
  const originalSize = file.size;

  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      width: 0,
      height: 0,
      wasCompressed: false,
    };
  }

  const mimeType = detectSupportedMime(opts.mimeType);

  try {
    const img = await loadImageElement(file);
    const sx = crop ? Math.max(0, Math.round(crop.x * img.naturalWidth)) : 0;
    const sy = crop ? Math.max(0, Math.round(crop.y * img.naturalHeight)) : 0;
    const sw = crop
      ? Math.max(1, Math.min(img.naturalWidth - sx, Math.round(crop.width * img.naturalWidth)))
      : img.naturalWidth;
    const sh = crop
      ? Math.max(1, Math.min(img.naturalHeight - sy, Math.round(crop.height * img.naturalHeight)))
      : img.naturalHeight;

    const { width, height } = computeDimensions(sw, sh, opts.maxWidth, opts.maxHeight);
    const needsTransform =
      Boolean(crop) ||
      width < img.naturalWidth ||
      height < img.naturalHeight ||
      file.type !== mimeType ||
      originalSize > opts.maxSizeBytes;

    if (!needsTransform) {
      return {
        file,
        originalSize,
        compressedSize: originalSize,
        width: img.naturalWidth,
        height: img.naturalHeight,
        wasCompressed: false,
      };
    }

    let finalW = width;
    let finalH = height;
    let canvas = drawRegionScaled(img, sx, sy, sw, sh, finalW, finalH, mimeType);
    let quality = opts.initialQuality;
    let blob = await canvasToBlob(canvas, mimeType, quality);

    while (blob.size > opts.maxSizeBytes && quality > opts.minQuality) {
      quality = Math.max(opts.minQuality, Number((quality - 0.08).toFixed(2)));
      blob = await canvasToBlob(canvas, mimeType, quality);
    }

    while (blob.size > opts.maxSizeBytes && finalW > 240 && finalH > 240) {
      finalW = Math.max(240, Math.round(finalW * 0.85));
      finalH = Math.max(240, Math.round(finalH * 0.85));
      canvas = drawRegionScaled(img, sx, sy, sw, sh, finalW, finalH, mimeType);
      blob = await canvasToBlob(canvas, mimeType, opts.minQuality);
    }

    const compressedFile = new File([blob], buildFileName(file.name, mimeType), {
      type: mimeType,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalSize,
      compressedSize: blob.size,
      width: finalW,
      height: finalH,
      wasCompressed: true,
    };
  } catch {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      width: 0,
      height: 0,
      wasCompressed: false,
    };
  }
}

export async function compressImageFile(
  file: File,
  options?: CompressImageOptions
): Promise<CompressImageResult> {
  return cropAndCompressImage(file, undefined, options);
}
