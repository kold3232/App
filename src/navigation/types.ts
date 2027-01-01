// prefillFromRequestId threads a job the customer already described through
// the browse flow, so "try another business" does not make them type it twice.
// It carries the request id rather than the text itself: the screen that needs
// it reads the request out of context, and nothing long travels in a route.
export type BrowseStackParamList = {
  CategoryList: undefined;
  CategoryGroup: { groupId: import('../types').CategoryGroupId };
  CompanyList: { categoryId: string; prefillFromRequestId?: string };
  CompanyDetail: { companyId: string; prefillFromRequestId?: string };
  RequestQuote: { companyId: string; prefillFromRequestId?: string };
  InstantBook: { companyId: string };
  ComingSoon: { categoryId: string };
};

export type CustomerTabParamList = {
  Browse: undefined;
  MyRequests: { openRequestId?: string } | undefined;
  Messages: { openRequestId?: string } | undefined;
  Profile: undefined;
};

export type CompanyTabParamList = {
  Dashboard: { openRequestId?: string } | undefined;
  Calendar: undefined;
  Earnings: undefined;
  MyListing: undefined;
  Settings: undefined;
};

export type EmployeeStackParamList = {
  EmployeeJobs: undefined;
  Account: undefined;
};

// businessId is set only when an admin opens the editor on someone else's
// listing; without it the editor works on the signed-in business's own.
export type ListingEditorParams = { listingId?: string; businessId?: string };

export type CompanyStackParamList = {
  CompanyTabs: undefined;
  ListingEditor: ListingEditorParams | undefined;
  Team: undefined;
  Verification: undefined;
  Payments: undefined;
  OpeningHours: undefined;
};

export type AdminTabParamList = {
  Queue: undefined;
  Businesses: undefined;
  Cases: undefined;
  Categories: undefined;
  Insights: undefined;
};

export type AdminBusinessesStackParamList = {
  BusinessesList: undefined;
  BusinessDetail: { businessId: string };
  Notice: undefined;
  ListingEditor: ListingEditorParams | undefined;
};

