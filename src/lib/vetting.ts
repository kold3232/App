import { AdminBusiness, Category } from '../types';

/**
 * Trades whose businesses must upload a trade certificate before approval,
 * unless the admin changes it on the category. Electrical, plumbing/gas and
 * air con (F-gas) work is where a bad job is dangerous.
 */
export const DEFAULT_CERTIFICATE_CATEGORIES = ['electricians', 'plumbers', 'aircon'];

export type VettingCheck = { key: 'identity' | 'insurance' | 'certificate'; label: string; ok: boolean; detail: string };

const today = () => new Date().toISOString().slice(0, 10);
const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * What "vetted" means for the business itself: ID checked and insurance
 * checked and in date. Trade certificates are per listing (below). The admin can
 * waive all of it for a trusted business (e.g. a sole trader without
 * insurance or registration), which is recorded on the business.
 */
export function vettingChecks(business: AdminBusiness, _categories?: Category[]): {
  checks: VettingCheck[];
  ready: boolean;
  waived: boolean;
} {
  const docs = business.documents ?? [];
  const approved = (kind: string) => docs.filter((d) => d.kind === kind && d.status === 'approved');
  const pending = (kind: string) => docs.some((d) => d.kind === kind && d.status === 'pending');

  const checks: VettingCheck[] = [];

  const id = approved('identity');
  checks.push({
    key: 'identity',
    label: 'Photo ID',
    ok: id.length > 0,
    detail: id.length > 0 ? 'Checked' : pending('identity') ? 'Uploaded, not checked yet' : 'Not uploaded',
  });

  const insurance = approved('insurance').sort((a, b) => (b.expiresOn ?? '9999').localeCompare(a.expiresOn ?? '9999'))[0];
  const insuranceExpired = !!insurance?.expiresOn && insurance.expiresOn < today();
  checks.push({
    key: 'insurance',
    label: 'Insurance',
    ok: !!insurance && !insuranceExpired,
    detail: insurance
      ? insuranceExpired
        ? `Expired ${shortDate(insurance.expiresOn!)}`
        : insurance.expiresOn
        ? `In date until ${shortDate(insurance.expiresOn)}`
        : 'Checked (no expiry date set)'
      : pending('insurance')
      ? 'Uploaded, not checked yet'
      : 'Not uploaded',
  });

  const waived = !!business.vettingWaived;
  return { checks, ready: waived || checks.every((c) => c.ok), waived };
}

/**
 * The trade certificate is checked per listing: a missing electrician's
 * certificate holds back the Electrical listing, not the business's
 * building or cleaning listings. A waived business is never held back.
 */
export function listingCertificateCheck(
  business: AdminBusiness | undefined,
  listingCategoryIds: string[],
  categories: Category[]
): { needed: boolean; ok: boolean; label: string; detail: string } {
  const trades = listingCategoryIds
    .map((cid) => categories.find((c) => c.id === cid))
    .filter((c): c is Category => !!c && !!c.needsCertificate);
  if (trades.length === 0) return { needed: false, ok: true, label: '', detail: '' };
  const docs = business?.documents ?? [];
  const cert = docs.find((d) => d.kind === 'trade_certificate' && d.status === 'approved');
  const expired = !!cert?.expiresOn && cert.expiresOn < today();
  const ok = !!business?.vettingWaived || (!!cert && !expired);
  return {
    needed: true,
    ok,
    label: `Trade certificate (${trades.map((c) => c.name).join(', ')})`,
    detail: business?.vettingWaived
      ? 'Waived'
      : cert
      ? expired
        ? `Expired ${shortDate(cert.expiresOn!)}`
        : 'Checked'
      : docs.some((d) => d.kind === 'trade_certificate' && d.status === 'pending')
      ? 'Uploaded, not checked yet'
      : 'Not uploaded',
  };
}
