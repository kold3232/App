export type LegalSection = { heading: string; body: string };

// Kept in step with the website's terms.html and privacy.html.
// This date is also the version saved against each account that accepts, so
// changing it asks everybody to accept again. Change it whenever the meaning
// changes, and leave it alone for a spelling fix.
export const LEGAL_LAST_UPDATED = '28 December 2026';

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: '1. About RockServ',
    body: 'RockServ is a trading name of Kylan Gomez, a sole trader in Gibraltar. RockServ is a platform that connects customers with independent local businesses. We are not a party to the work itself: the contract for each job is between the customer and the business.',
  },
  {
    heading: '2. Using the app',
    body: "You must be 18 or over to create an account. Keep your account details accurate and your password private. Don't misuse the app: no false information, fake reviews, harassment or illegal activity.",
  },
  {
    heading: '3. Bookings and payments',
    body: "Businesses set their own prices, and you see the price or quote before you book. You pay by card in the app, through our payment provider Stripe, once the business marks the work as finished. On quotes of £250 or more, a business may ask for a deposit of up to 25% first, which comes off the total.",
  },
  {
    heading: '4. Cancellations, no-shows and problems',
    body: "You can cancel for free at any time before the booked time, and anything you have paid is refunded in full. The same goes if the business cancels, or doesn't turn up and RockServ confirms it. After the booked time, email support@rockserv.gi to cancel. You also have a legal right to cancel within 14 days of accepting a quote, which is explained on the page where you accept it. For anything else, use \"Report a problem\" on the job and we'll help.",
  },
  {
    heading: '5. Businesses',
    body: 'Every business is reviewed by RockServ before going live. Businesses showing the Verified badge have had their ID, insurance and, for trades that need one, their trade certificate checked. Businesses are responsible for the quality and safety of their work. Commission is set per business in its RockServ business agreement and is taken automatically from card payments.',
  },
  {
    heading: '6. Reviews',
    body: 'Reviews can only be left after a completed job and must be honest. We may remove reviews that break these terms.',
  },
  {
    heading: '7. Our liability',
    body: "We work hard to keep RockServ reliable but can't guarantee it will always be available or error-free. We're not responsible for the work carried out by businesses. Nothing in these terms limits liability that can't be limited by law, or your statutory rights as a consumer.",
  },
  {
    heading: '8. Changes and law',
    body: 'We may update these terms and will tell you about important changes. These terms are governed by the laws of Gibraltar.',
  },
  {
    heading: '9. Contact',
    body: 'rockserv@gmail.com',
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: '1. Who we are',
    body: 'RockServ is a trading name of Kylan Gomez, a sole trader in Gibraltar ("RockServ", "we", "us"). We run the RockServ app and website. For anything about your data, contact rockserv@gmail.com.',
  },
  {
    heading: '2. What we collect',
    body: "Account details (name, email, phone, password). For businesses: business name, legal name and address, trade, services, prices, photos, and ID, licence and insurance documents. Job requests (including photos you add), quotes, bookings, chat messages, reviews and any problem you report. Card payments are handled by Stripe; we don't see or store full card details. If you allow notifications, a device token so we can send them; otherwise we may email you about your bookings. Basic technical data to keep the app working and secure.",
  },
  {
    heading: '3. Why we use it',
    body: 'To run your account and the app, to check businesses before they go live and keep the platform safe, to process payments, payouts and commission, and to send service messages about your bookings. We only send marketing if you agree, and you can opt out at any time.',
  },
  {
    heading: '4. Who we share it with',
    body: 'Only where needed: between a customer and the business they book (when a business sends you a quote, that includes its legal name, address, phone and email), with Stripe for payments, with our hosting, email and app providers, and with authorities where the law requires it. We never sell your data.',
  },
  {
    heading: '5. How long we keep it',
    body: 'While your account is active and for as long as needed afterwards for legal, tax and dispute purposes, then we delete it.',
  },
  {
    heading: '6. Your rights',
    body: "Under the Gibraltar GDPR and the Data Protection Act 2004 you can ask to access, correct, delete or move your data, object to how we use it, or withdraw consent. Email rockserv@gmail.com. If you're unhappy with how we handle your data, you can complain to the Gibraltar Regulatory Authority.",
  },
  {
    heading: '7. Changes',
    body: "We'll update this page if anything changes and tell you in the app about important changes.",
  },
];
