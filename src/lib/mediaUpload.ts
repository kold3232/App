import { decode } from 'base64-arraybuffer';
// SDK 54 moved the readAsStringAsync/EncodingType API behind the /legacy subpath.
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// On a phone the picked image is a file on disk; in a browser it is a blob
// URL with no file system behind it, so it is fetched instead.
async function readFileBytes(localUri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') {
    const response = await fetch(localUri);
    return response.arrayBuffer();
  }
  const base64 = await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 });
  return decode(base64);
}

export async function uploadBusinessMedia(
  businessId: string,
  localUri: string,
  path: string
): Promise<{ url?: string; error?: string }> {
  try {
    const bytes = await readFileBytes(localUri);
    const fullPath = `${businessId}/${path}`;
    const { error: uploadError } = await supabase.storage
      .from('business-media')
      .upload(fullPath, bytes, { contentType: 'image/jpeg', upsert: true });
    if (uploadError) return { error: uploadError.message };
    const { data } = supabase.storage.from('business-media').getPublicUrl(fullPath);
    return { url: `${data.publicUrl}?v=${Date.now()}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Upload failed.' };
  }
}

const ALLOWED_DOCUMENT_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/**
 * Uploads a verification document to the private business-documents bucket.
 *
 * Unlike uploadBusinessMedia this returns a storage path, not a URL: the
 * bucket is private, so there is no public URL to hand out. Insurance
 * certificates and IDs have no business sitting on a guessable address.
 */
export async function uploadBusinessDocument(
  businessId: string,
  localUri: string,
  fileName: string,
  contentType: string
): Promise<{ path?: string; error?: string }> {
  // On the website the file name and type come straight from the user's
  // computer, so neither is trusted: the name is reduced to safe characters,
  // and only photo types are accepted (an SVG or HTML file could carry script
  // that runs when an admin opens it).
  if (!ALLOWED_DOCUMENT_TYPES.includes(contentType.toLowerCase())) {
    return { error: 'Please choose a photo (JPG, PNG, WebP or HEIC).' };
  }
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'document.jpg';
  try {
    const bytes = await readFileBytes(localUri);
    const fullPath = `${businessId}/${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from('business-documents')
      .upload(fullPath, bytes, { contentType, upsert: false });
    if (error) return { error: error.message };
    return { path: fullPath };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Upload failed.' };
  }
}

/** Short-lived link so an admin can open a private document. */
export async function signedDocumentUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('business-documents').createSignedUrl(path, 60 * 5);
  if (error || !data) return null;
  return data.signedUrl;
}
