// Original music, played note by note from code. Each theme is a short loop; stingers play once.
import { audio } from './sfx.js';

const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
// a step lasts `beat` seconds; low = bass notes, pad = held chords, lead = melody (0 rests), drum = 1 deep, 2 snare
const THEMES = {
  dday: { beat: 0.42, low: [38, 0, 0, 0, 38, 0, 36, 0, 34, 0, 0, 0, 33, 0, 36, 0], pad: [[50, 53, 57], [46, 50, 53]], every: 8,
    lead: [62, 0, 0, 65, 64, 0, 62, 0, 58, 0, 0, 0, 57, 0, 0, 0, 62, 0, 0, 67, 65, 0, 69, 0, 65, 0, 64, 0, 62, 0, 0, 0], drum: [1, 0, 2, 2, 1, 0, 2, 0] },
  battle: { beat: 0.23, low: [38, 38, 0, 38, 38, 0, 41, 0, 36, 36, 0, 36, 33, 0, 36, 0], pad: [[50, 57, 62], [48, 55, 60]], every: 16, lead: [], drum: [1, 2, 0, 2, 1, 2, 2, 2] },
  zombie: { beat: 0.75, low: [33, 0, 0, 0, 34, 0, 0, 0], pad: [[45, 48, 51], [44, 47, 50]], every: 8,
    lead: [0, 0, 69, 0, 0, 0, 0, 0, 0, 0, 72, 0, 68, 0, 0, 0, 0, 0, 0, 75, 0, 0, 0, 0], drum: [1, 0, 0, 0, 0, 0, 0, 0] },
  wave: { beat: 0.3, low: [33, 0, 33, 0, 34, 0, 33, 0, 31, 0, 31, 0, 32, 0, 0, 0], pad: [[45, 48, 51], [43, 46, 50]], every: 16, lead: [], drum: [1, 0, 0, 2, 1, 1, 0, 0] }
};
const STINGERS = {
  victory: [[0, 62], [0.18, 66], [0.36, 69], [0.54, 74], [1.0, 73], [1.18, 74], [1.18, 69], [1.18, 66], [1.18, 50]],
  defeat: [[0, 57], [0.5, 56], [1.0, 53], [1.6, 50], [1.6, 45], [1.6, 38]],
  transition: [[0, 50], [0.15, 57], [0.3, 62], [0.3, 50], [0.75, 60], [0.9, 62]]
};
let bus = null, theme = null, at = 0, i = 0;

function note(a, freq, when, length, volume, type, cut) {
  const o = a.ctx.createOscillator(), g = a.ctx.createGain(), f = a.ctx.createBiquadFilter();
  o.type = type; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cut;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(volume, when + Math.min(0.25, length * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, when + length);
  o.connect(f).connect(g).connect(bus); o.start(when); o.stop(when + length + 0.05);
}
function drum(a, when, snare) {
  const s = a.ctx.createBufferSource(), f = a.ctx.createBiquadFilter(), g = a.ctx.createGain();
  s.buffer = a.noise; f.type = snare ? 'highpass' : 'lowpass'; f.frequency.value = snare ? 1800 : 130;
  g.gain.setValueAtTime(snare ? 0.035 : 0.3, when); g.gain.exponentialRampToValueAtTime(0.001, when + (snare ? 0.12 : 0.5));
  s.connect(f).connect(g).connect(bus); s.start(when, Math.random() * 0.4); s.stop(when + 0.6);
}
function ready() {
  const a = audio();
  if (a && !bus) { bus = a.ctx.createGain(); bus.gain.value = 0.55; bus.connect(a.out); }
  return a;
}
// call every frame with the theme wanted now, or null for silence
export function music(name) {
  const a = ready();
  if (!a) return;
  if (name !== theme) { theme = name; i = 0; at = a.ctx.currentTime + 0.1; }
  const t = THEMES[theme];
  if (!t) return;
  if (at < a.ctx.currentTime - 1) at = a.ctx.currentTime + 0.05; // the page was asleep
  while (at < a.ctx.currentTime + 0.4) {
    const low = t.low[i % t.low.length], lead = t.lead[i % (t.lead.length || 1)], hit = t.drum[i % t.drum.length];
    if (low) note(a, hz(low), at, t.beat * 2.2, 0.09, 'sawtooth', 300);
    if (i % t.every === 0) for (const n of t.pad[(i / t.every) % t.pad.length]) note(a, hz(n), at, t.beat * t.every, 0.022, 'sawtooth', 900);
    if (lead) note(a, hz(lead), at, t.beat * 3, 0.05, 'triangle', 2200);
    if (hit) drum(a, at, hit === 2);
    at += t.beat; i++;
  }
}
export function stinger(name) {
  const a = ready();
  if (!a) return;
  for (const [when, n] of STINGERS[name]) note(a, hz(n), a.ctx.currentTime + when, 1.3, 0.09, 'sawtooth', 1600);
}
