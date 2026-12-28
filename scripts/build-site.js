// Builds the whole RockServ website in one go: the marketing pages
// (marketing/) with the web app added under /app.
//
//   node scripts/build-site.js      ->  web-build/
//
// Merging into main runs this and sends the result to Netlify (see
// .github/scripts/publish-website.mjs). It works the same on a Windows PC, so
// the result can be checked locally first.
//
// It is run directly, not through a package.json script, and it writes to a
// folder .gitignore already lists: editing either of those files changes the
// iPhone app's build number and stops updates reaching phones.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'web-build');
const website = path.join(root, 'marketing');

if (!fs.existsSync(path.join(website, 'index.html'))) {
  console.error('marketing/index.html is missing. The marketing pages live in the marketing folder.');
  process.exit(1);
}

// The website's public settings live in web-hosting/public.env, committed to
// the repo, so Netlify needs no settings of its own. Values already set in the
// environment (or a local .env) win over the file.
const publicEnv = {};
const publicEnvPath = path.join(root, 'web-hosting', 'public.env');
if (fs.existsSync(publicEnvPath)) {
  for (const line of fs.readFileSync(publicEnvPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) publicEnv[m[1]] = m[2];
  }
}
const localEnv = {};
if (fs.existsSync(path.join(root, '.env'))) {
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) localEnv[m[1]] = m[2];
  }
}
const KEYS = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY'];
const buildEnv = { ...process.env, EXPO_WEB_BASE_URL: '/app' };
for (const key of KEYS) {
  const value = process.env[key] || localEnv[key] || publicEnv[key] || '';
  // Refuse to build a site whose payments or login would not work, rather than
  // publishing it and finding out from a customer.
  if (!value || value.includes('PASTE_')) {
    console.error(`${key} is missing. Fill it in in web-hosting/public.env.`);
    process.exit(1);
  }
  buildEnv[key] = value;
}

// Everything here ends up readable inside the website. A secret key would hand
// over the database or the Stripe account, so it stops the build cold.
function looksSecret(value) {
  if (/^(sk|rk)_/.test(value) || value.startsWith('sb_secret_')) return true;
  try {
    const payload = JSON.parse(Buffer.from(value.split('.')[1] || '', 'base64url').toString('utf8'));
    return payload && payload.role === 'service_role';
  } catch {
    return false;
  }
}
for (const key of KEYS) {
  if (looksSecret(buildEnv[key])) {
    console.error(`${key} holds a SECRET key. Use the public one (Supabase anon key, Stripe pk_ key).`);
    process.exit(1);
  }
}
if (!buildEnv.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY.startsWith('pk_')) {
  console.error('EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY must start with pk_.');
  process.exit(1);
}

// 1. The app, built to live at /app.
execSync('npx expo export -p web --clear', { cwd: root, stdio: 'inherit', env: buildEnv });

// 2. Marketing site at the root, app under /app.
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(website, out, { recursive: true });
fs.rmSync(path.join(out, 'app'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist'), path.join(out, 'app'), { recursive: true });

// The app's icon fonts come out in a folder called node_modules, which Netlify's
// upload tool skips without saying so. Every icon would be missing.
const appOut = path.join(out, 'app');
if (fs.existsSync(path.join(appOut, 'assets', 'node_modules'))) {
  fs.renameSync(path.join(appOut, 'assets', 'node_modules'), path.join(appOut, 'assets', 'vendor'));
  for (const name of fs.readdirSync(appOut, { recursive: true })) {
    const file = path.join(appOut, name);
    if (!/\.(js|html|css|json)$/.test(file) || !fs.statSync(file).isFile()) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes('assets/node_modules/')) fs.writeFileSync(file, text.replaceAll('assets/node_modules/', 'assets/vendor/'));
  }
}
if (fs.readdirSync(out, { recursive: true }).some((f) => f.split(path.sep).includes('node_modules'))) {
  console.error('Something is still in a node_modules folder, and Netlify would leave it out.');
  process.exit(1);
}

// 3. Security headers and the /app fallback, added to whatever the marketing
// site already has. Netlify only reads these two files from the site root.
for (const name of ['_headers', '_redirects']) {
  const extra = fs.readFileSync(path.join(root, 'web-hosting', name), 'utf8');
  const target = path.join(out, name);
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  fs.writeFileSync(target, `${existing.trimEnd()}\n\n${extra}`.trimStart());
}

// 4. Every link and picture on the marketing pages has to lead somewhere, so a
// typing slip in the wording stops here instead of reaching a visitor.
const broken = [];
for (const page of fs.readdirSync(out).filter((f) => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(out, page), 'utf8');
  for (const [, link] of html.matchAll(/(?:href|src)="(\/[^"/][^"]*)"/g)) {
    const file = path.join(out, link.split(/[?#]/)[0]);
    if (![file, `${file}.html`, path.join(file, 'index.html')].some((f) => fs.existsSync(f) && fs.statSync(f).isFile())) {
      broken.push(`${page}: ${link}`);
    }
  }
}
if (broken.length) {
  console.error(`These links go nowhere:\n  ${broken.join('\n  ')}`);
  process.exit(1);
}

console.log('\nWebsite built in web-build/ (app at /app).');
