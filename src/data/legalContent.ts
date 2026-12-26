export type LegalSection = { heading: string; body: string };

export const LEGAL_LAST_UPDATED = '6 August 2026';

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: '1. Acceptance of these terms',
    body: 'By creating an account or using RockServ, you agree to these Terms of Service. If you do not agree, please do not use the app.',
  },
  {
    heading: '2. What RockServ is',
    body: 'RockServ is a marketplace app that connects customers in Gibraltar with independent local tradespeople and service businesses. We are not ourselves a plumber, electrician, or other tradesperson — each listed business is a separate, independent company responsible for the work it carries out.',
  },
  {
    heading: '3. Customer accounts',
    body: 'You must provide accurate information when requesting a service or creating a booking. You are responsible for being available at the address and time you provide, and for paying for work you have agreed to.',
  },
  {
    heading: '4. Business accounts',
    body: 'Businesses that list on RockServ must hold any licences, insurance, and qualifications required to legally carry out their trade in Gibraltar, and must keep the documents on their profile up to date. Listing is free. Customers pay by card in the app, and the money goes straight to the payment account of the business. RockServ takes a commission on jobs booked through the app (10% on jobs of £500 or less, 5% above £500), which is taken out of the payment automatically.',
  },
  {
    heading: '5. Bookings, quotes and payments',
    body: 'Depending on the service, you may request a quote or book instantly. Prices shown by businesses are estimates unless confirmed in writing. When you accept a quote you pay the full price by card in the app, and the quote is only accepted once that payment goes through. Extra work needs a new quote, which you can accept or refuse. If the business cancels, you are refunded in full. Instant bookings are paid by card once the business marks the work as finished.',
  },
  {
    heading: '6. Cancellations and disputes',
    body: 'Either party may cancel a booking in accordance with the notice terms shown at booking. If you have a complaint about work carried out by a business, you can raise it with RockServ support and with the business directly; we may review complaints as part of keeping businesses in good standing on the platform.',
  },
  {
    heading: '7. Limitation of liability',
    body: 'RockServ facilitates introductions between customers and independent businesses. We are not liable for the quality, safety, or legality of work carried out by a business, except to the extent required by Gibraltar law.',
  },
  {
    heading: '8. Changes to these terms',
    body: 'We may update these terms from time to time. Continued use of the app after an update means you accept the revised terms.',
  },
  {
    heading: '9. Contact us',
    body: 'Questions about these terms can be sent to support@rockserv.gi.',
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: '1. Introduction',
    body: 'This policy explains what personal information RockServ collects, how we use it, and the choices you have. RockServ acts as the data controller for the information described below.',
  },
  {
    heading: '2. Information we collect',
    body: 'We collect information you give us directly, such as your name, address, phone number, email, and details of the service you are requesting. If you sign up as a business, we also collect business details and the documents you upload (e.g. insurance certificates, trade licences).',
  },
  {
    heading: '3. How we use your information',
    body: 'We use your information to connect you with businesses, process bookings, manage business applications, keep the platform safe (for example, checking insurance is current), and communicate with you about your account.',
  },
  {
    heading: '4. Sharing your information',
    body: 'When you request a quote or make a booking, we share the details needed to carry out that job (such as your name, address, and contact details) with the relevant business. Card payments are processed by Stripe, our payment processor; we do not store card details ourselves. We do not sell your personal information to third parties.',
  },
  {
    heading: '5. Data retention',
    body: 'We keep your information for as long as your account is active, and for a reasonable period afterwards to meet legal, accounting, or dispute-resolution requirements.',
  },
  {
    heading: '6. Your rights',
    body: 'You can ask to see, correct, or delete the personal information we hold about you at any time by contacting support@rockserv.gi. You may also withdraw consent for optional communications, such as marketing.',
  },
  {
    heading: '7. Cookies and similar technology',
    body: 'The app may use device identifiers and local storage to keep you signed in and remember your preferences. We do not use these for third-party advertising.',
  },
  {
    heading: '8. Contact us',
    body: 'For any privacy questions or requests, contact support@rockserv.gi.',
  },
];
