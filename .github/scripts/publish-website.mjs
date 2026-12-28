// Sends web-build/ to the live RockServ site on Netlify. Run by deploy.yml.
//
// GitHub sends the files rather than Netlify collecting them, because Netlify
// can only be linked to a repository by that repository's owner.
//
// Every publish costs credits, and Netlify switches the site off when a month's
// worth has gone. So it publishes only if the site differs from the live one.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SITE = 'rockserv';
const OUT = 'web-build';
const MARK = 'site-version.txt';
const API = process.env.NETLIFY_API_URL ?? 'https://api.netlify.com/api/v1';

const stop = (message) => { console.log(`::error::${message}`); process.exit(1); };
const say = (message) => {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);
};
const get = (url) => fetch(`${API}${url}`, { headers: { Authorization: `Bearer ${process.env.NETLIFY_AUTH_TOKEN}` } });

for (const file of ['index.html', 'app/index.html', '_headers', '_redirects']) {
  if (!existsSync(path.join(OUT, file))) stop(`${OUT}/${file} is missing, so the website was not built properly.`);
}

// The site is found by its name, so a key that reaches several sites cannot
// send RockServ over the top of a different one.
const answer = await get(`/sites?name=${SITE}&per_page=100`);
if (answer.status === 401 || answer.status === 403) {
  stop('Netlify did not accept the key. It may have expired. Make a new one and replace NETLIFY_AUTH_TOKEN.');
}
if (!answer.ok) stop(`Netlify answered ${answer.status}. Try Re-run jobs in a few minutes.`);
const site = (await answer.json()).find((s) => s.name === SITE);
if (!site) stop(`This Netlify key cannot see a site called "${SITE}". It has to come from the account that owns it.`);

if (site.build_settings?.repo_url && !site.build_settings.stop_builds) {
  console.log(`::warning::Netlify is still linked to ${site.build_settings.repo_url}. A change there would replace this website. Unlink it in Netlify.`);
}

// One line that stands for every file in the site.
const files = readdirSync(OUT, { recursive: true })
  .filter((f) => f !== MARK && statSync(path.join(OUT, f)).isFile())
  .sort();
const all = createHash('sha256');
for (const f of files) all.update(`${f}\0${createHash('sha256').update(readFileSync(path.join(OUT, f))).digest('hex')}\n`);
const mark = `${all.digest('hex')}\n`;
writeFileSync(path.join(OUT, MARK), mark);

const live = await get(`/sites/${site.id}/files/${MARK}`);
if (live.ok && (await live.json()).sha === createHash('sha1').update(mark).digest('hex')) {
  say('The website has not changed, so nothing was sent.');
  process.exit(0);
}

const sent = spawnSync(process.env.NETLIFY ?? 'netlify', [
  'deploy', '--prod', '--no-build', '--dir', OUT, '--site', site.id,
  '--message', `GitHub ${(process.env.GITHUB_SHA ?? 'by hand').slice(0, 7)}`,
], { stdio: 'inherit' });
if (sent.status !== 0) stop('Netlify did not take the website. The old one is still up. The reason is above.');
say(`The website is live, ${files.length} files.`);
