# Working on RockServ with Claude

How to hand work to Claude on this repository, and how to check each other's.

You do **not** need to install anything to do this. The setup lives on the
repository, not on anyone's computer, so if you can open the repo in a browser
you can use it.

---

## Before you start

You need to be a collaborator on `kold3232/App`. Aidan adds you:
**Settings → Collaborators → Add people**, then you accept the email invite.

That's it. Nothing to download.

---

## 1. Giving Claude a job

1. Go to **github.com/kold3232/App** and click the **Issues** tab.
2. Click **New issue**.
3. Give it a **title** — a short description of the job.
4. In the **description box**, write what you want, and include **`@claude`**
   somewhere in it.
5. Click **Submit new issue**.

A minute or two later Claude replies on the issue, and shortly after that it
opens a **pull request** — its proposed change, waiting for someone to approve.

You can also tag `@claude` in a **comment** on an existing issue or pull
request. Same effect.

### What a good issue looks like

This is the part that decides whether you get something useful back. Claude
reads the whole codebase, so you don't need to tell it where things are. What
it can't know is what you actually want.

**Not much use:**

> @claude fix the notifications

**Much better:**

> @claude Push notifications have never been confirmed delivering on a real
> device. The code is in `src/lib/push.ts` and
> `supabase/functions/send-push/`. Work out why nothing arrives and fix it.
> Don't change how notifications are worded — only why they aren't arriving.

Three things that make the difference:

- **Say what "done" looks like.** "The customer sees a tick on verified
  businesses" beats "do the verification thing".
- **Say what not to touch.** Without it, you'll get changes you didn't ask for.
- **Point at a file if you know one.** Not required, but it saves time and
  reduces guessing.

`BACKLOG.md` in the root of the repo lists everything currently outstanding,
with file paths. Most of it can be pasted straight into an issue.

---

## 2. Checking each other's work

Reviews happen when you ask for one, not automatically. Comment on the pull
request:

> @claude review this for bugs. Pay attention to the payment maths.

It replies on the pull request with anything it thinks is wrong. Saying what
you're worried about, as above, gets you a much better answer than "review
this".

**That is not the same as approving it.** See the next section.

---

## 3. The rule that matters

**A human reads and merges anything that touches money, the database, or
customer data.**

This app takes real card payments through Stripe and holds real customers'
names, phone numbers and addresses. Claude is good and it is also confidently
wrong sometimes. Bugs already found in this codebase include a commission
calculation that left a business £10 short, a double-charge on deposits, and a
database trigger that fired in the wrong order and showed the wrong error.

None of those looked wrong at a glance.

So: read the change, or get someone who can, before pressing **Merge**. An
automatic review is a second pair of eyes, not a sign-off.

---

## 4. If nothing happens

If you tag `@claude` and nothing comes back after a few minutes, open the
**Actions** tab on the repo. It shows every run, and a failed one will say why.

Most common causes:

- The `@claude` was in the title only, or spelled with a space (`@ claude`).
- The run failed — the Actions tab will show a red cross.

---

## 5. Optional: Claude Code on your own machine

Only needed if you want to work on the code yourself rather than hand jobs to
an issue. For writing issues and reviewing, skip this entirely.

1. Install Node.js if you don't have it: <https://nodejs.org>
2. Clone the repo and install dependencies:

   ```bash
   git clone https://github.com/kold3232/App.git
   cd App
   npm install
   ```

3. Install Claude Code:

   ```bash
   npm install -g @anthropic-ai/claude-code
   ```

4. **Close your terminal and open a new one** — it won't find the command
   otherwise.
5. Start it from inside the project folder:

   ```bash
   claude
   ```

   It asks you to log in the first time. Choose your own **Claude account with
   subscription**, not an API key.

You will also need a `.env` file in the project root to run the app — it's not
in the repo on purpose. Ask Aidan for the three values. They're safe to send
over a message; they're already public in the shipped app.

---

## Good to know

- **Tagging `@claude` runs on Aidan's Claude subscription**, whoever does the
  tagging. It's shared, so it's worth being a bit deliberate rather than
  tagging it at everything.
- **Nothing runs unless someone asks.** There is no automatic review — if you
  want a pull request checked, comment `@claude review this` on it.
- **Claude works from the `main` branch.** You don't need to tell it which
  branch to use.
