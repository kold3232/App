# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v54.0.0/ before writing any code.

# Changing the database

The live database updates itself when a pull request is merged into `main`.

- Put every change in a **new** file in `supabase/migrations/`, named
  `YYYYMMDDHHMMSS_what_it_does.sql` with the current UTC time.
- Never edit `supabase/schema.sql`. It is the record of what was run by hand
  before December 2026, and nothing runs it on the live database again.
- Never edit a migration that is already on `main`. Write another one.
- Never tell anyone to paste SQL into Supabase. Merging does it.
- Leave out `begin` and `commit`. Each file already runs all-or-nothing.
- The previous version of the app stays on people's phones after a merge. Add
  things; do not rename or remove what that version still uses.
- Deleting data or columns needs a line in the file saying why:
  `-- destructive-ok: reason`. Ask the person first.
- If the change makes or alters a rule about who can do what, add or update a
  test in `supabase/tests/`.

Check it before pushing, if there is a Postgres to hand:
`supabase/tests/run.sh`. It runs on every pull request either way.

# Changing server functions

`supabase/functions/` also goes live on merge. If a function must be callable
without a RockServ login, it needs an entry in `supabase/config.toml`.

# Changing the website

This repository holds the only copy of the app. The same `src/` makes the
iPhone app and the web app.

- The marketing pages are in `marketing/`. `website/` is something else; leave it.
- `node scripts/build-site.js` builds the whole site into `web-build/`. Merging
  runs the same command and sends the result to Netlify, if anything changed.
- Do not add scripts to `package.json`, or edit `app.json`, `eas.json` or
  `.gitignore`, for the website's sake. That changes the iPhone app's build
  number, and updates stop reaching phones until a new App Store release.
- `web-hosting/public.env` is public. Only `pk_` and publishable keys go in it.
