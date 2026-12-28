// Confirms commission payments. This is the ONLY thing that marks a job's
// commission as paid — never trust the client's "I paid" for that, always
// wait for Stripe's signed webhook telling us the charge actually succeeded.
//
// Deploy this function with `--no-verify-jwt`: Stripe calls it directly,
// with no Supabase auth session, so the platform's own JWT gate must be off
// here. The Stripe signature check below is what authenticates the caller
// instead.
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { emailAgreement } from '../_shared/agreements.ts';
import { raiseAlert } from '../_shared/alerts.ts';
import { notifyAdmins, notifyUser } from '../_shared/notify.ts';
import { refundInFull } from '../_shared/refund-in-full.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
});

// Stripe delivers our events through two separate destinations, and each one
// signs with its own secret.
//
// Everything about a payment — the charge, the refund, the checkout session —
// happens on the platform account, so it arrives through a "Your account"
// destination. But account.updated for a connected business happens on THEIR
// account, so it only arrives through a "Connected accounts" destination.
// That event is what tells us a business has finished signing up and can be
// paid, so we need both, and Stripe will not put both on one destination.
//
// Rather than run two functions, this one accepts either signature. A request
// is genuine if it verifies against any secret we hold; it is rejected if it
// verifies against none.
const webhookSecrets = [
  Deno.env.get('STRIPE_WEBHOOK_SECRET'),
  Deno.env.get('STRIPE_WEBHOOK_SECRET_CONNECT'),
].filter((s): s is string => !!s && s.length > 0);

async function verifyEvent(body: string, signature: string): Promise<Stripe.Event | null> {
  for (const secret of webhookSecrets) {
    try {
      return await stripe.webhooks.constructEventAsync(body, signature, secret);
    } catch {
      // Wrong secret for this destination — try the next one.
    }
  }
  return null;
}

function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

async function markPaymentPaid(session: Stripe.Checkout.Session) {
  const admin = adminClient();

  const { data: payment, error } = await admin
    .from('commission_payments')
    .select('id, status')
    .eq('stripe_checkout_session_id', session.id)
    .maybeSingle();
  if (error || !payment) {
    console.error('No matching commission_payments row for session', session.id);
    return;
  }
  if (payment.status === 'paid') return; // Stripe retries webhooks — this makes it a no-op the second time.

  const { data: items } = await admin
    .from('commission_payment_items')
    .select('request_id')
    .eq('payment_id', payment.id);
  const requestIds = (items ?? []).map((i) => i.request_id);

  if (requestIds.length > 0) {
    await admin.from('service_requests').update({ commission_paid: true }).in('id', requestIds);
  }

  await admin
    .from('commission_payments')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', payment.id);
}

async function markPaymentStatus(session: Stripe.Checkout.Session, status: 'expired' | 'failed') {
  const admin = adminClient();
  await admin
    .from('commission_payments')
    .update({ status })
    .eq('stripe_checkout_session_id', session.id)
    .eq('status', 'pending');
}

// --- In-app job payments (Stripe Connect) -----------------------------------
// This, not the app, is what marks a job payment as taken. The client saying
// "the sheet said it worked" is not evidence that money moved.

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Europe/Gibraltar', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/**
 * When Stripe will have the money ready to send on. For our kind of payment the
 * business's share is ready on the same day as the payment itself. Good to
 * know, never worth failing over.
 */
async function noteWhenAvailable(admin: any, intent: Stripe.PaymentIntent, paymentId: string): Promise<string | null> {
  try {
    const chargeId = typeof intent.latest_charge === 'string' ? intent.latest_charge : intent.latest_charge?.id;
    if (!chargeId) return null;
    const charge = await stripe.charges.retrieve(chargeId, { expand: ['balance_transaction'] });
    const entry = charge.balance_transaction;
    if (!entry || typeof entry === 'string') return null;
    const availableOn = new Date(entry.available_on * 1000).toISOString();
    await admin.from('job_payments').update({ available_on: availableOn }).eq('id', paymentId);
    return availableOn;
  } catch (err) {
    console.error('could not find out when a payment will be available', intent.id, err);
    return null;
  }
}

