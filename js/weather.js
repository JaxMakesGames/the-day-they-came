// Weather and time of day. Both are worked out from the match clock, so everyone online sees the same sky.
import * as THREE from 'three';
import { boxesNear } from './world.js';
import { rainSound } from './sfx.js';

// each spell lasts 80 s and blends into the next
export const SPELLS = ['CLEAR', 'CLEAR', 'FOG', 'CLEAR', 'RAIN', 'THUNDERSTORM', 'RAIN', 'CLEAR', 'SNOW', 'FOG'];
const SPELL = 80, BLEND = 14, DAY = 720; // a whole day and night takes 12 minutes
const AMOUNT = { CLEAR: {}, FOG: { fog: 1 }, RAIN: { rain: 0.7, fog: 0.25, cloud: 0.6 }, THUNDERSTORM: { rain: 1, fog: 0.3, storm: 1, cloud: 1 }, SNOW: { snow: 1, fog: 0.35, cloud: 0.3 } };

export function weatherAt(clock) {
  const i = Math.floor(clock / SPELL), left = (i + 1) * SPELL - clock;
  const a = AMOUNT[SPELLS[i % SPELLS.length]], b = AMOUNT[SPELLS[(i + 1) % SPELLS.length]];
  const k = left < BLEND ? 1 - left / BLEND : 0, mix = (n) => (a[n] || 0) * (1 - k) + (b[n] || 0) * k;
  return { name: SPELLS[i % SPELLS.length], rain: mix('rain'), snow: mix('snow'), fog: mix('fog'), storm: mix('storm'), cloud: mix('cloud') };
}
// light level 0 (middle of the night) to 1 (noon); a match starts mid-morning
export const daylight = (clock) => 0.5 - 0.5 * Math.cos((clock / DAY + 0.3) * Math.PI * 2);

const NIGHT = new THREE.Color(0x090d17), DUSK = new THREE.Color(0x3a2a33), NOON = new THREE.Color(0x66788e), GREY = new THREE.Color(0x59606a);

export function createWeather(scene, backdrop) {
  const COUNT = 900, rainPos = new Float32Array(COUNT * 6), snowPos = new Float32Array(COUNT * 3);
  const seeds = Array.from({ length: COUNT }, () => [Math.random() * 30, Math.random() * 16, Math.random() * 30, Math.random()]);
  const geometry = (array) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(array, 3)); return g; };
  const rain = new THREE.LineSegments(geometry(rainPos), new THREE.LineBasicMaterial({ color: 0x9db4d8, transparent: true, opacity: 0.45, depthWrite: false }));
  const snow = new THREE.Points(geometry(snowPos), new THREE.PointsMaterial({ color: 0xeef4ff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false }));
  for (const m of [rain, snow]) { m.frustumCulled = false; m.visible = false; scene.add(m); }
  const sky = new THREE.Color(), dome = new THREE.Color();
  let time = 0, sheltered = false, checkAt = 0;
  const wrap = (v, centre, size) => centre + ((((v - centre) % size) + size * 1.5) % size) - size / 2;

  // light = how much falls: 'OFF' turns rain and snow off, and VR always draws fewer drops
  function update(clock, dt, eye, vr, detail = 'FULL', own = null) { // own: a fixed sky for a special mode
    time += dt;
    const w = own ? { name: 'OWN', rain: own.rain, snow: own.snow, fog: 0, storm: own.storm, cloud: 0 } : weatherAt(clock), day = daylight(clock);
    // colour of the sky and the mist: night, through dusk, to an overcast noon
    if (day < 0.35) sky.copy(NIGHT).lerp(DUSK, day / 0.35); else sky.copy(DUSK).lerp(NOON, Math.min(1, (day - 0.35) / 0.5));
    sky.lerp(GREY, w.fog * 0.6 * (0.25 + day * 0.75));
    sky.multiplyScalar(1 - w.cloud * 0.35);
    if (own) sky.copy(own.sky);
    scene.background.copy(sky); scene.fog.color.copy(sky);
    if (own) backdrop.setLight({ hemi: own.hemi, sun: own.sun, fog: 1, storm: own.storm, dome: own.dome.isColor ? own.dome : dome.setScalar(own.dome) });
    else backdrop.setLight({ hemi: 1.15 + day * 0.85 - w.cloud * 0.25, sun: 0.35 + day * 1.25 * (1 - w.cloud * 0.6), fog: 1 - 0.52 * w.fog,
      storm: w.storm, dome: dome.setScalar(0.34 + day * 0.84 - w.cloud * 0.18) });

    if ((checkAt -= dt) <= 0) { // no rain under a roof
      checkAt = 0.4;
      sheltered = boxesNear(eye.x, eye.z).some((b) => b.y > eye.y && b.y < eye.y + 8 && b.w > 3 && b.d > 3 && Math.abs(eye.x - b.x) < b.w / 2 && Math.abs(eye.z - b.z) < b.d / 2);
    }
    const dry = sheltered || detail === 'OFF';
    const rainCount = dry ? 0 : Math.round(w.rain * (vr ? 420 : COUNT)), snowCount = dry ? 0 : Math.round(w.snow * (vr ? 420 : COUNT));
    rain.visible = rainCount > 0; snow.visible = snowCount > 0;
    for (let i = 0; i < rainCount; i++) {
      const [sx, sy, sz, r] = seeds[i];
      const x = wrap(sx + time * 2.5, eye.x, 30), y = wrap(sy - time * (13 + r * 5), eye.y + 3, 16), z = wrap(sz, eye.z, 30);
      rainPos.set([x, y, z, x + 0.07, y + 0.55, z], i * 6);
    }
    for (let i = 0; i < snowCount; i++) {
      const [sx, sy, sz, r] = seeds[i];
      snowPos.set([wrap(sx + Math.sin(time * 0.8 + r * 9) * 0.7 + time * 0.8, eye.x, 30), wrap(sy - time * (0.9 + r), eye.y + 3, 16), wrap(sz + Math.cos(time * 0.6 + r * 7) * 0.7, eye.z, 30)], i * 3);
    }
    if (rain.visible) { rain.geometry.setDrawRange(0, rainCount * 2); rain.geometry.attributes.position.needsUpdate = true; }
    if (snow.visible) { snow.geometry.setDrawRange(0, snowCount); snow.geometry.attributes.position.needsUpdate = true; }
    rainSound(w.rain * (sheltered ? 0.4 : 1));
    return w;
  }
  return { update, rain, snow };
}
