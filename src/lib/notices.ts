import { supabase } from './supabase';

// Notifications an admin writes and pushes to businesses and customers. The server checks
// the sender and keeps the record; see supabase/functions/send-notice.
export const NOTICE_TITLE_MAX = 60;
export const NOTICE_BODY_MAX = 240;

// News about using RockServ goes to anybody. Offers only go to people who have
// agreed to them, which the server checks again as it sends.
export type NoticeKind = 'news' | 'offer';
// The server adds this to every offer: STOP_LINE in send-notice.
export const NOTICE_STOP_LINE = 'Turn offers off in Account.';

export type NoticeBusiness = { id: string; name: string; categoryIds: string[]; hasPhone: boolean; customerGroup: 'asked' | 'new' | null; offers: boolean };

// Everyone, the ones who have asked for a job, or the ones who have not.
export type CustomerGroup = 'all' | 'asked' | 'new';
type Count = { people: number; withPhone: number };
export type CustomerCounts = Record<NoticeKind, Record<CustomerGroup, Count>>;

export type SentNotice = {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  sentBy: string;
  sentAt: string;
  businesses: number;
  reached: number;
  customers: number;
  customersReached: number;
  // Null while it is going out, or if the server never heard back.
  outcome: 'sent' | 'failed' | null;
};

/** Every business that can be sent one, by name. */
export async function fetchNoticeAudience(): Promise<NoticeBusiness[] | null> {
  const { data, error } = await supabase.rpc('notice_audience');
  if (error || !data) return null;
  return (data as any[]).map((b) => ({ id: b.business_id, name: b.name, categoryIds: b.category_ids ?? [], hasPhone: b.has_phone, customerGroup: b.customer_grp, offers: b.offers }));
}

/** How many customers there are to send to. Never who they are. */
export async function fetchCustomerCounts(): Promise<CustomerCounts | null> {
  const { data, error } = await supabase.rpc('notice_customer_counts');
  if (error || !data) return null;
  const of = (people: string, withPhone: string) => {
    const group = (name: string): Count => {
      const row = (data as any[]).find((r) => r.grp === name);
      return { people: Number(row?.[people] ?? 0), withPhone: Number(row?.[withPhone] ?? 0) };
    };
    const asked = group('asked');
    const fresh = group('new');
    return { asked, new: fresh, all: { people: asked.people + fresh.people, withPhone: asked.withPhone + fresh.withPhone } };
  };
  return { news: of('people', 'with_phone'), offer: of('offers', 'offers_with_phone') };
}

export async function fetchSentNotices(): Promise<SentNotice[] | null> {
  const { data, error } = await supabase
    .from('notices')
    .select('id, kind, title, body, sent_by_email, created_at, business_ids, businesses_reached, customers, customers_reached, outcome')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error || !data) return null;
  return data.map((n) => ({
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    sentBy: n.sent_by_email,
    sentAt: n.created_at,
    businesses: n.business_ids.length,
    reached: n.businesses_reached,
    customers: n.customers,
    customersReached: n.customers_reached,
    outcome: n.outcome,
  }));
}

export type SendResult =
  | { kind: 'sent'; businesses: number; customers: number; reached: { businesses: number; customers: number }; unsure: boolean }
  | { kind: 'already' }
  // newId: nothing went out, so trying again is a new notice.
  | { kind: 'error'; message: string; newId: boolean };

/** `id` is what stops the same notice going twice, so keep it until this answers for certain. */
export async function sendNotice(id: string, kind: NoticeKind, title: string, body: string, businessIds: string[], customers: CustomerGroup | null): Promise<SendResult> {
  const { data, error } = await supabase.functions.invoke('send-notice', { body: { id, kind, title, body, businessIds, customers } });
  if (!error && data?.already) return { kind: 'already' };
  if (!error && data?.ok) return { kind: 'sent', businesses: data.businesses, customers: data.customers, reached: data.reached, unsure: !!data.unsure };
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
