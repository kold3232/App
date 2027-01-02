// Pushes a notification an admin wrote to the businesses and customers they picked.
//
// Admins only, checked here and again in the database. The database writes the
// notice down before anything is sent, and refuses one it has already seen, so
// a double tap or a lost connection cannot send it twice.
//
// It goes to the phones each account is signed in on. A business's staff have
// accounts of their own and are not sent it. Nobody gets it twice for being
// both a business and a customer.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { sendToMany } from '../_shared/expoPush.ts';

const TITLE_MAX = 60;
const BODY_MAX = 240;
// Offers have to say how to stop them. The app shows this in its preview too:
// NOTICE_STOP_LINE in src/lib/notices.ts.
const STOP_LINE = 'Turn offers off in Account.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization header.' }, 401);

    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await caller.auth.getUser();
    const callerId = userData?.user?.id;
    if (!callerId) return json({ error: 'Not authenticated.' }, 401);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: isAdmin } = await admin.from('admins').select('id').eq('id', callerId).maybeSingle();
    if (!isAdmin) return json({ error: 'Admins only.' }, 403);

    const input = await req.json().catch(() => ({}));
    const title = String(input.title ?? '').trim();
    const body = String(input.body ?? '').trim();
    const ids = Array.isArray(input.businessIds) ? input.businessIds : [];
    if (!title || [...title].length > TITLE_MAX) return json({ error: `The title has to be 1 to ${TITLE_MAX} characters.` }, 400);
    if (!body || [...body].length > BODY_MAX) return json({ error: `The message has to be 1 to ${BODY_MAX} characters.` }, 400);
    const kind = input.kind;
    if (kind !== 'news' && kind !== 'offer') return json({ error: 'Say if it is news or an offer.' }, 400);
    const customers = input.customers ?? null;
    if (customers !== null && !['all', 'asked', 'new'].includes(customers)) return json({ error: 'Pick which customers.' }, 400);
    if (!UUID.test(String(input.id)) || (ids.length === 0 && !customers) || !ids.every((x: unknown) => typeof x === 'string' && UUID.test(x))) {
      return json({ error: 'Pick who to send it to.' }, 400);
    }

    const { data: started, error } = await admin.rpc('start_notice', {
      p_id: input.id,
      p_admin: callerId,
      p_kind: kind,
      p_title: title,
      p_body: body,
      p_business_ids: ids,
      p_customers: customers,
    });
    if (error) throw error;
    if (started.status === 'already') return json({ ok: true, already: true });
    if (started.status === 'same_words') {
      return json({ error: 'Some of these people were sent exactly this in the last hour. Nothing was sent.' }, 409);
    }
    if (started.status === 'nobody') return json({ error: 'None of these people can be sent this.' }, 409);

    const phones = started.phones as { token: string; user_id: string; business: boolean }[];
    const { accepted, unsure } = await sendToMany(
      admin,
      phones.map((p) => ({ token: p.token, title, body: kind === 'offer' ? `${body}\n${STOP_LINE}` : body, data: { event: 'notice' } }))
    );
    const got = new Set(accepted);
    const count = (business: boolean) => new Set(phones.filter((p) => p.business === business && got.has(p.token)).map((p) => p.user_id)).size;
    const reached = { businesses: count(true), customers: count(false) };
    // With no answer some phones may have it, so it does not count as failed:
    // that would let the same words go out again.
    const failed = accepted.length === 0 && !unsure;
    const { error: recordError } = await admin
      .from('notices')
      .update({ businesses_reached: reached.businesses, customers_reached: reached.customers, phones_reached: accepted.length, outcome: failed ? 'failed' : unsure ? null : 'sent' })
      .eq('id', input.id);
    if (recordError) console.error('notices', recordError);

    if (failed) return json({ failed: true, error: 'It did not reach any phones. You can try again.' }, 502);
    return json({ ok: true, businesses: started.businesses, customers: started.customers, reached, unsure });
  } catch (err) {
    console.error('send-notice error', err);
    return json({ error: 'Something went wrong. Check the list of sent notifications before trying again.' }, 500);
  }
});
