import AsyncStorage from '@react-native-async-storage/async-storage';
import { OFFERS_WORDING } from '../lib/offers';
import { useStripe } from '../lib/stripe';
import { createURL } from 'expo-linking';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { DEFAULT_CATEGORIES } from '../data/categories';
import { DEMO_MODE, buildDemoCompanies } from '../data/demoBusinesses';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { WEB_BASE_PATH } from '../lib/webBase';
import { signedDocumentUrl, uploadBusinessDocument, uploadBusinessMedia, uploadChatPhoto } from '../lib/mediaUpload';
import { googleMapsUrl } from '../utils/maps';
import { registerForPushNotifications, sendPushForEvent, unregisterPushToken } from '../lib/push';
import { notify as notifyAlert } from '../utils/alert';
import { colorFromId } from '../utils/color';
import {
  AdminAlert,
  AdminBusiness,
  Agreement,
  AdminListing,
  AdminBusinessStatus,
  ApplicationStatus,
  BusinessAccount,
  BusinessDocument,
  BusinessLegal,
  BusySummaryRow,
  CalendarEntry,
  Category,
  DocumentKind,
  CategoryGroupId,
  Employee,
  EmployeeAccessRequest,
  TeamSeats,
  EmployeeStatus,
  ChatBlock,
  ChatMessage,
  ChatMessageSender,
  Company,
  CompanyProfile,
  CommissionPlan,
  CommissionSummary,
  JobReport,
  JobReportKind,
  CustomerProfile,
  GalleryImage,
  JobMoney,
  JobPayment,
  NotifySignup,
  NewServiceRequest,
  PaymentAccountStatus,
  ProposedCategory,
  QuoteTerms,
  RequestContact,
  Review,
  ServiceRequest,
  UnpaidJob,
  ListingStatus,
  UserMode,
  VerificationStatus,
} from '../types';
import { toDisplayName } from '../utils/name';
import type { OpeningHours } from '../utils/openingHours';
import { NOT_SIGNED_IN, saveError } from '../utils/saveError';
import { LEGAL_LAST_UPDATED } from '../data/legalContent';
import { DEFAULT_CERTIFICATE_CATEGORIES, listingCertificateCheck } from '../lib/vetting';

const STORAGE_KEYS = {
  mode: '@sortedforyou/mode',
  notifySignups: '@sortedforyou/notifySignups',
  categories: '@sortedforyou/categories',
  legalAcceptance: '@sortedforyou/legalAcceptance',
  customerAccessGranted: '@sortedforyou/customerAccessGranted',
};

// Where Supabase sends someone after they tap the reset link in their email.
// Must also be listed under Authentication -> URL Configuration -> Redirect
// URLs in the Supabase dashboard, or Supabase ignores it.
// On the website the link has to come back to the site itself, so it is built
// from wherever the site is being served. Both forms need to be on the list.
export const RESET_PASSWORD_REDIRECT =
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? `${window.location.origin}${WEB_BASE_PATH}/reset-password`
    : 'rockserv://reset-password';

// In a browser the recovery tokens sit in the address bar, where they would be
// saved to history, synced across devices and shown to anyone looking at the
// screen. Once read, they are wiped from the URL.
/** Straight away in the app, or once this browser tab is the one on screen. */
function untilTabIsLookedAt(): Promise<void> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || document.visibilityState === 'visible') return Promise.resolve();
  return new Promise((done) => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', check);
      done();
    };
    document.addEventListener('visibilitychange', check);
  });
}

function clearAuthParamsFromAddressBar() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(null, '', `${WEB_BASE_PATH}/`);
}

// Supabase returns the recovery tokens in the URL fragment (implicit flow),
// e.g. rockserv://reset-password#access_token=...&type=recovery. Errors come
// back the same way when a link has expired.
function parseAuthParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const marker = url.indexOf('#') >= 0 ? '#' : '?';
  const raw = url.slice(url.indexOf(marker) + 1);
  if (url.indexOf(marker) < 0) return out;
  raw.split('&').forEach((pair) => {
    const [key, value] = pair.split('=');
    // Form encoding: '+' means a space (Supabase sends error text that way).
    if (key) out[decodeURIComponent(key)] = decodeURIComponent((value ?? '').replace(/\+/g, ' '));
  });
  return out;
}

function mapEmployeeRow(row: any): Employee {
  return {
    id: row.id,
    businessId: row.business_id,
    userId: row.user_id ?? null,
    name: row.name,
    email: row.email ?? '',
    phone: row.phone ?? '',
    inviteCode: row.invite_code,
    status: row.status,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at ?? undefined,
  };
}

function mapAccessRequestRow(row: any): EmployeeAccessRequest {
  return {
    id: row.id,
    businessId: row.business_id,
    businessName: row.businesses?.name ?? '',
    businessEmail: row.businesses?.email ?? '',
    note: row.note ?? '',
    status: row.status,
    seatsApproved: row.seats_approved ?? undefined,
    adminNote: row.admin_note ?? '',
    createdAt: row.created_at,
  };
}

// Six characters, no vowels and no 0/O/1/I — these get read out over the phone
// or written on a job sheet, so ambiguity costs more than entropy does.
const INVITE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXYZ23456789';
function generateInviteCode() {
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += INVITE_ALPHABET.charAt(Math.floor(Math.random() * INVITE_ALPHABET.length));
  }
  return out;
}

type CategoryOverride = {
  groupId?: CategoryGroupId;
  status?: Category['status'];
  name?: string;
  description?: string;
  icon?: string;
  needsCertificate?: boolean;
};

export type ChatThread = {
  requestId: string;
  lastMessageAt: string;
  lastMessageText: string;
  lastSender: 'customer' | 'business';
  unread: number;
  // When the other side last opened the chat, for the "Seen" tick.
  otherLastReadAt?: string;
};

export type SaveCategoryInput = {
  // null for a brand-new category; the slug is made from the name.
  id: string | null;
  name: string;
  description: string;
  icon: Category['icon'];
  groupId: CategoryGroupId;
  live: boolean;
  needsCertificate?: boolean;
  // Set when this is a business's suggestion being approved.
  proposalId?: string;
};

// The last time somebody pressed "I agree" on this phone. It can come before
// there is an account, so it waits here for the first one to sign in.
type LegalAcceptance = {
  version: string;
  acceptedAt: string;
  // Whose it is, once somebody has signed in.
  userId?: string;
  // True once the server has it.
  recorded?: boolean;
};

type AppContextValue = {
  isReady: boolean;
  // Somebody on this phone has accepted the current terms.
  hasAcceptedLegal: boolean;
  // The account signed in now has not, though somebody else on this phone has.
  accountMustAcceptLegal: boolean;
  // Off until RockServ opens it for everybody.
  instantBookingOn: boolean;
  acceptLegal: () => void;
  // The customer side is gated by a code while only businesses are being
  // tested. customerAccessGranted is true once this device has entered it, or
  // when the gate has been lifted entirely.
  customerAccessGranted: boolean;
  submitCustomerAccessCode: (code: string) => Promise<{ error?: string }>;
  mode: UserMode | null;
  setMode: (mode: UserMode | null) => void;
  isAdminAuthenticated: boolean;
  signInAdmin: (email: string, password: string) => Promise<{ error?: string }>;
  logoutAdmin: () => Promise<void>;
  reviews: Review[];
  addReview: (requestId: string, companyId: string, rating: number, comment: string) => Promise<{ error?: string }>;
  messages: ChatMessage[];
  sendMessage: (requestId: string, sender: ChatMessageSender, text: string) => Promise<{ error?: string }>;
  sendQuote: (requestId: string, amount: number, more?: { deposit?: number; extraWork?: string }) => Promise<{ error?: string }>;
  sendImageMessage: (requestId: string, sender: ChatMessageSender, imageUri: string) => Promise<{ error?: string }>;
  fetchQuoteTerms: (requestId: string, quoteId: string) => Promise<{ terms?: QuoteTerms; error?: string }>;
  // `terms` comes back when something changed while they were reading.
  acceptQuote: (
    requestId: string,
    quoteId: string,
    version: string,
    ticked: number
  ) => Promise<{ booked?: boolean; terms?: QuoteTerms; error?: string }>;
  fetchAgreements: (requestId: string) => Promise<Agreement[]>;
  // undefined until it has loaded, null when the business has not filled it in.
  businessLegal: BusinessLegal | null | undefined;
  saveBusinessLegal: (details: BusinessLegal) => Promise<{ error?: string }>;
  // The signed-in business's own. Null when never set, undefined until known.
  myOpeningHours: OpeningHours | null | undefined;
  refreshMyOpeningHours: () => Promise<{ error?: string }>;
  saveOpeningHours: (hours: OpeningHours) => Promise<{ error?: string }>;
  requests: ServiceRequest[];
  addRequest: (input: NewServiceRequest) => Promise<{ id?: string; error?: string }>;
  updateRequestStatus: (id: string, status: ServiceRequest['status']) => Promise<{ error?: string }>;
  completeRequest: (id: string, jobValue: number) => Promise<{ error?: string }>;
  confirmCompletion: (id: string) => Promise<{ error?: string }>;
  cancelJob: (id: string) => Promise<{ error?: string }>;
  // In-app payment (Stripe Connect). The business onboards once; after that
  // customers pay through the app and RockServ's commission comes out of the
  // payment rather than being invoiced afterwards.
  paymentAccount: PaymentAccountStatus;
  startPaymentSetup: () => Promise<{ error?: string }>;
  refreshPaymentAccount: () => Promise<void>;
  cancelDepositRequest: (requestId: string) => Promise<{ error?: string }>;
  fetchJobPayments: (requestId: string) => Promise<JobPayment[]>;
  fetchPaymentsFor: (requestIds: string[]) => Promise<Map<string, JobPayment[]>>;
  fetchMoneyFor: (requestIds: string[]) => Promise<Map<string, JobMoney>>;
  openPayoutsDashboard: () => Promise<{ error?: string }>;
  payForJob: (requestId: string, kind: 'deposit' | 'final') => Promise<{ error?: string; cancelled?: boolean }>;
  refundJobPayment: (paymentId: string) => Promise<{ error?: string }>;
  myListings: CompanyProfile[];
  // Every listing this business has had, deleted ones too. Deleting a listing
  // keeps its jobs and payments, and those are still the business's to see.
  myListingIds: Set<string>;
  refreshMyListings: () => Promise<void>;
  createListing: (profile: Omit<CompanyProfile, 'id'>) => Promise<{ error?: string; id?: string }>;
  updateListing: (id: string, profile: Omit<CompanyProfile, 'id'>) => Promise<{ error?: string }>;
  deleteListing: (id: string) => Promise<{ error?: string }>;
  uploadCoverPhoto: (listingId: string, localUri: string) => Promise<{ error?: string }>;
  fetchGalleryImages: (listingId: string) => Promise<GalleryImage[]>;
  fetchAvailableSlots: (listingId: string) => Promise<string[]>;
  addGalleryImage: (listingId: string, localUri: string) => Promise<{ error?: string }>;
  removeGalleryImage: (imageId: string) => Promise<void>;
  businessListings: Company[];
  refreshRequests: () => Promise<void>;
  refreshMessages: (requestId: string) => Promise<void>;
  subscribeToThread: (requestId: string, onMessage: (message: ChatMessage) => void) => () => void;
  subscribeToRequest: (requestId: string, onChange: () => void) => () => void;
  customerProfile: CustomerProfile | null;
  businessAccount: BusinessAccount | null;
  authEmail: string | null;
  authLoading: boolean;
  signUpCustomer: (
    email: string,
    password: string,
    profile: Omit<CustomerProfile, 'id' | 'email'>,
    offers?: boolean
  ) => Promise<{ error?: string; needsEmailConfirmation?: boolean }>;
  // One login for every side. It opens the side asked for, or the one this
  // account does have when it does not have that; `stay` keeps them where they
  // are, for somebody logging in halfway through sending a request.
  signIn: (email: string, password: string, side: UserMode, stay?: boolean) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  saveCustomerProfile: (profile: CustomerProfile) => Promise<{ error?: string }>;
  signUpBusiness: (
    email: string,
    password: string,
    account: Omit<BusinessAccount, 'id' | 'email'>,
    offers?: boolean
  ) => Promise<{ error?: string; needsEmailConfirmation?: boolean }>;
  // Password reset. passwordRecovery is true only while the app has been
  // opened by a recovery link and a new password has not been set yet.
  sendPasswordReset: (email: string) => Promise<{ error?: string }>;
  passwordRecovery: boolean;
  updatePassword: (newPassword: string) => Promise<{ error?: string }>;
  cancelPasswordRecovery: () => Promise<void>;
  notifySignups: NotifySignup[];
  addNotifySignup: (categoryId: string, contact: string) => void;
  categories: Category[];
  toggleCategoryStatus: (id: string) => void;
  addCategory: (category: Category) => void;
  saveCategory: (input: SaveCategoryInput) => Promise<{ error?: string }>;
  // Messages tab. Empty until it has loaded (chatThreadsAvailable false).
  chatThreads: ChatThread[];
  chatThreadsAvailable: boolean;
  unreadMessages: number;
  refreshChatThreads: () => Promise<void>;
  markChatRead: (requestId: string) => Promise<void>;
  proposeCategory: (name: string) => Promise<{ error?: string }>;
  myProposedCategories: ProposedCategory[];
  pendingCategories: ProposedCategory[];
  approveProposedCategory: (id: string) => Promise<void>;
  rejectProposedCategory: (id: string) => Promise<void>;
  setCategoryGroup: (slug: string, groupId: CategoryGroupId) => Promise<void>;
  moveListingInCategory: (listingId: string, categoryId: string, direction: 'up' | 'down' | 'top') => Promise<void>;
  adminBusinesses: AdminBusiness[];
  refreshAdminBusinesses: () => Promise<void>;
  // Every listing in every status, for the admin panel.
  adminListings: AdminListing[];
  refreshAdminListings: () => Promise<void>;
  approveListing: (id: string) => Promise<{ error?: string }>;
  rejectListing: (id: string, reason: string) => Promise<{ error?: string }>;
  // An admin building a listing for a business. It goes live straight away.
  adminCreateListing: (businessId: string, profile: Omit<CompanyProfile, 'id'>) => Promise<{ error?: string; id?: string }>;
  approveAdminApplication: (id: string) => Promise<void>;
  rejectAdminApplication: (id: string, reason: string) => Promise<void>;
  suspendBusiness: (id: string) => Promise<void>;
  reinstateBusiness: (id: string) => Promise<void>;
  addComplaintFlag: (id: string, note: string) => Promise<void>;
  fetchCommissionPlan: (businessId?: string) => Promise<CommissionPlan | null>;
  setCommissionPlan: (
    businessId: string,
    plan: 'standard' | 'founder' | 'custom',
    rates?: { low: number; high: number; until?: string }
  ) => Promise<{ error?: string }>;
  fetchLaunchDate: () => Promise<string | null | undefined>;
  setLaunchDate: (day: string | null) => Promise<{ error?: string }>;
  // Round 9. Commission: a business's own summary (or any, for an admin), and Pay now.
  fetchCommissionSummary: (businessId?: string) => Promise<CommissionSummary | null>;
  // Customer: cancel, and report a no-show or a problem.
  cancelRequest: (requestId: string) => Promise<{ error?: string; refunded?: number }>;
  reportJob: (requestId: string, kind: JobReportKind, reason: string, details: string) => Promise<{ error?: string }>;
  fetchMyReports: () => Promise<JobReport[]>;
  // Admin: reports and vetting.
  fetchOpenReports: () => Promise<JobReport[]>;
  fetchUnpaidJobs: () => Promise<UnpaidJob[]>;
  // The job stopping this customer sending new requests, if there is one.
  fetchMyOverdueJob: () => Promise<{ requestId: string; companyName: string; due: number } | null>;
  fetchAdminAlerts: () => Promise<AdminAlert[]>;
  closeAdminAlert: (key: string) => Promise<{ error?: string }>;
  // Either side of a chat: report the other, or stop them getting in touch.
  fetchChatBlock: (requestId: string) => Promise<ChatBlock>;
  setChatBlocked: (requestId: string, blocked: boolean) => Promise<{ error?: string }>;
  reportChat: (requestId: string, reason: string, details: string) => Promise<{ error?: string }>;
  resolveReport: (reportId: string, action: 'uphold' | 'resolve' | 'flag' | 'dismiss', note?: string) => Promise<{ error?: string; strikes?: number; suspended?: boolean }>;
  // A customer cancelling after work has started. `keep` is what the business is paid.
  askForFairShare: (requestId: string) => Promise<{ error?: string }>;
  settleJob: (requestId: string, keep: number) => Promise<{ error?: string; refunded?: number; due?: number }>;
  setVettingWaived: (businessId: string, waived: boolean) => Promise<{ error?: string }>;
  setDocumentExpiry: (documentId: string, expiresOn: string | null) => Promise<{ error?: string }>;
  // Round 10: several listings under one business.
  setListingCommissionRate: (listingId: string, rate: number | null) => Promise<{ error?: string }>;
  setListingPaused: (listingId: string, paused: boolean) => Promise<{ error?: string }>;
  setBusinessFreeUntil: (businessId: string, iso: string | null) => Promise<{ error?: string }>;
  // Verification documents.
  myDocuments: BusinessDocument[];
  myVerificationStatus: VerificationStatus;
  refreshMyDocuments: () => Promise<void>;
  submitDocument: (
    kind: DocumentKind,
    localUri: string,
    fileName: string,
    contentType: string
  ) => Promise<{ error?: string }>;
  removeDocument: (id: string) => Promise<{ error?: string }>;
  documentsForBusiness: (businessId: string) => Promise<BusinessDocument[]>;
  openDocument: (filePath: string) => Promise<string | null>;
  setVerificationStatus: (
    businessId: string,
    status: VerificationStatus,
    note: string
  ) => Promise<{ error?: string }>;
  // Manager side of the multi-account system.
  employees: Employee[];
  // Seats this business has, free and paid together, and how many are free.
  employeeSeats: number;
  freeSeats: number;
  // Admin: a business's seats, and how many it pays for.
  fetchTeamSeats: (businessId: string) => Promise<TeamSeats | null>;
  setPaidSeats: (businessId: string, paid: number) => Promise<{ error?: string }>;
  refreshEmployees: () => Promise<void>;
  inviteEmployee: (input: { name: string; email: string; phone: string }) => Promise<{ error?: string; code?: string }>;
  setEmployeeStatus: (id: string, status: EmployeeStatus) => Promise<{ error?: string }>;
  removeEmployee: (id: string) => Promise<{ error?: string }>;
  requestEmployeeAccess: (note: string) => Promise<{ error?: string }>;
  myEmployeeAccessRequest: EmployeeAccessRequest | null;
  assignRequestToEmployee: (
    requestId: string,
    employeeId: string | null,
    details: { notes: string; mapUrl: string }
  ) => Promise<{ error?: string }>;
  // Employee side.
  myEmployment: Employee | null;
  signUpEmployee: (email: string, password: string) => Promise<{ error?: string; needsEmailConfirmation?: boolean }>;
  redeemEmployeeInvite: (code: string) => Promise<{ error?: string }>;
  setEmployeeJobDone: (requestId: string, done: boolean) => Promise<{ error?: string }>;
  deleteMyAccount: () => Promise<{ error?: string }>;
  // Admin side.
  employeeAccessRequests: EmployeeAccessRequest[];
  refreshEmployeeAccessRequests: () => Promise<void>;
  reviewEmployeeAccessRequest: (
    id: string,
    decision: { approve: boolean; seats?: number; note: string }
  ) => Promise<{ error?: string }>;
  // Business calendar. Only the business's own private entries live here —
  // RockServ jobs come off service_requests and are merged for display.
  calendarEntries: CalendarEntry[];
  refreshCalendar: () => Promise<void>;
  addCalendarEntry: (entry: {
    title: string;
    notes: string;
    startsAt: string;
    endsAt: string;
  }) => Promise<{ error?: string }>;
  deleteCalendarEntry: (id: string) => Promise<{ error?: string }>;
  setRequestSchedule: (requestId: string, scheduledFor: string | null) => Promise<{ error?: string }>;
  busySummary: BusySummaryRow[];
  refreshBusySummary: () => Promise<void>;
};

