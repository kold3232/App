// Sends a push notification about one job to whoever the other party is.
//
// The caller says which job and what happened — never who to notify. This
// function works the recipient out from the job itself, so a business cannot
// use it to push messages at arbitrary accounts, and it checks the caller is
// actually a party to the job before doing anything at all.
//
// Somebody with no phone to notify is emailed instead; see emailAlert.
//
// Failures are swallowed with a 200. A notification is a nicety; the action
// that triggered it has already succeeded, and there is nothing useful the app
// can do about a push that did not send.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { emailAlert, WAIT_MS, type EmailAlert } from '../_shared/emailAlert.ts';
import { notifyAdmins } from '../_shared/notify.ts';

// Supabase's own, for work that carries on after the answer has gone back.
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// Events about one job. Admins get a copy of every one of these.
type JobEvent =
  | 'new_request'
  | 'new_message'
  | 'quote_sent'
  | 'quote_accepted'
  | 'request_accepted'
  | 'request_declined'
  | 'time_confirmed'
  | 'job_assigned'
  | 'job_completed'
  | 'job_cancelled'
  | 'deposit_requested'
  | 'deposit_paid'
  | 'job_paid'
  | 'problem_reported'
  | 'chat_alert';

// Events with no job attached — things that land in the admin queue. Only
// admins are told, and the text is derived from the caller's own record
// rather than anything they send, so this cannot be used to push arbitrary
// messages at the RockServ team.
type AdminEvent =
  | 'business_applied'
  | 'employee_access_requested'
  | 'category_proposed'
  | 'documents_submitted'
  | 'listing_submitted';

type PushEvent = JobEvent | AdminEvent;

const ADMIN_EVENTS: AdminEvent[] = [
  'business_applied',
  'employee_access_requested',
  'category_proposed',
  'documents_submitted',
  'listing_submitted',
];

type Recipient = {
  userId: string;
  title: string;
  body: string;
  // What an email says instead of the body, where that would give too much
  // away: an inbox is less private than a phone.
  emailBody?: string;
  side?: 'customer' | 'business';
  always?: boolean;
};

