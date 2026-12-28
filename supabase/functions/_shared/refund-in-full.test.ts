// Stands in for Stripe, including the part that caught us out: it refuses to
// return a commission that was never taken.
import { refundInFull } from './refund-in-full.ts';

function pretendStripe(fees: Record<string, number | null>) {
  const refunded: Record<string, { commission: boolean; transfer: boolean }> = {};
  const keys = new Set<string>();
  const stripe = {
    paymentIntents: { retrieve: (id: string) => Promise.resolve({ id, application_fee_amount: fees[id] }) },
    refunds: {
      create: (ask: any, options: any) => {
        if (keys.has(options.idempotencyKey)) return Promise.resolve({});
        if (ask.refund_application_fee && !fees[ask.payment_intent]) {
          return Promise.reject(new Error('Attempting to refund_application_fee, but it has no application fee'));
        }
        if (refunded[ask.payment_intent]) {
          return Promise.reject(Object.assign(new Error('already'), { code: 'charge_already_refunded' }));
        }
        keys.add(options.idempotencyKey);
        refunded[ask.payment_intent] = { commission: !!ask.refund_application_fee, transfer: ask.reverse_transfer };
        return Promise.resolve({});
      },
    },
  };
  return { stripe: stripe as any, refunded };
}
const same = (got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
};

Deno.test('a payment with no commission is refunded without asking for any', async () => {
  const { stripe, refunded } = pretendStripe({ none: null, zero: 0 });
  await refundInFull(stripe, 'none', 'a');
  await refundInFull(stripe, 'zero', 'b');
  same(refunded, { none: { commission: false, transfer: true }, zero: { commission: false, transfer: true } });
});

Deno.test('a payment with commission gives the commission back too', async () => {
  const { stripe, refunded } = pretendStripe({ pi: 1000 });
  await refundInFull(stripe, { id: 'pi', application_fee_amount: 1000 }, 'a');
  same(refunded, { pi: { commission: true, transfer: true } });
});

Deno.test('asking twice, or after it was refunded by hand, is not an error', async () => {
  const { stripe, refunded } = pretendStripe({ pi: null });
  await refundInFull(stripe, 'pi', 'a');
  await refundInFull(stripe, 'pi', 'a');
  await refundInFull(stripe, 'pi', 'another');
  same(Object.keys(refunded).length, 1);
});

Deno.test('any other refusal from Stripe is passed on, so the job is not marked refunded', async () => {
  const stripe = { refunds: { create: () => Promise.reject(new Error('down')) } } as any;
  let said = '';
  await refundInFull(stripe, { id: 'pi', application_fee_amount: null }, 'a').catch((e) => (said = e.message));
  same(said, 'down');
});
