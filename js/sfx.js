// All sounds are generated in code, so there are no audio files to lose.
let ctx, out, noiseBuffer, level = 0.7;
export function setVolume(percent) { level = percent / 100; if (out) out.gain.value = level * 2.5; }
export function unlock() { // browsers only allow audio after a click or trigger press
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain(); setVolume(level * 100);
    out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    // the compressor node above keeps many sounds at once from getting loud
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume();
}
function voice(source, length, volume, delay) {
  const g = ctx.createGain(), t = ctx.currentTime + delay;
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  source.connect(g).connect(out);
  source.start(t); source.stop(t + length);
}
function tone(f, to, length, volume, delay = 0, type = 'triangle') {
  const o = ctx.createOscillator(), t = ctx.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  voice(o, length, volume, delay);
}
function noise(cut, length, volume, delay = 0) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noiseBuffer; f.type = 'lowpass'; f.frequency.value = cut;
  s.connect(f);
  const g = ctx.createGain(), t = ctx.currentTime + delay;
  g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
  f.connect(g).connect(out);
  s.start(t); s.stop(t + length);
}
const SOUNDS = {
  step: (v) => noise(1200, 0.12, 0.8 * v), push: (v) => noise(1600, 0.16, 0.8 * v),
  jump: () => tone(180, 360, 0.15, 0.25), land: () => { noise(300, 0.18, 0.5); tone(90, 50, 0.15, 0.3); },
  open: () => { tone(400, 600, 0.12, 0.2); tone(600, 800, 0.12, 0.2, 0.1); }, click: () => tone(660, 660, 0.08, 0.2),
  buy: () => { tone(880, 880, 0.1, 0.25); tone(1320, 1320, 0.2, 0.25, 0.09); }, fail: () => tone(200, 120, 0.3, 0.25, 0, 'square'),
  pickup: () => { noise(3000, 0.05, 0.25, 0.2); tone(500, 900, 0.1, 0.2, 0.25); },
  pistol: (v) => { noise(2500, 0.12, 0.45 * v); tone(300, 80, 0.1, 0.25 * v); }, rifle: (v) => { noise(1800, 0.08, 0.35 * v); tone(220, 90, 0.07, 0.2 * v); },
  empty: () => tone(1200, 900, 0.04, 0.15), reload: () => { noise(2000, 0.06, 0.3); noise(1200, 0.08, 0.3, 0.45); tone(300, 600, 0.1, 0.2, 0.9); },
  grenade: () => { tone(2000, 1500, 0.05, 0.2); noise(1000, 0.2, 0.2, 0.08); }, boom: (v) => { noise(600, 0.9, 0.8 * v); tone(100, 30, 0.7, 0.5 * v); },
  hurt: () => tone(240, 110, 0.18, 0.35, 0, 'sawtooth'),
  attach: () => { noise(2500, 0.05, 0.4); tone(700, 1100, 0.08, 0.2, 0.08); }, flag: () => { tone(440, 660, 0.25, 0.3); tone(660, 880, 0.3, 0.25, 0.2); },
  thunder: (v) => noise(220, 1.8, 0.7 * v),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.3, 0.3, i * 0.18)), lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f, 0.35, 0.3, i * 0.22))
};
let wind;
export function ambience() { // one quiet looping wind, started once
  if (!ctx || wind) return;
  wind = ctx.createBufferSource(); wind.buffer = noiseBuffer; wind.loop = true;
  const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0.05;
  wind.connect(f).connect(g).connect(out); wind.start();
}
export function play(name, volume = 1) { if (ctx && level && volume > 0.03) SOUNDS[name](Math.min(1, volume)); }
