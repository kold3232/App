// Giving money back when a job is not going to happen, the same way everywhere.
//
// Safe to run twice: each payment is refunded under one fixed key, shared with
// refund-job-payment and cancel-job, so Stripe can never pay it out twice.
// Anything that goes wrong is thrown, so whoever called this stops before
// marking the job as cancelled with the customer's money still held.
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';
import { refundInFull, refundPart } from './refund-in-full.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
});

export type Payment = { id: string; kind: string; amount: number; status: string; stripe_payment_intent_id: string | null; acceptance_id: string | null; refunded_amount: number };

export async function paymentsOn(admin: any, requestId: string): Promise<Payment[]> {
  const { data, error } = await admin
    .from('job_payments')
    .select('id, kind, amount, status, stripe_payment_intent_id, acceptance_id, refunded_amount')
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
    await refundInFull(stripe, payment.stripe_payment_intent_id, `refund:${payment.id}`);
    const { error } = await admin
      .from('job_payments')
      .update({ status: 'refunded', refunded_at: new Date().toISOString() })
      .eq('id', payment.id);
    if (error) throw error;
    // Some of it may have gone back already.
    total += Number(payment.amount) - Number(payment.refunded_amount);
  }
  return Math.round(total * 100) / 100;
}

/** What the customer has paid and not had back. */
export const stillPaid = (payments: Payment[]): number =>
  payments.filter((p) => p.status === 'paid').reduce((pence, p) => pence + Math.round((Number(p.amount) - Number(p.refunded_amount)) * 100), 0) / 100;

/**
 * Gives back this much of what has been paid, the last payment first. Safe to
 * run again if it stops halfway: each refund is keyed on the total it leaves
 * refunded, and that total is saved before the next one starts.
 */
export async function giveBackSome(admin: any, payments: Payment[], amount: number): Promise<void> {
  let left = Math.round(amount * 100);
  const paid = payments.filter((p) => p.status === 'paid' && p.stripe_payment_intent_id);
  for (const payment of [...paid].sort((a) => (a.kind === 'final' ? -1 : 1))) {
    const already = Math.round(Number(payment.refunded_amount) * 100);
    const part = Math.min(left, Math.round(Number(payment.amount) * 100) - already);
    if (part <= 0) continue;
    await refundPart(stripe, payment.stripe_payment_intent_id!, part, `part-refund:${payment.id}:${already + part}`);
    const total = (already + part) / 100;
    const { error } = await admin
      .from('job_payments')
      .update({ refunded_amount: total, refunded_at: new Date().toISOString(), ...(total >= Number(payment.amount) ? { status: 'refunded' } : {}) })
      .eq('id', payment.id);
    if (error) throw error;
    left -= part;
  }
  if (left > 0) throw new Error('tried to give back more than was paid');
}
