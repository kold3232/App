// Shows a customer what they would be agreeing to, and records it when they do.
//
//   { requestId, quoteId }                    -> the words, the boxes, the button
//   { requestId, quoteId, version, ticked }   -> accepts them
//
// The app sends back which version it showed. If anything has changed since, a
// price, a date or the business's address, it is refused and shown again.
//
// With a deposit nothing is booked here. That happens in stripe-webhook, when
// Stripe says the deposit has been paid.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { emailAgreement } from '../_shared/agreements.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { quoteTerms, termsAsText, termsVersion } from '../_shared/quote-terms.ts';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization header.' }, 401);
    const { requestId, quoteId, version, ticked } = await req.json().catch(() => ({}));
    if (!requestId || !quoteId) return json({ error: 'Bad request.' }, 400);

    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await caller.auth.getUser();
    const customerId = userData?.user?.id;
    if (!customerId) return json({ error: 'Not authenticated.' }, 401);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: job, error: jobError } = await admin
      .from('service_requests')
      .select('id, customer_id, listing_id, company_name, category_name, job_details, scheduled_for, preferred_for, quoted_amount')
      .eq('id', requestId)
      .maybeSingle();
    if (jobError) throw jobError;
    if (!job || job.customer_id !== customerId) return json({ error: 'This is not your quote.' }, 403);
    // Asked as the customer, because the answer depends on who blocked whom.
    const { data: block, error: blockError } = await caller.rpc('chat_block', { p_request_id: requestId });
    if (blockError) throw blockError;
    if (block) {
      return json({ error: block === 'me' ? `You have blocked ${job.company_name}. Unblock them first if you want to accept.` : 'This quote can no longer be accepted.' }, 409);
    }
    const { data: quote, error: quoteError } = await admin
      .from('chat_messages')
      .select('id, amount, deposit_amount, extra, text')
      .eq('id', quoteId)
      .eq('request_id', requestId)
      .eq('kind', 'quote')
      .maybeSingle();
    if (quoteError) throw quoteError;
    if (!quote) return json({ error: 'That quote is no longer there. Close the chat and open it again.' }, 404);

    const { data: listing } = await admin.from('business_listings').select('business_id').eq('id', job.listing_id).maybeSingle();
    const { data: business } = await admin
      .from('businesses')
      .select('id, stripe_charges_enabled')
      .eq('id', listing?.business_id ?? '00000000-0000-0000-0000-000000000000')
      .maybeSingle();
    const { data: who } = await admin
      .from('business_legal_details')
      .select('legal_name, address, phone, email')
      .eq('business_id', business?.id ?? '00000000-0000-0000-0000-000000000000')
      .maybeSingle();
    // Only a quote sent before businesses had to say who they are.
    if (!who) {
      return json({ error: `${job.company_name} has to add its legal name and address before you can accept. Ask them in the chat to fill in Business details.` }, 409);
    }
    const deposit = quote.deposit_amount == null ? null : Number(quote.deposit_amount);
    if (deposit && !business?.stripe_charges_enabled) {
      return json({ error: `${job.company_name} can't take card payments yet, so the deposit can't be paid. Ask them in the chat to finish setting up payments.` }, 409);
    }

    let depositPaid = 0;
    if (quote.extra) {
      const { data: paid, error: paidError } = await admin
        .from('job_payments')
        .select('amount')
        .eq('request_id', requestId)
        .eq('kind', 'deposit')
        .eq('status', 'paid');
      if (paidError) throw paidError;
      depositPaid = (paid ?? []).reduce((sum: number, p: { amount: number }) => sum + Number(p.amount), 0);
    }

    const terms = quoteTerms({
      business: { legalName: who.legal_name, address: who.address, phone: who.phone, email: who.email },
      category: job.category_name,
      jobDetails: job.job_details,
      amount: Number(quote.amount),
      deposit,
      scheduledFor: job.scheduled_for,
      preferredFor: job.preferred_for,
      extra: quote.extra ? { description: quote.text ?? '', alreadyAgreed: Number(job.quoted_amount ?? 0), depositPaid } : null,
    });
    const current = await termsVersion(terms);
    const shown = { ...terms, version: current, amount: Number(quote.amount), deposit };
    if (version === undefined) return json(shown);

    if (version !== current) {
      return json({ ...shown, changed: true, error: 'Something on this page has just changed. Please read it again.' }, 409);
    }
    if (ticked !== terms.boxes.length) return json({ error: 'Tick the boxes first.' }, 400);

    const { data: result, error: recordError } = await admin.rpc('record_quote_acceptance', {
      p_quote: quoteId,
      p_customer: customerId,
      p_wording: termsAsText(terms),
      p_boxes: terms.boxes,
    });
    if (recordError) throw recordError;
    if (result.error) return json({ error: result.error }, 409);
    if (!result.booked) return json({ ok: true, booked: false });

    await emailAgreement(admin, result.id);
    // Sent from here rather than the app, so the business is told even if the
    // customer loses signal the moment after pressing the button.
    try {
      await fetch(`${url}/functions/v1/send-push`, {
        method: 'POST',
        headers: { Authorization: authHeader, apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, event: 'quote_accepted' }),
      });
    } catch (err) {
      console.error('accept-quote could not notify the business', err);
    }
    return json({ ok: true, booked: true });
  } catch (err) {
    console.error('accept-quote error', err);
    return json({ error: 'Could not do that. Please try again.' }, 500);
  }
});
