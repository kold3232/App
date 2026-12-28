// What happens once a customer's agreement takes effect, whether that was the
// moment they accepted or when Stripe said their deposit was paid.
import { sendEmail } from './email.ts';

/** Emails the customer their copy, once. Does nothing until email is set up; the app always has it. */
export async function emailAgreement(admin: any, acceptanceId: string): Promise<void> {
  try {
    const { data: deal } = await admin
      .from('quote_acceptances')
      .select('id, request_id, customer_id, wording, accepted_at, emailed_at')
      .eq('id', acceptanceId)
      .maybeSingle();
    if (!deal?.customer_id || deal.emailed_at) return;
    const { data: job } = await admin.from('service_requests').select('case_number, company_name').eq('id', deal.request_id).maybeSingle();
    const { data: person } = await admin.auth.admin.getUserById(deal.customer_id);
    if (!job || !person?.user?.email) return;
    const when = new Date(deal.accepted_at).toLocaleString('en-GB', { timeZone: 'Europe/Gibraltar', dateStyle: 'long', timeStyle: 'short' });
    const sent = await sendEmail(
      person.user.email,
      `Your agreement with ${job.company_name}`,
      `Here is your copy of what you agreed to in RockServ. Please keep it.\n\nCase #${job.case_number}, accepted ${when}.\n\n${deal.wording}`,
      'You are getting this because you accepted a quote in RockServ.'
    );
    if (sent) await admin.from('quote_acceptances').update({ emailed_at: new Date().toISOString() }).eq('id', deal.id);
  } catch (err) {
    // The agreement is saved and shown in the app either way.
    console.error('emailAgreement failed', err);
  }
}
