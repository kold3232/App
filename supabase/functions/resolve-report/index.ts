// The RockServ team's answer to a customer report (admins only).
//
//   uphold   (no-show): every payment on the job is refunded in full, the job
//            is closed, and the business gets a strike. Three strikes
//            suspends the business.
//   resolve  (problem): sorted out; optional note back to the customer.
//   flag     (problem): resolved and logged as a complaint on the business.
//   dismiss  (either): no action.
//
// Used by the web app's admin side. Money goes back before anything is marked
// as settled, so if it fails halfway the report is still open to try again.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { notifyUser } from '../_shared/notify.ts';
import { closeOpenPayments, giveBack, paymentsOn } from '../_shared/refunds.ts';

const STRIKES_TO_SUSPEND = 3;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization header.' }, 401);
    const { reportId, action, note } = await req.json().catch(() => ({}));
    if (!reportId || !['uphold', 'resolve', 'flag', 'dismiss'].includes(action)) return json({ error: 'Bad request.' }, 400);

    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await caller.auth.getUser();
    const callerId = userData?.user?.id;
    if (!callerId) return json({ error: 'Not authenticated.' }, 401);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: isAdmin } = await admin.from('admins').select('id').eq('id', callerId).maybeSingle();
    if (!isAdmin) return json({ error: 'Admins only.' }, 403);

    const { data: report, error: reportError } = await admin
      .from('job_reports')
      .select('id, request_id, business_id, customer_id, kind, reason, details, status')
      .eq('id', reportId)
      .maybeSingle();
    if (reportError) throw reportError;
    if (!report) return json({ error: 'Report not found.' }, 404);
    if (report.status !== 'open') return json({ ok: true, alreadyClosed: true });

    const { data: request } = await admin.from('service_requests').select('case_number').eq('id', report.request_id).maybeSingle();
    const caseLabel = `Case #${request?.case_number ?? ''}`;
    const now = new Date().toISOString();
    const adminNote = String(note ?? '').slice(0, 1000);
    let strikes = 0;
    let suspended = false;
    let refunded = 0;

    if (action === 'uphold') {
      const payments = await paymentsOn(admin, report.request_id);
      if (!(await closeOpenPayments(payments))) {
        return json({ error: 'A payment on this job is going through right now. Wait a minute, then try again.' }, 409);
      }
      refunded =
        payments.filter((p) => p.status === 'refunded').reduce((sum, p) => sum + Number(p.amount), 0) +
        (await giveBack(admin, payments));
      const { error: closeError } = await admin
        .from('service_requests')
        .update({ status: 'declined', cancelled_at: now, cancelled_by: 'admin', deposit_paid_at: null, commission_paid: false })
        .eq('id', report.request_id);
      if (closeError) throw closeError;
    }

    const status = action === 'uphold' ? 'upheld' : action === 'dismiss' ? 'dismissed' : 'resolved';
    // Only if it is still open, so two admins cannot both settle it.
    const { data: settled, error: settleError } = await admin
      .from('job_reports')
      .update({ status, admin_note: adminNote, resolved_at: now })
      .eq('id', report.id)
      .eq('status', 'open')
      .select('id');
    if (settleError) throw settleError;
    if (!settled?.length) return json({ ok: true, alreadyClosed: true });

    if (action === 'flag' && report.business_id) {
      await admin.from('business_flags').insert({
        business_id: report.business_id,
        note: `${caseLabel}: ${report.reason || 'Customer complaint'}${report.details ? ` - ${report.details}` : ''}`.slice(0, 1000),
      });
    }

    if (action === 'uphold' && report.business_id) {
      const { count } = await admin
        .from('job_reports')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', report.business_id)
        .eq('kind', 'no_show')
        .eq('status', 'upheld');
      strikes = count ?? 0;
      if (strikes >= STRIKES_TO_SUSPEND) {
        const { error } = await admin.from('businesses').update({ business_status: 'suspended', paused_reason: 'strikes' }).eq('id', report.business_id);
        if (error) throw error;
        suspended = true;
      }
      await notifyUser(
        admin, report.business_id, 'No-show confirmed',
        `The customer on ${caseLabel} reported you didn't show up, and RockServ has confirmed it. ` +
          (refunded > 0 ? 'Their payment has been refunded. ' : '') +
          (suspended ? `This is strike ${strikes}, so your listing is suspended. Contact RockServ.` : `This is strike ${strikes} of ${STRIKES_TO_SUSPEND}.`),
        { requestId: report.request_id, event: 'report' }
      );
    }

    const customerText =
      action === 'uphold'
        ? `We've confirmed the no-show on ${caseLabel}.${refunded > 0 ? ` £${refunded.toFixed(2)} is on its way back to your card.` : ''}`
        : action === 'dismiss'
        ? `We've looked into your report on ${caseLabel}.${adminNote ? ` ${adminNote}` : ''}`
        : `Your report on ${caseLabel} has been dealt with.${adminNote ? ` ${adminNote}` : ''}`;
    await notifyUser(admin, report.customer_id, 'Update on your report', customerText, { requestId: report.request_id, event: 'report' });

    return json({ ok: true, status, strikes, suspended, refunded });
  } catch (err) {
    console.error('resolve-report error', err);
    return json({ error: 'Could not save that. Please try again.' }, 500);
  }
});
