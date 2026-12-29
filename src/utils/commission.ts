import { CommissionPlan } from '../types';

export const percent = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** "10% of the first £1,000 of a job, then 5% of the rest" */
export function ratesInWords(plan: Pick<CommissionPlan, 'rateLow' | 'rateHigh' | 'threshold'>): string {
  if (plan.rateLow === plan.rateHigh) return `${percent(plan.rateLow)} of each job`;
  return `${percent(plan.rateLow)} of the first £${plan.threshold.toLocaleString('en-GB')} of a job, then ${percent(plan.rateHigh)} of the rest`;
}

/** 15 Feb 2027, as it is in Gibraltar. */
export const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Europe/Gibraltar', day: 'numeric', month: 'short', year: 'numeric' });

/** A day typed as 2027-02-28, and one that exists. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const at = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === text;
}
