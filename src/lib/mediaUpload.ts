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

const CHAT_PHOTOS = 'chat-photos';
const CHAT_LINK_SECONDS = 60 * 60;

/**
 * Uploads a photo sent in a chat to the private chat-photos store.
 *
 * Returns what to keep on the message: where the photo is, not a link to it.
 * chatPhotoUrl turns that into a link when somebody in the chat looks at it.
 */
export async function uploadChatPhoto(
  requestId: string,
  userId: string,
  localUri: string
): Promise<{ stored?: string; error?: string }> {
  try {
    const bytes = await readFileBytes(localUri);
    const path = `${requestId}/${userId}/${Date.now()}.jpg`;
    const { error } = await supabase.storage.from(CHAT_PHOTOS).upload(path, bytes, { contentType: 'image/jpeg' });
    if (error) return { error: error.message };
    return { stored: `${CHAT_PHOTOS}/${path}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Upload failed.' };
  }
}

const chatLinks = new Map<string, { url: string; until: number }>();

/** A link that shows a chat photo. Photos sent before the private store have a full link already. */
export async function chatPhotoUrl(stored: string): Promise<string | null> {
  if (!stored.startsWith(`${CHAT_PHOTOS}/`)) return stored;
  const known = chatLinks.get(stored);
  if (known && known.until > Date.now()) return known.url;
  const { data, error } = await supabase.storage
    .from(CHAT_PHOTOS)
    .createSignedUrl(stored.slice(CHAT_PHOTOS.length + 1), CHAT_LINK_SECONDS);
  if (error || !data) return null;
  // Asked for again a little early, so a link never runs out while loading.
  chatLinks.set(stored, { url: data.signedUrl, until: Date.now() + (CHAT_LINK_SECONDS - 300) * 1000 });
  return data.signedUrl;
}
