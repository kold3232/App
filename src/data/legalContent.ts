export type LegalSection = { heading: string; body: string };

// The same words as marketing/terms.html, marketing/privacy.html and the two in docs/.
// This date is also the version saved against each account that accepts, so
// changing it asks everybody to accept again. Change it whenever the meaning
// changes, and leave it alone for a spelling fix.
export const LEGAL_LAST_UPDATED = '1 January 2027';

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "1. Who we are",
    body: "RockServ is run by Kylan Gomez, trading as RockServ Solutions (“RockServ”, “we”, “us”), of 25 White Wave House, Mid Harbour Estate, Gibraltar GX11 1AA. You can reach us at support@rockserv.gi.\n\nThese terms cover the RockServ app and website. By creating an account or booking a job, you agree to them. You must be 18 or over.",
  },
  {
    heading: "2. What RockServ does",
    body: "We help people in Gibraltar find, book and pay independent local businesses. We don’t do the work ourselves.\n\nWhen you accept a quote, your contract for the job is with the business, not with RockServ. The business is responsible for its price, quality, safety and timing.\n\nWe review every business before its listing goes live, and may ask to see its ID, registration and insurance. That review is not a guarantee of the work.\n\nRockServ is not an emergency service. If someone is in danger, call the emergency services first.",
  },
  {
    heading: "3. Your account",
    body: "Give us correct details and keep them up to date. Keep your password to yourself, and tell us straight away if you think someone else has used your account.",
  },
  {
    heading: "4. Quotes and booking",
    body: "Sending a request is free and doesn’t commit you to anything. Prices on a business’s page are a guide. The price that counts is the one in the quote you accept.\n\nThat price covers the whole job described in the quote, including materials and any tax. The business can’t add to it afterwards. Extra work needs a new quote, and you choose whether to accept it.\n\nWhen you press “Accept and agree to pay £X” or “Accept and pay £X deposit”, you are ordering the job from the business, not from RockServ, and agreeing to pay for it. The job is booked when you accept, or once your deposit has gone through if there is one. You can read a copy of what you agreed in the chat for that job at any time. The business then gets your name, phone number and address so it can do the job.",
  },
  {
    heading: "5. Paying",
    body: "If the quote is under £250, there is no deposit. You pay the full price by card in the app when the job is done. If the quote is £250 or more, the business may ask for a deposit. You see the amount before you accept, pay it when you accept, and pay the rest in the app when the job is done. Stripe, our payment provider, handles the payment. We never see your full card number. RockServ doesn’t charge customers a fee.\n\nA deposit is never more than 25% of the quoted price.\n\nOnce a payment has gone through, it is released to the business.\n\nIf your payment for a finished job fails, we’ll ask you in the app to try again. You still owe the business for the job.\n\nAlways pay in the app. We can’t refund cash, bank transfers or anything else paid outside RockServ.",
  },
  {
    heading: "6. Cancelling a job",
    body: "Before work starts: you can cancel for any reason, however late, and get a full refund of anything you’ve paid.\n\nAfter work starts: any refund is between you and the business, unless you are using your legal right to cancel in section 7. Section 8 explains how to sort it out.\n\nIf the business cancels or doesn’t turn up: you get a full refund of anything you’ve paid.\n\nIf the business says it did turn up and you say it didn’t, you get the refund unless the business can show it was there.\n\nTo cancel, press “Cancel booking” on the job in the app, or email support@rockserv.gi with your name, the business and the job. Once the booked time has passed, you need to email us. You can use the form at the end of these terms, but you don’t have to.\n\nRefunds go back to the card you paid with. We send them as soon as we can, and always within 14 days of you cancelling. Your bank may take a few more days to show the money.",
  },
  {
    heading: "7. Your legal right to cancel",
    body: "The law also gives you 14 days from the day you accept a quote to cancel without giving a reason.\n\nIf you want work to start within those 14 days, you need to ask for that when you book. If you then cancel after work has started, you pay only for the work done up to that point. The business works out that amount as a fair share of the full price and tells you and us. If you have already paid more than that, the difference goes back to your card within 14 days of you cancelling. If you think the amount is wrong, you can still go to the Office of Fair Trading or to court. Once the job is completely finished, this right ends.\n\nIf you use this right after work has started and the business doesn’t tell us the amount within 7 days, you get back anything you’ve paid and owe nothing more.\n\nThis legal right doesn’t cover urgent repairs you asked a business to come out for, or moving goods on a set date. Our own promise in section 6 still covers those jobs, so you still get a full refund if you cancel before work starts.",
  },
  {
    heading: "8. If something goes wrong",
    body: "Tell the business in the chat as soon as you can, and before you pay for the finished job if possible. If the business doesn’t turn up or doesn’t reply, press “Report a problem” on the job or email support@rockserv.gi.\n\nWe can pass on messages, but the job is between you and the business. We don’t decide who is right or how good the work is. If you both agree a refund and tell us, it goes back to your card. We don’t hold the business’s payment while you sort it out. The full refunds in section 6 and your legal right to cancel in section 7 still apply.\n\nNone of this limits any right the law gives you against the business, including if work is done badly.\n\nYou can still complain after you have paid, and your legal rights stay the same.\n\nIf you can’t agree with the business, you can still go to the Office of Fair Trading (consumer.protection@gibraltar.gov.gi, +350 20071700) or to court. Nothing here takes those rights away.",
  },
  {
    heading: "9. If you run a business on RockServ",
    body: "Businesses also sign our business agreement. If it says something different from these terms, the business agreement applies between you and us.\n\nYou must:\n\n• hold the licences, insurance and qualifications your work needs, and keep your documents up to date\n• give quotes that include everything the customer will pay\n• take payment for RockServ jobs only through the app\n• use a customer’s details only to do their job\n• respect customers’ legal rights, including the right to cancel\n• make sure staff you add to your account follow these terms\n\nListing is free. Our commission is set out in your business agreement.",
  },
  {
    heading: "10. Reviews, chat and photos",
    body: "Only customers with a finished job can leave a review. Reviews must be honest and about that job.\n\nDon’t post anything abusive, threatening, discriminatory, sexual, false or illegal, and don’t share other people’s private details. We don’t tolerate abuse. We can remove content and close accounts that break these rules.\n\nTo report or block someone, press the ••• button at the top of your chat with them. To report a review or a listing, email support@rockserv.gi.\n\nYou still own what you post. You let us show it in RockServ so the service can work.",
  },
  {
    heading: "11. Pausing or closing accounts",
    body: "You can delete your account in the app at any time. Finish or cancel any open jobs first.\n\nWe can pause or close an account that breaks these terms, puts someone at risk, or where the law requires it. We’ll tell you why unless we’re not allowed to. If you have already paid for a job that can’t go ahead because of this, you get a full refund.",
  },
  {
    heading: "12. What we are responsible for",
    body: "We are responsible for running RockServ with reasonable care, and for loss you suffer because we didn’t or because we broke these terms.\n\nWe are not responsible for the work a business does, for loss that neither of us could have expected, or for problems outside our control.\n\nNothing in these terms limits our responsibility for death or injury caused by our negligence, for fraud, or for anything else the law doesn’t let us limit. Nothing here takes away your legal rights against the business.",
  },
  {
    heading: "13. Changes to these terms",
    body: "We may change these terms when the service, the law or our safety rules change. If a change matters to you, we’ll tell you in the app or by email at least 14 days before it starts. If you don’t agree, you can close your account.\n\nJobs you have already booked keep the terms you accepted when you booked them.\n\nWe may move RockServ to a company that Kylan Gomez controls. If we do, we’ll tell you, and your rights will stay the same.",
  },
  {
    heading: "14. The law that applies",
    body: "Gibraltar law applies to these terms, and the Gibraltar courts deal with any dispute.\n\nQuestions or complaints: support@rockserv.gi.",
  },
  {
    heading: "Cancellation form",
    body: "Only use this if you want to. Any clear message telling us you’re cancelling is enough.\n\nTo: RockServ Solutions, support@rockserv.gi\n\nI want to cancel my contract for this job:\n\n• Business:\n• Job:\n• Date I accepted the quote:\n• My name:\n• My address:\n• Today’s date:",
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "1. Who looks after your information",
    body: "Kylan Gomez, trading as RockServ Solutions, of 25 White Wave House, Mid Harbour Estate, Gibraltar GX11 1AA, decides how your information is used in RockServ. Email support@rockserv.gi about anything in this policy.\n\nWhen a business gets your details to do a job, it is also responsible for looking after them.",
  },
  {
    heading: "2. What we collect",
    body: "From customers: your name, email, phone number and address, what you ask for, and your bookings and reviews.\n\nFrom businesses: your business name, contact details, services, prices and photos, and the documents we need to check, such as ID, business registration, insurance and trade certificates.\n\nFrom staff a business adds: name, email and phone number, usually given to us by the business.\n\nFrom the sign-up forms on our website: your email and the trade you need, or your name, trade and phone number if you run a business. If you apply for £10 back: your email, phone number, social media name and a screenshot of your story, so we can check it and stop anyone claiming twice.\n\nFrom everyone:\n\n• chat messages and photos\n• payments and refunds, but not your full card number\n• your login details, and the terms and choices you accepted\n• a code that lets us send notifications to your phone, if you allow them\n• emails you send to support, and any reports you make",
  },
  {
    heading: "3. Why we use it",
    body: "To provide the service you asked for: your account, requests, bookings, payments, refunds and support.\n\nTo follow the law: keeping tax and payment records, and respecting consumer rights.\n\nBecause we have a fair reason to: checking businesses, preventing fraud and fake reviews, sorting out disputes, keeping people safe and fixing problems.\n\nBecause you said yes: notifications on your phone, telling you when RockServ opens if you joined our list, and any news or offers. You can turn these off at any time.\n\nIf you don’t give us the details a job needs, we can’t book it.",
  },
  {
    heading: "4. Who can see your information",
    body: "Before you accept a quote and pay any deposit, the business sees your first name, the first letter of your surname, your general area, the job you described, and your chat and photos.\n\nAfter that, the business, and any staff it gives the job to, also see your full name, phone number and address.\n\nJust before you accept a quote, you see the business’s legal name, address, phone number and email, so you know who you are hiring. We don’t show these on its public listing.\n\nAnyone can see business listings and reviews. Reviews show the rating, comment and date, not your name.\n\nThe RockServ team can see jobs, chats, customer details and business documents when they need to run the service, help you or look into a problem.\n\nWe check chat messages and job descriptions automatically, and block phone numbers, emails and attempts to pay outside the app. This keeps payments protected.\n\nWe don’t sell your information or use it for other companies’ advertising.",
  },
  {
    heading: "5. Companies that help us",
    body: "These companies handle information for us:\n\n• Stripe: card payments, refunds, and identity checks on businesses. Stripe also uses some information under its own privacy policy\n• Supabase: our database, logins and stored files\n• Expo and Apple: phone notifications and app updates\n• Netlify and GitHub: our website\n• Google: our documents\n• Zoho: our support email\n• Jotform: the sign-up forms on our website\n• Resend: booking and account emails\n\nIf a business opens your address in Google Maps, Google receives that address.\n\nWe also share information when the law requires it, or with a company that takes over running RockServ.",
  },
  {
    heading: "6. Information outside Gibraltar",
    body: "Some of these companies store or use information in the UK, the EU, the United States or other countries. Where Gibraltar law asks for extra protection, we rely on an approved scheme, such as the EU-US Data Privacy Framework, or on approved contract terms. Email us if you’d like to know more.",
  },
  {
    heading: "7. How long we keep it",
    body: "We keep your account information while your account is open.\n\nWhen a customer deletes their account, their login, profile, name, phone number and address are erased straight away, and their reviews are removed. When a business does, its login, contact details, listing and staff are removed, and its listing photos and documents are deleted within 30 days.\n\nRecords of past jobs, payments, agreed quotes and chats, with their photos, stay, because the other person may need them and tax law requires us to keep records. A customer’s name is taken off the job. A business’s name, and the details it was hired under, stay. We keep them only as long as tax law or a possible legal claim requires.\n\nIf we are dealing with a dispute, we keep what we need until it is settled.\n\nIf you join our launch list, we delete your details within 3 months of opening unless you’ve opened an account. If you apply for £10 back, we delete what you sent 30 days after the offer ends. To be removed sooner, email support@rockserv.gi.",
  },
  {
    heading: "8. Your rights",
    body: "You can ask us to:\n\n• show you the information we hold about you, or give you a copy\n• correct it\n• delete it\n• limit how we use it, or stop using it\n\nYou can also take back any permission you gave us. Email support@rockserv.gi and we’ll reply within one month. It’s free. You can delete your account yourself in the app, in your profile or settings.\n\nIf you’re not happy with how we handle your information, you can complain to the Gibraltar Regulatory Authority: info@gra.gi, +350 20074636, 2nd Floor, Eurotowers 4, 1 Europort Road, Gibraltar.",
  },
  {
    heading: "9. Cookies and storage",
    body: "The app and website store small files on your device to keep you signed in and remember your settings. We don’t use advertising or tracking cookies.",
  },
  {
    heading: "10. Keeping it safe",
    body: "Payments go through Stripe, and we limit who can open your information. No service is perfectly secure. If something goes wrong and puts you at high risk, we’ll tell you and the Gibraltar Regulatory Authority.\n\nRockServ is for people aged 18 and over.",
  },
  {
    heading: "11. Changes to this policy",
    body: "If we change this policy in a way that matters to you, we’ll tell you in the app or by email before the change starts.",
  },
];
