import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { OpeningHours } from '../utils/openingHours';

export type CategoryStatus = 'live' | 'coming-soon';

export type CategoryGroupId = 'home' | 'vehicle' | 'other' | 'events';

export type CategoryGroup = {
  id: CategoryGroupId;
  name: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  description: string;
};

export type Category = {
  id: string;
  name: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  description: string;
  status: CategoryStatus;
  groupId: CategoryGroupId;
  // Businesses in this trade must upload a trade certificate before approval.
  needsCertificate?: boolean;
};

export type ProposedCategory = {
  id: string;
  slug: string;
  name: string;
  proposedBy: string | null;
  proposedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
};

export type ServiceLine = {
  name: string;
  priceFrom: number | null;
  // What the customer gets, in the business's words. Missing on services saved
  // before descriptions existed.
  description?: string;
};

export type Company = {
  id: string;
  businessId: string;
  name: string;
  categoryIds: string[];
  tagline: string;
  description: string;
  rating: number;
  reviewCount: number;
  phone: string;
  yearsActive: number;
  services: ServiceLine[];
  color: string;
  availableNow?: boolean;
  // Absent until the business has set them.
  openingHours?: OpeningHours;
  coverPhotoUrl?: string;
  // Opt-in. Off means customers ask for a time and the business confirms it;
  // on means customers can take an open slot themselves.
  liveBookingEnabled?: boolean;
  // Only meaningful when liveBookingEnabled. Days are ISO numbers, 1 = Monday.
  // Start/end are minutes from midnight local time: 600 = 10:00.
  bookingDays?: number[];
  bookingStartMinute?: number;
  bookingEndMinute?: number;
  bookingSlotMinutes?: number;
  // How long this listing usually takes to answer a request, in minutes, and
  // how many jobs that median is drawn from. Both absent until there are
  // enough replies to be worth showing — a median of one job is not a habit.
  medianReplyMinutes?: number;
  replySampleCount?: number;
  // Admin-curated position; higher sorts first, ties fall back to rating.
  displayPriority: number;
  // One of the first 20 businesses to sign. Shown as a badge.
  founder?: boolean;
};

export type GalleryImage = {
  id: string;
  url: string;
};

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'completed';
export type BookingType = 'quote' | 'instant';

// The customer's real contact details. Held in their own table so the
// database — not the app — decides who may read them; a business only gets
// this back once the customer has accepted a quote in-app.
export type RequestContact = {
  name: string;
  phone: string;
  address: string;
  // Set when a company is booking rather than a private customer. Lives with
  // the contact details because a trading name is a searchable, ringable
  // identity — showing it before acceptance would undo the masking.
  companyName?: string;
};

export type ServiceRequest = {
  id: string;
  caseNumber: number;
  companyId: string;
  customerId: string;
  companyName: string;
  categoryName: string;
  type: BookingType;
  // Safe to show to anyone: "John S.", not the full name.
  customerName: string;
  // General neighbourhood — what the business sees before acceptance.
  area: string;
  // Safe to show up front: that this is a company changes how a business
  // prices and invoices, without naming who.
  isBusinessCustomer: boolean;
  // Present only when the viewer is allowed the real details: the customer
  // themselves, an admin, or a business whose quote has been accepted.
  contact?: RequestContact;
  jobDetails: string;
  preferredDate: string;
  // The same request as a real timestamp, so the business can confirm it in
  // one tap. preferredDate is only a display label and carries no year.
  preferredFor?: string;
  scheduledSlot: string;
  status: RequestStatus;
  // Set when a job that was on is called off. The status is 'declined' as
  // well, so anything that skips those skips these.
  // The customer wants to cancel a job that has started, and support is working
  // out what the business should be paid.
  shareAskedAt?: string;
  shareSettledAt?: string;
  cancelledAt?: string;
  // Customers can cancel on the web app, and RockServ can when a business did
  // not turn up. Absent on older ones, which only a business could cancel.
  cancelledBy?: 'customer' | 'business' | 'admin';
  createdAt: string;
  jobValue?: number;
  commission?: number;
  commissionPaid?: boolean;
  customerConfirmed?: boolean;
  // The price agreed so far, extra work included.
  quotedAmount?: number;
  // A quote the customer has not answered yet.
  openQuoteAmount?: number;
  quoteAccepted?: boolean;
  quoteAcceptedAt?: string;
  // When the business has actually put this job in the diary. Distinct from
  // preferredDate (what the customer asked for) and scheduledSlot (the label
  // an instant booking was made against).
  scheduledFor?: string;
  // The first time the business said anything at all — accepted, declined,
  // quoted, or just sent a message. Set by the database, never by the app.
  // Absent on a pending request means nobody has answered yet.
  firstBusinessReplyAt?: string;
  // Set by the manager when the job is handed to a member of staff.
  assignedEmployeeId?: string;
  assignmentNotes: string;
  assignmentMapUrl: string;
  assignedAt?: string;
  // The employee's own "I've finished" flag. Internal to the business — it is
  // the manager who marks the job complete, which is what starts customer
  // confirmation and commission.
  employeeDone: boolean;
  employeeDoneAt?: string;
  // What the business has asked for up front, if anything. Paying it is a
  // separate thing — see JobPayment.
  depositAmount?: number;
  depositRequestedAt?: string;
  // Set by the payment webhook, never by either party. While a deposit has
  // been asked for and this is empty, the job is waiting and cannot start.
  depositPaidAt?: string;
};

