import { supabase } from './supabase';

// Notifications an admin writes and pushes to businesses. The server checks
// the sender and keeps the record; see supabase/functions/send-business-notice.
export const NOTICE_TITLE_MAX = 60;
export const NOTICE_BODY_MAX = 240;

export type NoticeBusiness = { id: string; name: string; categoryIds: string[]; hasPhone: boolean };

export type SentNotice = {
  id: string;
  title: string;
  body: string;
  sentBy: string;
  sentAt: string;
  businesses: number;
  reached: number;
  // Null while it is going out, or if the server never heard back.
  outcome: 'sent' | 'failed' | null;
};

/** Every business that can be sent one, by name. */
export async function fetchNoticeAudience(): Promise<NoticeBusiness[] | null> {
  const { data, error } = await supabase.rpc('notice_audience');
  if (error || !data) return null;
  return (data as any[]).map((b) => ({ id: b.business_id, name: b.name, categoryIds: b.category_ids ?? [], hasPhone: b.has_phone }));
}

export async function fetchSentNotices(): Promise<SentNotice[] | null> {
  const { data, error } = await supabase
    .from('business_notices')
    .select('id, title, body, sent_by_email, created_at, business_ids, businesses_reached, outcome')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error || !data) return null;
  return data.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    sentBy: n.sent_by_email,
    sentAt: n.created_at,
    businesses: n.business_ids.length,
    reached: n.businesses_reached,
    outcome: n.outcome,
  }));
}

export type SendResult =
  | { kind: 'sent'; businesses: number; reached: number; unsure: boolean }
  | { kind: 'already' }
  // newId: nothing went out, so trying again is a new notice.
  | { kind: 'error'; message: string; newId: boolean };

/** `id` is what stops the same notice going twice, so keep it until this answers for certain. */
export async function sendNotice(id: string, title: string, body: string, businessIds: string[]): Promise<SendResult> {
  const { data, error } = await supabase.functions.invoke('send-business-notice', { body: { id, title, body, businessIds } });
  if (!error && data?.already) return { kind: 'already' };
  if (!error && data?.ok) return { kind: 'sent', businesses: data.businesses, reached: data.reached, unsure: !!data.unsure };
  try {
    const answer = await (error as { context?: Response }).context?.json();
    if (answer?.error) return { kind: 'error', message: answer.error, newId: !!answer.failed };
  } catch {
    // No answer from the server at all.
  }
  return { kind: 'error', message: 'No answer, so it may have gone. Pressing Send again is safe: it cannot go twice.', newId: false };
}

/** A v4 id. Only has to be unlike any other notice's, not secret. */
export function newNoticeId(): string {
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}
