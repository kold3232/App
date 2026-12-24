import { small } from './stage.js';
import { makeRock } from './rock.js';
import { makeLeak } from './leak.js';
import { makeDark } from './dark.js';
import { COLOURS, makeDrab } from './drab.js';
import { makeLoose } from './loose.js';
import * as sound from './sound.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------- Big words, cut to the width of the page ---------- */
const fits = $$('.fit');
function fit(el) {
  const box = el.parentElement;
  const hero = box.tagName === 'H1';
  const cs = getComputedStyle(hero ? box : el);
  const width = hero ? box.clientWidth : box.clientWidth - parseFloat(cs.left) - parseFloat(cs.right);
  if (hero) {
    // One line on a wide screen, two on a tall one.
    const wide = innerWidth / innerHeight > 1.05;
    box.style.fontSize = '100px';
    const w = $$('.fit', box).map((s) => s.getBoundingClientRect().width);
    const line = wide ? w[0] + w[1] + 18 : Math.max(...w);
    box.style.fontSize = `${Math.floor(Math.min((width / line) * 100 * 0.985, innerHeight * (wide ? 0.42 : 0.3)))}px`;
    return;
  }
  el.style.fontSize = '100px';
  el.style.right = 'auto';
  const w = el.getBoundingClientRect().width;
  el.style.right = '';
  el.style.fontSize = `${Math.floor(Math.min((width / w) * 100, box.clientHeight * 0.56))}px`;
}
const fitAll = () => fits.forEach(fit);

/* ---------- Jobs ---------- */
const jobs = $$('.job');
const ticks = $$('.ticks i');
let rock = null;
function tally() {
  const n = jobs.filter((j) => j.classList.contains('ok')).length;
  ticks.forEach((t, i) => t.classList.toggle('on', i < n));
  $('#count').textContent = [
    'Four things on this page are broken. Fix them.', 'One fixed. Three to go.', 'Two fixed. Two to go.', 'Three fixed. One to go.', 'All four fixed. Nicely done.',
  ][n];
  $('#lights').textContent = n === 4 ? 'You fixed all four. Every light on the Rock is on.' : n ? `You fixed ${['', 'one', 'two', 'three'][n]} of four. Fix the rest and more lights come on.` : 'The more you fix, the more lights come on.';
  rock?.setLit(0.2 + n * 0.2);
}
function setJob(el, ok) {
  el.classList.toggle('ok', ok);
  const k = ok ? 'on' : 'off';
  const word = $('.word', el);
  word.textContent = word.dataset[k];
  fit(word);
  scenes.find((s) => s.el === el)?.stage?.letter?.();
  for (const s of ['.strip p', '.strip button']) $(s, el).textContent = $(s, el).dataset[k];
  tally();
}

/* ---------- Scenes: built just before they are needed, drawn only while seen ---------- */
const makers = { leaking: makeLeak, dark: makeDark, faded: makeDrab, loose: makeLoose };
const scenes = [];
jobs.forEach((el) => setJob(el, false));
const hero = $('.hero');
const night = $('.night');
const rockCanvas = $('#rock');
scenes.push({
  el: hero, canvas: rockCanvas,
  make: () => {
    rock = makeRock(rockCanvas);
    if (blowing) rock.setWind(1);
    tally();
    return rock;
  },
});
for (const el of jobs) {
  const s = { el, canvas: $('canvas', el) };
  const button = $('.strip button', el);
  s.make = () => makers[el.id](s.canvas, {
    word: $('.word', el),
    onChange: (ok) => setJob(el, ok),
    onColour: (c) => $$('.pots button').forEach((b) => b.setAttribute('aria-pressed', b.value === c)),
  });
  button.addEventListener('click', () => {
    const ok = el.classList.contains('ok');
    if (!s.stage) return setJob(el, !ok);
    if (ok) s.stage.reset();
    else s.stage.finish();
  });
  scenes.push(s);
}
const pots = $('.pots');
for (const [name, c] of COLOURS) {
  const b = document.createElement('button');
  b.value = c;
  b.style.setProperty('--c', c);
  b.setAttribute('aria-label', name);
  b.setAttribute('aria-pressed', c === COLOURS[0][1]);
  b.addEventListener('click', () => scenes.find((s) => s.el.id === 'faded').stage?.setColour(c));
  pots.append(b);
}

let before = 0;
let clock = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - before) / 1000 || 0);
  before = now;
  clock += dt;
  // The Rock appears twice, by day and by night, but there is only one of it.
  const h = innerHeight;
  const dusk = night.getBoundingClientRect().top < h * 1.05 && hero.getBoundingClientRect().bottom < 0;
  const home = dusk ? night : hero;
  if (rock && rockCanvas.parentElement !== home) {
    home.append(rockCanvas);
    rock.setNight(dusk ? 1 : 0);
    rock.w = 0;
    tally();
  }
  for (const s of scenes) {
    if (s.dead) continue;
    const r = (s.canvas === rockCanvas ? home : s.el).getBoundingClientRect();
    if (!s.stage && r.top < h * 1.6 && r.bottom > -h * 0.6) {
      try {
        s.stage = s.make();
        s.el.classList.add('gl');
      } catch (err) {
        // No WebGL: the words and buttons still work, so carry on without.
        console.warn(err);
        s.dead = true;
        s.canvas.remove();
      }
      return;
    }
    if (!s.stage) continue;
    const seen = r.top < h && r.bottom > 0;
    s.stage.live = r.top < h * 0.5 && r.bottom > h * 0.5;
    if (seen) s.stage.frame(dt, clock);
    else if (s.el.id === 'leaking' && s.seen) sound.water(0);
    s.seen = seen;
  }
}