/** The payment a Stripe charge belongs to, with enough about the job to name it. */
async function paymentForCharge(admin: any, charge: Stripe.Charge) {
  const intentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!intentId) return null;
  const { data: payment, error } = await admin
    .from('job_payments')
    .select('id, request_id, kind, amount, status, refunded_amount')
    .eq('stripe_payment_intent_id', intentId)
    .maybeSingle();
  if (error) throw error;
  if (!payment) return null;
  const { data: job } = await admin
    .from('service_requests')
    .select('case_number, company_name, customer_display_name')
    .eq('id', payment.request_id)
    .maybeSingle();
  return { ...payment, label: `Case #${job?.case_number} (${job?.customer_display_name || 'customer'} and ${job?.company_name})` };
}

async function markJobPaymentPaid(intent: Stripe.PaymentIntent) {
  const admin = adminClient();

  const { data: payment, error: lookupError } = await admin
    .from('job_payments')
    .select('id, request_id, kind, amount, status, acceptance_id')
    .eq('stripe_payment_intent_id', intent.id)
    .maybeSingle();
  // Not being able to look is not the same as not finding it. Without this, a
  // moment's trouble reaching the database would refund a genuine payment.
  // Throwing makes Stripe send the event again.
  if (lookupError) throw lookupError;
  if (!payment) {
    console.error('No matching job_payments row for payment intent', intent.id);
    // A RockServ job charge that no row points at is an orphan — an older
    // intent superseded by a newer one. The customer has been charged for
    // nothing we can attach it to, so return it.
    if (intent.metadata?.rockserv_request_id) {
      await refundInFull(stripe, intent, `orphan-refund:${intent.id}`);
    }
    return;
  }
  // Already given back. Stripe repeating itself must not turn it into a payment.
  if (payment.status === 'refunded') return;

  // Stripe repeats itself. Marking it twice changes nothing, and everything
  // below is safe to run again, which finishes the job if the first try died
  // halfway through.
  const { error: paidError } =
    payment.status === 'paid'
      ? { error: null }
      : await admin.from('job_payments').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', payment.id);
  // 23505 is the one-paid-per-kind index saying no. Anything else is a fault
  // on our side, so let Stripe try again rather than give the money back.
  if (paidError && paidError.code !== '23505') throw paidError;
  if (paidError) {
    // The one-paid-per-kind index rejected it: this job payment was already
    // settled by another intent, so this charge is a duplicate. Give it back
    // in full, including the application fee, rather than keep the money.
    console.error('Duplicate job payment, refunding', intent.id, paidError.message);
    try {
      await refundInFull(stripe, intent, `dup-refund:${intent.id}`);
    } catch (err) {
      console.error('Could not refund duplicate payment', intent.id, err);
      // Non-2xx makes Stripe retry the event instead of losing the duplicate.
      throw err;
    }
    return;
  }

  // Paid in the moment the business was cancelling. The job is not happening,
  // so the money goes straight back.
  const { data: job, error: jobError } = await admin
    .from('service_requests')
    .select('case_number, customer_id, listing_id, company_name, customer_display_name, cancelled_at, deposit_paid_at')
    .eq('id', payment.request_id)
    .maybeSingle();
  if (jobError) throw jobError;
  if (job?.cancelled_at) {
    await refundInFull(stripe, intent, `refund:${payment.id}`);
    await admin
      .from('job_payments')
      .update({ status: 'refunded', refunded_at: new Date().toISOString() })
      .eq('id', payment.id);
    return;
  }

  const first = payment.status !== 'paid';
  const availableOn = await noteWhenAvailable(admin, intent, payment.id);

  // The balance being paid settles the platform's commission on that job too:
  // it was taken as an application fee out of this very charge, so there is
  // nothing left to collect.
  if (payment.kind === 'final') {
    const { error } = await admin.from('service_requests').update({ commission_paid: true }).eq('id', payment.request_id);
    if (error) throw error;
    // Said here and not by the customer's phone, which only knows that a card
    // went through, and may have been closed the moment it did.
    if (first) {
      const { data: listing } = await admin.from('business_listings').select('business_id').eq('id', job?.listing_id).maybeSingle();
      const who = job?.customer_display_name || 'The customer';
      const amount = `£${Number(payment.amount).toFixed(2)}`;
      const data = { requestId: payment.request_id, event: 'job_paid' };
      await notifyUser(admin, listing?.business_id, 'Payment accepted', `${who} paid ${amount} for Case #${job?.case_number}.${availableOn ? ` Stripe can send it to your bank from ${shortDate(availableOn)}.` : ''}`, data);
      await notifyAdmins(admin, 'RockServ activity', `${who} ↔ ${job?.company_name} · Case #${job?.case_number}: paid ${amount}`, data);
    }
  }
  // A paid deposit unblocks the work. Recorded on the job so every screen that
  // has to decide whether it can proceed can read it without a second query.
  if (payment.kind === 'deposit' && !payment.acceptance_id && !job?.deposit_paid_at) {
    const { error } = await admin
      .from('service_requests')
      .update({ deposit_paid_at: new Date().toISOString() })
      .eq('id', payment.request_id);
    if (error) throw error;
    const { data: listing } = await admin.from('business_listings').select('business_id').eq('id', job?.listing_id).maybeSingle();
    await notifyUser(
      admin,
      listing?.business_id,
      'Deposit paid',
      `${job?.customer_display_name || 'The customer'} paid the £${Number(payment.amount).toFixed(2)} deposit on Case #${job?.case_number}.`,
      { requestId: payment.request_id, event: 'deposit_paid' }
    );
  }
  // The deposit on a quote the customer agreed to. This is the moment the job
  // is booked, and the business gets their phone number and address.
  if (payment.kind === 'deposit' && payment.acceptance_id) {
    const { data: outcome, error } = await admin.rpc('book_quote_acceptance', { p_acceptance: payment.acceptance_id });
    if (error) throw error;
    const caseLabel = `Case #${job?.case_number}`;
    const deposit = `£${Number(payment.amount).toFixed(2)}`;
    const data = { requestId: payment.request_id, event: 'quote_accepted' };
    if (outcome === 'void') {
      // A newer quote arrived, or the job closed, while they were paying.
      await refundInFull(stripe, intent, `refund:${payment.id}`);
      const { error: refundedError } = await admin
        .from('job_payments')
        .update({ status: 'refunded', refunded_at: new Date().toISOString() })
        .eq('id', payment.id);
      if (refundedError) throw refundedError;
      await notifyUser(admin, job?.customer_id, 'Deposit refunded', `${job?.company_name} changed ${caseLabel} while you were paying, so your ${deposit} is on its way back. Open the chat to see where it stands.`, data);
    } else if (outcome === 'booked') {
      await emailAgreement(admin, payment.acceptance_id);
      const { data: listing } = await admin.from('business_listings').select('business_id').eq('id', job?.listing_id).maybeSingle();
      const who = job?.customer_display_name || 'The customer';
      await notifyUser(admin, listing?.business_id, 'Quote accepted, deposit paid', `${who} accepted your quote for ${caseLabel} and paid the ${deposit} deposit. Their contact details are now unlocked.`, data);
      await notifyAdmins(admin, 'RockServ activity', `${who} ↔ ${job?.company_name} · ${caseLabel}: quote accepted, deposit paid`, data);
    }
  }
}

