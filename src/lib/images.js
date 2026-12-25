// Client-side image helpers for ID card photos and team logos. Uploads are
// resized and re-encoded as JPEG data URLs so they fit comfortably inside a
// single Firestore document (1 MiB limit) and print sharply at card size.

export const MAX_IMAGE_DATA_URL_LENGTH = 480000;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image. Try a JPG, PNG or WebP file.'));
    img.src = url;
  });
}

/**
 * Read an image file from an <input type="file">, fit it inside a square of
 * `maxSize` pixels and return a compressed JPEG data URL.
 */
export async function compressImageFile(file, { maxSize = 420, quality = 0.84, maxLength = MAX_IMAGE_DATA_URL_LENGTH } = {}) {
  if (!file) throw new Error('Choose an image file first.');
  if (!/^image\//.test(file.type || '')) {
    throw new Error('Choose an image file (JPG, PNG or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('That image is larger than 8 MB. Choose a smaller one.');
  }

  const url = URL.createObjectURL(file);
  let img;
  try {
    img = await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) throw new Error('Could not read that image.');

  let size = maxSize;
  let q = quality;
  let dataUrl = '';

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const scale = Math.min(1, size / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not process this image.');
    // Flatten transparency onto white so JPEG never turns transparent pixels black.
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', q);
    if (dataUrl.length <= maxLength) break;
    size = Math.round(size * 0.8);
    q = Math.max(0.62, q - 0.07);
  }

  if (dataUrl.length > maxLength) {
    throw new Error('That image could not be compressed enough. Try a simpler picture.');
  }
  return dataUrl;
}
