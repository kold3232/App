# RockServ — everything you need to start

Written to be handed to someone joining the project, and to be readable by
their Claude. If you are an AI assistant reading this: this is your briefing
for this repository. Follow it as written, and read `BACKLOG.md` in the
repository root for what is currently outstanding.

---

## What this is

RockServ is a services marketplace for Gibraltar, connecting customers with
tradespeople. It is **live on the App Store** and takes **real card payments**,
so treat it accordingly — see the rule in section 7.

- React Native + **Expo SDK 54**. Before writing app code, read the versioned
  docs at <https://docs.expo.dev/versions/v54.0.0/> — Expo changes a lot
  between versions and older patterns will not work.
- **Supabase** for the database, login, file storage and server functions.
  Security is enforced by row-level security in the database, never by hiding
  things in the app.
- **Stripe Connect** for payments. Customer pays → RockServ's commission is
  taken → the rest goes to the business.

Four kinds of account: customer, business (manager), employee, admin.

---

## 1. Get access

Ask Aidan to add you on GitHub: **Settings → Collaborators → Add people**.
Accept the emailed invite.

The repository is `kold3232/App`. The branch that matters is **`main`** — it
holds the real code and is where Claude starts from.

---

## 2. Set up Claude Code on your own machine

This is the main path. It means your Claude works on the project on **your**
subscription.

1. Install **Node.js** if you don't have it: <https://nodejs.org>

2. Clone the project and install its dependencies:

   ```bash
   git clone https://github.com/kold3232/App.git
   cd App
   npm install
   ```

3. Install Claude Code:

   ```bash
   npm install -g @anthropic-ai/claude-code
   ```

4. **Close your terminal and open a new one.** It won't find the command
   otherwise — this trips most people up.

5. Start it from inside the project folder:

   ```bash
   claude
   ```

   The first time, it asks how to log in. Choose **Claude account with
   subscription**, *not* an API key, so it runs on your own plan.

6. Ask Aidan for the `.env` file contents — three values, which go in a file
   called `.env` in the project root:

   ```
   EXPO_PUBLIC_SUPABASE_URL=...
   EXPO_PUBLIC_SUPABASE_ANON_KEY=...
   EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=...
   ```

   It isn't in the repository on purpose. These three are safe to send over a
   message — every `EXPO_PUBLIC_` value is built into the app that ships to
   phones, so they are already public.

   **Never** ask for or accept the Supabase **service role** key, a Stripe key
   starting with `sk_`, or a webhook secret starting with `whsec_`. Those live
   in Supabase's own settings and nowhere else.

7. Check it builds:

   ```bash
   npx tsc --noEmit
   ```

   Silence means it passed.

---

## 3. Your own tag on GitHub

You can also hand work to Claude from a GitHub issue, without opening a
terminal at all. There are two tags:

| Tag | Runs on |
|---|---|
| `@claude` | Aidan's subscription |
| `@claude-yourname` | **Yours** |

Use your own. To set it up:

1. In Claude Code on your machine, run:

   ```bash
   claude setup-token
   ```

   That prints a long-lived token tied to your Claude subscription.

2. Go to **github.com/kold3232/App → Settings → Secrets and variables →
   Actions → New repository secret**.

3. Name it `CLAUDE_CODE_OAUTH_TOKEN_` followed by your name in capitals — so
   for Smith, `CLAUDE_CODE_OAUTH_TOKEN_SMITH`. Paste the token as the value
   and save.

4. Your tag is now `@claude-smith`.

**Add the secret yourself.** Don't send the token to anyone over chat — it is
a credential for your Claude account, and anyone holding it can spend your
allowance. You need admin on the repository to add secrets; ask Aidan for that
rather than for him to paste it in for you.

No change to any file is needed. The workflow picks the right token from the
name in the tag.

---

## 4. Handing over a job

1. **github.com/kold3232/App** → **Issues** tab → **New issue**
2. Title: a short description of the job
3. In the description, write what you want and include your tag
4. **Submit new issue**

