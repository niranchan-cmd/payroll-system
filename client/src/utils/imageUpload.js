const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

function estimateBase64Bytes(dataUrl) {
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(idx + 1);
  return Math.ceil((base64.length * 3) / 4);
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => resolve(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function renderScaledCanvas(img, maxWidth, maxHeight) {
  const ratio = Math.min(1, maxWidth / (img.width || maxWidth), maxHeight / (img.height || maxHeight));
  const width = Math.max(1, Math.round((img.width || maxWidth) * ratio));
  const height = Math.max(1, Math.round((img.height || maxHeight) * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

/**
 * Validates and compresses a brand logo or signature image to a base64 PNG/WebP data URL.
 */
export async function compressBrandImage(
  file,
  { maxWidth = 320, maxHeight = 160, maxBytes = 55000, maxChars = null } = {}
) {
  const withinBudget = (dataUrl) =>
    Boolean(dataUrl) &&
    estimateBase64Bytes(dataUrl) <= maxBytes &&
    (!maxChars || dataUrl.length <= maxChars);

  if (!file) {
    throw new Error('No image file selected.');
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Unsupported file format. Please upload a PNG, JPEG, or WebP image.');
  }

  const img = await loadImageFromFile(file);
  let canvas = renderScaledCanvas(img, maxWidth, maxHeight);

  // Preserve lossless PNG transparency first when small enough
  if (file.type === 'image/png') {
    const pngUrl = canvas.toDataURL('image/png');
    if (withinBudget(pngUrl)) {
      return pngUrl;
    }
  }

  // Try WebP at descending quality levels
  const qualities = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4];
  let bestUrl = null;
  for (const q of qualities) {
    const webpUrl = canvas.toDataURL('image/webp', q);
    if (webpUrl.startsWith('data:image/webp')) {
      bestUrl = webpUrl;
      if (withinBudget(webpUrl)) {
        return webpUrl;
      }
    }
  }

  // Fallback downscale pass if still over budget
  for (const scale of [0.75, 0.5]) {
    canvas = renderScaledCanvas(img, Math.round(maxWidth * scale), Math.round(maxHeight * scale));
    const webpUrl = canvas.toDataURL('image/webp', 0.65);
    if (webpUrl.startsWith('data:image/webp') && withinBudget(webpUrl)) {
      return webpUrl;
    }
    const pngUrl = canvas.toDataURL('image/png');
    if (withinBudget(pngUrl)) {
      return pngUrl;
    }
    bestUrl = webpUrl.startsWith('data:image/webp') ? webpUrl : pngUrl;
  }

  const finalBytes = bestUrl ? estimateBase64Bytes(bestUrl) : 0;
  throw new Error(
    `Image is too large (${Math.round(finalBytes / 1024)} KB) after compression. Maximum allowed size is ${Math.round(maxBytes / 1024)} KB.`
  );
}
