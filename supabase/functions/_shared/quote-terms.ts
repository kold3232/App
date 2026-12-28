// The words a customer agrees to when they accept a quote. They are put
// together here and nowhere else, so what is on the screen, what is saved and
// what is emailed are the same text. Agreed word for word: do not tidy it up.
export type QuoteFacts = {
  business: { legalName: string; address: string; phone: string; email: string };
  category: string;
  jobDetails: string;
  amount: number;
  deposit: number | null;
  /** A time the business has confirmed. */
  scheduledFor: string | null;
  /** A day the customer asked for, which nobody has confirmed. */
  preferredFor: string | null;
  /** Set when this is more work on a job already agreed. */
  extra?: { description: string; alreadyAgreed: number; depositPaid: number } | null;
};
export type QuoteTerms = {
  sections: { heading: string; lines: string[]; bullets: boolean }[];
  boxes: string[];
  button: string;
};

const DAY = 24 * 60 * 60 * 1000;
export const money = (n: number) =>
  `£${n.toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const longDate = (iso: string) =>
  // Some systems put a comma after the day, which would count as different words.
  new Date(iso)
    .toLocaleDateString('en-GB', { timeZone: 'Europe/Gibraltar', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .replace(',', '');
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function quoteTerms(q: QuoteFacts, now = Date.now()): QuoteTerms {
  const details = oneLine(q.jobDetails);
  const job = [q.category, details.length > 140 ? `${details.slice(0, 140).trimEnd()}…` : details].filter(Boolean).join(': ');
  const date = q.scheduledFor
    ? longDate(q.scheduledFor)
    : q.preferredFor
      ? `${longDate(q.preferredFor)} (to be confirmed)`
      : 'a date to be agreed';
  const total = q.amount + (q.extra?.alreadyAgreed ?? 0);
  const left = Math.round((total - (q.extra ? q.extra.depositPaid : (q.deposit ?? 0))) * 100) / 100;
  const price = q.extra
    ? [
        `Extra work on ${job}`,
        `${oneLine(q.extra.description)}: ${money(q.amount)}, on top of the ${money(q.extra.alreadyAgreed)} you already agreed. The job is now ${money(Math.round(total * 100) / 100)} in total.`,
      ]
    : [`${job} on ${date}: ${money(q.amount)} in total.`];
  const moving = /removal/i.test(q.category) && !!q.scheduledFor;
  // Only a time the business has confirmed counts as having a date.
  const mayStartSoon = !q.scheduledFor || Date.parse(q.scheduledFor) - now < 14 * DAY;

  return {
    sections: [
      {
        heading: "Who you're hiring",
        bullets: false,
        lines: [
          [q.business.legalName, q.business.address, q.business.phone, q.business.email].map(oneLine).join(', '),
          'Your contract is with this business, not RockServ.',
        ],
      },
      {
        heading: 'Price',
        bullets: false,
        lines: [
          ...price,
          ...(q.deposit ? [`Deposit to pay now: ${money(q.deposit)}`] : []),
          `You pay ${money(left)} in the app when the job is done. The price can't go up unless you approve it.`,
        ],
      },
      {
        heading: 'If you cancel',
        bullets: true,
        lines: [
          'Before work starts: you owe nothing, and any deposit is refunded in full.',
          "If the business cancels or doesn't turn up: same.",
          "You also have a legal right to cancel within 14 days of accepting. If work has started, you pay only a fair share for what's been done. This right ends once the job is finished. It doesn't cover urgent repairs you called the business out for, or moving goods on a set date.",
          'To cancel, email support@rockserv.gi with your name, the business and the job.',
          'Refunds go back to your card within 14 days.',
        ],
      },
    ],
    boxes: [
      "I've read the price and cancellation rules.",
      ...(mayStartSoon && !moving
        ? ["I want work to be able to start within 14 days. If I then cancel, I'll pay for work already done, and I can't cancel once the job is finished."]
        : []),
    ],
    button: q.extra ? `Accept and agree to pay ${money(q.amount)} more` : q.deposit ? `Accept and pay ${money(q.deposit)} deposit` : `Accept and agree to pay ${money(q.amount)}`,
  };
}

/** The whole screen as text, for the saved copy and the email. */
export function termsAsText(t: QuoteTerms): string {
  return [
    ...t.sections.map((s) => `${s.heading.toUpperCase()}\n${s.lines.map((l) => (s.bullets ? `- ${l}` : l)).join('\n')}`),
    `TICKED\n${t.boxes.map((b) => `[x] ${b}`).join('\n')}`,
    `BUTTON PRESSED\n${t.button}`,
  ].join('\n\n');
}

/** Changes if a single letter does, so nobody can accept words they did not see. */
export async function termsVersion(t: QuoteTerms): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(termsAsText(t)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
