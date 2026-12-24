// Turns src/ into one self-contained index.html: script, fonts and logo inside.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const here = new URL('.', import.meta.url).pathname;
const require = createRequire(import.meta.url);
const read = (f) => readFileSync(here + f, 'utf8');
const b64 = (f) => readFileSync(f).toString('base64');
const STORE = 'https://apps.apple.com/app/id6801522131';

const js = await build({ entryPoints: [`${here}src/main.js`], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false });
const face = (name, pkg, file, w) =>
  `@font-face{font-family:'${name} Variable';font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(require.resolve(`${pkg}/files/${file}`))}) format('woff2')}`;
const css = face('Gabarito', '@fontsource-variable/gabarito', 'gabarito-latin-wght-normal.woff2', '400 900')
  + face('Instrument Sans', '@fontsource-variable/instrument-sans', 'instrument-sans-latin-wght-normal.woff2', '400 700') + read('src/page.css');
const body = read('src/page.html').replaceAll('%STORE%', STORE).replaceAll('%LOGO%', `data:image/png;base64,${b64(`${here}src/logo.png`)}`);
const about = 'Find a plumber, an electrician or any other trade in Gibraltar. Get a price first and pay in the app when the job is done.';
const script = `<script>${js.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`;

writeFileSync(`${here}index.html`, `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>RockServ: trades in Gibraltar</title>
<meta name="description" content="${about}">
<meta name="theme-color" content="#9fd3ff">
<style>${css}</style>
</head>
<body>
${body}${script}
</body>
</html>
`);
// The same page without the document around it, for hosts that add their own.
if (process.argv[2]) {
  writeFileSync(process.argv[2], `<title>RockServ website</title>
<meta name="claude:search" content="A playful 3D website for RockServ, the Gibraltar trades app. Visitors throw giant tools at the Rock of Gibraltar, turn on the Levanter wind, and fix four broken things by hand: a leak, a power cut, faded houses and a loose floor. Bright blue, red and yellow with very large lettering. Also known as a landing page or marketing site.">
<meta name="claude:viewport-fit-sides" content="cover">
<style>${css}</style>
${body}${script}
`);
}
console.log('built', Math.round(js.outputFiles[0].text.length / 1024), 'KB of script');