// A customer's payment on a job. At most one of each kind: the deposit a
// business asked for before starting, and the balance once the work is done.
// Written only by the edge functions — the app reads these, never writes them,
// because a client that could write one could mark a job paid without any
// money moving.
export type JobPayment = {
  id: string;
  requestId: string;
  kind: 'deposit' | 'final';
  amount: number;
  // RockServ's cut, taken out of this payment as a Stripe application fee.
  commission: number;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  createdAt: string;
  paidAt?: string;
  refundedAt?: string;
  // How much has gone back. All of it once the status is 'refunded'.
  refundedAmount: number;
  // When Stripe can send it on to the business's bank.
  availableOn?: string;
  disputeStatus?: 'open' | 'won' | 'lost';
};

/** The one set of figures for a job. Worked out by the database (job_money). */
export type JobMoney = {
  // What was agreed, or what the finished job came to. Nothing until a quote is accepted.
  price?: number;
  deposit?: number;
  depositPaid: number;
  // Before any refund.
  paid: number;
  refunded: number;
  leftToPay: number;
  // Not sent to customers.
  commission?: number;
  businessReceived?: number;
  businessDue?: number;
  dispute?: 'open' | 'won' | 'lost';
};

/** A finished job the customer still owes money on. */
export type UnpaidJob = { requestId: string; caseNumber: number; companyName: string; customerName: string; due: number; dueSince: string; canPay: boolean };

/** A money problem Stripe has told us about that needs somebody on the team. */
export type AdminAlert = { key: string; title: string; body: string; requestId?: string; createdAt: string };

/** Who blocked whom in a chat, seen from this side of it. */
export type ChatBlock = 'me' | 'them' | null;

// Where a business is up to with Stripe. charges_enabled is the one that
// matters: an account can exist, and have submitted everything, and still not
// be cleared to take money.
export type PaymentAccountStatus = {
  connected: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
};

// What a customer fills in to raise a request. Separate from ServiceRequest
// because the contact details go to a different table than the rest.
export type NewServiceRequest = {
  companyId: string;
  companyName: string;
  categoryName: string;
  type: BookingType;
  area: string;
  isBusinessCustomer?: boolean;
  jobDetails: string;
  preferredDate: string;
  preferredFor?: string;
  scheduledSlot: string;
  // Set straight away for an instant booking: the customer took a slot, so it
  // is already agreed and belongs on the business's calendar immediately.
  scheduledFor?: string;
  status: RequestStatus;
  contact: RequestContact;
};

// A job the business does that has nothing to do with RockServ. Their own
// diary — we store it so it syncs across their devices, and no admin can read
// it. RockServ jobs are not duplicated in here; they come off the request
// itself, so rescheduling one can't leave a stale copy behind.
export type CalendarEntry = {
  id: string;
  businessId: string;
  title: string;
  notes: string;
  startsAt: string;
  endsAt: string;
};

// What an admin is allowed to know about a business's diary: how full it is,
// never what is in it.
export type BusySummaryRow = {
  businessId: string;
  busyHours: number;
  entryCount: number;
};

export type CustomerProfile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
};

export type BusinessAccount = {
  id: string;
  name: string;
  email: string;
  phone: string;
};

export type ChatMessageSender = 'customer' | 'business';

export type ChatMessage = {
  id: string;
  requestId: string;
  sender: ChatMessageSender;
  kind: 'text' | 'quote' | 'image';
  text?: string;
  amount?: number;
  // On a quote: what has to be paid up front, if anything.
  depositAmount?: number;
  // A quote for more work on a job already agreed. `text` says what.
  extra?: boolean;
  imageUri?: string;
  createdAt: string;
};

/** What the server says a customer would be agreeing to. Shown as it comes. */
export type QuoteTerms = {
  sections: { heading: string; lines: string[]; bullets: boolean }[];
  boxes: string[];
  button: string;
  version: string;
};

/** The words a customer agreed to, kept from the moment they accepted. */
export type Agreement = { quoteId: string; wording: string; acceptedAt: string };

/** Who a customer is really hiring. Shown when they come to accept a quote. */
export type BusinessLegal = { legalName: string; address: string; phone: string; email: string };

