import { quoteTerms, termsAsText, termsVersion, type QuoteFacts } from './quote-terms.ts';

const now = Date.parse('2026-12-28T12:00:00Z');
const facts: QuoteFacts = {
  business: { legalName: 'Test Plumbing Ltd', address: '1 Main Street,\nGibraltar', phone: '20000001', email: 'plumber@test' },
  category: 'Plumbers', jobDetails: 'New boiler', amount: 1500, deposit: 375, scheduledFor: '2027-01-04T09:00:00Z', preferredFor: null,
};
const same = (got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}\nwanted ${JSON.stringify(want)}`);
};

Deno.test('with a deposit, exactly as agreed', () => {
  same(termsAsText(quoteTerms(facts, now)), `WHO YOU'RE HIRING
Test Plumbing Ltd, 1 Main Street, Gibraltar, 20000001, plumber@test
Your contract is with this business, not RockServ.

PRICE
Plumbers: New boiler on Monday 4 January 2027: £1,500 in total.
Deposit to pay now: £375
You pay £1,125 in the app when the job is done. The price can't go up unless you approve it.

IF YOU CANCEL
- Before work starts: you owe nothing, and any deposit is refunded in full.
- If the business cancels or doesn't turn up: same.
- You also have a legal right to cancel within 14 days of accepting. If work has started, you pay only a fair share for what's been done. This right ends once the job is finished. It doesn't cover urgent repairs you called the business out for, or moving goods on a set date.
- To cancel, email support@rockserv.gi with your name, the business and the job.
- Refunds go back to your card within 14 days.

TICKED
[x] I've read the price and cancellation rules.
[x] I want work to be able to start within 14 days. If I then cancel, I'll pay for work already done, and I can't cancel once the job is finished.

BUTTON PRESSED
Accept and pay £375 deposit`);
});

Deno.test('without a deposit there is no deposit line, and pence show when there are any', () => {
  const t = quoteTerms({ ...facts, amount: 249.99, deposit: null }, now);
  same(t.sections[1].lines, ['Plumbers: New boiler on Monday 4 January 2027: £249.99 in total.', "You pay £249.99 in the app when the job is done. The price can't go up unless you approve it."]);
  same(t.button, 'Accept and agree to pay £249.99');
  same(quoteTerms({ ...facts, amount: 250, deposit: 62.5 }, now).button, 'Accept and pay £62.50 deposit');
});

Deno.test('the second box: within 14 days or no date, but not for a move with a set date', () => {
  const boxes = (change: Partial<QuoteFacts>) => quoteTerms({ ...facts, ...change }, now).boxes.length;
  same(boxes({ scheduledFor: '2027-01-11T11:59:00Z' }), 2);
  same(boxes({ scheduledFor: '2027-01-11T12:00:00Z' }), 1);
  same(boxes({ scheduledFor: null }), 2);
  same(boxes({ scheduledFor: null, preferredFor: '2027-03-01T09:00:00Z' }), 2);
  same(boxes({ category: 'Removals' }), 1);
  same(boxes({ category: 'Removals', scheduledFor: null }), 2);
});

Deno.test('the version changes with the smallest change', async () => {
  const one = await termsVersion(quoteTerms(facts, now));
  same(await termsVersion(quoteTerms({ ...facts }, now)), one);
  if ((await termsVersion(quoteTerms({ ...facts, amount: 1500.01 }, now))) === one) throw new Error('it did not');
});

Deno.test('extra work says what it is, what it adds and the new total', () => {
  const t = quoteTerms({ ...facts, amount: 300, deposit: null, extra: { description: 'Second radiator', alreadyAgreed: 1500, depositPaid: 375 } }, now);
  same(t.sections[1].lines, [
    'Extra work on Plumbers: New boiler',
    'Second radiator: £300, on top of the £1,500 you already agreed. The job is now £1,800 in total.',
    "You pay £1,425 in the app when the job is done. The price can't go up unless you approve it.",
  ]);
  same(t.button, 'Accept and agree to pay £300 more');
});