async function markJobPaymentFailed(intent: Stripe.PaymentIntent) {
  const admin = adminClient();
  await admin
    .from('job_payments')
    .update({ status: 'failed' })
    .eq('stripe_payment_intent_id', intent.id)
    .eq('status', 'pending');
}

// Money going back, all of it or some of it. Stripe's messages can arrive twice
// or in the wrong order, so the total is always read fresh rather than taken
// from the message.
async function recordRefunds(chargeId: string) {
  const admin = adminClient();
  const charge = await stripe.charges.retrieve(chargeId, { expand: ['transfer', 'application_fee'] });
  const payment = await paymentForCharge(admin, charge);
  if (!payment) return;
  await saveRefundTotal(admin, charge, payment);

  // What each side really gave up. Usually a share each, but a refund made in
  // the Stripe dashboard can leave either of them out. Afterwards, because
  // marking it refunded fills these in with what normally happens.
  const transfer = typeof charge.transfer === 'object' ? charge.transfer : null;
  const fee = typeof charge.application_fee === 'object' ? charge.application_fee : null;
  if (!transfer) return;
  const feeBack = fee?.amount_refunded ?? 0;
  const { error } = await admin
    .from('job_payments')
    .update({ commission_refunded: feeBack / 100, business_refunded: (transfer.amount_reversed - feeBack) / 100 })
    .eq('id', payment.id);
  if (error) throw error;
}

