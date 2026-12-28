/**
 * The smallest card payment Stripe will process in sterling.
 *
 * Nothing in the app can be paid for below this, so anything that ends up
 * being charged — a quote, a deposit, a final bill — is checked against it at
 * the point someone types the number, rather than at the point the customer
 * taps Pay and gets a failure they cannot do anything about.
 *
 * The real enforcement is in create-job-payment, which is where the charge is
 * actually made. This is here so the business finds out first.
 */
export const MIN_CARD_PAYMENT = 0.3;

export const formatMoney = (n: number) => `£${n.toFixed(2)}`;

/**
 * The most a business can ask for up front: a quarter of the quote, and nothing
 * at all on a quote under £250. Worked in pence so a penny is never rounded in.
 * The database holds to the same rule (check_deposit_amount).
 */
export const MIN_QUOTE_FOR_DEPOSIT = 250;
export const maxDeposit = (quote: number) =>
  quote < MIN_QUOTE_FOR_DEPOSIT ? 0 : Math.floor(Math.round(quote * 100) / 4) / 100;

/** The same sentence wherever a figure is too small to charge. */
export const tooSmallToCharge = (noun: string) =>
  `Card payments have to be at least ${formatMoney(MIN_CARD_PAYMENT)}, so ${noun} cannot be less than that.`;

/**
 * When a business can expect the money. Stripe says when it can send it, not
 * when a particular bank will show it, so that is all this promises.
 */
export function bankDate(availableOn?: string): string | undefined {
  if (!availableOn) return undefined;
  const at = new Date(availableOn);
  if (at.getTime() <= Date.now()) return 'Stripe has it ready to send to your bank.';
  const day = at.toLocaleDateString('en-GB', { timeZone: 'Europe/Gibraltar', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return `Stripe can send it to your bank from ${day}.`;
}