export type CompanyProfile = {
  id?: string;
  name: string;
  categoryIds: string[];
  tagline: string;
  description: string;
  phone: string;
  services: ServiceLine[];
  availableNow?: boolean;
  liveBookingEnabled?: boolean;
  bookingDays?: number[];
  bookingStartMinute?: number;
  bookingEndMinute?: number;
  bookingSlotMinutes?: number;
  coverPhotoUrl?: string;
  // Every new listing waits for RockServ to approve it before customers can
  // see it. Absent on listings read from screens that don't need it.
  listingStatus?: ListingStatus;
  listingRejectionReason?: string;
};

// paused: hidden from customers by an admin, without touching the business's
// other listings.
export type ListingStatus = 'pending' | 'approved' | 'rejected' | 'paused';

// A listing as the admin panel sees it: any business's, in any status.
export type AdminListing = CompanyProfile & {
  id: string;
  businessId: string;
  listingStatus: ListingStatus;
  createdAt: string;
};

export type UserMode = 'customer' | 'company' | 'admin' | 'employee';

export type EmployeeStatus = 'invited' | 'active' | 'disabled';

export type Employee = {
  id: string;
  businessId: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string;
  inviteCode: string;
  status: EmployeeStatus;
  createdAt: string;
  acceptedAt?: string;
};

// Founders get some free, everyone else pays for each. Used counts people
// invited but not signed up yet.
export type TeamSeats = { free: number; paid: number; used: number };

// A business asking for seats to pay for. An admin agrees the number with them.
export type EmployeeAccessRequest = {
  id: string;
  businessId: string;
  businessName: string;
  businessEmail: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  seatsApproved?: number;
  adminNote: string;
  createdAt: string;
};

export type NotifySignup = {
  categoryId: string;
  contact: string;
  createdAt: string;
};

export type DocumentKind = 'insurance' | 'trade_certificate' | 'company_registration' | 'identity' | 'other';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export type BusinessDocument = {
  id: string;
  businessId: string;
  kind: DocumentKind;
  filePath: string;
  originalName: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  uploadedAt: string;
  // Insurance and certificates run out; the admin records the date when checking them.
  expiresOn?: string;
};

export type ApplicationStatus = 'not_started' | 'pending' | 'approved' | 'rejected';

export type AdminBusinessStatus = 'active' | 'suspended';

export type ComplaintFlag = {
  id: string;
  note: string;
  createdAt: string;
};

export type Review = {
  id: string;
  requestId: string;
  companyId: string;
  rating: number;
  comment: string;
  createdAt: string;
};

export type AdminBusiness = {
  id: string;
  businessName: string;
  contactEmail: string;
  contactPhone: string;
  categoryIds: string[];
  applicationStatus: ApplicationStatus;
  businessStatus: AdminBusinessStatus;
  // Set when the owner deleted their account. Kept for its jobs and payments.
  closedAt?: string;
  submittedAt: string;
  rejectionReason: string;
  verificationStatus: VerificationStatus;
  verificationNote: string;
  jobsCompleted: number;
  commissionOwed: number;
  commissionPaid: number;
  flags: ComplaintFlag[];
  // Round 9: Kylan's per-business override of the document checks.
  vettingWaived: boolean;
  pausedReason?: 'commission' | 'strikes' | null;
  documents: { kind: DocumentKind; status: 'pending' | 'approved' | 'rejected'; expiresOn?: string }[];
  strikes: number;
};

// A customer telling RockServ the business didn't turn up, or something went wrong.
export type JobReportKind = 'no_show' | 'problem';
export type JobReport = {
  id: string;
  requestId: string;
  businessId?: string;
  kind: JobReportKind;
  reason: string;
  details: string;
  status: 'open' | 'upheld' | 'dismissed' | 'resolved';
  adminNote: string;
  createdAt: string;
  // Filled in for the admin list.
  caseNumber?: number;
  companyName?: string;
  customerName?: string;
  jobValue?: number;
};

// What the business's "Your commission" card and the admin page show.
/** What a business pays RockServ on a job, and when that changes. */
export type CommissionPlan = {
  // On the first `threshold` pounds of a job, and on the rest of it.
  rateLow: number;
  rateHigh: number;
  threshold: number;
  isStandard: boolean;
  founder: boolean;
  // When its own rates end and the standard ones start.
  planUntil?: string;
  launched: boolean;
  launchDate?: string;
  freeUntil?: string;
  // Typed in by an admin instead of a month from launch or approval.
  ownFreeUntil?: string;
  // How many founder places are taken. Admins only.
  founders?: number;
};

export type CommissionSummary = {
  dueSince: string | null;
  paused: boolean;
  owed: number;
  items: { requestId: string; caseNumber: number; jobValue: number; owed: number; listingName?: string }[];
  // Each listing's own rate and takings.
  listings: {
    id: string;
    name: string;
    rate: number | null;
    status: ListingStatus;
    jobs: number;
    jobValue: number;
    monthValue: number;
  }[];
  cardCommission: number;
  cashCommissionPaid: number;
  strikes: number;
};

