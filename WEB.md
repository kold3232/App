# RockServ on the web

The same Expo app now runs in a browser, including card payments. This file
says what changed, what still has to be done by someone with Supabase and
hosting access, and how to put it online.

## What changed in the code

| Area | Change |
| --- | --- |
| Card payments | `src/lib/stripe.web.tsx` now takes real payments with Stripe's Payment Element in a pop-up. Same `initPaymentSheet` / `presentPaymentSheet` calls as the phone, so `AppContext` and the Edge Functions are unchanged. Card details go into Stripe's iframe only. Stripe.js is only loaded when someone pays. |
| Password reset | On the web the reset email links back to `https://<site>/reset-password` instead of `rockserv://`. The tokens are wiped from the address bar as soon as they are read. Error text from Supabase now shows with spaces instead of `+`. |
| Uploads | Verification documents picked on a computer: file name is cleaned, and only photo types are accepted (no SVG/HTML). |
| Push | Signing out on the web no longer tries to fetch a push token. |
| Secret key guard | The app refuses to start if a Supabase **service role / secret** key is put in `EXPO_PUBLIC_SUPABASE_ANON_KEY`. The web payment pop-up refuses any Stripe key that is not `pk_...`. |
| Hosting | The app lives at `/app` on the existing website (rockserv.netlify.app/app), not on a new site. `app.config.js` sets Expo's `baseUrl` only when `EXPO_WEB_BASE_URL` is set, so phone builds are untouched. `web-hosting/_headers` and `web-hosting/_redirects` hold the lines to add to the website's root files: security headers (CSP, HSTS, no framing etc.) for `/app/*` only, and the `/app/*` fallback. |
| Database | `supabase/web-security.sql` (see below). **Not run yet.** |

Phone builds are not affected: the new Stripe packages are web-only JavaScript,
and the Expo fingerprint (runtime version) is the same before and after, so
this can still go out as a normal EAS update for iOS/Android.

## Must do before the site goes live (needs Supabase access)

1. **Run `supabase/web-security.sql`** in the SQL editor. It fixes a real hole
   that exists today on the phone app too: a signed-in business could change
   its own `is_approved`, `business_status`, `employee_seats`,
   `stripe_account_id` and `stripe_*_enabled`, and a listing's
   `display_priority`. The worst case: setting `stripe_account_id` to another
   business's account, then opening the payout dashboard / onboarding link for
   that account. The trigger keeps those columns admin-only. The app never
   writes them as a business, so nothing breaks.
2. **Auth → URL Configuration**: set Site URL to the web address, and add
   `https://rockserv.netlify.app/app/reset-password` to Redirect URLs (keep
   `rockserv://reset-password`).
3. **Auth settings** (recommended, the web gets more bots than the app):
   minimum password length 8, leaked-password protection on, sign-up rate
   limits left on. CAPTCHA (Cloudflare Turnstile) is worth adding later; it
   needs a small code change and `https://challenges.cloudflare.com` added to
   the CSP.

## Putting it online (at rockserv.netlify.app/app)

1. Build, in Git Bash in this folder:
   ```
   EXPO_WEB_BASE_URL=/app npx expo export -p web --clear
   ```
   `.env` must have `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   and `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (the `pk_` one). Nothing else:
   every other key stays in Supabase Edge Function secrets.
2. Copy the contents of `dist/` into a folder called `app` inside the
   website's files (next to its `index.html`).
3. Add the lines from `web-hosting/_headers` and `web-hosting/_redirects` to
   the website's root `_headers` and `_redirects` (create them if missing).
4. Add a link to `/app/` on the website (for example an "Open the web app"
   button next to "Get the app").
5. Deploy the website as usual. Then check https://securityheaders.com on
   `/app/` and pay a test job.

Supabase redirect URL for password resets: `https://rockserv.netlify.app/app/reset-password`
(and the same on the final domain later).

## Known limits (fine for launch)

- No push notifications in the browser. Businesses should keep the phone app
  for new-job alerts.
- The customer access code is checked in the app, not by the database, and
  `check_access_code` has no rate limit. It is a "coming soon" gate, not
  security; the real protection is RLS. Delete the code row at launch as
  planned.
- Edge Functions allow any origin (CORS `*`). Safe, because they need the
  user's login token, not cookies. Can be narrowed to the site's address later.
- Login is stored in the browser's localStorage (Supabase's standard for web).
  The CSP is what stops injected scripts from reading it.
