// Item photo storage backed by Supabase Storage.
// Credentials come from Vite env vars (see .env):
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_SUPABASE_BUCKET
// When the env vars are empty the UI hides photo actions with a clear note,
// so the rest of the app keeps working without Supabase.

import { createClient } from '@supabase/supabase-js';
import { compressImageFile } from './images';

const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
export const ITEM_IMAGE_BUCKET = String(import.meta.env.VITE_SUPABASE_BUCKET || 'item-images').trim() || 'item-images';

export const ITEM_IMAGE_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

let client = null;

export function isItemImageStorageReady() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getClient() {
  if (!isItemImageStorageReady()) {
    throw new Error('Photo storage is not set up. Add Supabase keys to the .env file and restart the app.');
  }
  if (!client) client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return client;
}

function dataUrlToBlob(dataUrl) {
  const [head, body] = String(dataUrl || '').split(',');
  if (!head || !body) throw new Error('Could not read the captured photo.');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'image/jpeg';
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function safeKey(value) {
  return String(value || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}

async function uploadImage(input, folder, key, { maxSize = 1024, quality = 0.86 } = {}) {
  const supabase = getClient();
  let dataUrl;
  if (typeof input === 'string') {
    if (!/^data:image\/(?:jpeg|png|webp);base64,/i.test(input)) {
      throw new Error('That photo format is not supported.');
    }
    dataUrl = input;
  } else {
    dataUrl = await compressImageFile(input, { maxSize, quality, maxLength: 2000000 });
  }
  const blob = dataUrlToBlob(dataUrl);
  const path = `${folder}/${safeKey(key)}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const { error } = await supabase.storage.from(ITEM_IMAGE_BUCKET).upload(path, blob, {
    contentType: 'image/jpeg',
    cacheControl: '3600',
    upsert: false,
  });
  if (error) {
    const msg = String(error.message || '');
    if (/bucket not found/i.test(msg)) {
      throw new Error(`Storage bucket "${ITEM_IMAGE_BUCKET}" was not found in Supabase. Create it and make it public.`);
    }
    if (/row-level security|not authorized|permission/i.test(msg)) {
      throw new Error('Supabase refused the upload. Allow anon uploads on the storage bucket (see setup notes).');
    }
    throw new Error(`Could not upload the photo: ${msg || 'unknown error'}`);
  }
  const { data } = supabase.storage.from(ITEM_IMAGE_BUCKET).getPublicUrl(path);
  return { url: data?.publicUrl || '', path };
}

async function removeImage(path) {
  if (!path || !isItemImageStorageReady()) return;
  try {
    await getClient().storage.from(ITEM_IMAGE_BUCKET).remove([path]);
  } catch {
    /* best effort cleanup */
  }
}

/**
 * Compress a File or keep a camera data URL, then upload it to Supabase
 * Storage. Returns { url, path }. Store both on the inventory item.
 */
export async function uploadItemImage(input, itemKey = 'item') {
  return uploadImage(input, 'items', itemKey, { maxSize: 1024, quality: 0.86 });
}

/** Remove an item photo from Supabase Storage. Best effort. */
export async function deleteItemImage(path) {
  return removeImage(path);
}

/** Upload a participant profile picture to Supabase Storage. Returns { url, path }. */
export async function uploadProfileImage(input, userKey = 'user') {
  return uploadImage(input, 'avatars', userKey, { maxSize: 512, quality: 0.86 });
}

/** Remove a profile picture from Supabase Storage. Best effort. */
export async function deleteProfileImage(path) {
  return removeImage(path);
}
