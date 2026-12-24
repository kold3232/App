// Every sound is made here on the spot. Off until somebody asks for it.
let ctx = null;
let out = null;
let hiss = null;
let noise = null;
export let soundOn = false;

export function toggleSound() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    out = ctx.createGain();
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.5;
    hiss = ctx.createGain();
    hiss.gain.value = 0;
    src.connect(f).connect(hiss).connect(out);
    src.start();
  }
  soundOn = !soundOn;
  ctx.resume();
  out.gain.setTargetAtTime(soundOn ? 0.5 : 0, ctx.currentTime, 0.03);
  return soundOn;
}

function burst(freq, len, vol, type = 'lowpass') {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
  src.connect(f).connect(g).connect(out);
  src.start(0, Math.random() * 0.5, len);
}
function tone(freq, len, vol, type = 'sine', to = freq) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
  o.connect(g).connect(out);
  o.start();
  o.stop(ctx.currentTime + len);
}
const when = (fn) => (...a) => { if (soundOn && ctx) fn(...a); };

export const thud = when((v = 1) => { tone(150, 0.16, 0.5 * v, 'sine', 55); burst(700, 0.07, 0.35 * v); });
export const splash = when((v = 1) => burst(1100, 0.4, 0.4 * v, 'bandpass'));
export const click = when((v = 1) => { burst(3200, 0.03, 0.5 * v, 'highpass'); tone(620 + Math.random() * 160, 0.05, 0.22 * v, 'triangle'); });
export const ratchet = when(() => burst(2400, 0.025, 0.35, 'bandpass'));
export const plugIn = when(() => { thud(1); click(1); tone(100, 0.7, 0.12, 'sawtooth', 100); });
export const done = when(() => { tone(523, 0.3, 0.25, 'triangle'); setTimeout(() => soundOn && tone(784, 0.5, 0.25, 'triangle'), 110); });
export const roll = when((v) => burst(500, 0.1, 0.18 * v, 'bandpass'));
export function water(v) {
  if (hiss) hiss.gain.setTargetAtTime(v * 0.35, ctx.currentTime, 0.12);
}