function ok(body: unknown = { ok: true }) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** `noPhone` is everybody this could not reach on a phone. */
async function deliver(admin: any, recipients: Recipient[], data: Record<string, unknown>): Promise<{ sent: number; noPhone: Recipient[] }> {
  const byUser = new Map<string, Recipient>();
  recipients.forEach((r) => {
    if (!byUser.has(r.userId)) byUser.set(r.userId, r);
  });
  const userIds = Array.from(byUser.keys());
  if (userIds.length === 0) return { sent: 0, noPhone: [] };

  const { data: tokenRows, error } = await admin
    .from('push_tokens')
    .select('token, user_id')
    .in('user_id', userIds);
  const rows = (tokenRows ?? []) as { token: string; user_id: string }[];
  // Not knowing is not the same as having no phone.
  if (error) {
    console.error('push_tokens', error);
    return { sent: 0, noPhone: [] };
  }
  if (rows.length === 0) return { sent: 0, noPhone: [...byUser.values()] };

  const messages = rows.map((row) => {
    const r = byUser.get(row.user_id)!;
    return { to: row.token, title: r.title, body: r.body, sound: 'default', data };
  });

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  });
  const result = await response.json();

  // Expo reports per-message errors in the body, not the status code. A token
  // belonging to an app that has been uninstalled comes back as
  // DeviceNotRegistered and will never work again, so drop it.
  const dead: string[] = [];
  (result?.data ?? []).forEach((entry: any, index: number) => {
    if (entry?.status === 'error' && entry?.details?.error === 'DeviceNotRegistered') {
      dead.push(rows[index].token);
    }
  });
  if (dead.length > 0) await admin.from('push_tokens').delete().in('token', dead);

  const reached = new Set(rows.filter((row) => !dead.includes(row.token)).map((row) => row.user_id));
  return { sent: rows.length - dead.length, noPhone: [...byUser.values()].filter((r) => !reached.has(r.userId)) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return ok({ ok: false, reason: 'no auth' });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Who is calling, from their own JWT.
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await callerClient.auth.getUser();
    const callerId = userData?.user?.id;
    if (!callerId) return ok({ ok: false, reason: 'not authenticated' });

    const { requestId, event } = (await req.json()) as { requestId?: string; event?: PushEvent };
    if (!event) return ok({ ok: false, reason: 'missing arguments' });

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Queue events: no job attached, and the text comes from the caller's own
    // record rather than anything they sent.
    if (ADMIN_EVENTS.includes(event as AdminEvent)) {
      const { data: business } = await admin
        .from('businesses')
        .select('name, email, application_status')
        .eq('id', callerId)
        .maybeSingle();
      const who = business?.name || business?.email || 'A business';

      let title = '';
      let body = '';
      if (event === 'business_applied') {
        title = 'New business signed up';
        body = `${who} is waiting for approval.`;
      } else if (event === 'employee_access_requested') {
        title = 'Employee access requested';
        body = `${who} has asked for staff accounts.`;
      } else if (event === 'documents_submitted') {
        title = 'Verification documents submitted';
        body = `${who} has uploaded documents for review.`;
      } else if (event === 'listing_submitted') {
        // A business still in the queue has its listings approved with it.
        if (business?.application_status !== 'approved') return ok({ ok: true, sent: 0 });
        const { count } = await admin
          .from('business_listings')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', callerId)
          .eq('listing_status', 'pending');
        if (!count) return ok({ ok: false, reason: 'nothing waiting' });
        title = 'Listing waiting for approval';
        body = `${who} has a listing for you to check.`;
      } else {
        title = 'New category suggested';
        body = `${who} suggested a category for review.`;
      }

      const sent = await notifyAdmins(admin, title, body, { event }, { except: [callerId] });
      return ok({ ok: true, sent });
    }

    if (!requestId) return ok({ ok: false, reason: 'missing arguments' });

    const { data: request } = await admin
      .from('service_requests')
      .select(
        'id, case_number, customer_id, listing_id, company_name, category_name, customer_display_name, assigned_employee_id, quoted_amount, scheduled_for, deposit_amount, quote_accepted, open_quote_amount, job_value'
      )
      .eq('id', requestId)
      .maybeSingle();
    if (!request) return ok({ ok: false, reason: 'no such job' });

    const { data: listing } = await admin
      .from('business_listings')
      .select('id, business_id, name')
      .eq('id', request.listing_id)
      .maybeSingle();
    if (!listing) return ok({ ok: false, reason: 'no such listing' });

    const businessId = listing.business_id as string;
    const customerId = request.customer_id as string | null;

    // The caller has to be a party to this job. Without this check any signed
    // in account could fish for notifications about other people's work.
    let employeeUserId: string | null = null;
    if (request.assigned_employee_id) {
      const { data: employee } = await admin
        .from('business_employees')
        .select('user_id')
        .eq('id', request.assigned_employee_id)
        .maybeSingle();
      employeeUserId = (employee?.user_id as string | null) ?? null;
    }
    const isParty = callerId === businessId || callerId === customerId || callerId === employeeUserId;
    if (!isParty) return ok({ ok: false, reason: 'not your job' });

    const caseLabel = `Case #${request.case_number}`;
    const listingName = listing.name ?? 'your business';
    const customerLabel = request.customer_display_name || 'A customer';

    // Who hears about what. Recipients are ids resolved above, never anything
    // the caller sent.
    let recipientId: string | null = null;
    let title = '';
    let body = '';
    let emailBody: string | undefined;

    // A customer reported a no-show or a problem. Only the RockServ team is
    // told, and only by the customer whose job it is.
    if (event === 'problem_reported') {
      if (callerId !== customerId) return ok({ ok: false, reason: 'not your job' });
      const sent = await notifyAdmins(admin, 'Customer report', `${customerLabel} reported a problem on ${caseLabel}.`, { requestId, event });
      return ok({ ok: true, sent });
    }

    // Somebody reported or blocked the other side in the chat. The database has
    // already put it on the To do page. Only the RockServ team hears about it.
    if (event === 'chat_alert') {
      const { data: alert } = await admin
        .from('admin_alerts')
        .select('title')
        .eq('request_id', requestId)
        .like('key', `chat-%:${callerId === customerId ? 'customer' : 'business'}:%`)
        .is('resolved_at', null)
        .gte('created_at', new Date(Date.now() - 2 * 60 * 1000).toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!alert) return ok({ ok: false, reason: 'nothing to tell' });
      const sent = await notifyAdmins(admin, alert.title, `${caseLabel}. It is on your To do page.`, { requestId, event });
      return ok({ ok: true, sent });
    }

    // Nothing gets sent, so there is nothing to announce.
    if (event === 'new_message' || event === 'quote_sent') {
      const { data: block } = await callerClient.rpc('chat_block', { p_request_id: requestId });
      if (block) return ok({ ok: true, sent: 0 });
    }

    switch (event) {
      case 'new_request':
        recipientId = businessId;
        title = 'New job request';
        body = `${customerLabel} sent ${listingName} a ${request.category_name} request.`;
        break;
      case 'new_message':
        // Whoever did not send it. An employee has no chat access, so this is
        // only ever between the customer and the business.
        recipientId = callerId === businessId ? customerId : businessId;
        title = 'New message';
        body =
          callerId === businessId
            ? `${listingName} replied about ${caseLabel}.`
            : `${customerLabel} sent a message about ${caseLabel}.`;
        break;
      case 'quote_sent':
        recipientId = customerId;
        title = 'You have a quote';
        if (request.quote_accepted) title = 'Quote for extra work';
        body = request.open_quote_amount
          ? `${listingName} quoted £${Number(request.open_quote_amount).toFixed(2)} for ${request.quote_accepted ? 'extra work on ' : ''}${caseLabel}. Open the chat to read it.`
          : `${listingName} sent you a quote for ${caseLabel}.`;
        emailBody = `${listingName} sent you a quote for ${request.quote_accepted ? 'extra work on ' : ''}${caseLabel}. Open the chat to read it.`;
        break;
      case 'quote_accepted':
        if (!request.quote_accepted) return ok({ ok: false, reason: 'not accepted' });
        recipientId = businessId;
        title = 'Quote accepted';
        body = `${customerLabel} accepted your quote for ${caseLabel}. Their contact details are now unlocked.`;
        break;
      case 'request_accepted':
        recipientId = customerId;
        title = 'Request accepted';
        body = `${listingName} accepted ${caseLabel}.`;
        break;
      case 'request_declined':
        recipientId = customerId;
        title = 'Request declined';
        body = `${listingName} can't take on ${caseLabel}.`;
        break;
      case 'time_confirmed':
        recipientId = customerId;
        title = 'Time confirmed';
        body = request.scheduled_for
          ? `${listingName} confirmed ${new Date(request.scheduled_for as string).toLocaleString('en-GB', {
              // The server runs on UTC, an hour or two behind Gibraltar.
              timeZone: 'Europe/Gibraltar',
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })} for ${caseLabel}.`
          : `${listingName} confirmed a time for ${caseLabel}.`;
        break;
      case 'job_assigned':
        recipientId = employeeUserId;
        title = 'New job assigned to you';
        body = `${caseLabel} · ${request.category_name}.`;
        break;
      case 'job_completed': {
        const { data: paid } = await admin.from('job_payments').select('amount').eq('request_id', requestId).eq('status', 'paid');
        const due = Number(request.job_value ?? 0) - (paid ?? []).reduce((sum: number, p: { amount: number }) => sum + Number(p.amount), 0);
        recipientId = customerId;
        title = 'Your job is done';
        body =
          due > 0
            ? `${listingName} has finished ${caseLabel}. Open the app to pay £${due.toFixed(2)}.`
            : `${listingName} has finished ${caseLabel}. There is nothing left to pay.`;
        break;
      }
      case 'job_cancelled': {
        const { data: refunded } = await admin
          .from('job_payments')
          .select('amount')
          .eq('request_id', requestId)
          .eq('kind', 'deposit')
          .eq('status', 'refunded')
          .limit(1);
        const deposit = refunded?.[0]?.amount;
        recipientId = customerId;
        title = 'Booking cancelled';
        body = deposit
          ? `${listingName} had to cancel ${caseLabel}. Your £${Number(deposit).toFixed(2)} deposit is being refunded in full.`
          : `${listingName} had to cancel ${caseLabel}.`;
        break;
      }
      case 'deposit_requested':
        recipientId = customerId;
        title = 'Deposit requested';
        body = request.deposit_amount
          ? `${listingName} asked for a £${Number(request.deposit_amount).toFixed(2)} deposit on ${caseLabel}. It comes off the total.`
          : `${listingName} asked for a deposit on ${caseLabel}.`;
        emailBody = `${listingName} asked for a deposit on ${caseLabel}. It comes off the total.`;
        break;
      // An older app says these when a card goes through. Only Stripe knows
      // whether it was paid, so stripe-webhook tells the business instead.
      case 'deposit_paid':
      case 'job_paid':
        return ok({ ok: true, sent: 0 });
      default:
        return ok({ ok: false, reason: 'unknown event' });
    }

    // Admins see everything. They get their own wording, because "New
    // message" without saying whose is useless for oversight.
    const adminBody = `${customerLabel} ↔ ${listingName} · ${caseLabel}: ${title.toLowerCase()}`;
    const recipients: Recipient[] = [];
    // Nobody hears about their own action, and an unclaimed staff invite or a
    // deleted customer leaves no one to tell.
    if (recipientId && recipientId !== callerId) {
      recipients.push({
        userId: recipientId,
        title,
        body,
        emailBody,
        side: recipientId === customerId ? 'customer' : recipientId === businessId ? 'business' : undefined,
        // Staff have no chat to open, and nobody should wait in for a
        // cancelled job because an earlier email is unopened.
        always: event === 'job_assigned' || event === 'job_cancelled',
      });
    }
    // Whoever was being sent to do it needs to know not to go.
    if (event === 'job_cancelled' && employeeUserId && employeeUserId !== callerId) {
      recipients.push({ userId: employeeUserId, title: 'Job cancelled', body: `${caseLabel} is cancelled. You don't need to go.`, always: true });
    }
    const since = new Date().toISOString();
    const { sent, noPhone } = await deliver(admin, recipients, { requestId, event });
    const about = event === 'new_message' ? 'message' : event === 'quote_sent' ? 'quote' : undefined;
    const emails: EmailAlert[] = noPhone.map((r) => ({ ...r, requestId, about, body: r.emailBody ?? r.body }));
    // After the answer has gone back, so nobody's app waits for it.
    if (emails.length > 0) {
      EdgeRuntime.waitUntil(
        new Promise((done) => setTimeout(done, WAIT_MS)).then(() => Promise.all(emails.map((e) => emailAlert(admin, e, since))))
      );
    }
    // Nobody is told twice, even if they are both a party and an admin.
    const told = await notifyAdmins(admin, 'RockServ activity', adminBody, { requestId, event }, {
      except: [callerId, ...recipients.map((r) => r.userId)],
      email: false,
    });
    return ok({ ok: true, sent: sent + told });
  } catch (err) {
    console.error('send-push error', err);
    return ok({ ok: false, reason: 'unexpected error' });
  }
});