async function saveRefundTotal(admin: any, charge: Stripe.Charge, payment: NonNullable<Awaited<ReturnType<typeof paymentForCharge>>>) {
  if (charge.amount_refunded < charge.amount) {
    // The rest is still paid. This is also how a refund that failed comes back.
    const refunded = Math.round(charge.amount_refunded) / 100;
    if (payment.status !== 'refunded' && Number(payment.refunded_amount) === refunded) return;
    const { error } = await admin
      .from('job_payments')
      .update({
        refunded_amount: refunded,
        refunded_at: refunded > 0 ? new Date().toISOString() : null,
        ...(payment.status === 'refunded' ? { status: 'paid' } : {}),
      })
      .eq('id', payment.id);
    // 23505: the customer has paid again since. The alert covers this one.
    if (error && error.code !== '23505') throw error;
    return;
  }

  if (payment.status === 'refunded') return;
  const { error } = await admin
    .from('job_payments')
    .update({ status: 'refunded', refunded_at: new Date().toISOString() })
    .eq('id', payment.id);
  if (error) throw error;
  // The commission went back with it, so the job owes it again.
  if (payment.kind === 'final') {
    await admin.from('service_requests').update({ commission_paid: false }).eq('id', payment.request_id);
  }
  // A refunded deposit is an unpaid deposit: the work is blocked again.
  if (payment.kind === 'deposit') {
    await admin.from('service_requests').update({ deposit_paid_at: null }).eq('id', payment.request_id);
  }
}

// Rare: the customer's bank would not take the money back. Stripe returns it to
// RockServ, and somebody has to pay the customer another way.
async function refundFailed(refund: Stripe.Refund) {
  const chargeId = typeof refund.charge === 'string' ? refund.charge : refund.charge?.id;
  if (!chargeId) return;
  const admin = adminClient();
  const payment = await paymentForCharge(admin, await stripe.charges.retrieve(chargeId));
  await recordRefunds(chargeId);
  await raiseAlert(
    admin,
    `refund-failed:${refund.id}`,
    'Refund failed',
    `The £${(refund.amount / 100).toFixed(2)} refund on ${payment?.label ?? `Stripe charge ${chargeId}`} did not reach the customer. Stripe has put the money back in RockServ's balance, so pay them another way.`,
    payment?.request_id ?? null
  );
}

const DISPUTE_REASONS: Record<string, string> = {
  fraudulent: 'they say they did not make the payment',
  product_not_received: 'they say the job was not done',
  product_unacceptable: 'they are not happy with the job',
  duplicate: 'they say they paid twice',
  credit_not_processed: 'they say they are owed a refund',
};