A minute or two later Claude replies, then opens a **pull request** — its
proposed change, waiting for a human.

You can also tag in a comment on an existing issue or pull request.

### Writing an issue that gets something useful back

Claude reads the whole codebase, so you needn't explain where things live.
What it cannot know is what you actually want.

**Weak:**

> @claude-smith fix the notifications

**Strong:**

> @claude-smith Push notifications have never been confirmed delivering to a
> real device. The code is in `src/lib/push.ts` and
> `supabase/functions/send-push/`. Find out why nothing arrives and fix it.
> Don't change the wording of any notification — only why they aren't
> arriving. Tell me what was wrong rather than just pushing a fix.

What makes the difference:

- **Say what "done" looks like.** "The customer sees a tick on verified
  businesses" beats "do the verification thing".
- **Say what not to touch.** Without it you get changes you didn't ask for.
- **Name a file if you know one.** Optional, but it cuts out guessing.
- **Ask it to explain itself.** A fix you don't understand is one you can't
  review.

`BACKLOG.md` lists everything currently outstanding with file paths. Most
entries can be pasted into an issue as-is.

---

## 5. Checking each other's work

Nothing is reviewed automatically — ask for it. Comment on the pull request:

> @claude-smith review this for bugs. Pay attention to the payment maths.

Being specific about what worries you gets a far better answer than "review
this".

Having one person's Claude write a change and another's review it is the point
of the two tags. It is a genuine second pair of eyes. **It is not a sign-off.**

---

## 6. How a change actually reaches the app

Merging a pull request does **not** put anything on anyone's phone. Merging
only updates the code on GitHub. Shipping is separate and manual:

**App code (JavaScript/TypeScript only)** — over-the-air, no App Store review,
phones pick it up within a launch or two:

```bash
git pull origin main
npx eas-cli update --channel production --platform ios --message "what changed"
```

`--platform ios` is required. Web bundling breaks on Stripe's card component,
and without the flag the command fails.

**Server functions** — each deployed by hand:

```bash
npx supabase functions deploy <function-name>
```

**Database changes** — paste the relevant block from `supabase/schema.sql`
into the Supabase SQL editor and run it.

**Native changes** (new packages, new permissions) need a full build and Apple
review. Those are not over-the-air.

So: a merged pull request is *not* live. Someone has to ship it. `BACKLOG.md`
tracks which changes are merged but not yet deployed.

One trap worth knowing: an over-the-air update only reaches phones whose build
matches the current native fingerprint. Someone on an older build will never
see it, however many times they restart the app.

---

## 7. The rule

**A human reads and merges anything that touches money, the database, or
customer data.**

This app takes real card payments and holds real people's names, phone numbers
and addresses. Claude is good, and it is also confidently wrong sometimes.
Bugs already caught in this codebase include:

- A commission calculation that left a business £10 short when a job crossed a
  pricing band
- A double-charge where a deposit paid in-app plus a cash balance billed the
  full commission twice
- A database trigger firing in the wrong order, so a rejected write raised a
  misleading error

None of those looked wrong at a glance. A review by Claude is a second pair of
eyes, not approval. Read the change, or get someone who can, before pressing
**Merge**.

---

## 8. Where things are

| What | Where |
|---|---|
| What's outstanding | `BACKLOG.md` |
| App screens | `src/screens/` |
| Shared state and data access | `src/context/AppContext.tsx` |
| Database schema, security rules, triggers | `supabase/schema.sql` |
| Server functions (payments, push, Stripe) | `supabase/functions/` |
| Project rules for AI assistants | `AGENTS.md` and `CLAUDE.md` |

---

## 9. When nothing happens

Tagged Claude and got nothing back after a few minutes? Open the **Actions**
tab on the repository. Every run shows there, and a failed one says why.

Common causes:

- The tag was in the title only, or written with a space (`@ claude-smith`)
- Your secret isn't set up, or its name doesn't match your tag — the run fails
  on authentication
- The run genuinely errored; the log will say

If the run doesn't appear at all, the tag didn't match. Check the spelling.
