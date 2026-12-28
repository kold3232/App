// Giving money back when a job is not going to happen, the same way everywhere.
//
// Safe to run twice: each payment is refunded under one fixed key, shared with
// refund-job-payment and cancel-job, so Stripe can never pay it out twice.
// Anything that goes wrong is thrown, so whoever called this stops before
// marking the job as cancelled with the customer's money still held.
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
});

export type Payment = { id: string; kind: string; amount: number; status: string; stripe_payment_intent_id: string | null };

export async function paymentsOn(admin: any, requestId: string): Promise<Payment[]> {
  const { data, error } = await admin
    .from('job_payments')
    .select('id, kind, amount, status, stripe_payment_intent_id')
    .eq('request_id', requestId);
  if (error) throw error;
  return data ?? [];
}

/**
 * Closes any card screen the customer still has open, so nobody pays for a job
 * that is going away. Returns false if a payment is going through right now.
 */
export async function closeOpenPayments(payments: Payment[]): Promise<boolean> {
  for (const payment of payments) {
    if (!payment.stripe_payment_intent_id || !['pending', 'failed'].includes(payment.status)) continue;
    const intent = await stripe.paymentIntents.retrieve(payment.stripe_payment_intent_id);
    if (intent.status === 'succeeded' || intent.status === 'processing') return false;
    if (intent.status !== 'canceled') await stripe.paymentIntents.cancel(intent.id);
  }
  return true;
}

/** Refunds these in full, commission included. Returns how much went back. */
export async function giveBack(admin: any, payments: Payment[]): Promise<number> {
  let total = 0;
  for (const payment of payments) {
    if (payment.status !== 'paid' || !payment.stripe_payment_intent_id) continue;
    try {
      await stripe.refunds.create(
        { payment_intent: payment.stripe_payment_intent_id, reverse_transfer: true, refund_application_fee: true },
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
    total += Number(payment.amount);
  }
  return Math.round(total * 100) / 100;
}
