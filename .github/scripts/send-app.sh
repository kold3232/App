#!/usr/bin/env bash
# Sends the app to every phone that has it, over the air. Run by deploy.yml
# after the database is up to date.
#
# Four things are checked first, because each of them would be a bad day and
# none of them would show up as an error: a phone nobody can reach, the wrong
# keys inside the app, a missing key, and work on people's phones that is not
# in main and would vanish.
set -euo pipefail
EAS="${EAS:-eas}"
stop() { echo "::error::$1"; exit 1; }
field() { node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));const v=eval("j"+process.argv[1]);console.log(v??"")' "$1"; }

echo "== The keys the app is built with"
$EAS env:pull production --non-interactive --path .env
for name in EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_ANON_KEY EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY; do
  grep -qE "^$name=.+" .env || stop "$name is not available from Expo. On expo.dev open RockServ > Environment variables, and make sure it is there for production and its visibility is Plain text or Sensitive, not Secret."
done

echo "== Whether this can reach the App Store version"
# Expo gives each build a number worked out from the files that shape it, and a
# phone only takes updates carrying its own number. Two of those files are read
# byte for byte, and Windows saves them with different line endings, so a build
# made on a Windows PC has a different number for the very same app. Try the
# files as they are, then the way Windows saves them.
app_number() { npx expo-updates runtimeversion:resolve --platform ios | field .runtimeVersion; }
builds_with() { $EAS build:list --platform ios --channel production --status finished --runtime-version "$1" --limit 1 --json --non-interactive | field .length; }
runtime=$(app_number)
builds=$(builds_with "$runtime")
echo "Built on Mac or Linux: $runtime, $builds build(s)"
if [ "$builds" = 0 ]; then
  cp .gitignore .git/info/exclude  # git cannot read the Windows version here
  sed -i 's/\r*$/\r/' .gitignore eas.json
  runtime=$(app_number)
  builds=$(builds_with "$runtime")
  echo "Built on Windows: $runtime, $builds build(s)"
fi
[ "$builds" != 0 ] || stop "This change includes something built into the app itself, such as a new package or permission, so it cannot be sent over the air. It needs a new build and an App Store review: npx eas-cli build --platform ios --profile production --auto-submit"

echo "== What is on phones now"
group=$($EAS update:list --branch production --platform ios --limit 1 --json --non-interactive | field '.currentPage?.[0]?.group')
if [ -n "$group" ] && [ "${SEND_ANYWAY:-}" != true ]; then
  live=$($EAS update:view "$group" --json | field '[0].gitCommitHash')
  if ! git merge-base --is-ancestor "${live:-none}" HEAD 2>/dev/null; then
    who=$(git log -1 --format='"%s" by %an' "$live" 2>/dev/null || echo "a commit that was never pushed to GitHub")
    stop "Phones are running work that is not in main ($who). Sending main now would take it away from people. Merge that work first. If it is meant to go, run Deploy by hand from the Actions tab and tick the box."
  fi
fi

echo "== Building"
npx expo export --platform ios --output-dir dist --clear
has() { grep -raqF -- "$1" dist; }
has 'fdrzrngfvwavutmdluud.supabase.co' || stop "The app was built without the address of the live database. Check EXPO_PUBLIC_SUPABASE_URL on expo.dev. Nothing was sent."
has 'pk_live_' || stop "The app was built without the live Stripe key, so nobody could pay. EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY on expo.dev has to start with pk_live_. Nothing was sent."
if has 'pk_test_'; then stop "The app was built with a Stripe test key in it. Nothing was sent."; fi

echo "== Sending"
$EAS update --channel production --platform ios --input-dir dist --skip-bundler --message "$(head -1 <<<"${MESSAGE:-Update from main}")" --non-interactive
