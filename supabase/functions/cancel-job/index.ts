// Cancels a job a business had already accepted, giving any deposit back first.
//
// The order is what makes this safe to press twice. Money goes back before the
// job is marked cancelled, so if anything fails halfway the job is still
// booked, the business sees an error, and trying again picks up where it
// stopped. It never ends with a cancelled job and a deposit still held.
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
});

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing authorization header.' }, 401);
    }

    const { requestId } = await req.json().catch(() => ({}));
    if (!requestId) {
      return jsonResponse({ error: 'Bad request.' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse({ error: 'Not authenticated.' }, 401);
    }

    const { data: request, error: requestError } = await admin
      .from('service_requests')
      .select('id, listing_id, status, cancelled_at')
      .eq('id', requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    const { data: listing, error: listingError } = await admin
      .from('business_listings')
      .select('id, business_id')
      .eq('id', request?.listing_id ?? '00000000-0000-0000-0000-000000000000')
      .maybeSingle();
    if (listingError) throw listingError;
    if (!request || !listing || listing.business_id !== userData.user.id) {
      return jsonResponse({ error: 'Only the business on this job can cancel it.' }, 403);
    }
    if (request.cancelled_at) {
      return jsonResponse({ ok: true, alreadyCancelled: true }, 200);
    }
    if (request.status !== 'accepted') {
      return jsonResponse({ error: 'Only a job you have accepted and not finished can be cancelled.' }, 409);
    }

    const { data: payments, error: paymentsError } = await admin
      .from('job_payments')
      .select('id, status, stripe_payment_intent_id')
      .eq('request_id', requestId);
    if (paymentsError) throw paymentsError;

    // Close any card screen the customer still has open, so nobody can pay for
    // a job that is going away. A failed payment can be tried again on the
    // same screen, so those are closed too.
    for (const payment of payments ?? []) {
      if (!payment.stripe_payment_intent_id || !['pending', 'failed'].includes(payment.status)) continue;
      const intent = await stripe.paymentIntents.retrieve(payment.stripe_payment_intent_id);
      if (intent.status === 'succeeded' || intent.status === 'processing') {
        return jsonResponse({ error: 'The customer is paying right now. Wait a minute, then try again.' }, 409);
      }
      if (intent.status !== 'canceled') await stripe.paymentIntents.cancel(intent.id);
    }

    for (const payment of payments ?? []) {
      if (payment.status !== 'paid' || !payment.stripe_payment_intent_id) continue;
      try {
        await stripe.refunds.create(
          {
            payment_intent: payment.stripe_payment_intent_id,
            reverse_transfer: true,
            refund_application_fee: true,
          },
          // The same key as refund-job-payment, so the two can never both pay out.
          { idempotencyKey: `refund:${payment.id}` }
        );
      } catch (err) {
        // Already given back from the Stripe dashboard, which is all we wanted.
        if ((err as { code?: string }).code !== 'charge_already_refunded') throw err;
      }
      const { error } = await admin
        .from('job_payments')
        .update({ status: 'refunded', refunded_at: new Date().toISOString() })
        .eq('id', payment.id);
      if (error) throw error;
    }

    // Only if it is still accepted, in case it was finished in the meantime.
    const { data: cancelled, error: cancelError } = await admin
      .from('service_requests')
      .update({ status: 'declined', cancelled_at: new Date().toISOString(), cancelled_by: 'business', deposit_paid_at: null })
      .eq('id', requestId)
      .eq('status', 'accepted')
      .select('id');
    if (cancelError) throw cancelError;
    if (!cancelled?.length) {
      return jsonResponse({ error: 'This job has just changed. Refresh and check it.' }, 409);
    }

    // Sent from here rather than the app, so the customer is told even if the
    // business loses signal the moment after pressing the button.
    try {
      await fetch(`${supabaseUrl}/functions/v1/send-push`, {
        method: 'POST',
        headers: { Authorization: authHeader, apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, event: 'job_cancelled' }),
      });
    } catch (err) {
      console.error('cancel-job could not notify the customer', err);
    }

    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    console.error('cancel-job error', err);
    return jsonResponse({ error: 'Could not cancel that job. Please try again.' }, 500);
  }
});
