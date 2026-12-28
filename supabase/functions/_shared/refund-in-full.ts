// The one place RockServ asks Stripe to give a payment back, whole or in part.
//
// The customer gets the money, the business's share is taken back from it, and
// so is RockServ's commission if there was any. Stripe turns down the whole
// refund if it is asked to return a commission that was never taken, so whether
// there was one is read from the payment itself and never assumed.
import type Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';

type Intent = Pick<Stripe.PaymentIntent, 'id' | 'application_fee_amount'>;

/** `key` has to be the same every time for the same payment, so it is only ever refunded once. */
export async function refundInFull(stripe: Stripe, payment: string | Intent, key: string): Promise<void> {
  await refund(stripe, payment, key);
}

/** Gives back part of a payment. The business and the commission each give up the same share of it. */
export async function refundPart(stripe: Stripe, payment: string | Intent, pence: number, key: string): Promise<void> {
  await refund(stripe, payment, key, pence);
}

async function refund(stripe: Stripe, payment: string | Intent, key: string, pence?: number): Promise<void> {
  const intent = typeof payment === 'string' ? await stripe.paymentIntents.retrieve(payment) : payment;
  const tookCommission = (intent.application_fee_amount ?? 0) > 0;
  try {
    await stripe.refunds.create(
      {
        payment_intent: intent.id,
        ...(pence === undefined ? {} : { amount: pence }),
        reverse_transfer: true,
        ...(tookCommission ? { refund_application_fee: true } : {}),
      },
      // Stripe remembers a key for a day along with what was asked. A refund it
      // turned down before this was fixed has to be asked for under a new one.
      { idempotencyKey: tookCommission ? key : `${key}:no-commission` }
    );
  } catch (err) {
    // Already given back, perhaps from the Stripe dashboard. That is all we wanted.
    if (pence !== undefined || (err as { code?: string }).code !== 'charge_already_refunded') throw err;
  }
}
