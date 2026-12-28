// For admins, when a customer cancels after work has started.
//
//   { requestId, action: 'ask' }             the 7 days start, and both are told
//   { requestId, action: 'settle', keep }    the business keeps this much
//
// Less than has been paid: the difference goes back to the card and the job is
// closed at that price. More: the customer is asked for the rest. Nothing:
// everything goes back and the job is cancelled. Commission follows what the
// business keeps. Money moves before the job is marked, so if anything fails
// halfway, pressing it again carries on from there.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { notifyUser } from '../_shared/notify.ts';
import { closeOpenPayments, giveBack, giveBackSome, paymentsOn, stillPaid } from '../_shared/refunds.ts';

const MIN_CARD_PAYMENT = 0.3;
const money = (n: number) => `£${n.toFixed(2)}`;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization header.' }, 401);
    const { requestId, action, keep } = await req.json().catch(() => ({}));
    if (!requestId || !['ask', 'settle'].includes(action)) return json({ error: 'Bad request.' }, 400);

    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await caller.auth.getUser();
    const callerId = userData?.user?.id;
    if (!callerId) return json({ error: 'Not authenticated.' }, 401);
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: isAdmin } = await admin.from('admins').select('id').eq('id', callerId).maybeSingle();
    if (!isAdmin) return json({ error: 'Admins only.' }, 403);

    const { data: job, error: jobError } = await admin
      .from('service_requests')
      .select('id, case_number, status, customer_id, listing_id, company_name, quote_accepted, quoted_amount, cancelled_at, share_asked_at, share_settled_at')
      .eq('id', requestId)
      .maybeSingle();
    if (jobError) throw jobError;
    if (!job) return json({ error: 'Job not found.' }, 404);
    if (job.cancelled_at || job.status === 'declined') return json({ error: 'This job is already closed.' }, 409);
    if (job.share_settled_at) return json({ error: 'This job has already been settled.' }, 409);
    if (!job.quote_accepted || job.quoted_amount == null) return json({ error: 'No price was ever agreed on this job.' }, 409);

    const { data: listing } = await admin.from('business_listings').select('business_id').eq('id', job.listing_id).maybeSingle();
    const label = `Case #${job.case_number}`;
    const data = { requestId, event: 'settled' };

    if (action === 'ask') {
      if (job.status === 'completed') return json({ error: 'This job is finished. Settle it instead.' }, 409);
      if (job.share_asked_at) return json({ ok: true, alreadyAsked: true });
      const { error } = await admin.from('service_requests').update({ share_asked_at: new Date().toISOString() }).eq('id', requestId);
      if (error) throw error;
      await notifyUser(admin, listing?.business_id, 'The customer wants to cancel', `${label} has already started. Stop work, and email support@rockserv.gi within 7 days with what is fair for what you have done. After that, the customer gets everything back.`, data);
      await notifyUser(admin, job.customer_id, 'We are sorting out your cancellation', `${job.company_name} has 7 days to tell us what is fair for the work already done on ${label}. If it doesn't, you get everything back.`, data);
      return json({ ok: true });
    }

    const agreed = Number(job.quoted_amount);
    if (typeof keep !== 'number' || !Number.isFinite(keep) || keep < 0) return json({ error: 'Enter what the business keeps, or 0 for a full refund.' }, 400);
    const share = Math.round(keep * 100) / 100;
    if (share > agreed) return json({ error: `The customer only ever agreed to ${money(agreed)}.` }, 409);

    let payments = await paymentsOn(admin, requestId);
    const before = stillPaid(payments);
    if (share > before && share - before < MIN_CARD_PAYMENT) return json({ error: `That leaves ${money(share - before)} to pay, which is too small for a card.` }, 409);
    if (!(await closeOpenPayments(payments))) return json({ error: 'A payment is going through right now. Wait a minute, then try again.' }, 409);

    const now = new Date().toISOString();
    if (share === 0) await giveBack(admin, payments);
    else if (share < before) await giveBackSome(admin, payments, Math.round((before - share) * 100) / 100);

    const { data: closed, error: closeError } = await admin
      .from('service_requests')
      .update(
        share === 0
          ? { status: 'declined', cancelled_at: now, cancelled_by: 'admin', deposit_paid_at: null, commission_paid: false, share_settled_at: now }
          : { status: 'completed', job_value: share, share_settled_at: now, commission_paid: share <= before }
      )
      .eq('id', requestId)
      .is('share_settled_at', null)
      .select('id');
    if (closeError) throw closeError;
    if (!closed?.length) return json({ error: 'This job has just changed. Refresh and check it.' }, 409);
    await admin.from('admin_alerts').update({ resolved_at: now }).eq('key', `fair-share:${requestId}`).is('resolved_at', null);

    payments = await paymentsOn(admin, requestId);
    const refunded = Math.round((before - stillPaid(payments)) * 100) / 100;
    const due = Math.max(0, Math.round((share - stillPaid(payments)) * 100) / 100);
    const kept = share === 0 ? 'nothing is owed' : `${job.company_name} is paid ${money(share)} for the work done`;
    await notifyUser(admin, job.customer_id, 'Your cancellation is settled', `${label}: ${kept}.${refunded > 0 ? ` ${money(refunded)} is on its way back to your card.` : ''}${due > 0 ? ` Open the app to pay ${money(due)}.` : ''}`, data);
    await notifyUser(admin, listing?.business_id, 'Cancellation settled', `${label}: ${share === 0 ? 'the customer has been refunded everything.' : `you are paid ${money(share)} for the work done.${due > 0 ? ' The customer has been asked to pay.' : ''}`}`, data);
    return json({ ok: true, refunded, due });
  } catch (err) {
    console.error('settle-job error', err);
    return json({ error: 'Could not settle that. Please try again.' }, 500);
  }
});