/* ---------- Nav ---------- */
let blowing = false;
function wind(on) {
  blowing = on;
  $('#levanter').setAttribute('aria-pressed', on);
  $('#calm').setAttribute('aria-pressed', !on);
  hero.classList.toggle('wind', on);
  rock?.setWind(on ? 1 : 0);
}
const seeRock = () => { if (hero.getBoundingClientRect().bottom < innerHeight * 0.4 && !night.contains(rockCanvas)) scrollTo({ top: 0 }); };
$('#levanter').addEventListener('click', () => { wind(true); seeRock(); });
$('#calm').addEventListener('click', () => { wind(false); seeRock(); });
$('#sound').addEventListener('click', (e) => {
  const on = sound.toggleSound();
  e.currentTarget.setAttribute('aria-pressed', on);
  e.currentTarget.textContent = on ? 'Sound on' : 'Sound off';
});
$('#again').addEventListener('click', () => rock?.shake());

/* ---------- How it works ---------- */
const STEPS = [
  ['Say what’s wrong', 'Pick a business and describe the job. They see your area, not your address.',
    '<div class="top"><b>Request a quote</b><span>Plumbers</span></div><div class="body"><div class="field"><span>What do you need done?</span>Pipe under the bathroom sink has split. Water’s off for now.</div><div class="field"><span>Which area is this in?</span>South District</div><div class="field"><span>Preferred date (optional)</span>Tomorrow, 09:00</div></div><div class="btn">Send request</div>'],
  ['Get a price', 'The quote arrives in the chat. Your phone number and address unlock only when you accept it.',
    '<div class="top"><b>Your plumber</b><span>Plumbers</span></div><div class="body"><div class="bub">Pipe under the bathroom sink has split. Water’s off for now.</div><div class="bub in">I can do that tomorrow morning. New section and two fittings.</div><div class="quote"><span>Quote</span><b>£85.00</b></div></div><div class="btn">Accept quote</div>'],
  ['They do the job', 'Agree a time and it’s in the diary. If they need a deposit first, it comes off the total.',
    '<div class="top"><b>Your plumber</b><span>Plumbers</span></div><div class="body"><div class="quote"><span>Quote</span><b>£85.00</b><i>Accepted</i></div><div class="bub in">Booked in for 9 tomorrow. See you then.</div><div class="bub">Great, third floor, buzzer’s broken so ring me.</div><div class="field"><span>Scheduled</span>Tomorrow, 09:00</div></div>'],
  ['Pay when it’s done', 'By card, in the app, after the work is finished. Then leave a review.',
    '<div class="top"><b>Your plumber</b><span>Finished</span></div><div class="body"><div class="bub in">All done, and I tightened the tap while I was there.</div><div class="quote"><span>Total</span><b>£85.00</b><i>Paid</i></div><div class="field"><span>Your review</span>Turned up at 9. Fixed by 10.</div></div><div class="btn ok">Paid in full</div>'],
];
const steps = $('#steps');
STEPS.forEach(([a, b], i) => {
  const li = document.createElement('li');
  li.innerHTML = `<button><b>${a}</b><span>${b}</span></button>`;
  const show = () => {
    $$('button', steps).forEach((x, k) => x.setAttribute('aria-pressed', k === i));
    $('#screen').innerHTML = STEPS[i][2];
  };
  li.firstChild.addEventListener('click', show);
  li.firstChild.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show());
  steps.append(li);
  if (i === 1) queueMicrotask(show);
});

/* ---------- Trades ---------- */
const TRADES = [
  ['Builders', 'Renovations, extensions, general building'], ['Electricians', 'Wiring, fuse boards, EICRs'],
  ['Plumbers', 'Leaks, boilers, bathrooms'], ['Painters', 'Inside, outside and damp-proofing'],
  ['Carpenters', 'Furniture, fitted wardrobes, odd jobs'], ['Air con', 'Install, service, repair'],
  ['Gardeners', 'Upkeep, patios and terraces'], ['Tilers', 'Floors, walls, bathrooms'],
  ['Cleaners', 'Homes, deep cleans, end of tenancy'], ['Removals', 'House moves and deliveries'],
  ['Mechanics and detailers', 'Servicing, repairs, detailing'],
];
$('#tradelist').innerHTML = TRADES.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('') + '<li><b>Yours?</b><a href="#trades">List your business free</a></li>';

/* ---------- What a business keeps. Same rule as create-job-payment. ---------- */
const value = $('#value');
const gbp = (n) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
function sums() {
  const v = Number(value.value);
  const rate = v > 500 ? 0.05 : 0.1;
  const fee = Math.round(v * rate * 100) / 100;
  $('#worth').textContent = gbp(v);
  $('#keep').textContent = gbp(v - fee);
  $('#fee').textContent = gbp(fee);
  $('#keepbar').style.flex = 1 - rate;
  $('#feebar').style.flex = rate;
  $('#rate').textContent = v > 500 ? '5% on jobs over £500.' : '10% on jobs up to £500.';
}
value.addEventListener('input', sums);
sums();

fitAll();
addEventListener('resize', fitAll);
// Wait for the lettering: it is painted on to the van and the tin as well.
const start = () => { fitAll(); requestAnimationFrame(tick); };
Promise.race([Promise.all(['900 40px "Gabarito Variable"', '500 16px "Instrument Sans Variable"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]).then(start, start);
if (location.hash === '#test') window.rs = { scenes, wind, small, get rock() { return rock; } };
