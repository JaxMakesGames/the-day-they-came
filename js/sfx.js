// All sounds are generated in code, so there are no audio files to lose.
let ctx, out, dest, noiseBuffer, level = 0.7;
const ears = { x: 0, y: 1.6, z: 0 };
export function setVolume(percent) { level = percent / 100; if (out) out.gain.value = level * 2.5; }
export function unlock() { // browsers only allow audio after a click or trigger press
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain(); setVolume(level * 100);
    out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    // the compressor node above keeps many sounds at once from getting loud
    dest = out;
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
  source.connect(g).connect(dest);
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
  f.connect(g).connect(dest);
  s.start(t, Math.random() * 0.4); s.stop(t + length);
}
// A sound placed in the world, so it comes from the right direction (headphones and headset).
// Loudness is still worked out by the game; this only handles direction.
function panner(hrtf) {
  const p = ctx.createPanner();
  p.panningModel = hrtf ? 'HRTF' : 'equalpower'; p.rolloffFactor = 0;
  p.connect(out); return p;
}
function move(node, at) {
  if (node.positionX) { node.positionX.value = at.x; node.positionY.value = at.y ?? ears.y; node.positionZ.value = at.z; }
  else node.setPosition(at.x, at.y ?? ears.y, at.z);
}
// where your head is and which way it faces
export function listen(pos, forward, up) {
  Object.assign(ears, { x: pos.x, y: pos.y, z: pos.z });
  if (!ctx) return;
  const l = ctx.listener;
  if (l.positionX) {
    move(l, pos);
    l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
    l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
  } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z); }
}
const SOUNDS = {
  step: (v) => noise(1200, 0.12, 0.8 * v), push: (v) => noise(1600, 0.16, 0.8 * v),
  jump: () => tone(180, 360, 0.15, 0.25), land: () => { noise(300, 0.18, 0.5); tone(90, 50, 0.15, 0.3); },
  open: () => { tone(400, 600, 0.12, 0.2); tone(600, 800, 0.12, 0.2, 0.1); }, click: () => tone(660, 660, 0.08, 0.2),
  buy: () => { tone(880, 880, 0.1, 0.25); tone(1320, 1320, 0.2, 0.25, 0.09); }, fail: () => tone(200, 120, 0.3, 0.25, 0, 'square'),
  pickup: () => { noise(3000, 0.05, 0.25, 0.2); tone(500, 900, 0.1, 0.2, 0.25); },
  pistol: (v) => { noise(2500, 0.12, 0.45 * v); tone(300, 80, 0.1, 0.25 * v); }, rifle: (v) => { noise(1800, 0.08, 0.35 * v); tone(220, 90, 0.07, 0.2 * v); },
  empty: () => tone(1200, 900, 0.04, 0.15), reload: () => { noise(2000, 0.06, 0.3); noise(1200, 0.08, 0.3, 0.45); tone(300, 600, 0.1, 0.2, 0.9); },
  knife: (v) => { noise(5200, 0.09, 0.35 * v); tone(900, 2400, 0.1, 0.1 * v); },
  stab: (v) => { noise(700, 0.12, 0.6 * v); tone(220, 70, 0.14, 0.3 * v); },
  mg: (v) => { noise(1300, 0.11, 0.55 * v); tone(150, 55, 0.11, 0.35 * v); },
  grenade: (v) => { tone(2000, 1500, 0.05, 0.2 * v); noise(1000, 0.2, 0.2 * v, 0.08); }, boom: (v) => { noise(600, 0.9, 0.8 * v); tone(100, 30, 0.7, 0.5 * v); },
  hurt: () => tone(240, 110, 0.18, 0.35, 0, 'sawtooth'),
  attach: () => { noise(2500, 0.05, 0.4); tone(700, 1100, 0.08, 0.2, 0.08); }, flag: () => { tone(440, 660, 0.25, 0.3); tone(660, 880, 0.3, 0.25, 0.2); },
  thunder: (v) => { noise(2400, 0.18, 0.35 * v); noise(240, 2.8, 1.0 * v, 0.06); noise(130, 3.5, 0.9 * v, 0.5); tone(60, 28, 2.6, 0.5 * v, 0.2); },
  rumble: (v) => { noise(90, 4.5, 1.0 * v); tone(38, 24, 4, 0.6 * v); noise(160, 2.5, 0.5 * v, 1.2); },
  creak: (v) => { tone(210, 150, 0.7, 0.07 * v, 0, 'sawtooth'); tone(167, 240, 0.9, 0.05 * v, 0.5, 'sawtooth'); noise(700, 0.2, 0.2 * v, 1.3); },
  howl: (v) => { tone(310, 520, 1.4, 0.07 * v, 0, 'sine'); tone(520, 260, 2.6, 0.09 * v, 1.3, 'sine'); tone(466, 236, 2.4, 0.04 * v, 1.6, 'sine'); },
  volley: (v) => { for (let i = 0; i < 9; i++) noise(700, 0.14, (0.25 + Math.random() * 0.25) * v, i * 0.11 + Math.random() * 0.07); },
  horn: (v) => { tone(98, 96, 2.8, 0.16 * v, 0, 'sawtooth'); tone(147, 143, 2.6, 0.08 * v, 0.1, 'sawtooth'); },
  crackle: (v) => { for (let i = 0; i < 4; i++) noise(1500 + Math.random() * 4000, 0.025, (0.1 + Math.random() * 0.25) * v, Math.random() * 0.3); noise(420, 0.45, 0.16 * v); },
  distant: (v) => { for (const [d, k] of [[0, 1], [0.45, 0.5], [1.0, 0.25]]) noise(380, 1.6, 0.9 * v * k, d); tone(75, 30, 1.4, 0.6 * v); },
  sniper: (v) => { noise(3500, 0.1, 0.7 * v); noise(700, 0.6, 0.7 * v, 0.02); tone(180, 45, 0.3, 0.45 * v); },
  bolt: () => { for (const [d, f] of [[0.35, 2500], [0.6, 1400], [0.95, 1700], [1.25, 3000]]) noise(f, 0.07, 0.35, d); },
  shatter: (v) => { noise(5000, 0.25, 0.5 * v); tone(2200, 900, 0.15, 0.2 * v); noise(600, 0.7, 0.5 * v, 0.05); },
  fire: (v) => { noise(900, 0.4, 0.22 * v); noise(3000, 0.03, 0.3 * v, 0.1); noise(2200, 0.02, 0.25 * v, 0.27); },
  launch: (v) => { noise(900, 0.35, 0.8 * v); tone(140, 60, 0.3, 0.4 * v); }, siren: (v) => { tone(900, 500, 0.7, 0.25 * v); tone(900, 500, 0.7, 0.25 * v, 0.8); },
  beep: () => tone(880, 880, 0.09, 0.2), go: () => tone(1320, 1320, 0.5, 0.25),
  shiphorn: (v) => { tone(82, 80, 2.4, 0.28 * v, 0, 'sawtooth'); tone(104, 101, 2.4, 0.18 * v, 0.05, 'sawtooth'); },
  ramp: (v) => { noise(900, 0.5, 0.7 * v); tone(90, 40, 0.4, 0.4 * v); noise(2600, 0.7, 0.3 * v, 0.25); },
  // the dead: each kind has its own voice
  walker: (v) => { tone(120, 78, 1.1, 0.22 * v, 0, 'sawtooth'); noise(420, 0.9, 0.18 * v, 0.1); },
  runner: (v) => { tone(520, 900, 0.22, 0.14 * v, 0, 'sawtooth'); tone(880, 380, 0.4, 0.16 * v, 0.2, 'sawtooth'); noise(2600, 0.35, 0.14 * v, 0.1); },
  brute: (v) => { tone(72, 40, 1.4, 0.5 * v, 0, 'sawtooth'); noise(220, 1.3, 0.6 * v); },
  crawler: (v) => { for (let i = 0; i < 6; i++) noise(3200, 0.04, 0.2 * v, i * 0.07); tone(300, 210, 0.5, 0.08 * v, 0.1, 'square'); },
  armoured: (v) => { tone(95, 70, 0.9, 0.24 * v, 0, 'square'); tone(1400, 900, 0.08, 0.1 * v, 0.2); noise(5000, 0.12, 0.18 * v, 0.2); },
  swipe: (v) => { noise(1500, 0.18, 0.45 * v); tone(160, 90, 0.2, 0.2 * v); },
  splat: (v) => { noise(700, 0.22, 0.45 * v); tone(130, 60, 0.18, 0.2 * v); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.3, 0.3, i * 0.18)), lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f, 0.35, 0.3, i * 0.22))
};
// ---- wind: a low bed, slow gusts and a thin whistle that comes and goes ----
let wind;
function loop(type, frequency, q, gain) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuffer; s.loop = true; f.type = type; f.frequency.value = frequency; f.Q.value = q; g.gain.value = gain;
  s.connect(f).connect(g).connect(out); s.start(0, Math.random());
  return { f, g };
}
function wobble(param, rate, depth) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = rate; g.gain.value = depth; o.connect(g).connect(param); o.start();
}
export function ambience() { // started once
  if (!ctx || wind) return;
  wind = true;
  loop('lowpass', 260, 0.7, 0.06);
  const gust = loop('bandpass', 420, 1.2, 0.045);
  wobble(gust.g.gain, 0.09, 0.035); wobble(gust.f.frequency, 0.057, 190);
  const whistle = loop('bandpass', 860, 22, 0.05);
  wobble(whistle.g.gain, 0.071, 0.05); wobble(whistle.f.frequency, 0.043, 160); wobble(whistle.f.frequency, 0.31, 24);
}
let rain;
export function rainSound(amount) {
  if (!ctx) return;
  if (!rain) { if (amount <= 0.02) return; rain = loop('highpass', 1700, 0.5, 0); }
  rain.g.gain.setTargetAtTime(amount * 0.11, ctx.currentTime, 0.6);
}
// ---- now and then something happens out there ----
let nextEvent = 9, nextCrackle = 0, thunderIn = -1;
const EVENTS = ['rumble', 'howl', 'creak', 'volley', 'rumble', 'horn', 'volley'];
export function lightning() { thunderIn = 0.6 + Math.random() * 2.2; } // thunder follows the flash
export function environment(dt, fires) {
  if (!ctx) return;
  const around = (d) => { const a = Math.random() * Math.PI * 2; return { x: ears.x + Math.cos(a) * d, y: ears.y + 2, z: ears.z + Math.sin(a) * d }; };
  if (thunderIn >= 0 && (thunderIn -= dt) < 0) play('thunder', 0.6 + Math.random() * 0.4, around(30));
  if ((nextEvent -= dt) <= 0) {
    nextEvent = 8 + Math.random() * 13;
    play(EVENTS[(Math.random() * EVENTS.length) | 0], 0.5 + Math.random() * 0.4, around(30));
  }
  if ((nextCrackle -= dt) <= 0) { // the nearest burning thing
    nextCrackle = 0.28;
    let best = null, d = 30;
    for (const f of fires) { const q = Math.hypot(f.x - ears.x, f.z - ears.z); if (q < d) { d = q; best = f; } }
    if (best) play('crackle', 1 - d / 32, best);
  }
}
// ---- vehicle engines: a few continuous voices shared by the nearest vehicles ----
let engines;
function engine() {
  const pan = panner(false), gain = ctx.createGain(), low = ctx.createOscillator(), whine = ctx.createOscillator(), whineGain = ctx.createGain();
  const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), track = ctx.createGain(), beat = ctx.createOscillator(), depth = ctx.createGain(), lowFilter = ctx.createBiquadFilter();
  gain.gain.value = 0; gain.connect(pan);
  low.type = 'sawtooth'; lowFilter.type = 'lowpass'; lowFilter.frequency.value = 220; low.connect(lowFilter).connect(gain);
  whine.type = 'sine'; whineGain.gain.value = 0; whine.connect(whineGain).connect(gain);
  noise.buffer = noiseBuffer; noise.loop = true; noise.connect(filter).connect(track).connect(gain);
  beat.type = 'square'; depth.gain.value = 0; beat.connect(depth).connect(track.gain); // clank of the tracks
  for (const n of [low, whine, noise, beat]) n.start();
  return { pan, gain, low, lowFilter, whine, whineGain, filter, track, beat, depth, vehicle: null };
}
export function vehicleAudio(vehicles, mine, on) {
  if (!ctx) return;
  engines ||= Array.from({ length: 4 }, engine);
  const t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.08);
  const loud = !on || !level ? [] : vehicles.filter((v) => !v.dead && (v.driver || v.speed > 1))
    .map((v) => ({ v, d: Math.hypot(v.x - ears.x, v.y - ears.y, v.z - ears.z) }))
    .filter((o) => o.v === mine || o.d < (o.v.type === 'plane' ? 150 : 70))
    .sort((a, b) => (a.v === mine ? -1 : b.v === mine ? 1 : a.d - b.d)).slice(0, engines.length);
  engines.forEach((e, i) => {
    const o = loud[i];
    if (!o) return set(e.gain.gain, 0);
    const v = o.v, jet = v.type === 'plane', speed = Math.abs(v.speed), range = jet ? 150 : 70;
    move(e.pan, v === mine ? { x: ears.x, y: ears.y - 1, z: ears.z } : v);
    set(e.gain.gain, v === mine ? 0.16 : 0.34 * (1 - o.d / range) ** 2);
    set(e.low.frequency, jet ? 70 + speed * 1.5 : 34 + speed * 4.5);
    set(e.lowFilter.frequency, jet ? 320 : 150 + speed * 14);
    set(e.whine.frequency, 520 + speed * 30);
    set(e.whineGain.gain, jet ? 0.04 + speed * 0.002 : 0);
    e.filter.type = jet ? 'bandpass' : 'lowpass';
    set(e.filter.frequency, jet ? 420 + speed * 38 : 520);
    set(e.track.gain, jet ? 0.35 + speed * 0.012 : 0.25);
    set(e.beat.frequency, Math.max(1, speed * 1.9));
    set(e.depth.gain, jet ? 0 : Math.min(0.35, speed * 0.06));
  });
}
export function play(name, volume = 1, at = null) {
  if (!ctx || !level || volume <= 0.03) return;
  if (at) { const p = panner(true); move(p, at); dest = p; setTimeout(() => p.disconnect(), 7000); }
  SOUNDS[name](Math.min(1, volume));
  dest = out;
}

// ---- the beds of sound for the special maps: sea, ship and landing boat engines ----
let beds;
export function modeAmbience(sea, ship, engine) {
  if (!ctx) return;
  if (!beds) {
    if (!sea && !ship && !engine) return;
    const surf = loop('lowpass', 520, 0.5, 0); wobble(surf.f.frequency, 0.13, 240);
    const hum = loop('lowpass', 95, 9, 0), motor = loop('bandpass', 140, 5, 0); wobble(motor.f.frequency, 23, 45);
    beds = { surf, hum, motor };
  }
  beds.surf.g.gain.setTargetAtTime(sea * 0.16, ctx.currentTime, 0.5);
  beds.hum.g.gain.setTargetAtTime(ship * 0.5, ctx.currentTime, 0.5);
  beds.motor.g.gain.setTargetAtTime(engine * 0.5, ctx.currentTime, 0.3);
}
// for the music, which plays through the same volume control
export const audio = () => (ctx && level ? { ctx, out, noise: noiseBuffer } : null);
