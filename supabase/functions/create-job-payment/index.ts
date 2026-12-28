// Starts a customer's payment for a job: either the deposit a business has
// asked for, or the balance once the work is finished.
//
// Every figure here is worked out on the server from the job itself. The
// client sends a job id and which of the two payments it is, and nothing
// else — an amount in the request body would let a customer decide what a
// £3,000 job costs.
//
// The shape is a Stripe destination charge: the customer pays, RockServ's
// commission is taken as an application fee, and Stripe moves the rest to the
// business's connected account. The money never sits with RockServ, which is
// the point — there is no float to hold and no commission to chase.
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
});

const round2 = (n: number) => Math.round(n * 100) / 100;
const toPence = (n: number) => Math.round(n * 100);

// Stripe will not process a card charge below this, and the error it raises
// when you try reads like a stack trace. Caught here instead, so the person
// holding the phone is told something they can act on.
const MIN_CHARGE_PENCE = 30;
const money = (n: number) => `£${n.toFixed(2)}`;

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

    const { requestId, kind } = await req.json().catch(() => ({}));
    if (!requestId || (kind !== 'deposit' && kind !== 'final')) {
      return jsonResponse({ error: 'Bad request.' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse({ error: 'Not authenticated.' }, 401);
    }
    const customerId = userData.user.id;

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: request, error: requestError } = await admin
      .from('service_requests')
      .select('id, customer_id, listing_id, status, quoted_amount, quote_accepted, job_value, deposit_amount, created_at')
      .eq('id', requestId)
      .maybeSingle();
    if (requestError || !request) {
      return jsonResponse({ error: 'Job not found.' }, 404);
    }
    // Only the customer on the job pays for it.
    if (request.customer_id !== customerId) {
      return jsonResponse({ error: 'This is not your job.' }, 403);
    }
    if (request.status === 'declined') {
      return jsonResponse({ error: 'This job is not going ahead, so there is nothing to pay.' }, 409);
    }

    const { data: listing } = await admin
      .from('business_listings')
      .select('id, business_id, name')
      .eq('id', request.listing_id)
      .maybeSingle();
    if (!listing) {
      return jsonResponse({ error: 'Business not found for this job.' }, 404);
    }

    const { data: business } = await admin
      .from('businesses')
      .select('id, name, stripe_account_id, stripe_charges_enabled')
      .eq('id', listing.business_id)
      .maybeSingle();
    if (!business?.stripe_account_id || !business.stripe_charges_enabled) {
      // Worth being specific: the customer has done nothing wrong and there is
      // nothing they can do about it either.
      return jsonResponse(
        { error: 'This business has not finished setting up payments yet, so it cannot be paid in the app.' },
        409
      );
    }

    const { data: existing } = await admin
      .from('job_payments')
      .select('id, kind, amount, commission, status, stripe_payment_intent_id')
      .eq('request_id', requestId);
    const payments = existing ?? [];

    if (payments.some((p) => p.kind === kind && p.status === 'paid')) {
      return jsonResponse({ error: 'That has already been paid.' }, 409);
    }

    const paidDeposit = payments.find((p) => p.kind === 'deposit' && p.status === 'paid');
    const depositPaidAmount = Number(paidDeposit?.amount ?? 0);
    const depositPaidCommission = Number(paidDeposit?.commission ?? 0);

    // A quote the customer has agreed to, with a deposit to pay before it is
    // booked. Without one, this is a deposit asked for the old way.
    const { data: waiting, error: waitingError } = await admin
      .from('quote_acceptances')
      .select('id, amount, deposit_amount')
      .eq('request_id', requestId)
      .eq('status', 'waiting')
      .maybeSingle();
    if (waitingError) throw waitingError;
    const agreed = kind === 'deposit' && !request.quote_accepted ? waiting : null;

    // The rates, the free month and the switch that turns commission off all
    // live in the database, so this is the figure every screen shows too.
    const commissionOn = async (total: number): Promise<number> => {
      const { data, error } = await admin.rpc('commission_for', {
        p_listing_id: request.listing_id,
        p_job_value: total,
        p_requested_at: request.created_at,
      });
      if (error || data == null) throw error ?? new Error('no commission figure');
      return Number(data);
    };
    // A deposit carries its share of the commission on the whole quote. The
    // final payment carries the rest, worked from what the job came to.
    const depositShare = async (deposit: number, quote: number) => round2(((await commissionOn(quote)) * deposit) / quote);

    let amount: number;
    let commission: number;
    let description: string;

    if (agreed) {
      amount = round2(Number(agreed.deposit_amount));
      commission = await depositShare(amount, Number(agreed.amount));
      description = `Deposit — ${listing.name ?? business.name ?? 'RockServ job'}`;
    } else if (kind === 'deposit') {
      const deposit = Number(request.deposit_amount ?? 0);
      if (!deposit || deposit <= 0) {
        return jsonResponse({ error: 'No deposit has been requested on this job.' }, 409);
      }
      // A deposit is money taken before there is any work to show for it, so
      // it only exists against a quote the customer has actually accepted.
      if (!request.quote_accepted || !request.quoted_amount) {
        return jsonResponse({ error: 'Accept the quote before paying a deposit.' }, 409);
      }
      // The database has held to this since the rule came in. This catches one
      // asked for before then and still waiting to be paid.
      const quote = Number(request.quoted_amount);
      if (quote < 250 || toPence(deposit) > Math.floor(toPence(quote) / 4)) {
        return jsonResponse(
          { error: `This deposit is more than RockServ allows, so please don't pay it. Ask ${business.name ?? 'the business'} in the chat to cancel it.` },
          409
        );
      }
      amount = round2(deposit);
      commission = await depositShare(amount, quote);
      description = `Deposit — ${listing.name ?? business.name ?? 'RockServ job'}`;
    } else {
      // The balance is only payable once the business says the work is done.
      if (request.status !== 'completed' || !request.job_value) {
        return jsonResponse({ error: 'This job is not finished yet.' }, 409);
      }
      const total = Number(request.job_value);
      amount = round2(total - depositPaidAmount);
      if (amount <= 0) {
        return jsonResponse({ error: 'This job is already paid in full.' }, 409);
      }
      // Total commission on the job, less whatever the deposit already
      // carried. Worked from the final figure, so a job that came in above or
      // below its quote still pays the right commission overall.
      const totalCommission = await commissionOn(total);
      // Capped at the balance itself. A business is free to ask for a deposit
      // covering nearly the whole job, which can leave a balance smaller than
      // the commission still outstanding — taking the shortfall out of the
      // business is not an option, so RockServ absorbs it.
      commission = round2(Math.min(Math.max(0, totalCommission - depositPaidCommission), amount));
      description = `${listing.name ?? business.name ?? 'RockServ job'} — balance`;
    }

    if (toPence(amount) < MIN_CHARGE_PENCE) {
      return jsonResponse(
        {
          error:
            kind === 'deposit'
              ? `A card payment has to be at least ${money(MIN_CHARGE_PENCE / 100)}, and this deposit is ${money(amount)}. Ask ${business.name ?? 'the business'} to request a larger one.`
              : `A card payment has to be at least ${money(MIN_CHARGE_PENCE / 100)}, and this balance is ${money(amount)}. Contact RockServ and we will sort it out.`,
        },
        409
      );
    }

    // Never take more in fees than the payment itself — a guard against an
    // arithmetic slip somewhere above ever producing a negative transfer.
    if (commission > amount) {
      console.error('commission exceeded amount', { requestId, kind, amount, commission });
      return jsonResponse({ error: 'Could not work out the payment. Please contact RockServ.' }, 500);
    }

    // Double-charge guard. Every call used to mint a brand-new PaymentIntent,
    // so a double tap, a retry after a dropped response, or two devices could
    // leave two live intents for one bill — and the customer could pay both.
    // Only the newest is recorded on the row, so the other charge would have
    // taken money with nothing to show for it. Instead: one open intent per
    // job payment, reused while it is still valid.
    // A declined card leaves its intent open for another go, so 'failed' counts.
    const open = payments.filter((p) => p.kind === kind && ['pending', 'failed'].includes(p.status) && p.stripe_payment_intent_id);
    const pending = open[0];
    try {
      let reuse: string | null = null;
      for (const row of open) {
        const prior = await stripe.paymentIntents.retrieve(row.stripe_payment_intent_id!);
        if (prior.status === 'succeeded' || prior.status === 'processing') {
          // Money has moved, or is about to; the webhook will mark it paid.
          return jsonResponse(
            { error: 'A payment for this is already going through. Give it a moment, then refresh.' },
            409
          );
        }
        const reusable =
          row === pending &&
          ['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(prior.status) &&
          prior.amount === toPence(amount) &&
          // One opened before payments were card only is replaced, not reused.
          prior.payment_method_types.join() === 'card' &&
          (prior.application_fee_amount ?? 0) === toPence(commission);
        if (reusable && prior.client_secret) {
          reuse = prior.client_secret;
        } else if (prior.status !== 'canceled') {
          // Stale (the amount changed, or there was a second one): retire it so
          // it can never be paid alongside the one being opened.
          await stripe.paymentIntents.cancel(prior.id);
        }
      }
      if (reuse) {
        // The same card screen can be for a newer quote with the same deposit.
        const { error: linkError } = await admin
          .from('job_payments')
          .update({ status: 'pending', acceptance_id: agreed?.id ?? null })
          .eq('id', pending.id)
          .in('status', ['pending', 'failed']);
        if (linkError) throw linkError;
        return jsonResponse(
          { clientSecret: reuse, amount, commission, businessName: business.name ?? listing.name ?? 'the business' },
          200
        );
      }
    } catch (err) {
      // If one cannot be inspected or cancelled we cannot prove it is safe to
      // open another, so refuse rather than risk a double charge.
      console.error('could not check existing payment intent', err);
      return jsonResponse({ error: 'Could not start the payment. Please try again.' }, 500);
    }

    const paymentIntent = await stripe.paymentIntents.create(
      {
      amount: toPence(amount),
      currency: 'gbp',
      // Left out entirely when there is no commission; Stripe rejects or
      // mishandles a zero application fee on some account setups.
      ...(toPence(commission) > 0 ? { application_fee_amount: toPence(commission) } : {}),
      transfer_data: { destination: business.stripe_account_id },
      // The business is the one selling the work, so it is the merchant of
      // record: its name goes on the customer's statement and the contract is
      // with it, not with RockServ. RockServ is the marketplace, not the
      // builder, and the paperwork should say so.
      on_behalf_of: business.stripe_account_id,
      description,
      metadata: {
        rockserv_request_id: String(requestId),
        rockserv_kind: kind,
        rockserv_business_id: business.id,
        rockserv_customer_id: customerId,
      },
      // Card only. Apple Pay and Google Pay count as cards. Leaving Stripe to
      // choose would show whatever is switched on in the dashboard.
      payment_method_types: ['card'],
      // Stripe normally says a payment has succeeded and finishes the books a
      // moment later, too late for stripe-webhook to tell the business when the
      // money will be ready. This has it finish first.
      capture_method: 'automatic',
      },
      {
        // Concurrent identical calls (double tap, two devices) resolve to the
        // same intent at Stripe. The key changes whenever the state we reason
        // from changes (a new attempt row, or a retired intent).
        idempotencyKey: [
          'job-card',
          requestId,
          kind,
          toPence(amount),
          toPence(commission),
          payments.filter((p) => p.kind === kind).length,
          pending?.stripe_payment_intent_id ?? 'none',
          agreed?.id ?? 'none',
        ].join(':'),
      }
    );

    // Recorded before the sheet opens so the webhook always has a row to find.
    // A pending row with no payment behind it is harmless; a successful charge
    // with nothing to attach it to is not.
    const saved = { amount, commission, status: 'pending', stripe_payment_intent_id: paymentIntent.id, acceptance_id: agreed?.id ?? null };
    const { error: savedError } = pending
      ? await admin.from('job_payments').update(saved).eq('id', pending.id)
      : await admin.from('job_payments').insert({ ...saved, request_id: requestId, kind });
    // Nobody should be shown a card screen for a payment we have no record of.
    // 23505 means a second tap at the same moment has just recorded this one.
    if (savedError && savedError.code !== '23505') throw savedError;

    return jsonResponse(
      {
        clientSecret: paymentIntent.client_secret,
        amount,
        commission,
        businessName: business.name ?? listing.name ?? 'the business',
      },
      200
    );
  } catch (err) {
    console.error('create-job-payment error', err);
    // Stripe's own wording can name account ids and internals, so it is logged
    // rather than shown. The code is safe and is the one thing that makes a
    // report like "it just says it failed" diagnosable.
    const code = (err as { code?: string; raw?: { code?: string } })?.code ?? (err as { raw?: { code?: string } })?.raw?.code;
    return jsonResponse(
      { error: code ? `Could not start the payment (${code}).` : 'Could not start the payment.' },
      500
    );
  }
});
