/** What customers see for a service with no price. Businesses never type it. */
export const ON_REQUEST = 'On request';

/** 45 is "45" and 12.5 is "12.50". Anything odd saved by hand stays as it is. */
export function priceText(price: number | null): string {
  if (price == null) return '';
  return typeof price === 'number' && !Number.isInteger(price) ? price.toFixed(2) : String(price);
}

export const pounds = (price: number) => `£${priceText(price)}`;

/**
 * What the price box holds after a change. Digits, with pence allowed, and
 * nothing else: anything with a letter in it leaves the box as it was. A
 * pasted pound sign or space is dropped.
 */
export function typePrice(before: string, after: string): string {
  const next = after.replace(/[£\s]/g, '');
  return /^(\d[\d,]*)?(\.\d{0,2})?$/.test(next) ? next : before;
}

/**
 * The number to save: null for a blank box, undefined if it isn't a price.
 * "1,200" is twelve hundred. "12,50", which is how Spanish keyboards write
 * pence, is 12.50.
 */
export function readPrice(typed: string): number | null | undefined {
  if (!typed) return null;
  const plain = typed.replace(/,(?=\d{3}(?!\d))/g, '').replace(/^(\d+),(\d{1,2})$/, '$1.$2');
  return /\d/.test(plain) && /^\d*(\.\d{0,2})?$/.test(plain) ? parseFloat(plain) : undefined;
}
