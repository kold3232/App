# RockServ — what's outstanding

Everything known to be unfinished, wrong, or undeployed, with enough context to
pick each one up cold. Kept here rather than in a tracker because the team is
small and this file travels with the code.

Written 22 December 2026. Anything dated is a statement about what was true
then — check before trusting it.

---

## 1. Deploying

The database and the server functions go live by themselves when a pull request
is merged into `main` (`.github/workflows/deploy.yml`). The first run also
applies anything from the end of `schema.sql` that was never pasted in by hand.

Still done by hand:

- **The app**: `npx eas-cli update --channel production --platform ios --message "what changed"`
- **The nudge schedule**, once: `supabase/cron/nudge-stale-requests.sql`, with
  `<PROJECT_REF>` and `<SERVICE_ROLE_KEY>` filled in. Not committed with the key
  in it. Check with `select * from cron.job;`

Customer access code: change it by re-running the insert with a new value; open
the customer side to everyone with
`delete from public.app_access_codes where area = 'customer';`

---

## 2. Broken or unproven

### Push notifications have never been confirmed delivering

Oldest open problem. The code is all there (`src/lib/push.ts`,
`supabase/functions/send-push/`), but no notification has ever been verified
arriving on a device.

This now matters more than it used to: the business half of the nudge feature is
a push. If push does not work, a business is never reminded about a job they are
ignoring, and only the customer-facing half of that feature does anything.

Worth testing properly end to end before building anything else that depends on
notifications.

### Password reset has never been tested

Needs `rockserv://reset-password` added in Supabase → Authentication → URL
Configuration. Until that is set, the emailed link will not come back into the
app. The screen (`src/screens/auth/ResetPasswordScreen.tsx`) and the deep-link
handling in `AppContext` are written but unexercised.

### The verified badge is a promise the app does not keep

Businesses upload documents (`VerificationScreen`), admins approve or reject
them (`AdminBusinessDetailScreen`), and the admin screen tells the admin
"They now carry the verified badge."

They do not. The `Company` type has no verification field, so no customer
anywhere in the app ever sees a badge.

Two honest options: build the customer-facing half (a column, a field on the
type, a tick on the listing card and profile) or change the admin copy so it
stops claiming something untrue. The first is a few hours and is the only trust
signal that works before there are reviews.

### Admins get a notification for every job event

`supabase/functions/send-push/index.ts:291-302` sends every admin a copy of
every job event — new request, message, quote, acceptance, scheduling, deposit,
completion, payment. Working as designed, and deliberately left alone in
October.

It will not scale. At even ten jobs a day it becomes a firehose and the app gets
muted, which costs the notifications that do matter. When that starts to bite,
cut the admin copy to the queue events plus `job_paid`.

Worth a periodic check that nobody in the `admins` table is a tester or a
business, since those notifications carry customer names, business names and
case numbers:

```sql
select a.id, u.email from public.admins a join auth.users u on u.id = a.id;
```

---

## 3. The product gap that matters most

### One request should reach several businesses

A customer has to pick a business before they can ask anything: category → list
→ one business → request. But a customer with a leaking tap does not know which
of six plumbers to choose, and at launch none of them have reviews to choose on.
The decision the app forces is one the customer cannot make.

Describe the job once, it goes to the plumbers covering the area, quotes come
back, they pick. That is what turns RockServ from a directory with chat into
something that does work for the customer, and it is what makes the commission
defensible — a won job rather than a listing.

The data model mostly supports it: a request is one row per listing, so one form
can create several. The work is in the customer screens (a compare view instead
of a single thread) and in capping the fan-out so six businesses are not all
quoting a £40 job.

Related: `src/screens/customer/MyRequestsScreen.tsx` already has "Try another
business", which sends an unanswered job to someone else one at a time. That is
the manual version of this.

---

## 4. Smaller things

- **Booking hours have no breaks.** One unbroken window per day, the same every
  working day (`ListingEditorScreen`, "Instant booking"). A business that stops
  13:00–14:00, or works Saturday mornings only, cannot express it.
- **Booking hours only affect instant booking.** With the switch off — the
  default — the hours do nothing, and a quote request can arrive at 3am on a
  Sunday. Deliberate, but it is not what a business expects when they set hours.
- **`booking_horizon_days` has no UI.** Stuck at 14 days for everyone.
- **No visible build or update stamp.** Nobody can tell what version they are
  running, which made "my friend hasn't got the update" impossible to diagnose.
  A line in Settings reading the update ID and published date from
  `expo-updates` turns that from a guess into a glance.
- **`react-native-web` is still a dependency.** Web bundling breaks on Stripe's
  `CardField`, so every OTA update needs `--platform ios`. Removing it would
  drop the flag — and the risk of forgetting it and shipping nothing.
- **Response-time badge needs three replies per listing** before it appears, so
  it will show nothing until jobs have been through the new column.

## 5. Offered, never started

Raised at some point and neither accepted nor rejected:

- Structured intake forms per trade (builders, painters, carpenters, tilers)
- A branded quote card with the business's logo
- Unread message badges
- PDF upload in chat
- A minimum job value well above Stripe's £0.30. At 30p, Stripe's own fee eats
  nearly the whole charge and the commission is 3p. Anything under about £5 is
  barely worth processing. Commercial decision, not a technical one.

---

## Sending the app to phones

```bash
git pull origin main
npx eas-cli update --channel production --platform ios --message "what changed"
```

`--platform ios` is required on every update until `react-native-web` goes.

An OTA update only reaches builds with a matching native fingerprint
(`runtimeVersion: {policy: "fingerprint"}`). A phone on an older build will
never see it, however many times the app is force-closed. Compare
`npx eas-cli update:list --branch production` against
`npx eas-cli build:list --platform ios` when an update appears not to land.