type ServiceLineRow = { name: string; priceFrom: number | null };

type BusinessListingRow = {
  id: string;
  business_id: string;
  name: string;
  category_ids: string[] | null;
  tagline: string | null;
  description: string | null;
  services: ServiceLineRow[] | null;
  available_now: boolean | null;
  live_booking_enabled: boolean | null;
  booking_days: number[] | null;
  booking_start_minute: number | null;
  booking_end_minute: number | null;
  booking_slot_minutes: number | null;
  cover_photo_url: string | null;
  display_priority: number | null;
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

const NO_PAYMENT_ACCOUNT: PaymentAccountStatus = {
  connected: false,
  chargesEnabled: false,
  payoutsEnabled: false,
  detailsSubmitted: false,
};

/**
 * Edge functions return their real explanation in the response body, which
 * supabase-js hides behind a generic "non-2xx status code". Digging it out
 * turns "Edge Function returned a non-2xx status code" into "This business has
 * not finished setting up payments yet" — which is the difference between a
 * person knowing what to do next and not.
 */
async function edgeFunctionError(error: unknown, fallback: string): Promise<string> {
  const context = (error as { context?: Response }).context;
  if (context) {
    try {
      const body = await context.json();
      if (body?.error) return body.error as string;
    } catch {
      // context wasn't JSON — fall back to the generic message
    }
  }
  return fallback;
}

// The server writes the choice down as it makes the login.
const offersAtSignUp = (agreed?: boolean) => (agreed ? { data: { offers_wording: OFFERS_WORDING } } : undefined);

// Listing columns every listing read needs; status columns are added by the
// reads that use them.
const LISTING_COLUMNS =
  'id, name, category_ids, tagline, description, services, available_now, live_booking_enabled, booking_days, booking_start_minute, booking_end_minute, booking_slot_minutes, cover_photo_url';

// A listing's phone number is not something customers are given, so it does
// not come with the listing. Null means it could not be loaded: saving a
// listing with a blank in its place would wipe the number.
async function fetchListingPhones(): Promise<Map<string, string> | null> {
  const { data, error } = await supabase.rpc('listing_phones');
  if (error || !data) return null;
  return new Map((data as { listing_id: string; phone: string | null }[]).map((r) => [r.listing_id, r.phone ?? '']));
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [paymentAccount, setPaymentAccount] = useState<PaymentAccountStatus>(NO_PAYMENT_ACCOUNT);
  const [isReady, setIsReady] = useState(false);
  const [legalAcceptance, setLegalAcceptance] = useState<LegalAcceptance | null>(null);
  const [accountMustAcceptLegal, setAccountMustAcceptLegal] = useState(false);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [instantBookingOn, setInstantBookingOn] = useState(false);
  // New terms mean a new date, and everybody is asked again.
  const hasAcceptedLegal = legalAcceptance?.version === LEGAL_LAST_UPDATED;
  const [customerAccessGranted, setCustomerAccessGranted] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const isAdminAuthenticated = isAdminUser;
  const [reviews, setReviews] = useState<Review[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [businessAccount, setBusinessAccount] = useState<BusinessAccount | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeSeats, setEmployeeSeats] = useState(0);
  const [freeSeats, setFreeSeats] = useState(0);
  const [myEmployment, setMyEmployment] = useState<Employee | null>(null);
  const [myEmployeeAccessRequest, setMyEmployeeAccessRequest] = useState<EmployeeAccessRequest | null>(null);
  const [employeeAccessRequests, setEmployeeAccessRequests] = useState<EmployeeAccessRequest[]>([]);
  const [calendarEntries, setCalendarEntries] = useState<CalendarEntry[]>([]);
  const [myDocuments, setMyDocuments] = useState<BusinessDocument[]>([]);
  const [myVerificationStatus, setMyVerificationStatus] = useState<VerificationStatus>('unverified');
  const [busySummary, setBusySummary] = useState<BusySummaryRow[]>([]);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [mode, setModeState] = useState<UserMode | null>(null);
  const modeRef = React.useRef<UserMode | null>(null);
  modeRef.current = mode;
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [myListings, setMyListings] = useState<CompanyProfile[]>([]);
  const [myListingIds, setMyListingIds] = useState<Set<string>>(new Set());
  const [notifySignups, setNotifySignups] = useState<NotifySignup[]>([]);
  const [baseCategories, setBaseCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [proposedCategories, setProposedCategories] = useState<ProposedCategory[]>([]);
  const [adminBusinesses, setAdminBusinesses] = useState<AdminBusiness[]>([]);
  const [adminListings, setAdminListings] = useState<AdminListing[]>([]);
  const [rawBusinessListings, setRawBusinessListings] = useState<BusinessListingRow[]>([]);
  const [founderListings, setFounderListings] = useState<Set<string>>(new Set());
  const [openingHours, setOpeningHours] = useState<Map<string, OpeningHours>>(new Map());
  // Median minutes to a first reply, per listing. Only listings with enough
  // finished jobs appear here at all — see listing_response_times.
  const [responseTimes, setResponseTimes] = useState<Map<string, { minutes: number; samples: number }>>(new Map());
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, CategoryOverride>>({});

  // Built-in categories ship with the app; approved business proposals are
  // merged on top as live entries in the "Other" group. A proposal is only
  // ever additive — it can't shadow a built-in category, since the slug
  // check on insert rejects names that already exist.
  const categories = useMemo<Category[]>(() => {
    const approved = proposedCategories
      .filter((p) => p.status === 'approved')
      .filter((p) => !baseCategories.some((c) => c.id === p.slug))
      .map<Category>((p) => ({
        id: p.slug,
        name: p.name,
        icon: 'pricetag-outline',
        description: 'Added by a Gibraltar business',
        status: 'live',
        groupId: 'other',
      }));
    // Admin moves (group, live/coming-soon) are stored server-side and
    // applied last, so they win over whatever shipped in the app bundle.
    // Categories the RockServ team created from the admin screen live only
    // in category_overrides, so anything there with a name and no built-in
    // or proposal behind it is a category in its own right.
    const known = new Set([...baseCategories, ...approved].map((c) => c.id));
    const custom = Object.entries(categoryOverrides)
      .filter(([slug, o]) => !known.has(slug) && !!o.name)
      .map<Category>(([slug, o]) => ({
        id: slug,
        name: o.name!,
        icon: (o.icon as Category['icon']) ?? 'pricetag-outline',
        description: o.description ?? '',
        status: o.status ?? 'coming-soon',
        groupId: o.groupId ?? 'other',
      }));
    return [...baseCategories, ...approved, ...custom]
      .map((c) => ({ ...c, needsCertificate: DEFAULT_CERTIFICATE_CATEGORIES.includes(c.id) }))
      .map((c) => {
      const override = categoryOverrides[c.id];
      if (!override) return c;
      return {
        ...c,
        name: override.name || c.name,
        description: override.description ?? c.description,
        icon: (override.icon as Category['icon']) || c.icon,
        groupId: override.groupId ?? c.groupId,
        status: override.status ?? c.status,
        needsCertificate: override.needsCertificate ?? c.needsCertificate,
      };
    });
  }, [baseCategories, proposedCategories, categoryOverrides]);

  const myProposedCategories = useMemo(
    () => proposedCategories.filter((p) => p.proposedBy && p.proposedBy === businessAccount?.id),
    [proposedCategories, businessAccount]
  );

  const pendingCategories = useMemo(
    () => proposedCategories.filter((p) => p.status === 'pending'),
    [proposedCategories]
  );

  const businessListings = useMemo<Company[]>(() => {
    const real = rawBusinessListings.map((l) => {
        const listingReviews = reviews.filter((r) => r.companyId === l.id);
        const reviewCount = listingReviews.length;
        const rating = reviewCount > 0 ? listingReviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount : 0;
        const replies = responseTimes.get(l.id);
        return {
          id: l.id,
          businessId: l.business_id,
          name: l.name,
          categoryIds: l.category_ids ?? [],
          tagline: l.tagline ?? '',
          description: l.description ?? '',
          rating,
          reviewCount,
          phone: '',
          yearsActive: 0,
          services: l.services ?? [],
          color: colorFromId(l.business_id),
          availableNow: !!l.available_now,
          liveBookingEnabled: !!l.live_booking_enabled,
          bookingDays: l.booking_days ?? [1, 2, 3, 4, 5],
          bookingStartMinute: l.booking_start_minute ?? 540,
          bookingEndMinute: l.booking_end_minute ?? 1020,
          bookingSlotMinutes: l.booking_slot_minutes ?? 60,
          coverPhotoUrl: l.cover_photo_url ?? undefined,
          displayPriority: l.display_priority ?? 0,
          founder: founderListings.has(l.id),
          openingHours: openingHours.get(l.business_id),
          medianReplyMinutes: replies?.minutes,
          replySampleCount: replies?.samples,
        };
      });
    // Real listings first, so a genuine business always outranks demo seed
    // data in any list. See DEMO_MODE in data/demoBusinesses.
    const all = DEMO_MODE ? [...real, ...buildDemoCompanies()] : real;
    // Admin-set priority wins; everything else falls back to rating, so an
    // untouched marketplace still surfaces well-reviewed businesses first.
    return all.sort((a, b) => b.displayPriority - a.displayPriority || b.rating - a.rating);
  }, [rawBusinessListings, reviews, responseTimes, founderListings, openingHours]);

  useEffect(() => {
    (async () => {
      try {
        const [storedMode, storedSignups, storedCategories, storedLegalAcceptance, storedAccess] =
          await Promise.all([
            AsyncStorage.getItem(STORAGE_KEYS.mode),
            AsyncStorage.getItem(STORAGE_KEYS.notifySignups),
            AsyncStorage.getItem(STORAGE_KEYS.categories),
            AsyncStorage.getItem(STORAGE_KEYS.legalAcceptance),
            AsyncStorage.getItem(STORAGE_KEYS.customerAccessGranted),
          ]);
        if (storedAccess) setCustomerAccessGranted(JSON.parse(storedAccess));
        if (storedMode) {
          const parsedMode = JSON.parse(storedMode);
          setModeState(parsedMode === 'admin' ? null : parsedMode);
        }
        if (storedSignups) setNotifySignups(JSON.parse(storedSignups));
        if (storedCategories) setBaseCategories(JSON.parse(storedCategories));
        if (storedLegalAcceptance) setLegalAcceptance(JSON.parse(storedLegalAcceptance));
        // Asked every launch so that removing the code row opens the app for
        // everyone without anyone having to update it. A failure here leaves
        // whatever was stored, so a dropped connection does not lock out
        // somebody who already has access.
        try {
          const { data: gated, error } = await supabase.rpc('access_code_required', { p_area: 'customer' });
          if (!error && gated === false) {
            setCustomerAccessGranted(true);
            AsyncStorage.setItem(STORAGE_KEYS.customerAccessGranted, JSON.stringify(true));
          }
        } catch {
          // Offline on launch. Keep the stored answer.
        }
      } finally {
        setIsReady(true);
      }
    })();
  }, []);

  const fetchCustomerProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('customers')
      .select('id, name, email, phone, address')
      .eq('id', userId)
      .maybeSingle();
    setCustomerProfile(!error && data ? data : null);
    return !error && !!data;
  }, []);

  const fetchIsAdmin = useCallback(async (userId: string) => {
    const { data, error } = await supabase.from('admins').select('id').eq('id', userId).maybeSingle();
    const result = !error && !!data;
    setIsAdminUser(result);
    return result;
  }, []);

  const fetchBusinessAccount = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('businesses')
      .select('id, name, email, phone, employee_seats')
      .eq('id', userId)
      .maybeSingle();
    if (!error && data) {
      setBusinessAccount({ id: data.id, name: data.name, email: data.email, phone: data.phone });
      setEmployeeSeats(data.employee_seats ?? 0);
    } else {
      setBusinessAccount(null);
      setEmployeeSeats(0);
    }
    return !error && !!data;
  }, []);

  // An employee only ever has a row where user_id is their own auth id — the
  // policy on business_employees sees to that — so this doubles as the check
  // for "is this account staff at all".
  const fetchMyEmployment = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('business_employees')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    setMyEmployment(!error && data ? mapEmployeeRow(data) : null);
    return !error && !!data;
  }, []);

  const refreshMyListings = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setMyListings([]);
      setMyListingIds(new Set());
      return;
    }
    const [{ data, error }, phones] = await Promise.all([
      supabase
        .from('business_listings')
        .select(`${LISTING_COLUMNS}, listing_status, listing_rejection_reason, closed_at`)
        .eq('business_id', userId)
        .order('created_at', { ascending: true }),
      fetchListingPhones(),
    ]);
    if (!error && data && phones) {
      setMyListingIds(new Set(data.map((l) => l.id as string)));
      setMyListings(
        data.filter((l) => !l.closed_at).map((l) => ({
          id: l.id,
          name: l.name,
          categoryIds: l.category_ids ?? [],
          tagline: l.tagline ?? '',
          description: l.description ?? '',
          phone: phones.get(l.id) ?? '',
          services: l.services ?? [],
          availableNow: !!l.available_now,
          liveBookingEnabled: !!l.live_booking_enabled,
          bookingDays: l.booking_days ?? [1, 2, 3, 4, 5],
          bookingStartMinute: l.booking_start_minute ?? 540,
          bookingEndMinute: l.booking_end_minute ?? 1020,
          bookingSlotMinutes: l.booking_slot_minutes ?? 60,
          coverPhotoUrl: l.cover_photo_url ?? undefined,
          listingStatus: (l.listing_status ?? 'approved') as ListingStatus,
          listingRejectionReason: l.listing_rejection_reason ?? '',
        }))
      );
    }
  }, []);

  const refreshAdminListings = useCallback(async () => {
    const [{ data, error }, phones] = await Promise.all([
      supabase
        .from('business_listings')
        .select(`${LISTING_COLUMNS}, business_id, listing_status, listing_rejection_reason, created_at`)
        .is('closed_at', null)
        .order('created_at', { ascending: false }),
      fetchListingPhones(),
    ]);
    if (error || !data || !phones) return;
    setAdminListings(
      data.map((l) => ({
        id: l.id,
        businessId: l.business_id,
        name: l.name,
        categoryIds: l.category_ids ?? [],
        tagline: l.tagline ?? '',
        description: l.description ?? '',
        phone: phones.get(l.id) ?? '',
        services: l.services ?? [],
        availableNow: !!l.available_now,
        liveBookingEnabled: !!l.live_booking_enabled,
        bookingDays: l.booking_days ?? [1, 2, 3, 4, 5],
        bookingStartMinute: l.booking_start_minute ?? 540,
        bookingEndMinute: l.booking_end_minute ?? 1020,
        bookingSlotMinutes: l.booking_slot_minutes ?? 60,
        coverPhotoUrl: l.cover_photo_url ?? undefined,
        listingStatus: (l.listing_status ?? 'approved') as ListingStatus,
        listingRejectionReason: l.listing_rejection_reason ?? '',
        createdAt: l.created_at,
      }))
    );
  }, []);

  const refreshBusinessListings = useCallback(async () => {
    const [{ data: listingRows, error: listingError }, { data: openIds }, { data: replyRows }] = await Promise.all([
      supabase
        .from('business_listings')
        .select('id, business_id, name, category_ids, tagline, description, services, available_now, live_booking_enabled, booking_days, booking_start_minute, booking_end_minute, booking_slot_minutes, cover_photo_url, display_priority')
        .is('closed_at', null),
      supabase.rpc('open_business_ids'),
      // Aggregates only, and only for listings with enough history to mean
      // anything — the function decides that, not us. A customer cannot read
      // anyone's requests, so this has to come back through the function.
      supabase.rpc('listing_response_times'),
    ]);
    if (listingError || !listingRows || !openIds) return;
    const open = new Set(openIds as string[]);
    const visible = listingRows.filter((l) => open.has(l.business_id));
    setRawBusinessListings(visible);
    setResponseTimes(
      new Map(
        ((replyRows ?? []) as { listing_id: string; median_reply_minutes: number; sample_count: number }[]).map(
          (row) => [row.listing_id, { minutes: Number(row.median_reply_minutes), samples: Number(row.sample_count) }]
        )
      )
    );
    // Extras on each business, so the list does not wait for them.
    const [{ data: founders }, { data: hours }] = await Promise.all([
      supabase.rpc('founder_listings'),
      supabase.from('business_hours').select('business_id, hours'),
    ]);
    if (founders) setFounderListings(new Set(founders as string[]));
    if (hours) setOpeningHours(new Map(hours.map((h) => [h.business_id as string, h.hours as OpeningHours])));
  }, []);

  const refreshReviews = useCallback(async () => {
    const { data, error } = await supabase.from('reviews').select('*');
    if (!error && data) {
      setReviews(
        data.map((r) => ({
          id: r.id,
          requestId: r.request_id,
          companyId: r.listing_id,
          rating: r.rating,
          comment: r.comment ?? '',
          createdAt: r.created_at,
        }))
      );
    }
  }, []);

  const mapProposedRow = useCallback(
    (row: any): ProposedCategory => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      proposedBy: row.proposed_by ?? null,
      status: row.status,
      createdAt: row.created_at,
    }),
    []
  );

  // RLS decides what comes back: the public sees approved rows, a business
  // additionally sees its own, an admin sees everything. One query covers
  // all three cases rather than branching on role here.
  const refreshCategoryOverrides = useCallback(async () => {
    // If name/description/icon cannot be read,
    // fall back to the old columns so groups and live switches still work.
    let { data, error } = await supabase
      .from('category_overrides')
      .select('slug, group_id, status, name, description, icon, needs_certificate');
    if (error) {
      ({ data, error } = await supabase
        .from('category_overrides')
        .select('slug, group_id, status, name, description, icon') as any);
    }
    if (error) {
      ({ data, error } = await supabase.from('category_overrides').select('slug, group_id, status') as any);
    }
    if (error || !data) return;
    const next: Record<string, CategoryOverride> = {};
    (data as any[]).forEach((row) => {
      next[row.slug] = {
        groupId: (row.group_id as CategoryGroupId) ?? undefined,
        status: (row.status as Category['status']) ?? undefined,
        name: row.name ?? undefined,
        description: row.description ?? undefined,
        icon: row.icon ?? undefined,
        needsCertificate: row.needs_certificate ?? undefined,
      };
    });
    setCategoryOverrides(next);
  }, []);

  const refreshProposedCategories = useCallback(async () => {
    const { data, error } = await supabase
      .from('proposed_categories')
      .select('id, slug, name, proposed_by, status, created_at')
      .order('created_at', { ascending: false });
    if (!error && data) setProposedCategories(data.map(mapProposedRow));
  }, [mapProposedRow]);

  const mapRequestRow = useCallback(
    (row: any, contact?: RequestContact): ServiceRequest => ({
      id: row.id,
      caseNumber: row.case_number,
      companyId: row.listing_id,
      customerId: row.customer_id,
      companyName: row.company_name,
      categoryName: row.category_name,
      type: row.type,
      customerName: row.customer_display_name || 'Customer',
      area: row.area ?? '',
      isBusinessCustomer: !!row.is_business_customer,
      contact,
      jobDetails: row.job_details ?? '',
      preferredDate: row.preferred_date ?? '',
      preferredFor: row.preferred_for ?? undefined,
      scheduledSlot: row.scheduled_slot ?? '',
      status: row.status,
      cancelledAt: row.cancelled_at ?? undefined,
      cancelledBy: row.cancelled_by ?? undefined,
      createdAt: row.created_at,
      jobValue: row.job_value ?? undefined,
      commission: row.commission ?? undefined,
      commissionPaid: !!row.commission_paid,
      customerConfirmed: !!row.customer_confirmed,
      quotedAmount: row.quoted_amount ?? undefined,
      openQuoteAmount: row.open_quote_amount ?? undefined,
      shareAskedAt: row.share_asked_at ?? undefined,
      shareSettledAt: row.share_settled_at ?? undefined,
      quoteAccepted: !!row.quote_accepted,
      quoteAcceptedAt: row.quote_accepted_at ?? undefined,
      scheduledFor: row.scheduled_for ?? undefined,
      assignedEmployeeId: row.assigned_employee_id ?? undefined,
      assignmentNotes: row.assignment_notes ?? '',
      assignmentMapUrl: row.assignment_map_url ?? '',
      assignedAt: row.assigned_at ?? undefined,
      employeeDone: !!row.employee_done,
      employeeDoneAt: row.employee_done_at ?? undefined,
      depositAmount: row.deposit_amount ?? undefined,
      depositRequestedAt: row.deposit_requested_at ?? undefined,
      depositPaidAt: row.deposit_paid_at ?? undefined,
      firstBusinessReplyAt: row.first_business_reply_at ?? undefined,
    }),
    []
  );

  // Contact details live in their own table and are gated by RLS, so this
  // simply asks for all of them and takes whatever comes back — rows the
  // caller isn't entitled to are filtered out by the database, not here.
  // Chunked because an admin can be asking about a thousand requests at once
  // and the id list travels in the query string.
  const fetchRequestContacts = useCallback(async (requestIds: string[]) => {
    const found = new Map<string, RequestContact>();
    for (let i = 0; i < requestIds.length; i += 200) {
      const { data } = await supabase
        .from('service_request_contacts')
        .select('request_id, customer_name, company_name, phone, address')
        .in('request_id', requestIds.slice(i, i + 200));
      (data ?? []).forEach((row: any) =>
        found.set(row.request_id, {
          name: row.customer_name,
          phone: row.phone,
          address: row.address,
          companyName: row.company_name || undefined,
        })
      );
    }
    return found;
  }, []);

  // Customer/business rows are already bounded by RLS to just their own
  // requests; the 1000-row cap is really a stopgap for admins, who get every
  // request in the table back (see "Admins can view all requests"). It's not
  // a substitute for real pagination/search once admin case volume outgrows
  // this — just a floor against an unbounded fetch until that's built.
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);
  const [chatThreadsAvailable, setChatThreadsAvailable] = useState(false);

  const refreshChatThreads = useCallback(async () => {
    const { data: sess } = await supabase.auth.getSession();
    if (!sess.session) return;
    const { data, error } = await supabase.rpc('my_chat_threads');
    if (error || !data) {
      setChatThreadsAvailable(false);
      return;
    }
    setChatThreadsAvailable(true);
    setChatThreads(
      (data as any[]).map((row) => ({
        requestId: row.request_id,
        lastMessageAt: row.last_message_at,
        lastMessageText:
          row.last_message_kind === 'image'
            ? 'Photo'
            : row.last_message_kind === 'quote'
              ? 'Sent a quote'
              : (row.last_message_text ?? ''),
        lastSender: row.last_sender,
        unread: Number(row.unread_count ?? 0),
        otherLastReadAt: row.other_last_read_at ?? undefined,
      }))
    );
  }, []);

  const markChatRead = useCallback(async (requestId: string) => {
    // A chat left open in a browser tab nobody is looking at has not been read,
    // and saying so would stop the email that brings them back to it.
    await untilTabIsLookedAt();
    setChatThreads((prev) => prev.map((t) => (t.requestId === requestId ? { ...t, unread: 0 } : t)));
    await supabase.rpc('mark_chat_read', { p_request_id: requestId });
  }, []);

  const unreadMessages = useMemo(() => chatThreads.reduce((sum, t) => sum + t.unread, 0), [chatThreads]);

  const refreshRequests = useCallback(async () => {
    const { data, error } = await supabase
      .from('service_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error || !data) return;
    const contacts = await fetchRequestContacts(data.map((row: any) => row.id));
    setRequests(data.map((row: any) => mapRequestRow(row, contacts.get(row.id))));
  }, [mapRequestRow, fetchRequestContacts]);

  const mapMessageRow = useCallback(
    (row: any): ChatMessage => ({
      id: row.id,
      requestId: row.request_id,
      sender: row.sender,
      kind: row.kind,
      text: row.text ?? undefined,
      amount: row.amount ?? undefined,
      depositAmount: row.deposit_amount ?? undefined,
      extra: !!row.extra,
      imageUri: row.image_uri ?? undefined,
      createdAt: row.created_at,
    }),
    []
  );

  // Scoped to one job's thread rather than the account's entire message
  // history — a chat only ever needs to show its own conversation, and
  // fetching everything the account can see would grow unbounded as job
  // history piles up (this used to re-run on every single chat open).
  const refreshMessages = useCallback(async (requestId: string) => {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('request_id', requestId)
      .order('created_at', { ascending: true });
    if (!error && data) setMessages(data.map(mapMessageRow));
  }, [mapMessageRow]);


  // Opening the emailed reset link launches the app with the tokens attached.
  // detectSessionInUrl is off (it is a browser feature), so the session is
  // established here by hand, and the recovery flag is set explicitly —
  // setSession reports SIGNED_IN, not PASSWORD_RECOVERY, so waiting for that
  // event would never fire and the user would land in the app still not
  // knowing their password.
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const handleUrl = async (url: string | null) => {
      if (!url || !url.includes('reset-password')) return;
      const params = parseAuthParams(url);
      clearAuthParamsFromAddressBar();

      if (params.error_description || params.error) {
        notifyAlert(
          'That link has expired',
          params.error_description || 'Ask for a new password reset email and try again.'
        );
        return;
      }
      if (params.type !== 'recovery' || !params.access_token || !params.refresh_token) return;

      const { error } = await supabase.auth.setSession({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
      });
      if (error) {
        notifyAlert('Could not open that link', error.message);
        return;
      }
      setPasswordRecovery(true);
    };

    // Cold start: the app was launched by the link.
    Linking.getInitialURL().then(handleUrl);
    // Warm start: the app was already running.
    const subscription = Linking.addEventListener('url', (event) => handleUrl(event.url));
    return () => subscription.remove();
  }, []);

  // A single Supabase auth session backs both roles — one account can be a
  // customer, a business, or both, so both profiles are fetched together.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }
    let isMounted = true;
    const syncSession = async (session: { user: { id: string; email?: string } } | null) => {
      if (session) {
        setAuthEmail(session.user.email ?? null);
        setAuthUserId(session.user.id);
        await Promise.all([
          fetchCustomerProfile(session.user.id),
          fetchBusinessAccount(session.user.id),
          fetchIsAdmin(session.user.id),
          fetchMyEmployment(session.user.id),
        ]);
        // Deliberately not awaited: a refused permission prompt or a missing
        // APNs key must not hold up the app opening.
        registerForPushNotifications(session.user.id, { ask: modeRef.current !== null && modeRef.current !== 'customer' });
      } else {
        setAuthEmail(null);
        setAuthUserId(null);
        setCustomerProfile(null);
        setBusinessAccount(null);
        setIsAdminUser(false);
        setMyEmployment(null);
        setEmployees([]);
        setEmployeeSeats(0);
        setRequests([]);
        setMessages([]);
      }
    };
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        await syncSession(data.session);
      })
      .catch((err) => {
        console.error('Failed to restore auth session', err);
      })
      .finally(() => {
        if (isMounted) setAuthLoading(false);
      });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      syncSession(session);
    });
    return () => {
      isMounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [fetchCustomerProfile, fetchBusinessAccount, fetchIsAdmin, fetchMyEmployment]);

  // Jobs and messages arriving while a screen is already open.
  //
  // service_requests and chat_messages are both in the realtime publication,
  // but nothing subscribed to them outside an open chat — so a business with
  // the dashboard on screen saw nothing until it refetched, which only
  // happened on focus. If the screen was already focused, nothing happened at
  // all, and the app had to be closed and reopened.
  //
  // RLS applies to these events, so each account is only woken for rows it can
  // already see. The refetch is debounced because a single action can fire
  // several changes at once.
  useEffect(() => {
    if (!isSupabaseConfigured || authLoading) return;
    if (!customerProfile && !businessAccount && !isAdminUser && !myEmployment) return;

    let pending: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        pending = null;
        refreshRequests();
        refreshChatThreads();
      }, 300);
    };

    const channel = supabase
      .channel('my-work-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_requests' }, scheduleRefresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, scheduleRefresh)
      .subscribe();

    return () => {
      if (pending) clearTimeout(pending);
      supabase.removeChannel(channel);
    };
  }, [customerProfile, businessAccount, isAdminUser, myEmployment, authLoading, refreshRequests, refreshChatThreads]);

  // First load of the Messages list once someone is signed in.
  useEffect(() => {
    if (customerProfile || businessAccount) refreshChatThreads();
    else setChatThreads([]);
  }, [customerProfile, businessAccount, refreshChatThreads]);

  // Business listings, reviews and approved categories are public — anyone can
  // browse them regardless of login state.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    refreshBusinessListings();
    refreshReviews();
    refreshProposedCategories();
    refreshCategoryOverrides();
    supabase
      .from('app_settings')
      .select('instant_booking_on')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => setInstantBookingOn(!!data?.instant_booking_on));
  }, [refreshBusinessListings, refreshReviews, refreshProposedCategories, refreshCategoryOverrides]);

  // A business's own pending proposals only become visible to it once it is
  // signed in, and an admin only sees the full queue after signing in — so
  // re-fetch when either identity resolves.
  useEffect(() => {
    if (!isSupabaseConfigured || authLoading) return;
    if (businessAccount || isAdminUser) refreshProposedCategories();
  }, [businessAccount, isAdminUser, authLoading, refreshProposedCategories]);

  // Live updates: a saved/edited listing, or a newly-approved business, shows up
  // for browsing customers immediately without needing to reopen the app.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const channel = supabase
      .channel('public-listings-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'business_listings' }, () => {
        refreshBusinessListings();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'businesses' }, () => {
        refreshBusinessListings();
      })
      // An admin approving a proposed category publishes it to every device
      // straight away, which is the point of storing them server-side.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'proposed_categories' }, () => {
        refreshProposedCategories();
      })
      // Admin reordering a listing or moving a category lands on browsing
      // customers without them reopening the app.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'category_overrides' }, () => {
        refreshCategoryOverrides();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [refreshBusinessListings, refreshProposedCategories, refreshCategoryOverrides]);

  // Requests are only visible to their two participants, plus admins
  // (enforced by RLS) — fetch them once we know who's logged in. Admins get
  // every request back, not just their own, which is what powers the admin
  // case/chat viewer. Chat messages are fetched separately, per-thread, only
  // when a specific chat is opened (see refreshMessages).
  useEffect(() => {
    if (!isSupabaseConfigured || authLoading) return;
    if (customerProfile || businessAccount || isAdminUser) {
      refreshRequests();
    }
  }, [customerProfile, businessAccount, isAdminUser, authLoading, refreshRequests]);

  useEffect(() => {
    if (!isSupabaseConfigured || authLoading) return;
    if (businessAccount) refreshMyListings();
    else setMyListings([]);
  }, [businessAccount, authLoading, refreshMyListings]);

  const submitCustomerAccessCode = useCallback(async (code: string): Promise<{ error?: string }> => {
    const entered = code.trim();
    if (!entered) return { error: 'Enter the code you were given.' };
    // Checked on the server. The code is never sent to the app, so it cannot
    // be read out of the bundle — only asked about.
    const { data, error } = await supabase.rpc('check_access_code', {
      p_area: 'customer',
      p_code: entered,
    });
    if (error) return { error: 'Could not check that code. Check your connection and try again.' };
    if (data !== true) return { error: "That code isn't right. Check it and try again." };
    setCustomerAccessGranted(true);
    AsyncStorage.setItem(STORAGE_KEYS.customerAccessGranted, JSON.stringify(true));
    return {};
  }, []);

  const saveLegalAcceptance = useCallback((next: LegalAcceptance) => {
    setLegalAcceptance(next);
    AsyncStorage.setItem(STORAGE_KEYS.legalAcceptance, JSON.stringify(next));
  }, []);

  const acceptLegal = useCallback(() => {
    setAccountMustAcceptLegal(false);
    saveLegalAcceptance({
      version: LEGAL_LAST_UPDATED,
      acceptedAt: new Date().toISOString(),
      userId: authUserId ?? undefined,
    });
  }, [authUserId, saveLegalAcceptance]);

  // Puts the acceptance on the account's record. Anything that fails is left
  // for the next time the app opens: a bad connection must not shut people out.
  useEffect(() => {
    setAccountMustAcceptLegal(false);
    if (!isReady || !authUserId || !legalAcceptance || !hasAcceptedLegal) return;
    let current = true;
    (async () => {
      if (!legalAcceptance.userId) {
        // Accepted before signing in, so it belongs to this account. Saved
        // first, so nobody else who signs in on this phone can be given it.
        saveLegalAcceptance({ ...legalAcceptance, userId: authUserId });
      } else if (legalAcceptance.userId !== authUserId) {
        const { data, error } = await supabase
          .from('legal_acceptances')
          .select('version')
          .eq('user_id', authUserId)
          .eq('version', LEGAL_LAST_UPDATED)
          .maybeSingle();
        if (current && !error && !data) setAccountMustAcceptLegal(true);
      } else if (!legalAcceptance.recorded) {
        const { error } = await supabase.rpc('record_legal_acceptance', {
          p_version: legalAcceptance.version,
          p_accepted_at: legalAcceptance.acceptedAt,
        });
        if (current && !error) saveLegalAcceptance({ ...legalAcceptance, recorded: true });
      }
    })();
    return () => {
      current = false;
    };
  }, [isReady, authUserId, legalAcceptance, hasAcceptedLegal, saveLegalAcceptance]);

  const setMode = useCallback((next: UserMode | null) => {
    setModeState(next);
    // Admin is deliberately not persisted — closing the app while in admin
    // mode should land back on the side used before it next time, not
    // straight into (or in front of) the admin dashboard.
    if (next !== 'admin') AsyncStorage.setItem(STORAGE_KEYS.mode, JSON.stringify(next));
  }, []);

  // Anyone working through RockServ needs to hear about jobs, so they are asked
  // on reaching their side. Customers are asked once they have sent something.
  useEffect(() => {
    if (authUserId && (mode === 'company' || mode === 'employee' || mode === 'admin')) {
      registerForPushNotifications(authUserId, { ask: true });
    }
  }, [authUserId, mode]);

  const signInAdmin = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    const userId = data.session?.user.id;
    if (!userId) return { error: 'Sign in failed.' };
    const admin = await fetchIsAdmin(userId);
    if (!admin) return { error: 'This account is not authorized as an admin.' };
    return {};
  }, [fetchIsAdmin]);

  const logoutAdmin = useCallback(async () => {
    // Admin alerts carry on through admin_devices unless they were switched off.
    await unregisterPushToken();
    await supabase.auth.signOut();
    setModeState(null);
    AsyncStorage.setItem(STORAGE_KEYS.mode, JSON.stringify(null));
  }, []);

  const addRequest = useCallback(
    async (input: NewServiceRequest) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const customerId = sessionData.session?.user.id;
      if (!customerId) return { error: NOT_SIGNED_IN };
      const { data, error } = await supabase
        .from('service_requests')
        .insert({
          listing_id: input.companyId,
          customer_id: customerId,
          company_name: input.companyName,
          category_name: input.categoryName,
          type: input.type,
          customer_display_name: toDisplayName(input.contact.name),
          area: input.area,
          is_business_customer: !!input.isBusinessCustomer,
          job_details: input.jobDetails,
          preferred_date: input.preferredDate,
          preferred_for: input.preferredFor ?? null,
          scheduled_for: input.scheduledFor ?? null,
          scheduled_slot: input.scheduledSlot,
          status: input.status,
        })
        .select()
        .single();
      if (error || !data) return { error: saveError(error) };

      // Second write, deliberately: these are the fields the business must not
      // see yet, and they only exist in a table it cannot read from until the
      // customer accepts. If this insert fails the request is still real — the
      // customer can be reached through the in-app chat either way.
      await supabase.from('service_request_contacts').insert({
        request_id: data.id,
        customer_name: input.contact.name,
        company_name: input.contact.companyName ?? '',
        phone: input.contact.phone,
        address: input.contact.address,
      });

      // The job description opens the thread rather than sitting in a cramped
      // line above it. Sent as the customer, because that is who wrote it.
      if (input.jobDetails.trim()) {
        await supabase.from('chat_messages').insert({
          request_id: data.id,
          sender: 'customer',
          kind: 'text',
          text: input.jobDetails.trim(),
        });
      }

      sendPushForEvent(data.id as string, 'new_request');
      // Now the customer is waiting on a reply, so a notification obviously
      // helps them: this is when to ask.
      const { data: sess } = await supabase.auth.getSession();
      if (sess.session) registerForPushNotifications(sess.session.user.id, { ask: true });
      setRequests((prev) => [mapRequestRow(data, input.contact), ...prev]);
      return { id: data.id as string };
    },
    [mapRequestRow]
  );

  const updateRequestStatus = useCallback(async (id: string, status: ServiceRequest['status']) => {
    const { error } = await supabase.from('service_requests').update({ status }).eq('id', id);
    if (error) return { error: saveError(error) };
    if (status === 'accepted') sendPushForEvent(id, 'request_accepted');
    if (status === 'declined') sendPushForEvent(id, 'request_declined');
    setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    return {};
  }, []);

  const completeRequest = useCallback(async (id: string, jobValue: number) => {
    const { data: saved, error } = await supabase
      .from('service_requests')
      .update({ status: 'completed', job_value: jobValue, customer_confirmed: false })
      .eq('id', id)
      .select('commission')
      .maybeSingle();
    if (error) return { error: saveError(error) };
    // The database works out the commission.
    const commission = Number(saved?.commission ?? 0);
    sendPushForEvent(id, 'job_completed');
    setRequests((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, status: 'completed' as const, jobValue, commission, customerConfirmed: false } : r
      )
    );
    return {};
  }, []);

  const confirmCompletion = useCallback(async (id: string) => {
    const { error } = await supabase.from('service_requests').update({ customer_confirmed: true }).eq('id', id);
    if (error) return { error: saveError(error) };
    setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, customerConfirmed: true } : r)));
    return {};
  }, []);

  // For a job already accepted. The server gives any deposit back, then marks
  // the job cancelled and tells the customer.
  const cancelJob = useCallback(async (id: string): Promise<{ error?: string }> => {
    const { error } = await supabase.functions.invoke('cancel-job', { body: { requestId: id } });
    if (error) return { error: await edgeFunctionError(error, saveError()) };
    setRequests((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, status: 'declined' as const, cancelledAt: new Date().toISOString(), depositPaidAt: undefined }
          : r
      )
    );
    return {};
  }, []);

  // --- In-app payment (Stripe Connect) --------------------------------------
  // A business onboards once with Stripe, which collects the bank and identity
  // details RockServ has no business holding. After that, customers pay in the
  // app: Stripe takes the commission as an application fee and moves the rest
  // straight to the business. Nothing is invoiced afterwards because nothing
  // was ever owed.

  const refreshPaymentAccount = useCallback(async () => {
    if (!businessAccount) {
      setPaymentAccount(NO_PAYMENT_ACCOUNT);
      return;
    }
    const { data, error } = await supabase.functions.invoke<{
      chargesEnabled: boolean;
      payoutsEnabled: boolean;
      detailsSubmitted: boolean;
    }>('connect-status');
    if (error || !data) return;
    setPaymentAccount({
      // detailsSubmitted is the only reliable sign an account exists at all —
      // a brand new one reports false for everything else too.
      connected: data.detailsSubmitted || data.chargesEnabled,
      chargesEnabled: !!data.chargesEnabled,
      payoutsEnabled: !!data.payoutsEnabled,
      detailsSubmitted: !!data.detailsSubmitted,
    });
  }, [businessAccount]);

  const startPaymentSetup = useCallback(async (): Promise<{ error?: string }> => {
    const { data, error } = await supabase.functions.invoke<{ url: string }>('connect-onboard');
    if (error) return { error: await edgeFunctionError(error, 'Could not start payment setup.') };
    if (!data?.url) return { error: 'Could not start payment setup.' };
    // Stripe's own hosted flow, in the system browser. An account link is
    // single-use, so coming back here later mints a fresh one.
    await Linking.openURL(data.url);
    return {};
  }, []);

  const cancelDepositRequest = useCallback(async (requestId: string): Promise<{ error?: string }> => {
    const { error } = await supabase
      .from('service_requests')
      .update({ deposit_amount: null, deposit_requested_at: null })
      .eq('id', requestId);
    if (error) return { error: error.message };
    setRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, depositAmount: undefined, depositRequestedAt: undefined } : r))
    );
    return {};
  }, []);

  /**
   * How much commission each of these jobs has already handed over through the
   * app, and whether the balance itself was paid there.
   *
   * Two different questions, one query, because the invoices screen needs both.
   * Whether the balance was paid in RockServ decides what the job is labelled.
   * How much commission was collected decides what is still owed — and those
   * come apart when a customer pays the deposit in the app and then settles the
   * rest in cash. That job's commission is part paid, and billing the whole of
   * it again would charge the business twice for the same deposit.
   *
   * Chunked for the same reason as the contacts lookup: the id list travels in
   * the query string.
   */
  /**
   * Every payment across a set of jobs, grouped by job.
   *
   * The earnings screen needs whole rows, not a summary: what the customer
   * paid, what RockServ took, and therefore what the business actually
   * received — which is the number they care about and the one no single
   * column holds.
   *
   * Chunked for the same reason as the contacts lookup: the id list travels in
   * the query string.
   */
  const fetchPaymentsFor = useCallback(async (requestIds: string[]): Promise<Map<string, JobPayment[]>> => {
    const byRequest = new Map<string, JobPayment[]>();
    for (let i = 0; i < requestIds.length; i += 200) {
      const { data } = await supabase
        .from('job_payments')
        .select('id, request_id, kind, amount, commission, status, created_at, paid_at, refunded_at, refunded_amount, available_on, dispute_status')
        .in('request_id', requestIds.slice(i, i + 200));
      (data ?? []).forEach((row: any) => {
        const payment: JobPayment = {
          id: row.id,
          requestId: row.request_id,
          kind: row.kind,
          amount: Number(row.amount),
          commission: Number(row.commission),
          status: row.status,
          createdAt: row.created_at,
          paidAt: row.paid_at ?? undefined,
          refundedAt: row.refunded_at ?? undefined,
          refundedAmount: Number(row.refunded_amount ?? 0),
          availableOn: row.available_on ?? undefined,
          disputeStatus: row.dispute_status ?? undefined,
        };
        byRequest.set(row.request_id, [...(byRequest.get(row.request_id) ?? []), payment]);
      });
    }
    return byRequest;
  }, []);

  const fetchMoneyFor = useCallback(async (requestIds: string[]): Promise<Map<string, JobMoney>> => {
    const found = new Map<string, JobMoney>();
    const amount = (value: unknown) => (value == null ? undefined : Number(value));
    for (let i = 0; i < requestIds.length; i += 500) {
      const { data } = await supabase.rpc('job_money', { p_requests: requestIds.slice(i, i + 500) });
      ((data ?? []) as any[]).forEach((row) =>
        found.set(row.request_id, {
          price: amount(row.price),
          deposit: amount(row.deposit),
          depositPaid: Number(row.deposit_paid),
          paid: Number(row.paid),
          refunded: Number(row.refunded),
          leftToPay: Number(row.left_to_pay),
          commission: amount(row.commission),
          businessReceived: amount(row.business_received),
          businessDue: amount(row.business_due),
          dispute: row.dispute ?? undefined,
        })
      );
    }
    return found;
  }, []);

  const fetchJobPayments = useCallback(async (requestId: string): Promise<JobPayment[]> => {
    const { data, error } = await supabase
      .from('job_payments')
      .select('id, request_id, kind, amount, commission, status, created_at, paid_at, refunded_at, refunded_amount, available_on, dispute_status')
      .eq('request_id', requestId)
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    return data.map((row: any) => ({
      id: row.id,
      requestId: row.request_id,
      kind: row.kind,
      amount: Number(row.amount),
      commission: Number(row.commission),
      status: row.status,
      createdAt: row.created_at,
      paidAt: row.paid_at ?? undefined,
      refundedAt: row.refunded_at ?? undefined,
      refundedAmount: Number(row.refunded_amount ?? 0),
      availableOn: row.available_on ?? undefined,
      disputeStatus: row.dispute_status ?? undefined,
    }));
  }, []);

  const payForJob = useCallback(
    async (requestId: string, kind: 'deposit' | 'final'): Promise<{ error?: string; cancelled?: boolean }> => {
      const { data, error } = await supabase.functions.invoke<{
        clientSecret: string;
        amount: number;
        businessName: string;
      }>('create-job-payment', { body: { requestId, kind } });
      if (error) return { error: await edgeFunctionError(error, 'Could not start the payment.') };
      if (!data?.clientSecret) return { error: 'Could not start the payment.' };

      const init = await initPaymentSheet({
        merchantDisplayName: data.businessName || 'RockServ',
        paymentIntentClientSecret: data.clientSecret,
        // Cards only for now. Delayed methods settle days later, which would
        // mean telling a business a job was paid before the money exists.
        allowsDelayedPaymentMethods: false,
        // Needs a path. createURL('') yields a bare scheme with nothing after
        // it, which Stripe rejects as "Not a valid URL" — shown inside the card
        // sheet, above the pay button, with no way past it. Nothing handles
        // this path; it exists so the URL is well formed and so the phone knows
        // to reopen RockServ when a bank sends the payer back.
        returnURL: createURL('stripe-redirect'),
      });
      if (init.error) return { error: init.error.message };

      const result = await presentPaymentSheet();
      if (result.error) {
        // Backing out of the sheet is not a failure worth an error message.
        if (result.error.code === 'Canceled') return { cancelled: true };
        return { error: result.error.message };
      }

      // The sheet succeeding means the card was accepted, not that the row is
      // updated — the webhook does that. Refreshing here is what makes the
      // screen catch up, and it is safe if the webhook has not landed yet
      // because the job simply still reads as unpaid.
      await refreshRequests();
      // The server tells the business, once Stripe has said it was paid.
      return {};
    },
    [initPaymentSheet, presentPaymentSheet, refreshRequests]
  );

  // Stripe's own dashboard, for the things only Stripe knows: when a payout
  // landed, what the schedule is, why one is held. The link is single-use, so
  // it is minted on the tap rather than kept.
  const openPayoutsDashboard = useCallback(async (): Promise<{ error?: string }> => {
    const { data, error } = await supabase.functions.invoke<{ url: string }>('connect-dashboard-link');
    if (error) return { error: await edgeFunctionError(error, 'Could not open your Stripe dashboard.') };
    if (!data?.url) return { error: 'Could not open your Stripe dashboard.' };
    await Linking.openURL(data.url);
    return {};
  }, []);

  const refundJobPayment = useCallback(async (paymentId: string): Promise<{ error?: string }> => {
    const { error } = await supabase.functions.invoke('refund-job-payment', { body: { paymentId } });
    if (error) return { error: await edgeFunctionError(error, 'Could not refund that payment.') };
    return {};
  }, []);

  // Signing in as a business asks Stripe where that account stands. Onboarding
  // can be finished, abandoned halfway, or undone later by Stripe asking for
  // more documents, and the answer decides whether the business can be paid at
  // all — so it is read fresh rather than trusted from the last session.
  useEffect(() => {
    if (!businessAccount) {
      setPaymentAccount(NO_PAYMENT_ACCOUNT);
      return;
    }
    void refreshPaymentAccount();
  }, [businessAccount, refreshPaymentAccount]);


  const addReview = useCallback(async (requestId: string, companyId: string, rating: number, comment: string) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const customerId = sessionData.session?.user.id;
    if (!customerId) return { error: NOT_SIGNED_IN };
    const { data, error } = await supabase
      .from('reviews')
      .insert({ request_id: requestId, listing_id: companyId, customer_id: customerId, rating, comment })
      .select()
      .single();
    // One review per job. Reached when an earlier try saved but its answer was
    // lost on the way back.
    if (error?.code === '23505') return { error: 'You have already reviewed this job.' };
    // The database only takes a review from the job's own customer, once it is finished.
    if (error?.code === '42501') return { error: 'You can leave a review once the business marks the job as finished.' };
    if (error) return { error: saveError(error) };
    setReviews((prev) => [
      ...prev,
      { id: data.id, requestId: data.request_id, companyId: data.listing_id, rating: data.rating, comment: data.comment ?? '', createdAt: data.created_at },
    ]);
    return {};
  }, []);

  const sendMessage = useCallback(
    async (requestId: string, sender: ChatMessageSender, text: string) => {
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({ request_id: requestId, sender, kind: 'text', text })
        .select()
        .single();
      if (error) return { error: saveError(error) };
      sendPushForEvent(requestId, 'new_message');
      setMessages((prev) => [...prev, mapMessageRow(data)]);
      return {};
    },
    [mapMessageRow]
  );

  const sendQuote = useCallback(
    async (requestId: string, amount: number, more: { deposit?: number; extraWork?: string } = {}) => {
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({ request_id: requestId, sender: 'business', kind: 'quote', amount, deposit_amount: more.deposit ?? null, text: more.extraWork ?? null })
        .select()
        .single();
      if (error) return { error: saveError(error) };
      sendPushForEvent(requestId, 'quote_sent');
      setMessages((prev) => [...prev, mapMessageRow(data)]);
      return {};
    },
    [mapMessageRow]
  );

  // The picker hands back a file:// path on this device. Storing that meant
  // the other side received a URI that means nothing on their phone, which is
  // why every received image rendered as an empty box. Upload first, store
  // where it went. ChatPhoto turns that into a link.
  const sendImageMessage = useCallback(
    async (requestId: string, sender: ChatMessageSender, imageUri: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: NOT_SIGNED_IN };
      const { stored, error: uploadError } = await uploadChatPhoto(requestId, userId, imageUri);
      if (uploadError || !stored) return { error: saveError() };
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({ request_id: requestId, sender, kind: 'image', image_uri: stored })
        .select()
        .single();
      if (error) return { error: saveError(error) };
      sendPushForEvent(requestId, 'new_message');
      setMessages((prev) => [...prev, mapMessageRow(data)]);
      return {};
    },
    [mapMessageRow]
  );

  // Live chat. Without this a message only appeared after closing and
  // reopening the thread, because the list was populated once on open.
  // Scoped to a single request so a device isn't woken by every conversation
  // on the platform — which for an admin account would be all of them.
  const subscribeToThread = useCallback(
    (requestId: string, onMessage: (message: ChatMessage) => void) => {
      if (!isSupabaseConfigured) return () => {};
      const channel = supabase
        .channel(`chat-${requestId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `request_id=eq.${requestId}` },
          (payload) => onMessage(mapMessageRow(payload.new))
        )
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    },
    [mapMessageRow]
  );

  // Accepting a quote flips fields on the request, and the other side needs to
  // see that land — the customer's "Accepted" pill, and the business's newly
  // unlocked contact details.
  const subscribeToRequest = useCallback(
    (requestId: string, onChange: () => void) => {
      if (!isSupabaseConfigured) return () => {};
      const channel = supabase
        .channel(`request-${requestId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'service_requests', filter: `id=eq.${requestId}` },
          () => onChange()
        )
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    },
    []
  );

  const fetchQuoteTerms = useCallback(async (requestId: string, quoteId: string) => {
    const { data, error } = await supabase.functions.invoke<QuoteTerms>('accept-quote', { body: { requestId, quoteId } });
    if (error || !data) return { error: await edgeFunctionError(error, 'Could not load the quote. Please try again.') };
    return { terms: data };
  }, []);

  // Only the server can accept a quote. It checks the words are still the ones
  // on the screen, keeps a copy, and unlocks the contact details. With a
  // deposit that last part waits until Stripe says it has been paid.
  const acceptQuote = useCallback(
    async (requestId: string, quoteId: string, version: string, ticked: number) => {
      const { data, error } = await supabase.functions.invoke<{ booked: boolean }>('accept-quote', {
        body: { requestId, quoteId, version, ticked },
      });
      if (error) {
        const fallback = 'Could not accept the quote. Please try again.';
        try {
          const body = await (error as { context?: Response }).context?.json();
          return { error: (body?.error as string) ?? fallback, terms: body?.changed ? (body as QuoteTerms) : undefined };
        } catch {
          return { error: fallback };
        }
      }
      if (data?.booked) await refreshRequests();
      return { booked: !!data?.booked };
    },
    [refreshRequests]
  );

  const fetchAgreements = useCallback(async (requestId: string): Promise<Agreement[]> => {
    const { data } = await supabase
      .from('quote_acceptances')
      .select('quote_id, wording, accepted_at')
      .eq('request_id', requestId)
      .eq('status', 'booked');
    return (data ?? []).map((row) => ({ quoteId: row.quote_id, wording: row.wording, acceptedAt: row.accepted_at }));
  }, []);

  const [businessLegal, setBusinessLegal] = useState<BusinessLegal | null | undefined>(undefined);
  const businessId = businessAccount?.id;
  useEffect(() => {
    setBusinessLegal(undefined);
    if (!businessId) return;
    let current = true;
    supabase
      .from('business_legal_details')
      .select('legal_name, address, phone, email')
      .eq('business_id', businessId)
      .maybeSingle()
      .then(({ data, error }) => {
        // Not being able to look is not the same as not having filled it in.
        if (!current || error) return;
        setBusinessLegal(data ? { legalName: data.legal_name, address: data.address, phone: data.phone, email: data.email } : null);
      });
    return () => {
      current = false;
    };
  }, [businessId]);

  const saveBusinessLegal = useCallback(
    async (details: BusinessLegal): Promise<{ error?: string }> => {
      if (!businessId) return { error: NOT_SIGNED_IN };
      const { error } = await supabase.from('business_legal_details').upsert({
        business_id: businessId,
        legal_name: details.legalName,
        address: details.address,
        phone: details.phone,
        email: details.email,
        updated_at: new Date().toISOString(),
      });
      if (error) return { error: saveError(error) };
      setBusinessLegal(details);
      return {};
    },
    [businessId]
  );

  const [myOpeningHours, setMyOpeningHours] = useState<OpeningHours | null | undefined>(undefined);
  const hoursFor = useRef<string | undefined>(undefined);
  const refreshMyOpeningHours = useCallback(async (): Promise<{ error?: string }> => {
    if (!businessId) return { error: NOT_SIGNED_IN };
    const { data, error } = await supabase.from('business_hours').select('hours').eq('business_id', businessId).maybeSingle();
    if (error) return { error: 'Check your connection and try again.' };
    // Somebody else may have signed in while this was on its way.
    if (hoursFor.current === businessId) setMyOpeningHours((data?.hours as OpeningHours | undefined) ?? null);
    return {};
  }, [businessId]);
  useEffect(() => {
    hoursFor.current = businessId;
    setMyOpeningHours(undefined);
    if (businessId) void refreshMyOpeningHours();
  }, [businessId, refreshMyOpeningHours]);

  const saveOpeningHours = useCallback(
    async (hours: OpeningHours): Promise<{ error?: string }> => {
      if (!businessId) return { error: NOT_SIGNED_IN };
      const { error } = await supabase
        .from('business_hours')
        .upsert({ business_id: businessId, hours, updated_at: new Date().toISOString() });
      if (error) return { error: saveError(error) };
      setMyOpeningHours(hours);
      setOpeningHours((all) => new Map(all).set(businessId, hours));
      return {};
    },
    [businessId]
  );

  const createListing = useCallback(
    async (profile: Omit<CompanyProfile, 'id'>) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Not signed in.' };
      const { data, error } = await supabase
        .from('business_listings')
        .insert({
          business_id: userId,
          name: profile.name,
          category_ids: profile.categoryIds,
          tagline: profile.tagline,
          description: profile.description,
          phone: profile.phone,
          services: profile.services,
          available_now: !!profile.availableNow,
          live_booking_enabled: !!profile.liveBookingEnabled,
          booking_days: profile.bookingDays ?? [1, 2, 3, 4, 5],
          booking_start_minute: profile.bookingStartMinute ?? 540,
          booking_end_minute: profile.bookingEndMinute ?? 1020,
          booking_slot_minutes: profile.bookingSlotMinutes ?? 60,
        })
        .select('id')
        .single();
      if (error || !data) return { error: error?.message ?? 'Could not create listing.' };
      sendPushForEvent(null, 'listing_submitted');
      await refreshMyListings();
      refreshBusinessListings();
      return { id: data.id as string };
    },
    [refreshMyListings, refreshBusinessListings]
  );

  const adminCreateListing = useCallback(
    async (businessId: string, profile: Omit<CompanyProfile, 'id'>) => {
      const { data, error } = await supabase
        .from('business_listings')
        .insert({
          business_id: businessId,
          // Built by RockServ, so it needs no approval of its own.
          listing_status: 'approved',
          name: profile.name,
          category_ids: profile.categoryIds,
          tagline: profile.tagline,
          description: profile.description,
          phone: profile.phone,
          services: profile.services,
          available_now: !!profile.availableNow,
          live_booking_enabled: !!profile.liveBookingEnabled,
          booking_days: profile.bookingDays ?? [1, 2, 3, 4, 5],
          booking_start_minute: profile.bookingStartMinute ?? 540,
          booking_end_minute: profile.bookingEndMinute ?? 1020,
          booking_slot_minutes: profile.bookingSlotMinutes ?? 60,
        })
        .select('id')
        .single();
      if (error || !data) return { error: error?.message ?? 'Could not create listing.' };
      await refreshAdminListings();
      refreshBusinessListings();
      return { id: data.id as string };
    },
    [refreshAdminListings, refreshBusinessListings]
  );

  const approveListing = useCallback(
    async (id: string) => {
      const { error } = await supabase
        .from('business_listings')
        .update({ listing_status: 'approved', listing_rejection_reason: '' })
        .eq('id', id);
      if (error) return { error: error.message };
      await refreshAdminListings();
      refreshBusinessListings();
      return {};
    },
    [refreshAdminListings, refreshBusinessListings]
  );

  const rejectListing = useCallback(
    async (id: string, reason: string) => {
      const { error } = await supabase
        .from('business_listings')
        .update({ listing_status: 'rejected', listing_rejection_reason: reason })
        .eq('id', id);
      if (error) return { error: error.message };
      await refreshAdminListings();
      refreshBusinessListings();
      return {};
    },
    [refreshAdminListings, refreshBusinessListings]
  );

  // Hides one listing from customers without touching the business's others.
  const setListingPaused = useCallback(
    async (id: string, paused: boolean) => {
      const { error } = await supabase
        .from('business_listings')
        .update({ listing_status: paused ? 'paused' : 'approved' })
        .eq('id', id);
      if (error) {
        return {
          error: saveError(error),
        };
      }
      await refreshAdminListings();
      refreshBusinessListings();
      return {};
    },
    [refreshAdminListings, refreshBusinessListings]
  );

  const updateListing = useCallback(
    async (id: string, profile: Omit<CompanyProfile, 'id'>) => {
      const { error } = await supabase
        .from('business_listings')
        .update({
          name: profile.name,
          category_ids: profile.categoryIds,
          tagline: profile.tagline,
          description: profile.description,
          phone: profile.phone,
          services: profile.services,
          available_now: !!profile.availableNow,
          live_booking_enabled: !!profile.liveBookingEnabled,
          booking_days: profile.bookingDays ?? [1, 2, 3, 4, 5],
          booking_start_minute: profile.bookingStartMinute ?? 540,
          booking_end_minute: profile.bookingEndMinute ?? 1020,
          booking_slot_minutes: profile.bookingSlotMinutes ?? 60,
        })
        .eq('id', id);
      if (error) return { error: error.message };
      // Changing a listing that was turned down sends it back to be checked.
      if (myListings.find((l) => l.id === id)?.listingStatus === 'rejected') sendPushForEvent(null, 'listing_submitted');
      await refreshMyListings();
      refreshBusinessListings();
      if (isAdminUser) refreshAdminListings();
      return {};
    },
    [myListings, refreshMyListings, refreshBusinessListings, isAdminUser, refreshAdminListings]
  );

  const deleteListing = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('business_listings').delete().eq('id', id);
      if (error) return { error: error.message };
      await refreshMyListings();
      refreshBusinessListings();
      if (isAdminUser) refreshAdminListings();
      return {};
    },
    [refreshMyListings, refreshBusinessListings, isAdminUser, refreshAdminListings]
  );

  const uploadCoverPhoto = useCallback(
    async (listingId: string, localUri: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Not signed in.' };
      const { url, error } = await uploadBusinessMedia(userId, localUri, `${listingId}/cover.jpg`);
      if (error || !url) return { error: error ?? 'Upload failed.' };
      const { error: updateError } = await supabase
        .from('business_listings')
        .update({ cover_photo_url: url })
        .eq('id', listingId);
      if (updateError) return { error: updateError.message };
      await refreshMyListings();
      refreshBusinessListings();
      if (isAdminUser) refreshAdminListings();
      return {};
    },
    [refreshMyListings, refreshBusinessListings, isAdminUser, refreshAdminListings]
  );

  const fetchGalleryImages = useCallback(async (listingId: string): Promise<GalleryImage[]> => {
    const { data, error } = await supabase
      .from('business_gallery_images')
      .select('id, image_url')
      .eq('listing_id', listingId)
      .order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map((row) => ({ id: row.id, url: row.image_url }));
  }, []);

  const addGalleryImage = useCallback(async (listingId: string, localUri: string) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return { error: 'Not signed in.' };
    const path = `${listingId}/gallery/${Date.now()}-${Math.round(Math.random() * 10000)}.jpg`;
    const { url, error } = await uploadBusinessMedia(userId, localUri, path);
    if (error || !url) return { error: error ?? 'Upload failed.' };
    const { error: insertError } = await supabase
      .from('business_gallery_images')
      .insert({ listing_id: listingId, image_url: url, storage_path: `${userId}/${path}` });
    if (insertError) return { error: insertError.message };
    return {};
  }, []);

  const removeGalleryImage = useCallback(async (imageId: string) => {
    const { data: row } = await supabase
      .from('business_gallery_images')
      .select('storage_path')
      .eq('id', imageId)
      .maybeSingle();
    await supabase.from('business_gallery_images').delete().eq('id', imageId);
    if (row?.storage_path) {
      await supabase.storage.from('business-media').remove([row.storage_path]);
    }
  }, []);

  const signUpCustomer = useCallback(
    async (email: string, password: string, profile: Omit<CustomerProfile, 'id' | 'email'>, offers?: boolean) => {
      const { data: existing } = await supabase.auth.getSession();
      if (existing.session) {
        // Already logged in (e.g. as a business) — add a customer profile to the same account.
        const userId = existing.session.user.id;
        const sessionEmail = existing.session.user.email ?? email;
        // Upsert, not insert. This screen is reachable when the account has a
        // customer row that simply is not loaded — a half-finished signup, a
        // confirmation email opened later — and inserting again failed with a
        // duplicate key error that told the person nothing they could act on.
        // The row is keyed by their own id and RLS confines them to it, so the
        // worst an upsert can do is overwrite their own details with the ones
        // they just typed.
        const { error: insertError } = await supabase
          .from('customers')
          .upsert({ id: userId, email: sessionEmail, ...profile });
        if (insertError) return { error: insertError.message };
        setCustomerProfile({ id: userId, email: sessionEmail, ...profile });
        setMode('customer');
        return {};
      }
      const { data, error } = await supabase.auth.signUp({ email, password, options: offersAtSignUp(offers) });
      if (error) return { error: error.message };
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        return { error: 'An account with this email already exists. Please log in instead.' };
      }
      if (!data.session) {
        return { needsEmailConfirmation: true };
      }
      const { error: insertError } = await supabase
        .from('customers')
        .upsert({ id: data.session.user.id, email, ...profile });
      if (insertError) return { error: insertError.message };
      setCustomerProfile({ id: data.session.user.id, email, ...profile });
      setMode('customer');
      return {};
    },
    [setMode]
  );

  const signIn = useCallback(
    async (email: string, password: string, side: UserMode, stay?: boolean) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { error: error.message };
      const userId = data.session?.user.id;
      if (!userId) return { error: 'Sign in failed.' };
      const [customer, company, employee, admin] = await Promise.all([
        fetchCustomerProfile(userId),
        fetchBusinessAccount(userId),
        fetchMyEmployment(userId),
        fetchIsAdmin(userId),
      ]);
      const has: Record<UserMode, boolean> = { customer, company, employee, admin };
      const order: UserMode[] = ['company', 'employee', 'customer', 'admin'];
      setMode(stay || has[side] ? side : order.find((m) => has[m]) ?? side);
      return {};
    },
    [fetchCustomerProfile, fetchBusinessAccount, fetchMyEmployment, fetchIsAdmin, setMode]
  );

  // Ends the session for every side at once, and goes back to browsing. The
  // auth listener clears everything else this account had loaded.
  const signOut = useCallback(async () => {
    await unregisterPushToken();
    await supabase.auth.signOut();
    setCustomerProfile(null);
    setBusinessAccount(null);
    setMyEmployment(null);
    setAuthEmail(null);
    setMode(null);
  }, [setMode]);

  const saveCustomerProfile = useCallback(async (profile: CustomerProfile) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return { error: 'Not signed in.' };
    const { error } = await supabase.from('customers').update(profile).eq('id', userId);
    if (error) return { error: error.message };
    setCustomerProfile(profile);
    return {};
  }, []);

  const signUpBusiness = useCallback(
    async (email: string, password: string, account: Omit<BusinessAccount, 'id' | 'email'>, offers?: boolean) => {
      const { data: existing } = await supabase.auth.getSession();
      let userId: string;
      let sessionEmail: string;
      if (existing.session) {
        // Already logged in (e.g. as a customer) — add a business profile to the same account.
        userId = existing.session.user.id;
        sessionEmail = existing.session.user.email ?? email;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: offersAtSignUp(offers) });
        if (error) return { error: error.message };
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          return { error: 'An account with this email already exists. Please log in instead.' };
        }
        if (!data.session) {
          return { needsEmailConfirmation: true };
        }
        userId = data.session.user.id;
        sessionEmail = email;
      }
      // Upsert for the same reason as the customer side. Only these four
      // columns are written, so a repeat leaves approval status and the Stripe
      // account untouched.
      const { error: insertError } = await supabase
        .from('businesses')
        .upsert({ id: userId, email: sessionEmail, name: account.name, phone: account.phone });
      if (insertError) return { error: insertError.message };
      sendPushForEvent(null, 'business_applied');
      await fetchBusinessAccount(userId);
      setMode('company');
      refreshBusinessListings();
      return {};
    },
    [fetchBusinessAccount, refreshBusinessListings, setMode]
  );

  // Supabase mails the link; RESET_PASSWORD_REDIRECT is where it lands. That
  // URL has to be on the project's allow list or Supabase silently sends the
  // user to the site URL instead.
  const sendPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: RESET_PASSWORD_REDIRECT,
    });
    // Deliberately not reporting "no such account" upward — telling a stranger
    // which email addresses are registered is a free user list.
    if (error) return { error: error.message };
    return {};
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    setPasswordRecovery(false);
    return {};
  }, []);

  // Backing out of a reset has to end the session as well as clear the flag:
  // opening the emailed link signs the account in, so leaving it alone would
  // drop someone into the app without them ever proving they know a password.
  const cancelPasswordRecovery = useCallback(async () => {
    setPasswordRecovery(false);
    await supabase.auth.signOut();
  }, []);

  const addNotifySignup = useCallback((categoryId: string, contact: string) => {
    setNotifySignups((prev) => {
      const next: NotifySignup[] = [...prev, { categoryId, contact, createdAt: new Date().toISOString() }];
      AsyncStorage.setItem(STORAGE_KEYS.notifySignups, JSON.stringify(next));
      return next;
    });
  }, []);

  // Was AsyncStorage-only, which meant toggling a category live only ever
  // affected the admin's own device. Goes through the same server-side
  // override table as group moves so it reaches customers.
  const toggleCategoryStatus = useCallback(
    (id: string) => {
      const current = categories.find((c) => c.id === id);
      const nextStatus: Category['status'] = current?.status === 'live' ? 'coming-soon' : 'live';
      setCategoryOverrides((prev) => ({ ...prev, [id]: { ...prev[id], status: nextStatus } }));
      supabase
        .from('category_overrides')
        .upsert({ slug: id, status: nextStatus, updated_at: new Date().toISOString() }, { onConflict: 'slug' })
        .then(({ error }) => {
          if (error) refreshCategoryOverrides();
        });
    },
    [categories, refreshCategoryOverrides]
  );

  /**
   * Creates or edits a category for everyone. Saved in category_overrides,
   * which every app reads, so customers see it straight away. When the admin
   * is approving a business's suggestion, its proposal is marked approved too.
   */
  const saveCategory = useCallback(
    async (input: SaveCategoryInput): Promise<{ error?: string }> => {
      const name = input.name.trim();
      if (!name) return { error: 'Give the category a name.' };
      const slug =
        input.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (!slug) return { error: 'Use letters or numbers in the name.' };
      if (!input.id && categories.some((c) => c.id === slug)) {
        return { error: 'A category with that name already exists.' };
      }
      const row = {
        slug,
        name,
        description: input.description.trim(),
        icon: input.icon,
        group_id: input.groupId,
        status: input.live ? 'live' : 'coming-soon',
        updated_at: new Date().toISOString(),
        ...(input.needsCertificate === undefined ? {} : { needs_certificate: input.needsCertificate }),
      };
      setCategoryOverrides((prev) => ({
        ...prev,
        [slug]: {
          name,
          description: row.description,
          icon: input.icon,
          groupId: input.groupId,
          status: row.status as Category['status'],
          needsCertificate: input.needsCertificate,
        },
      }));
      let { error } = await supabase.from('category_overrides').upsert(row, { onConflict: 'slug' });
      if (error && error.message.includes('needs_certificate')) {
        // Round 9 SQL not run yet: save everything except the certificate switch.
        const { needs_certificate: _skip, ...rest } = row as any;
        ({ error } = await supabase.from('category_overrides').upsert(rest, { onConflict: 'slug' }));
      }
      if (error) {
        await refreshCategoryOverrides();
        return {
          error: error.message.includes('column')
            ? 'Categories can’t be edited right now. Please try again.'
            : error.message,
        };
      }
      if (input.proposalId) {
        await supabase
          .from('proposed_categories')
          .update({ status: 'approved', reviewed_at: new Date().toISOString() })
          .eq('id', input.proposalId);
        setProposedCategories((prev) =>
          prev.map((p) => (p.id === input.proposalId ? { ...p, status: 'approved' } : p))
        );
      }
      return {};
    },
    [categories, refreshCategoryOverrides]
  );

  const addCategory = useCallback((category: Category) => {
    setBaseCategories((prev) => {
      const next = [...prev, category];
      AsyncStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(next));
      return next;
    });
  }, []);

  const proposeCategory = useCallback(
    async (name: string): Promise<{ error?: string }> => {
      const trimmed = name.trim();
      if (!trimmed) return { error: 'Enter a category name.' };
      const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (!slug) return { error: 'Enter a category name using letters or numbers.' };

      const { data: sessionData } = await supabase.auth.getSession();
      const businessId = sessionData.session?.user.id;
      if (!businessId) return { error: 'Not signed in.' };

      if (baseCategories.some((c) => c.id === slug)) {
        return { error: 'That category already exists — you can pick it from the list above.' };
      }

      const { error } = await supabase
        .from('proposed_categories')
        .insert({ slug, name: trimmed, proposed_by: businessId });
      if (error) {
        // The unique index on slug is what stops two businesses proposing
        // the same trade twice; surface that as a normal outcome, not a bug.
        if (error.code === '23505') return { error: 'That category has already been suggested.' };
        return { error: error.message };
      }
      sendPushForEvent(null, 'category_proposed');
      await refreshProposedCategories();
      return {};
    },
    [baseCategories, refreshProposedCategories]
  );

  const reviewProposedCategory = useCallback(
    async (id: string, status: 'approved' | 'rejected') => {
      const { error } = await supabase
        .from('proposed_categories')
        .update({ status, reviewed_at: new Date().toISOString() })
        .eq('id', id);
      if (!error) {
        setProposedCategories((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
      }
    },
    []
  );

  const setCategoryGroup = useCallback(
    async (slug: string, groupId: CategoryGroupId) => {
      // Optimistic: the admin sees the move land immediately, and realtime
      // carries it to everyone else a moment later.
      setCategoryOverrides((prev) => ({ ...prev, [slug]: { ...prev[slug], groupId } }));
      const { error } = await supabase
        .from('category_overrides')
        .upsert({ slug, group_id: groupId, updated_at: new Date().toISOString() }, { onConflict: 'slug' });
      if (error) await refreshCategoryOverrides();
    },
    [refreshCategoryOverrides]
  );

  /**
   * Reorders one listing within a category by rewriting the priority of every
   * listing in that category.
   *
   * Priorities all start at 0, so nudging a single row is not enough to
   * establish an order — the whole category gets renumbered from its current
   * displayed sequence, which also repairs any ties left by earlier moves.
   * Demo businesses are skipped: they aren't database rows, so there is
   * nothing to write.
   */
  const moveListingInCategory = useCallback(
    async (listingId: string, categoryId: string, direction: 'up' | 'down' | 'top') => {
      const inCategory = rawBusinessListings
        .filter((l) => (l.category_ids ?? []).includes(categoryId))
        .sort((a, b) => (b.display_priority ?? 0) - (a.display_priority ?? 0));

      const from = inCategory.findIndex((l) => l.id === listingId);
      if (from === -1) return;
      const to = direction === 'top' ? 0 : direction === 'up' ? from - 1 : from + 1;
      if (to < 0 || to >= inCategory.length) return;

      const reordered = [...inCategory];
      const [moved] = reordered.splice(from, 1);
      reordered.splice(to, 0, moved);

      const updates = reordered.map((listing, index) => ({
        id: listing.id,
        priority: reordered.length - index,
      }));

      setRawBusinessListings((prev) =>
        prev.map((l) => {
          const update = updates.find((u) => u.id === l.id);
          return update ? { ...l, display_priority: update.priority } : l;
        })
      );

      await Promise.all(
        updates.map((u) =>
          supabase.from('business_listings').update({ display_priority: u.priority }).eq('id', u.id)
        )
      );
      await refreshBusinessListings();
    },
    [rawBusinessListings, refreshBusinessListings]
  );

  const approveProposedCategory = useCallback(
    (id: string) => reviewProposedCategory(id, 'approved'),
    [reviewProposedCategory]
  );

  const rejectProposedCategory = useCallback(
    (id: string) => reviewProposedCategory(id, 'rejected'),
    [reviewProposedCategory]
  );

  const refreshAdminBusinesses = useCallback(async () => {
    const BASE_COLUMNS =
      'id, name, email, phone, application_status, business_status, rejection_reason, created_at, verification_status, verification_note';
    const [bizResult, { data: listingRows }, { data: reqRows }, { data: flagRows }, docResult, strikeResult, { data: feeRows }, { data: freeRows }] =
      await Promise.all([
        supabase
          .from('businesses')
          .select(`${BASE_COLUMNS}, vetting_waived, paused_reason, closed_at`)
          .order('created_at', { ascending: false }),
        supabase.from('business_listings').select('id, business_id, category_ids'),
        supabase.from('service_requests').select('id, listing_id, status, commission, commission_paid'),
        supabase.from('business_flags').select('id, business_id, note, created_at'),
        supabase.from('business_documents').select('business_id, kind, status, expires_on'),
        supabase.from('job_reports').select('business_id').eq('kind', 'no_show').eq('status', 'upheld'),
        supabase.from('job_payments').select('request_id, kind, commission, commission_refunded').in('status', ['paid', 'refunded']),
        supabase.from('job_commission_rates').select('request_id').eq('free', true),
      ]);
    let { data: bizRows, error: bizError } = bizResult as { data: any[] | null; error: any };
    if (bizError) {
      // Round 9 SQL not run yet.
      ({ data: bizRows, error: bizError } = (await supabase
        .from('businesses')
        .select(BASE_COLUMNS)
        .order('created_at', { ascending: false })) as any);
    }
    if (bizError || !bizRows) return;
    let docRows = (docResult.data ?? []) as any[];
    if (docResult.error) {
      docRows = ((await supabase.from('business_documents').select('business_id, kind, status')).data ?? []) as any[];
    }
    const strikeRows = (strikeResult.data ?? []) as { business_id: string }[];
    const listings = listingRows ?? [];
    const requestsByListing = reqRows ?? [];
    // What was really taken out of each job's payments, less what went back.
    const feeByJob = new Map<string, number>();
    (feeRows ?? []).forEach((p) => feeByJob.set(p.request_id, (feeByJob.get(p.request_id) ?? 0) + Number(p.commission) - Number(p.commission_refunded)));
    // Free, or paid for even if refunded since: nothing more is coming on these.
    const settled = new Set([...(feeRows ?? []).filter((p) => p.kind === 'final'), ...(freeRows ?? [])].map((p) => p.request_id));
    const flagsByBusiness = flagRows ?? [];
    setAdminBusinesses(
      bizRows.map((b) => {
        const theirListings = listings.filter((l) => l.business_id === b.id);
        const theirListingIds = new Set(theirListings.map((l) => l.id));
        const categoryIds = Array.from(new Set(theirListings.flatMap((l) => l.category_ids ?? [])));
        const completed = requestsByListing.filter((r) => theirListingIds.has(r.listing_id) && r.status === 'completed');
        const jobsCompleted = completed.length;
        const commissionOwed = completed
          .filter((r) => !r.commission_paid && !settled.has(r.id))
          .reduce((sum, r) => sum + Math.max(0, (r.commission ?? 0) - (feeByJob.get(r.id) ?? 0)), 0);
        const commissionPaid = requestsByListing
          .filter((r) => theirListingIds.has(r.listing_id))
          // The few settled before every job was paid by card have no payment.
          .reduce((sum, r) => sum + (feeByJob.get(r.id) ?? (r.commission_paid ? r.commission ?? 0 : 0)), 0);
        return {
          id: b.id,
          businessName: b.name,
          contactEmail: b.email,
          contactPhone: b.phone,
          categoryIds,
          applicationStatus: b.application_status as ApplicationStatus,
          verificationStatus: (b.verification_status as VerificationStatus) ?? 'unverified',
          verificationNote: b.verification_note ?? '',
          businessStatus: b.business_status as AdminBusinessStatus,
          closedAt: b.closed_at ?? undefined,
          rejectionReason: b.rejection_reason ?? '',
          submittedAt: b.created_at,
          jobsCompleted,
          commissionOwed,
          commissionPaid,
          flags: flagsByBusiness
            .filter((f) => f.business_id === b.id)
            .map((f) => ({ id: f.id, note: f.note, createdAt: f.created_at })),
          vettingWaived: !!b.vetting_waived,
          pausedReason: b.paused_reason ?? null,
          documents: docRows
            .filter((d) => d.business_id === b.id)
            .map((d) => ({ kind: d.kind, status: d.status, expiresOn: d.expires_on ?? undefined })),
          strikes: strikeRows.filter((r) => r.business_id === b.id).length,
        };
      })
    );
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !isAdminAuthenticated) return;
    refreshAdminBusinesses();
    refreshAdminListings();
  }, [isAdminAuthenticated, refreshAdminBusinesses, refreshAdminListings]);

  const approveAdminApplication = useCallback(
    async (id: string) => {
      await supabase
        .from('businesses')
        .update({ application_status: 'approved', business_status: 'active', is_approved: true })
        .eq('id', id);
      // Approving the account approves whatever it set up while waiting, so a
      // new business's first listing needs no second tap. A listing whose
      // trade needs a certificate the business has not got stays waiting;
      // the business's other listings still go live.
      const business = adminBusinesses.find((b) => b.id === id);
      const { data: pendingRows } = await supabase
        .from('business_listings')
        .select('id, category_ids')
        .eq('business_id', id)
        .eq('listing_status', 'pending');
      const ready = ((pendingRows ?? []) as { id: string; category_ids: string[] | null }[])
        .filter((l) => listingCertificateCheck(business, l.category_ids ?? [], categories).ok)
        .map((l) => l.id);
      if (ready.length > 0) {
        await supabase
          .from('business_listings')
          .update({ listing_status: 'approved', listing_rejection_reason: '' })
          .in('id', ready);
      }
      refreshAdminBusinesses();
      refreshAdminListings();
      refreshBusinessListings();
    },
    [adminBusinesses, categories, refreshAdminBusinesses, refreshAdminListings, refreshBusinessListings]
  );

  const rejectAdminApplication = useCallback(
    async (id: string, reason: string) => {
      await supabase
        .from('businesses')
        .update({ application_status: 'rejected', rejection_reason: reason })
        .eq('id', id);
      refreshAdminBusinesses();
    },
    [refreshAdminBusinesses]
  );

  const suspendBusiness = useCallback(
    async (id: string) => {
      await supabase.from('businesses').update({ business_status: 'suspended' }).eq('id', id);
      refreshAdminBusinesses();
    },
    [refreshAdminBusinesses]
  );

  const reinstateBusiness = useCallback(
    async (id: string) => {
      await supabase.from('businesses').update({ business_status: 'active' }).eq('id', id);
      refreshAdminBusinesses();
    },
    [refreshAdminBusinesses]
  );

  const addComplaintFlag = useCallback(
    async (id: string, note: string) => {
      await supabase.from('business_flags').insert({ business_id: id, note });
      refreshAdminBusinesses();
    },
    [refreshAdminBusinesses]
  );

  /** What a business pays, and when it changes. Without an id, the signed-in business's own. */
  const fetchCommissionPlan = useCallback(async (businessId?: string): Promise<CommissionPlan | null> => {
    const { data, error } = await supabase.rpc('commission_plan', businessId ? { p_business_id: businessId } : {});
    if (error || !data) return null;
    const d = data as any;
    return {
      rateLow: Number(d.rate_low),
      rateHigh: Number(d.rate_high),
      threshold: Number(d.threshold),
      isStandard: !!d.is_standard,
      founder: !!d.founder,
      planUntil: d.plan_until ?? undefined,
      launched: !!d.launched,
      launchDate: d.launch_date ?? undefined,
      freeUntil: d.free_until ?? undefined,
      ownFreeUntil: d.own_free_until ?? undefined,
      founders: d.founders == null ? undefined : Number(d.founders),
    };
  }, []);

  const setCommissionPlan = useCallback(
    async (businessId: string, plan: 'standard' | 'founder' | 'custom', rates?: { low: number; high: number; until?: string }): Promise<{ error?: string }> => {
      const { error } = await supabase.rpc('set_commission_plan', {
        p_business: businessId,
        p_plan: plan,
        p_rate_low: rates?.low ?? null,
        p_rate_high: rates?.high ?? null,
        p_until: rates?.until ?? null,
      });
      return error ? { error: saveError(error) } : {};
    },
    []
  );

  /** The day RockServ opened to customers, null if it has not. Undefined if it could not be read. */
  const fetchLaunchDate = useCallback(async (): Promise<string | null | undefined> => {
    const { data, error } = await supabase.from('app_settings').select('launch_date').eq('id', 1).maybeSingle();
    if (error || !data) return undefined;
    return data.launch_date ?? null;
  }, []);

  const setLaunchDate = useCallback(async (day: string | null): Promise<{ error?: string }> => {
    const { error } = await supabase
      .from('app_settings')
      .update({ launch_date: day, updated_at: new Date().toISOString() })
      .eq('id', 1);
    return error ? { error: saveError(error) } : {};
  }, []);


  // --- Round 9: commission, cancellations, reports, vetting ----------------

  const fetchCommissionSummary = useCallback(async (businessId?: string): Promise<CommissionSummary | null> => {
    const { data, error } = await supabase.rpc('commission_summary', businessId ? { p_business_id: businessId } : {});
    if (error || !data) return null;
    const d = data as any;
    return {
      dueSince: d.due_since ?? null,
      paused: !!d.paused,
      owed: Number(d.owed ?? 0),
      items: ((d.items ?? []) as any[]).map((i) => ({
        requestId: i.request_id,
        caseNumber: Number(i.case_number),
        jobValue: Number(i.job_value ?? 0),
        owed: Number(i.owed ?? 0),
        listingName: i.listing_name ?? undefined,
      })),
      listings: ((d.listings ?? []) as any[]).map((l) => ({
        id: l.id,
        name: l.name ?? '',
        rate: l.rate == null ? null : Number(l.rate),
        status: l.status ?? 'approved',
        jobs: Number(l.jobs ?? 0),
        jobValue: Number(l.job_value ?? 0),
        monthValue: Number(l.month_value ?? 0),
      })),
      cardCommission: Number(d.card_commission ?? 0),
      cashCommissionPaid: Number(d.cash_commission_paid ?? 0),
      strikes: Number(d.strikes ?? 0),
    };
  }, []);

  const cancelRequest = useCallback(
    async (requestId: string) => {
      const { data, error } = await supabase.functions.invoke<{ refunded?: number }>(
        'cancel-request',
        { body: { requestId } }
      );
      if (error) return { error: await edgeFunctionError(error, 'Could not cancel. Please try again.') };
      await refreshRequests();
      return { refunded: data?.refunded ?? 0 };
    },
    [refreshRequests]
  );

  const mapReportRow = (row: any): JobReport => ({
    id: row.id,
    requestId: row.request_id,
    businessId: row.business_id ?? undefined,
    kind: row.kind,
    reason: row.reason ?? '',
    details: row.details ?? '',
    status: row.status,
    adminNote: row.admin_note ?? '',
    createdAt: row.created_at,
  });

  const reportJob = useCallback(
    async (requestId: string, kind: JobReportKind, reason: string, details: string): Promise<{ error?: string }> => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Please log in first.' };
      const { error } = await supabase
        .from('job_reports')
        .insert({ request_id: requestId, customer_id: userId, kind, reason, details: details.slice(0, 2000) });
      if (error) {
        if (error.code === '23505') return { error: 'You have already reported this. RockServ will be in touch.' };
        if (error.message.includes('job_reports')) return { error: 'Reporting is not switched on yet. Email RockServ at rockserv@gmail.com.' };
        return { error: error.message };
      }
      void sendPushForEvent(requestId, 'problem_reported');
      return {};
    },
    []
  );

  const fetchMyReports = useCallback(async (): Promise<JobReport[]> => {
    const { data, error } = await supabase.from('job_reports').select('*').order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map(mapReportRow);
  }, []);

  const fetchUnpaidJobs = useCallback(async (): Promise<UnpaidJob[]> => {
    const { data } = await supabase.rpc('admin_unpaid_jobs');
    return ((data ?? []) as any[]).map((row) => ({
      requestId: row.request_id,
      caseNumber: Number(row.case_number),
      companyName: row.company_name,
      customerName: row.customer_name || 'Customer',
      due: Number(row.due),
      dueSince: row.due_since,
      canPay: !!row.can_pay,
    }));
  }, []);

  const fetchMyOverdueJob = useCallback(async () => {
    const { data } = await supabase.rpc('my_overdue_job');
    const row = (data as any[] | null)?.[0];
    return row ? { requestId: row.request_id as string, companyName: row.company_name as string, due: Number(row.due) } : null;
  }, []);

  const fetchAdminAlerts = useCallback(async (): Promise<AdminAlert[]> => {
    const { data } = await supabase
      .from('admin_alerts')
      .select('key, title, body, request_id, created_at')
      .is('resolved_at', null)
      .order('created_at', { ascending: true });
    return (data ?? []).map((row) => ({ key: row.key, title: row.title, body: row.body, requestId: row.request_id ?? undefined, createdAt: row.created_at }));
  }, []);

  const closeAdminAlert = useCallback(async (key: string): Promise<{ error?: string }> => {
    const { error } = await supabase.from('admin_alerts').update({ resolved_at: new Date().toISOString() }).eq('key', key);
    return error ? { error: saveError(error) } : {};
  }, []);

  const fetchChatBlock = useCallback(async (requestId: string): Promise<ChatBlock> => {
    const { data } = await supabase.rpc('chat_block', { p_request_id: requestId });
    return (data as ChatBlock) ?? null;
  }, []);

  const setChatBlocked = useCallback(async (requestId: string, blocked: boolean): Promise<{ error?: string }> => {
    const { error } = blocked
      ? await supabase.rpc('block_chat', { p_request_id: requestId })
      : await supabase.rpc('unblock_chat', { p_request_id: requestId });
    if (error) return { error: saveError(error) };
    if (blocked) void sendPushForEvent(requestId, 'chat_alert');
    return {};
  }, []);

  const reportChat = useCallback(async (requestId: string, reason: string, details: string): Promise<{ error?: string }> => {
    const { error } = await supabase.rpc('report_chat', { p_request_id: requestId, p_reason: reason, p_details: details });
    if (error) return { error: saveError(error) };
    void sendPushForEvent(requestId, 'chat_alert');
    return {};
  }, []);

  const fetchOpenReports = useCallback(async (): Promise<JobReport[]> => {
    const { data, error } = await supabase
      .from('job_reports')
      .select('*')
      .eq('status', 'open')
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    const reports = data.map(mapReportRow);
    const ids = reports.map((r) => r.requestId);
    if (ids.length === 0) return reports;
    const { data: reqRows } = await supabase
      .from('service_requests')
      .select('id, case_number, company_name, customer_display_name, job_value, quoted_amount')
      .in('id', ids);
    return reports.map((r) => {
      const req = (reqRows ?? []).find((q: any) => q.id === r.requestId) as any;
      return {
        ...r,
        caseNumber: req?.case_number,
        companyName: req?.company_name,
        customerName: req?.customer_display_name || 'Customer',
        jobValue: req?.job_value ?? req?.quoted_amount ?? undefined,
      };
    });
  }, []);

  const resolveReport = useCallback(
    async (reportId: string, action: 'uphold' | 'resolve' | 'flag' | 'dismiss', note?: string) => {
      const { data, error } = await supabase.functions.invoke<{ strikes?: number; suspended?: boolean }>('resolve-report', {
        body: { reportId, action, note: note ?? '' },
      });
      if (error) return { error: await edgeFunctionError(error, 'Could not save that.') };
      await refreshAdminBusinesses();
      return { strikes: data?.strikes, suspended: data?.suspended };
    },
    [refreshAdminBusinesses]
  );

  const askForFairShare = useCallback(
    async (requestId: string): Promise<{ error?: string }> => {
      const { error } = await supabase.functions.invoke('settle-job', { body: { requestId, action: 'ask' } });
      if (error) return { error: await edgeFunctionError(error, saveError()) };
      await refreshRequests();
      return {};
    },
    [refreshRequests]
  );

  const settleJob = useCallback(
    async (requestId: string, keep: number): Promise<{ error?: string; refunded?: number; due?: number }> => {
      const { data, error } = await supabase.functions.invoke<{ refunded: number; due: number }>('settle-job', {
        body: { requestId, action: 'settle', keep },
      });
      if (error) return { error: await edgeFunctionError(error, saveError()) };
      await refreshRequests();
      return { refunded: data?.refunded, due: data?.due };
    },
    [refreshRequests]
  );

  const setVettingWaived = useCallback(
    async (businessId: string, waived: boolean): Promise<{ error?: string }> => {
      const { error } = await supabase.from('businesses').update({ vetting_waived: waived }).eq('id', businessId);
      if (error) return { error: saveError(error) };
      await refreshAdminBusinesses();
      return {};
    },
    [refreshAdminBusinesses]
  );

  const setDocumentExpiry = useCallback(
    async (documentId: string, expiresOn: string | null): Promise<{ error?: string }> => {
      const { error } = await supabase.from('business_documents').update({ expires_on: expiresOn }).eq('id', documentId);
      if (error) return { error: saveError(error) };
      await refreshAdminBusinesses();
      return {};
    },
    [refreshAdminBusinesses]
  );


  const setListingCommissionRate = useCallback(async (listingId: string, rate: number | null) => {
    // One rate for the whole job, however big.
    const { error } = await supabase.from('business_listings').update({ commission_rate: rate, commission_rate_high: rate }).eq('id', listingId);
    return error ? { error: saveError(error) } : {};
  }, []);

  const setBusinessFreeUntil = useCallback(async (businessId: string, iso: string | null) => {
    const { error } = await supabase.from('businesses').update({ commission_free_until: iso }).eq('id', businessId);
    return error ? { error: saveError(error) } : {};
  }, []);

  // --- Multi-account: manager side -----------------------------------------

  const refreshEmployees = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setEmployees([]);
      return;
    }
    const [{ data: staff }, { data: seatRow }, { data: reqRows }, { data: seats }] = await Promise.all([
      supabase.from('business_employees').select('*').eq('business_id', userId).order('created_at'),
      supabase.from('businesses').select('employee_seats').eq('id', userId).maybeSingle(),
      supabase
        .from('employee_access_requests')
        .select('*')
        .eq('business_id', userId)
        .order('created_at', { ascending: false })
        .limit(1),
      supabase.rpc('team_seats'),
    ]);
    setFreeSeats(Number((seats as any)?.free ?? 0));
    setEmployees((staff ?? []).map(mapEmployeeRow));
    setEmployeeSeats(seatRow?.employee_seats ?? 0);
    setMyEmployeeAccessRequest(reqRows && reqRows.length > 0 ? mapAccessRequestRow(reqRows[0]) : null);
  }, []);

  const inviteEmployee = useCallback(
    async (input: { name: string; email: string; phone: string }) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Not signed in.' };
      const code = generateInviteCode();
      const { error } = await supabase.from('business_employees').insert({
        business_id: userId,
        name: input.name,
        email: input.email,
        phone: input.phone,
        invite_code: code,
      });
      // The seat limit is a database trigger, so hitting it surfaces here
      // rather than being something the UI has to predict.
      if (error) return { error: error.message };
      await refreshEmployees();
      return { code };
    },
    [refreshEmployees]
  );

  const setEmployeeStatus = useCallback(
    async (id: string, status: EmployeeStatus) => {
      const { error } = await supabase.from('business_employees').update({ status }).eq('id', id);
      if (error) return { error: error.message };
      await refreshEmployees();
      return {};
    },
    [refreshEmployees]
  );

  const removeEmployee = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('business_employees').delete().eq('id', id);
      if (error) return { error: error.message };
      await refreshEmployees();
      return {};
    },
    [refreshEmployees]
  );

  const requestEmployeeAccess = useCallback(
    async (note: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Not signed in.' };
      const { error } = await supabase.from('employee_access_requests').insert({ business_id: userId, note });
      if (error) return { error: error.message };
      sendPushForEvent(null, 'employee_access_requested');
      await refreshEmployees();
      return {};
    },
    [refreshEmployees]
  );

  const assignRequestToEmployee = useCallback(
    async (requestId: string, employeeId: string | null, details: { notes: string; mapUrl: string }) => {
      const patch = employeeId
        ? {
            assigned_employee_id: employeeId,
            assignment_notes: details.notes,
            assignment_map_url: details.mapUrl,
            assigned_at: new Date().toISOString(),
          }
        : {
            assigned_employee_id: null,
            assignment_notes: '',
            assignment_map_url: '',
            assigned_at: null,
            employee_done: false,
            employee_done_at: null,
          };
      const { error } = await supabase.from('service_requests').update(patch).eq('id', requestId);
      if (error) return { error: error.message };
      if (employeeId) sendPushForEvent(requestId, 'job_assigned');
      await refreshRequests();
      return {};
    },
    [refreshRequests]
  );

  // --- Multi-account: employee side ----------------------------------------

  const signUpEmployee = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error: error.message };
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      return { error: 'An account with this email already exists. Log in instead.' };
    }
    if (!data.session) return { needsEmailConfirmation: true };
    return {};
  }, []);

  // Goes through an RPC because a freshly signed-up employee cannot see any
  // row in business_employees yet — there is nothing to match them on until
  // this claims the invite for them.
  const redeemEmployeeInvite = useCallback(
    async (code: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Sign in first, then enter your code.' };
      const { error } = await supabase.rpc('redeem_employee_invite', { code });
      if (error) return { error: error.message };
      await fetchMyEmployment(userId);
      setMode('employee');
      return {};
    },
    [fetchMyEmployment, setMode]
  );

  // Purely an internal flag for the manager. Completing the job — and with it
  // customer confirmation and commission — stays with the manager, and the
  // database enforces that rather than trusting this screen.
  const setEmployeeJobDone = useCallback(
    async (requestId: string, done: boolean) => {
      const { error } = await supabase.from('service_requests').update({ employee_done: done }).eq('id', requestId);
      if (error) return { error: error.message };
      await refreshRequests();
      return {};
    },
    [refreshRequests]
  );

  // Apple requires an in-app route to delete an account, and specifically
  // does not accept "email support". The work happens in a security-definer
  // function because ending the login means deleting the auth.users row, which
  // the anon key cannot do. Completed jobs survive as the other party's
  // invoice record with no person attached — see the schema for why.
  const deleteMyAccount = useCallback(async () => {
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return { error: error.message };
    await supabase.auth.signOut();
    setCustomerProfile(null);
    setBusinessAccount(null);
    setMyEmployment(null);
    setAuthEmail(null);
    setRequests([]);
    setMessages([]);
    setModeState(null);
    AsyncStorage.setItem(STORAGE_KEYS.mode, JSON.stringify(null));
    return {};
  }, []);

  // --- Multi-account: admin side -------------------------------------------

  const refreshEmployeeAccessRequests = useCallback(async () => {
    const { data, error } = await supabase
      .from('employee_access_requests')
      .select('*, businesses (name, email)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (!error && data) setEmployeeAccessRequests(data.map(mapAccessRequestRow));
  }, []);

  const fetchTeamSeats = useCallback(async (businessId: string): Promise<TeamSeats | null> => {
    const { data, error } = await supabase.rpc('team_seats', { p_business: businessId });
    if (error || !data) return null;
    const d = data as any;
    return { free: Number(d.free), paid: Number(d.paid), used: Number(d.used) };
  }, []);

  const setPaidSeats = useCallback(async (businessId: string, paid: number): Promise<{ error?: string }> => {
    const { error } = await supabase.rpc('set_paid_seats', { p_business: businessId, p_paid: paid });
    return error ? { error: saveError(error) } : {};
  }, []);

  const reviewEmployeeAccessRequest = useCallback(
    async (id: string, decision: { approve: boolean; seats?: number; note: string }) => {
      const target = employeeAccessRequests.find((r) => r.id === id);
      // This is what grants the seats; the request row is only the paper trail.
      if (decision.approve) {
        if (!target) return { error: 'That request has gone. Refresh and try again.' };
        const { error: seatError } = await setPaidSeats(target.businessId, decision.seats ?? 0);
        if (seatError) return { error: seatError };
      }
      const { error } = await supabase
        .from('employee_access_requests')
        .update({
          status: decision.approve ? 'approved' : 'rejected',
          seats_approved: decision.approve ? decision.seats ?? 0 : null,
          admin_note: decision.note,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) return { error: error.message };
      await refreshEmployeeAccessRequests();
      return {};
    },
    [employeeAccessRequests, refreshEmployeeAccessRequests, setPaidSeats]
  );

  // Free slots are worked out server-side: deciding them means reading the
  // business's own calendar, which customers cannot see and should not. They
  // learn that 11:00 is taken, never who by.
  const fetchAvailableSlots = useCallback(async (listingId: string) => {
    const { data, error } = await supabase.rpc('available_slots', { p_listing_id: listingId });
    if (error || !data) return [];
    return (data as any[]).map((row) => row.slot_at as string);
  }, []);

  // --- Business calendar ----------------------------------------------------

  const refreshCalendar = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setCalendarEntries([]);
      return;
    }
    const { data, error } = await supabase
      .from('calendar_entries')
      .select('*')
      .eq('business_id', userId)
      .order('starts_at');
    if (!error && data) {
      setCalendarEntries(
        data.map((row: any) => ({
          id: row.id,
          businessId: row.business_id,
          title: row.title ?? '',
          notes: row.notes ?? '',
          startsAt: row.starts_at,
          endsAt: row.ends_at,
        }))
      );
    }
  }, []);

  const addCalendarEntry = useCallback(
    async (entry: { title: string; notes: string; startsAt: string; endsAt: string }) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Not signed in.' };
      const { error } = await supabase.from('calendar_entries').insert({
        business_id: userId,
        title: entry.title,
        notes: entry.notes,
        starts_at: entry.startsAt,
        ends_at: entry.endsAt,
      });
      if (error) return { error: error.message };
      await refreshCalendar();
      return {};
    },
    [refreshCalendar]
  );

  const deleteCalendarEntry = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('calendar_entries').delete().eq('id', id);
      if (error) return { error: error.message };
      await refreshCalendar();
      return {};
    },
    [refreshCalendar]
  );

  const setRequestSchedule = useCallback(
    async (requestId: string, scheduledFor: string | null) => {
      const { error } = await supabase
        .from('service_requests')
        .update({ scheduled_for: scheduledFor })
        .eq('id', requestId);
      if (error) return { error: error.message };
      if (scheduledFor) sendPushForEvent(requestId, 'time_confirmed');
      await refreshRequests();
      return {};
    },
    [refreshRequests]
  );

  // Deliberately an RPC rather than a table read: admins have no select policy
  // on calendar_entries at all, so this is the only thing they can learn about
  // a business's diary — how full it is, never what is in it.
  const refreshBusySummary = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_busy_summary', { window_days: 90 });
    if (!error && data) {
      setBusySummary(
        (data as any[]).map((row) => ({
          businessId: row.business_id,
          busyHours: Number(row.busy_hours ?? 0),
          entryCount: Number(row.entry_count ?? 0),
        }))
      );
    }
  }, []);

  // --- Verification documents ------------------------------------------------

  const mapDocumentRow = useCallback(
    (row: any): BusinessDocument => ({
      id: row.id,
      businessId: row.business_id,
      kind: row.kind,
      filePath: row.file_path,
      originalName: row.original_name ?? '',
      status: row.status,
      adminNote: row.admin_note ?? '',
      uploadedAt: row.uploaded_at,
      expiresOn: row.expires_on ?? undefined,
    }),
    []
  );

  const refreshMyDocuments = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setMyDocuments([]);
      return;
    }
    const [{ data: docs }, { data: biz }] = await Promise.all([
      supabase.from('business_documents').select('*').eq('business_id', userId).order('uploaded_at'),
      supabase.from('businesses').select('verification_status').eq('id', userId).maybeSingle(),
    ]);
    setMyDocuments((docs ?? []).map(mapDocumentRow));
    setMyVerificationStatus((biz?.verification_status as VerificationStatus) ?? 'unverified');
  }, [mapDocumentRow]);

  const submitDocument = useCallback(
    async (kind: DocumentKind, localUri: string, fileName: string, contentType: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return { error: 'Not signed in.' };

      const { path, error: uploadError } = await uploadBusinessDocument(userId, localUri, fileName, contentType);
      if (uploadError || !path) return { error: uploadError ?? 'Upload failed.' };

      const { error } = await supabase.from('business_documents').insert({
        business_id: userId,
        kind,
        file_path: path,
        original_name: fileName,
      });
      if (error) return { error: error.message };

      // Submitting is the one verification move a business may make itself;
      // the trigger on businesses rejects anything further.
      await supabase.from('businesses').update({ verification_status: 'pending' }).eq('id', userId);
      sendPushForEvent(null, 'documents_submitted');
      await refreshMyDocuments();
      return {};
    },
    [refreshMyDocuments]
  );

  const removeDocument = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('business_documents').delete().eq('id', id);
      if (error) return { error: error.message };
      await refreshMyDocuments();
      return {};
    },
    [refreshMyDocuments]
  );

  const documentsForBusiness = useCallback(
    async (businessId: string) => {
      const { data } = await supabase
        .from('business_documents')
        .select('*')
        .eq('business_id', businessId)
        .order('uploaded_at');
      return (data ?? []).map(mapDocumentRow);
    },
    [mapDocumentRow]
  );

  // The bucket is private, so opening a document means a short-lived signed
  // link rather than a public URL.
  const openDocument = useCallback(async (filePath: string) => signedDocumentUrl(filePath), []);

  const setVerificationStatus = useCallback(
    async (businessId: string, status: VerificationStatus, note: string) => {
      const { error } = await supabase
        .from('businesses')
        .update({
          verification_status: status,
          verification_note: note,
          verified_at: status === 'verified' ? new Date().toISOString() : null,
        })
        .eq('id', businessId);
      if (error) return { error: error.message };
      await supabase
        .from('business_documents')
        .update({ status: status === 'verified' ? 'approved' : 'rejected', reviewed_at: new Date().toISOString() })
        .eq('business_id', businessId)
        .eq('status', 'pending');
      await refreshAdminBusinesses();
      return {};
    },
    [refreshAdminBusinesses]
  );

  const value = useMemo(
    () => ({
      isReady,
      hasAcceptedLegal,
      accountMustAcceptLegal,
      instantBookingOn,
      acceptLegal,
      customerAccessGranted,
      submitCustomerAccessCode,
      mode,
      setMode,
      isAdminAuthenticated,
      signInAdmin,
      logoutAdmin,
      reviews,
      addReview,
      messages,
      sendMessage,
      sendQuote,
      sendImageMessage,
      fetchQuoteTerms,
      acceptQuote,
      fetchAgreements,
      businessLegal,
      saveBusinessLegal,
      myOpeningHours,
      refreshMyOpeningHours,
      saveOpeningHours,
      requests,
      addRequest,
      updateRequestStatus,
      completeRequest,
      confirmCompletion,
      cancelJob,
      paymentAccount,
      startPaymentSetup,
      refreshPaymentAccount,
      cancelDepositRequest,
      fetchJobPayments,
      fetchPaymentsFor,
      fetchMoneyFor,
      openPayoutsDashboard,
      payForJob,
      refundJobPayment,
      myListings,
      myListingIds,
      refreshMyListings,
      createListing,
      updateListing,
      deleteListing,
      uploadCoverPhoto,
      fetchGalleryImages,
      fetchAvailableSlots,
      addGalleryImage,
      removeGalleryImage,
      businessListings,
      refreshRequests,
      refreshMessages,
      subscribeToThread,
      subscribeToRequest,
      customerProfile,
      businessAccount,
      authEmail,
      authLoading,
      signUpCustomer,
      signIn,
      signOut,
      saveCustomerProfile,
      signUpBusiness,
      sendPasswordReset,
      passwordRecovery,
      updatePassword,
      cancelPasswordRecovery,
      notifySignups,
      addNotifySignup,
      categories,
      toggleCategoryStatus,
      addCategory,
      saveCategory,
      chatThreads,
      chatThreadsAvailable,
      unreadMessages,
      refreshChatThreads,
      markChatRead,
      proposeCategory,
      myProposedCategories,
      pendingCategories,
      approveProposedCategory,
      rejectProposedCategory,
      setCategoryGroup,
      moveListingInCategory,
      adminBusinesses,
      refreshAdminBusinesses,
      adminListings,
      refreshAdminListings,
      approveListing,
      rejectListing,
      adminCreateListing,
      approveAdminApplication,
      rejectAdminApplication,
      suspendBusiness,
      reinstateBusiness,
      addComplaintFlag,
      fetchCommissionPlan,
      setCommissionPlan,
      fetchLaunchDate,
      setLaunchDate,
      fetchCommissionSummary,
      cancelRequest,
      reportJob,
      fetchMyReports,
      fetchOpenReports,
      fetchUnpaidJobs,
      fetchMyOverdueJob,
      fetchAdminAlerts,
      closeAdminAlert,
      fetchChatBlock,
      setChatBlocked,
      reportChat,
      resolveReport,
      askForFairShare,
      settleJob,
      setVettingWaived,
      setDocumentExpiry,
      setListingCommissionRate,
      setListingPaused,
      setBusinessFreeUntil,
      myDocuments,
      myVerificationStatus,
      refreshMyDocuments,
      submitDocument,
      removeDocument,
      documentsForBusiness,
      openDocument,
      setVerificationStatus,
      employees,
      employeeSeats,
      freeSeats,
      fetchTeamSeats,
      setPaidSeats,
      refreshEmployees,
      inviteEmployee,
      setEmployeeStatus,
      removeEmployee,
      requestEmployeeAccess,
      myEmployeeAccessRequest,
      assignRequestToEmployee,
      myEmployment,
      signUpEmployee,
      redeemEmployeeInvite,
      setEmployeeJobDone,
      deleteMyAccount,
      employeeAccessRequests,
      refreshEmployeeAccessRequests,
      reviewEmployeeAccessRequest,
      calendarEntries,
      refreshCalendar,
      addCalendarEntry,
      deleteCalendarEntry,
      setRequestSchedule,
      busySummary,
      refreshBusySummary,
    }),
    [
      isReady,
      hasAcceptedLegal,
      accountMustAcceptLegal,
      instantBookingOn,
      acceptLegal,
      customerAccessGranted,
      submitCustomerAccessCode,
      mode,
      setMode,
      isAdminUser,
      signInAdmin,
      logoutAdmin,
      reviews,
      addReview,
      messages,
      sendMessage,
      sendQuote,
      sendImageMessage,
      fetchQuoteTerms,
      acceptQuote,
      fetchAgreements,
      businessLegal,
      saveBusinessLegal,
      myOpeningHours,
      refreshMyOpeningHours,
      saveOpeningHours,
      requests,
      addRequest,
      updateRequestStatus,
      completeRequest,
      confirmCompletion,
      cancelJob,
      paymentAccount,
      startPaymentSetup,
      refreshPaymentAccount,
      cancelDepositRequest,
      fetchJobPayments,
      fetchPaymentsFor,
      fetchMoneyFor,
      openPayoutsDashboard,
      payForJob,
      refundJobPayment,
      myListings,
      myListingIds,
      refreshMyListings,
      createListing,
      updateListing,
      deleteListing,
      uploadCoverPhoto,
      fetchGalleryImages,
      fetchAvailableSlots,
      addGalleryImage,
      removeGalleryImage,
      businessListings,
      refreshRequests,
      refreshMessages,
      subscribeToThread,
      subscribeToRequest,
      customerProfile,
      businessAccount,
      authEmail,
      authLoading,
      signUpCustomer,
      signIn,
      signOut,
      saveCustomerProfile,
      signUpBusiness,
      sendPasswordReset,
      passwordRecovery,
      updatePassword,
      cancelPasswordRecovery,
      notifySignups,
      addNotifySignup,
      categories,
      toggleCategoryStatus,
      addCategory,
      saveCategory,
      chatThreads,
      chatThreadsAvailable,
      unreadMessages,
      refreshChatThreads,
      markChatRead,
      proposeCategory,
      myProposedCategories,
      pendingCategories,
      approveProposedCategory,
      rejectProposedCategory,
      setCategoryGroup,
      moveListingInCategory,
      adminBusinesses,
      refreshAdminBusinesses,
      adminListings,
      refreshAdminListings,
      approveListing,
      rejectListing,
      adminCreateListing,
      approveAdminApplication,
      rejectAdminApplication,
      suspendBusiness,
      reinstateBusiness,
      addComplaintFlag,
      fetchCommissionPlan,
      setCommissionPlan,
      fetchLaunchDate,
      setLaunchDate,
      fetchCommissionSummary,
      cancelRequest,
      reportJob,
      fetchMyReports,
      fetchOpenReports,
      fetchUnpaidJobs,
      fetchMyOverdueJob,
      fetchAdminAlerts,
      closeAdminAlert,
      fetchChatBlock,
      setChatBlocked,
      reportChat,
      resolveReport,
      askForFairShare,
      settleJob,
      setVettingWaived,
      setDocumentExpiry,
      setListingCommissionRate,
      setListingPaused,
      setBusinessFreeUntil,
      myDocuments,
      myVerificationStatus,
      refreshMyDocuments,
      submitDocument,
      removeDocument,
      documentsForBusiness,
      openDocument,
      setVerificationStatus,
      employees,
      employeeSeats,
      freeSeats,
      fetchTeamSeats,
      setPaidSeats,
      refreshEmployees,
      inviteEmployee,
      setEmployeeStatus,
      removeEmployee,
      requestEmployeeAccess,
      myEmployeeAccessRequest,
      assignRequestToEmployee,
      myEmployment,
      signUpEmployee,
      redeemEmployeeInvite,
      setEmployeeJobDone,
      deleteMyAccount,
      employeeAccessRequests,
      refreshEmployeeAccessRequests,
      reviewEmployeeAccessRequest,
      calendarEntries,
      refreshCalendar,
      addCalendarEntry,
      deleteCalendarEntry,
      setRequestSchedule,
      busySummary,
      refreshBusySummary,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

