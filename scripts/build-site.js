// Builds the whole RockServ website in one go: the existing marketing pages
// (website/) with the web app added under /app.
//
//   npm run build:site      ->  site-dist/   (what Netlify publishes)
//
// Netlify runs this on every push to the branch it is linked to. It works the
// same on a Windows PC, so the result can be checked locally first.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'site-dist');
const website = path.join(root, 'website');

if (!fs.existsSync(path.join(website, 'index.html'))) {
  console.error('website/index.html is missing. Put the marketing site files in the website folder first.');
  process.exit(1);
}

// Refuse to build a site whose card payments would not work, rather than
// publishing it and finding out from a customer.
for (const key of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY']) {
  const fromEnvFile = fs.existsSync(path.join(root, '.env')) && fs.readFileSync(path.join(root, '.env'), 'utf8').includes(`${key}=`);
  if (!process.env[key] && !fromEnvFile) {
    console.error(`${key} is not set (Netlify: Site configuration > Environment variables).`);
    process.exit(1);
  }
}

// 1. The app, built to live at /app.
execSync('npx expo export -p web --clear', {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, EXPO_WEB_BASE_URL: '/app' },
});

// 2. Marketing site at the root, app under /app.
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(website, out, { recursive: true });
fs.rmSync(path.join(out, 'app'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist'), path.join(out, 'app'), { recursive: true });

// 3. Security headers and the /app fallback, added to whatever the marketing
// site already has. Netlify only reads these two files from the site root.
for (const name of ['_headers', '_redirects']) {
  const extra = fs.readFileSync(path.join(root, 'web-hosting', name), 'utf8');
  const target = path.join(out, name);
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  fs.writeFileSync(target, `${existing.trimEnd()}\n\n${extra}`.trimStart());
}

console.log('\nWebsite built in site-dist/ (app at /app).');