async function disputeChanged(dispute: Stripe.Dispute, closed: boolean) {
  const chargeId = typeof dispute.charge === 'string' ? dispute.charge : dispute.charge.id;
  const admin = adminClient();
  const payment = await paymentForCharge(admin, await stripe.charges.retrieve(chargeId));
  const label = payment?.label ?? `Stripe charge ${chargeId}`;
  const amount = `£${(dispute.amount / 100).toFixed(2)}`;
  // Anything but 'lost' ends with the money staying where it was.
  const outcome = dispute.status === 'lost' ? 'lost' : 'won';
  if (payment) {
    let update = admin
      .from('job_payments')
      .update(closed ? { dispute_status: outcome } : { dispute_status: 'open', disputed_at: new Date(dispute.created * 1000).toISOString() })
      .eq('id', payment.id);
    // An opening message that turns up late must not reopen a closed one.
    if (!closed) update = update.is('dispute_status', null);
    const { error } = await update;
    if (error) throw error;
  }
  if (closed) {
    await raiseAlert(
      admin,
      `dispute-closed:${dispute.id}`,
      outcome === 'lost' ? 'Card dispute lost' : 'Card dispute closed',
      outcome === 'lost'
        ? `The bank gave the customer back ${amount} on ${label}. Stripe took it from RockServ, so sort it out with the business.`
        : `The dispute over ${amount} on ${label} is over and the payment stands.`,
      payment?.request_id ?? null
    );
    return;
  }
  const due = dispute.evidence_details?.due_by;
  const reason = DISPUTE_REASONS[dispute.reason];
  await raiseAlert(
    admin,
    `dispute:${dispute.id}`,
    'Card dispute',
    `The customer's bank is disputing ${amount} on ${label}${reason ? `: ${reason}` : ''}. Answer it in the Stripe dashboard${due ? ` by ${shortDate(new Date(due * 1000).toISOString())}` : ''}, or the money is lost.`,
    payment?.request_id ?? null
  );
}

// Stripe is the authority on whether a business is cleared to be paid, so the
// flags on our side are only ever a copy of what it tells us here.
async function syncConnectedAccount(account: Stripe.Account) {
  const admin = adminClient();
  await admin
    .from('businesses')
    .update({
      stripe_charges_enabled: !!account.charges_enabled,
      stripe_payouts_enabled: !!account.payouts_enabled,
      stripe_details_submitted: !!account.details_submitted,
    })
    .eq('stripe_account_id', account.id);
}

Deno.serve(async (req) => {
  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return new Response('Missing stripe-signature header.', { status: 400 });
  }

  const body = await req.text();

  if (webhookSecrets.length === 0) {
    console.error('No webhook signing secret configured — refusing everything.');
    return new Response('Not configured.', { status: 500 });
  }

  const event = await verifyEvent(body, signature);
  if (!event) {
    console.error('Webhook signature verification failed against all configured secrets.');
    return new Response('Invalid signature.', { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === 'paid') {
        await markPaymentPaid(session);
      }
      break;
    }
    case 'checkout.session.expired':
      await markPaymentStatus(event.data.object as Stripe.Checkout.Session, 'expired');
      break;
    case 'checkout.session.async_payment_failed':
      await markPaymentStatus(event.data.object as Stripe.Checkout.Session, 'failed');
      break;

    // In-app job payments. These carry rockserv_request_id in their metadata,
    // but the payment intent id is what we match on — it was written to the
    // row before the customer ever saw the card sheet.
    case 'payment_intent.succeeded':
      await markJobPaymentPaid(event.data.object as Stripe.PaymentIntent);
      break;
    case 'payment_intent.payment_failed':
      await markJobPaymentFailed(event.data.object as Stripe.PaymentIntent);
      break;
    case 'charge.refunded':
      await recordRefunds((event.data.object as Stripe.Charge).id);
      break;
    // Which of these Stripe sends for a failed refund depends on how old the
    // webhook is, so all three are listened for.
    case 'charge.refund.updated':
    case 'refund.updated':
    case 'refund.failed': {
      const refund = event.data.object as Stripe.Refund;
      if (refund.status === 'failed') await refundFailed(refund);
      break;
    }
    case 'charge.dispute.created':
      await disputeChanged(event.data.object as Stripe.Dispute, false);
      break;
    case 'charge.dispute.closed':
      await disputeChanged(event.data.object as Stripe.Dispute, true);
      break;

    // Onboarding progress, and any later suspension. A business can be cleared
    // to take money one week and asked for more documents the next.
    case 'account.updated':
      await syncConnectedAccount(event.data.object as Stripe.Account);
      break;
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
