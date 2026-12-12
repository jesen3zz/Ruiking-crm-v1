/**
 * Client-side image compression before upload:
 * - Resizes large photos down to max 800x800px (preserving aspect ratio)
 * - Outputs compact JPEG (quality 0.78) so ExcelJS / PDF / browsers all embed seamlessly
 * - Typically reduces 3~8 MB camera/product photos to 35~80 KB (95%+ bandwidth & storage savings)
 */
export async function compressProductImage(
  file: File,
  maxDimension = 800,
  quality = 0.78
): Promise<{ file: File; originalBytes: number; compressedBytes: number }> {
  const originalBytes = file.size;

  // Skip tiny images (< 90 KB) that are already compact
  if (originalBytes < 90 * 1024 && /\.(jpe?g|png)$/i.test(file.name)) {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      const ratio = Math.min(maxDimension / width, maxDimension / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }

    // Fill white background so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (!blob || blob.size >= originalBytes) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'product';
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  } catch {
    return { file, originalBytes, compressedBytes: originalBytes };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
