// Once a day, tells the RockServ team what happened in the last 24 hours.
//
// On top of the pushes admins already get as things happen, so nothing waiting
// for an answer is forgotten. Called by the database's own timer.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { sendExpoPush } from '../_shared/expoPush.ts';
import { sendEmail } from '../_shared/email.ts';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Nobody is signed in, so the timer's own key is the credential.
    const timerKey = req.headers.get('x-timer-key');
    const { data: genuine } = timerKey
      ? await admin.rpc('is_timer_key', { p_name: 'admin-daily-summary', p_key: timerKey })
      : { data: false };
    if (genuine !== true) return json({ ok: false, reason: 'not authorised' }, 401);

    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const stale = new Date(Date.now() - 48 * 3600 * 1000).toISOString();

    const count = async (q: any) => {
      const { count: n, error } = await q;
      if (error) throw error;
      return n ?? 0;
    };
    const soon = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const [newRequests, completed, paid, waitingBusinesses, unanswered, openReports, expiring] = await Promise.all([
      count(admin.from('service_requests').select('id', { count: 'exact', head: true }).gte('created_at', since)),
      count(admin.from('service_requests').select('id', { count: 'exact', head: true }).gte('completed_at', since)),
      count(admin.from('job_payments').select('id', { count: 'exact', head: true }).eq('status', 'paid').gte('paid_at', since)),
      count(admin.from('businesses').select('id', { count: 'exact', head: true }).eq('application_status', 'pending')),
      count(
        admin
          .from('service_requests')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending')
          .is('first_business_reply_at', null)
          .lt('created_at', stale)
      ),
      // Round 9: customer reports waiting, and insurance about to run out.
      count(admin.from('job_reports').select('id', { count: 'exact', head: true }).eq('status', 'open')),
      count(
        admin
          .from('business_documents')
          .select('id', { count: 'exact', head: true })
          .eq('kind', 'insurance')
          .eq('status', 'approved')
          .lte('expires_on', soon)
      ),
    ]);

    const title = 'RockServ: last 24 hours';
    const body =
      `${newRequests} new request${newRequests === 1 ? '' : 's'}, ${completed} job${completed === 1 ? '' : 's'} done, ` +
      `${paid} payment${paid === 1 ? '' : 's'}. ` +
      (waitingBusinesses ? `${waitingBusinesses} business${waitingBusinesses === 1 ? '' : 'es'} waiting for approval. ` : '') +
      (unanswered ? `${unanswered} request${unanswered === 1 ? '' : 's'} unanswered for 2+ days. ` : '') +
      (openReports ? `${openReports} customer report${openReports === 1 ? '' : 's'} to check. ` : '') +
      (expiring ? `${expiring} insurance document${expiring === 1 ? '' : 's'} expired or expiring in 14 days.` : '');

    const { data: adminRows } = await admin.from('admins').select('id');
    const adminIds = ((adminRows ?? []) as { id: string }[]).map((a) => a.id);
    const { data: tokens } = await admin.from('push_tokens').select('token, user_id').in('user_id', adminIds);
    const sent = await sendExpoPush(
      admin,
      ((tokens ?? []) as { token: string }[]).map((t) => ({ token: t.token, title, body, data: { event: 'admin_summary' } }))
    );

    // Admins without the phone app get it by email.
    const withPush = new Set(((tokens ?? []) as { user_id: string }[]).map((t) => t.user_id));
    for (const id of adminIds.filter((a) => !withPush.has(a))) {
      const { data } = await admin.auth.admin.getUserById(id);
      if (data?.user?.email) await sendEmail(data.user.email, title, body);
    }
    return json({ ok: true, sent });
  } catch (err) {
    console.error('admin-daily-summary error', err);
    return json({ ok: false }, 500);
  }
});
