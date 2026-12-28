// Reminders, each sent once per job:
//   1. The day before a booked job, to the customer and the business, so
//      fewer people forget and fewer visits are wasted.
//   2. A day after a job is finished, asking the customer for a review if
//      they have not left one. Reviews are what new customers trust.
//   3. To the team, when a business has used up its 7 days to say what is
//      fair on a job cancelled after it started.
//   4. To a customer who has not paid, 1, 3 and 7 days after the job.
//
// Called by the database's own timer once an hour. Only sends in the daytime:
// nobody wants to be woken up about tomorrow's plumber.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { sendExpoPush, type PushMessage } from '../_shared/expoPush.ts';
import { raiseAlert } from '../_shared/alerts.ts';
import { sendEmail } from '../_shared/email.ts';

const MAX_PER_RUN = 200;
const FIRST_HOUR = 9;
const LAST_HOUR = 20;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Gibraltar',
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Nobody is signed in, so the timer's own key is the credential.
    const timerKey = req.headers.get('x-timer-key');
    const { data: genuine } = timerKey
      ? await admin.rpc('is_timer_key', { p_name: 'job-reminders', p_key: timerKey })
      : { data: false };
    if (genuine !== true) return json({ ok: false, reason: 'not authorised' }, 401);

    const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Gibraltar' }));
    if (hour < FIRST_HOUR || hour >= LAST_HOUR) return json({ ok: true, reminders: 0, sent: 0, asleep: true });

    const now = Date.now();
    type Note = { userId: string; title: string; body: string; requestId: string; event: string };
    const notes: Note[] = [];

    // 1. Jobs booked for the next day or so. The gap at the near end means
    // somebody who books for this evening is not reminded straight away.
    const { data: upcoming, error: upcomingError } = await admin
      .from('service_requests')
      .select('id, case_number, customer_id, listing_id, company_name, customer_display_name, scheduled_for')
      .eq('status', 'accepted')
      .is('reminder_sent_at', null)
      .gte('scheduled_for', new Date(now + 12 * 3600 * 1000).toISOString())
      .lte('scheduled_for', new Date(now + 28 * 3600 * 1000).toISOString())
      .limit(MAX_PER_RUN);
    if (upcomingError) throw upcomingError;
    const listingIds = [...new Set((upcoming ?? []).map((r: any) => r.listing_id))];
    const { data: listings } = listingIds.length
      ? await admin.from('business_listings').select('id, business_id').in('id', listingIds)
      : { data: [] };
    const ownerOf = new Map(((listings ?? []) as any[]).map((l) => [l.id, l.business_id]));
    for (const r of (upcoming ?? []) as any[]) {
      const at = when(r.scheduled_for);
      if (r.customer_id) {
        notes.push({
          userId: r.customer_id,
          title: 'Your job is coming up',
          body: `${r.company_name} is booked for ${at}.`,
          requestId: r.id,
          event: 'job_reminder',
        });
      }
      const owner = ownerOf.get(r.listing_id);
      if (owner) {
        notes.push({
          userId: owner,
          title: 'Your job is coming up',
          body: `${r.customer_display_name || 'A customer'} · Case #${r.case_number} · ${at}.`,
          requestId: r.id,
          event: 'job_reminder',
        });
      }
    }
    if ((upcoming ?? []).length) {
      await admin
        .from('service_requests')
        .update({ reminder_sent_at: new Date().toISOString() })
        .in('id', (upcoming as any[]).map((r) => r.id));
    }

    // 2. Finished 1 to 7 days ago, no review yet.
    const { data: done, error: doneError } = await admin
      .from('service_requests')
      .select('id, customer_id, company_name')
      .eq('status', 'completed')
      .is('review_nudged_at', null)
      .lte('completed_at', new Date(now - 24 * 3600 * 1000).toISOString())
      .gte('completed_at', new Date(now - 7 * 86400 * 1000).toISOString())
      .limit(MAX_PER_RUN);
    if (doneError) throw doneError;
    const doneIds = ((done ?? []) as any[]).map((r) => r.id);
    const { data: reviewed } = doneIds.length
      ? await admin.from('reviews').select('request_id').in('request_id', doneIds)
      : { data: [] };
    const hasReview = new Set(((reviewed ?? []) as any[]).map((r) => r.request_id));
    for (const r of (done ?? []) as any[]) {
      if (hasReview.has(r.id) || !r.customer_id) continue;
      notes.push({
        userId: r.customer_id,
        title: `How did ${r.company_name} do?`,
        body: 'A quick rating helps other people in Gibraltar pick the right business.',
        requestId: r.id,
        event: 'review_reminder',
      });
    }
    if (doneIds.length) {
      await admin.from('service_requests').update({ review_nudged_at: new Date().toISOString() }).in('id', doneIds);
    }

    // 3. A customer cancelled after work started, and the business has not said
    // what is fair in the 7 days it has. Everything goes back.
    const { data: overdue, error: overdueError } = await admin
      .from('service_requests')
      .select('id, case_number, company_name')
      .in('status', ['pending', 'accepted'])
      .is('share_settled_at', null)
      .lte('share_asked_at', new Date(now - 7 * 86400 * 1000).toISOString())
      .limit(MAX_PER_RUN);
    if (overdueError) throw overdueError;
    for (const r of (overdue ?? []) as any[]) {
      await raiseAlert(
        admin,
        `fair-share:${r.id}`,
        '7 days are up',
        `If ${r.company_name} has not told you what is fair for the work on Case #${r.case_number}, refund the customer everything. Open the case and settle it at £0.`,
        r.id
      );
    }

    // 4. Finished and not paid for. If the timer missed a day, only the latest
    // reminder goes out, not all of them at once.
    const { data: unpaid, error: unpaidError } = await admin.rpc('unpaid_jobs');
    if (unpaidError) throw unpaidError;
    for (const r of ((unpaid ?? []) as any[]).slice(0, MAX_PER_RUN)) {
      const days = (now - Date.parse(r.due_since)) / 86400000;
      const step = days >= 7 ? 3 : days >= 3 ? 2 : days >= 1 ? 1 : 0;
      if (!r.can_pay || !r.customer_id || step <= r.reminders_sent) continue;
      const { data: marked, error } = await admin
        .from('service_requests')
        .update({ pay_reminders_sent: step })
        .eq('id', r.request_id)
        .eq('pay_reminders_sent', r.reminders_sent)
        .select('id');
      if (error) throw error;
      if (!marked?.length) continue;
      const amount = `£${Number(r.due).toFixed(2)}`;
      notes.push({
        userId: r.customer_id,
        title: step === 3 ? 'Your payment is a week late' : `${amount} to pay ${r.company_name}`,
        body:
          step === 1
            ? `Your job is done. Open My Requests to pay ${amount}. If something isn't right, report a problem there instead.`
            : step === 2
              ? `Your job was finished 3 days ago. Please pay ${amount} in My Requests. After 7 days you can't send new requests until it's paid.`
              : `You owe ${r.company_name} ${amount}. You can't send new requests until it's paid. If something isn't right, report a problem on the job.`,
        requestId: r.request_id,
        event: 'payment_reminder',
      });
    }

    // Deliver: push where there is a phone, email otherwise.
    const userIds = [...new Set(notes.map((n) => n.userId))];
    const { data: tokens } = userIds.length
      ? await admin.from('push_tokens').select('token, user_id').in('user_id', userIds)
      : { data: [] };
    const tokensFor = new Map<string, string[]>();
    ((tokens ?? []) as any[]).forEach((t) => tokensFor.set(t.user_id, [...(tokensFor.get(t.user_id) ?? []), t.token]));
    const messages: PushMessage[] = [];
    for (const n of notes) {
      const list = tokensFor.get(n.userId) ?? [];
      if (list.length) {
        list.forEach((t) => messages.push({ token: t, title: n.title, body: n.body, data: { requestId: n.requestId, event: n.event } }));
      } else {
        const { data } = await admin.auth.admin.getUserById(n.userId);
        if (data?.user?.email) await sendEmail(data.user.email, n.title, n.body);
      }
    }
    const sent = await sendExpoPush(admin, messages);
    return json({ ok: true, reminders: notes.length, sent });
  } catch (err) {
    console.error('job-reminders error', err);
    return json({ ok: false }, 500);
  }
});
