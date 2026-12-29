// A customer cancels their own request or booking. Used by the web app.
//
// The rule, which the customer is shown before they confirm:
//   - Nothing paid yet: cancelled, nothing else happens.
//   - Before the booked time, however late: everything paid goes back.
//   - After it, work counts as started, so it goes through support instead.
//     A job with no booked time has not started.
//
// A cancelled job is saved as 'declined' with cancelled_by = 'customer', so
// every screen already treats it as closed. Money goes back first: if anything
// fails halfway the job is still on, and trying again picks up where it stopped.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { notifyAdmins, notifyUser } from '../_shared/notify.ts';
import { closeOpenPayments, giveBack, paymentsOn } from '../_shared/refunds.ts';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization header.' }, 401);
    const { requestId } = await req.json().catch(() => ({}));
    if (!requestId) return json({ error: 'Bad request.' }, 400);

    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await caller.auth.getUser();
    const callerId = userData?.user?.id;
    if (!callerId) return json({ error: 'Not authenticated.' }, 401);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: request, error: requestError } = await admin
      .from('service_requests')
      .select('id, case_number, customer_id, listing_id, status, scheduled_for, cancelled_at, company_name, customer_display_name, assigned_employee_id')
      .eq('id', requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!request) return json({ error: 'Job not found.' }, 404);
    if (request.customer_id !== callerId) return json({ error: 'Only the customer can cancel this.' }, 403);
    if (request.cancelled_at) return json({ ok: true, alreadyCancelled: true });
    if (request.status !== 'pending' && request.status !== 'accepted') {
      return json(
        {
          error:
            request.status === 'completed'
              ? 'This job is already done. Use "Report a problem" instead.'
              : 'This request is already closed.',
        },
        409
      );
    }

    if (request.scheduled_for && Date.parse(request.scheduled_for) <= Date.now()) {
      return json(
        { error: 'The booked time has passed. To cancel now, email support@rockserv.gi with your name, the business and the job.' },
        409
      );
    }

    const payments = await paymentsOn(admin, requestId);
    if (!(await closeOpenPayments(payments))) {
      return json({ error: 'A payment is going through right now. Wait a minute, then try again.' }, 409);
    }
    const paid = payments.filter((p) => p.status === 'paid');
    // Refunded on an earlier try that then failed still counts as refunded. A
    // deposit on a quote that was replaced does not: they were told at the time.
    const { data: replaced, error: replacedError } = await admin
      .from('quote_acceptances')
      .select('id')
      .eq('request_id', requestId)
      .eq('status', 'replaced');
    if (replacedError) throw replacedError;
    const old = new Set((replaced ?? []).map((a: { id: string }) => a.id));
    const before = payments
      .filter((p) => p.status === 'refunded' && !old.has(p.acceptance_id ?? ''))
.reduce((sum, p) => sum + Number(p.amount), 0);
    const refunded = before + (await giveBack(admin, paid));

    // Only if it is still open, in case the business finished it meanwhile.
    const { data: cancelled, error: cancelError } = await admin
      .from('service_requests')
      .update({
        status: 'declined',
        cancelled_at: new Date().toISOString(),
        cancelled_by: 'customer',
        deposit_paid_at: null,
      })
      .eq('id', requestId)
      .in('status', ['pending', 'accepted'])
      .select('id');
    if (cancelError) throw cancelError;
    if (!cancelled?.length) return json({ error: 'This job has just changed. Refresh and check it.' }, 409);

    const { data: listing } = await admin.from('business_listings').select('business_id').eq('id', request.listing_id).maybeSingle();
    const who = request.customer_display_name || 'The customer';
    const note = refunded > 0 ? ' Their payment has been refunded.' : '';
    await notifyUser(admin, listing?.business_id, 'Booking cancelled', `${who} cancelled Case #${request.case_number}.${note}`, {
      requestId,
      event: 'request_cancelled',
    });
    await notifyAdmins(
      admin,
      'RockServ activity',
      `${who} ↔ ${request.company_name} · Case #${request.case_number}: customer cancelled.${note}`,
      { requestId, event: 'request_cancelled' }
    );
    // Whoever was being sent to do it needs to know not to go.
    if (request.assigned_employee_id) {
      const { data: employee } = await admin
        .from('business_employees')
        .select('user_id')
        .eq('id', request.assigned_employee_id)
        .maybeSingle();
      await notifyUser(admin, employee?.user_id, 'Job cancelled', `Case #${request.case_number} is cancelled. You don't need to go.`, {
        requestId,
        event: 'request_cancelled',
      });
    }

    // An older app also looks for how much the business kept, which is now nothing.
    return json({ ok: true, refunded, keptDeposit: 0 });
  } catch (err) {
    console.error('cancel-request error', err);
    return json({ error: 'Could not cancel. Please try again.' }, 500);
  }
});
