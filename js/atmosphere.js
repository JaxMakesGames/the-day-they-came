// Effects that follow you around: dust, embers, falling dirt, drifting mist, campfires,
// soft shadows and vehicle dust trails. Particles are drawn as a few large batches.
import * as THREE from 'three';
import { terrain, campfires, dugouts, passages } from './world.js';

function soft(inner, outer) { // a round, soft-edged dot
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  f.addColorStop(0, inner); f.addColorStop(1, outer);
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const HIDDEN = -999, rand = (a) => (Math.random() - 0.5) * a;

export function createAtmosphere(scene) {
  const dot = soft('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  function particles(count, color, size, opacity, glow) {
    const pos = new Float32Array(count * 3).fill(HIDDEN), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, map: dot, transparent: true, opacity, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
    points.frustumCulled = false; scene.add(points);
    const list = Array.from({ length: count }, () => ({ x: 0, y: HIDDEN, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }));
    return { pos, geo, list, write(i) { const p = list[i]; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; }, done() { geo.attributes.position.needsUpdate = true; } };
  }
  const dust = particles(450, 0xbfae8c, 0.045, 0.6);
  for (const p of dust.list) Object.assign(p, { x: Math.random() * 22, y: Math.random() * 7, z: Math.random() * 22, vx: rand(1), vy: rand(0.15), vz: rand(1) });
  const embers = particles(220, 0xff8a30, 0.09, 1, true);
  const dirt = particles(140, 0x7a5c3a, 0.07, 0.9);
  const trail = particles(260, 0x8c7a5c, 1.6, 0.2);
  const contrail = particles(200, 0xaab4c4, 1.1, 0.22);

  const batch = (geo, material, count) => { const m = new THREE.InstancedMesh(geo, material, count); m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
  const dummy = new THREE.Object3D();
  const place = (mesh, n, x, y, z, sx, sy, sz, turn = 0) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, turn, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(n, dummy.matrix);
  };
  const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
  const decal = (color, map, opacity, count, glow) => batch(flat, new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }), count);
  const shadows = decal(0x000000, dot, 0.6, 130);
  const glows = decal(0xff7a20, dot, 0.5, 24, true);
  // lanterns hanging under the dugout and passage roofs, with a pool of light below
  const hanging = [...dugouts, ...passages].map(([x, z]) => ({ x, z, floor: terrain(x, z) }));
  const lanterns = batch(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc06a }), hanging.length);
  hanging.forEach((h, i) => place(lanterns, i, h.x, -0.12, h.z, 1, 1.3, 1));
  lanterns.count = hanging.length;
  const flames = batch(new THREE.ConeGeometry(0.16, 0.7, 6), new THREE.MeshBasicMaterial({ color: 0xff8a20, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }), 80);
  const mist = batch(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x6d7585, map: dot, transparent: true, opacity: 0.2, depthWrite: false }), 40);
  const banks = Array.from({ length: 40 }, () => ({ x: Math.random() * 100, z: Math.random() * 100, h: 0.5 + Math.random() * 2, w: 7 + Math.random() * 9, speed: 0.5 + Math.random() }));
  const wrap = (v, centre, size) => centre + ((((v - centre) % size) + size * 1.5) % size) - size / 2;

  let time = 0, dustAt = 0, smokeAt = 0, trailNext = 0, contrailNext = 0, sources = [], look = 0;
  function update(dt, match, eye, vr, yaw) {
    time += dt;
    const near = (o, r) => Math.hypot(o.x - eye.x, o.z - eye.z) < r;

    // floating dust all round you
    const dustCount = vr ? 260 : 450;
    for (let i = 0; i < dustCount; i++) {
      const p = dust.list[i];
      p.x += (p.vx + 0.35) * dt; p.y += (p.vy + Math.sin(time + i) * 0.05) * dt; p.z += p.vz * dt * 0.5;
      p.x = wrap(p.x, eye.x, 22); p.y = wrap(p.y, eye.y + 1, 7); p.z = wrap(p.z, eye.z, 22);
      dust.write(i);
    }
    dust.geo.setDrawRange(0, dustCount); dust.done();

    // sparks and embers from fires
    if ((look -= dt) <= 0) { look = 0.5; sources = [...match.fires, ...campfires].filter((f) => near(f, 60)); }
    embers.list.forEach((p, i) => {
      if ((p.life -= dt) <= 0) {
        const s = sources.length ? sources[(Math.random() * sources.length) | 0] : null;
        if (s && i > 40) {
          const r = s.radius || 0.6;
          Object.assign(p, { x: s.x + rand(r), y: s.y + 0.3, z: s.z + rand(r), vx: rand(0.8) + 0.5, vy: 0.8 + Math.random() * 1.8, vz: rand(0.8), life: 1 + Math.random() * 2.5 });
        } else if (Math.random() < dt * 2) { // a few stray sparks on the wind
          Object.assign(p, { x: eye.x + rand(30), y: terrain(eye.x, eye.z) + 0.5 + Math.random() * 4, z: eye.z + rand(30), vx: 1 + Math.random(), vy: rand(0.6), vz: rand(0.6), life: 1.5 });
        } else p.y = HIDDEN;
      } else {
        p.x += (p.vx + Math.sin(time * 5 + i) * 0.5) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.cos(time * 4 + i) * 0.5) * dt;
      }
      embers.write(i);
    });
    embers.done();

    // dirt trickling down nearby trench walls
    let tries = 6;
    dirt.list.forEach((p, i) => {
      if (p.y === HIDDEN) {
        if (tries > 0) {
          tries--;
          const x = eye.x + rand(16), z = eye.z + rand(16), floor = terrain(x, z);
          if (floor < -0.9) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (terrain(x + dx * 1.6, z + dz * 1.6) < -0.5) continue;
            let k = 0.2; while (k < 1.6 && terrain(x + dx * k, z + dz * k) < floor + 0.5) k += 0.1;
            for (let n = 0; n < 5 && i + n < dirt.list.length; n++) Object.assign(dirt.list[i + n], { x: x + dx * (k - 0.25) + rand(0.2), y: floor + 1 + Math.random() * 0.4, z: z + dz * (k - 0.25) + rand(0.2), vx: -dx * 0.25, vy: -Math.random(), vz: -dz * 0.25, life: floor });
            break;
          }
        }
      } else {
        p.vy -= 6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < p.life) p.y = HIDDEN;
      }
      dirt.write(i);
    });
    dirt.done();

    // low mist and smoke drifting across the ground
    let n = 0;
    for (const b of banks.slice(0, vr ? 18 : 40)) {
      b.x += b.speed * dt; b.x = wrap(b.x, eye.x, 100); b.z = wrap(b.z, eye.z, 100);
      const close = Math.min(1, Math.max(0, Math.hypot(b.x - eye.x, b.z - eye.z) / 12 - 0.4)); // never a wall in your face
      place(mist, n++, b.x, terrain(b.x, b.z) + b.h, b.z, b.w * close, b.w * 0.34 * close, 1, yaw);
    }
    mist.count = n; mist.instanceMatrix.needsUpdate = true;

    // campfires
    let f = 0, g = 0;
    for (const c of campfires) {
      if (!near(c, 110)) continue;
      const flicker = 1 + 0.2 * Math.sin(time * 13 + c.x) + 0.12 * Math.sin(time * 29 + c.z);
      for (let k = 0; k < 6 && f < 80; k++) {
        const a = k * 1.9, h = 0.6 + 0.5 * Math.abs(Math.sin(time * 7 + k * 2.1));
        place(flames, f++, c.x + Math.cos(a) * 0.22, c.y + 0.15 + h * 0.3, c.z + Math.sin(a) * 0.22, 1, h, 1);
      }
      if (g < 24) place(glows, g++, c.x, c.y + 0.07, c.z, 9 * flicker, 1, 9 * flicker);
    }
    for (const fire of match.fires) if (g < 24) place(glows, g++, fire.x, fire.y + 0.09, fire.z, fire.radius * 3.4, 1, fire.radius * 3.4);
    for (const h of hanging) if (g < 24 && near(h, 60)) place(glows, g++, h.x, h.floor + 0.05, h.z, 6, 1, 6);
    flames.count = f; glows.count = g;
    flames.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;

    // soft shadows under fighters and vehicles, and dust thrown up behind moving vehicles
    let s = 0;
    for (const u of match.units) {
      if (u.dead || u.isPlayer || u.vehicle || !near(u, 60) || s >= 110) continue;
      const floor = terrain(u.x, u.z);
      if (u.y - floor < 1.5) place(shadows, s++, u.x, floor + 0.04, u.z, 1.6, 1, 1.6);
    }
    trailNext -= dt; contrailNext -= dt;
    for (const v of match.vehicles) {
      if (v.dead || !near(v, 150)) continue;
      const floor = terrain(v.x, v.z), high = Math.max(0, v.y - floor), fade = Math.max(0.4, 1 - high / 60);
      const big = v.type === 'tank' ? [6, 9] : [9 * fade, 10 * fade];
      if (s < 130) place(shadows, s++, v.x, floor + 0.08, v.z, big[0], 1, big[1], v.yaw);
      const sx = Math.sin(v.yaw), sz = Math.cos(v.yaw);
      if (high < 3 && Math.abs(v.speed) > 2 && trailNext <= 0) for (const side of [-1.6, 1.6]) {
        const p = trail.list[dustAt = (dustAt + 1) % trail.list.length];
        Object.assign(p, { x: v.x - sx * 3.6 + sz * side + rand(0.6), y: floor + 0.4, z: v.z - sz * 3.6 - sx * side + rand(0.6), vx: rand(1), vy: 0.5 + Math.random(), vz: rand(1), life: 1.3 });
      }
      if (v.type === 'plane' && v.speed > 22 && high > 6 && contrailNext <= 0) for (const side of [-4.4, 4.4]) {
        const p = contrail.list[smokeAt = (smokeAt + 1) % contrail.list.length];
        Object.assign(p, { x: v.x - sx * 1.7 + sz * side, y: v.y + 1.5, z: v.z - sz * 1.7 - sx * side, vx: 0, vy: 0, vz: 0, life: 0.9 });
      }
    }
    if (trailNext <= 0) trailNext = 0.08;
    if (contrailNext <= 0) contrailNext = 0.04;
    shadows.count = s; shadows.instanceMatrix.needsUpdate = true;
    for (const set of [trail, contrail]) {
      set.list.forEach((p, i) => {
        if (p.y === HIDDEN) return;
        if ((p.life -= dt) <= 0) p.y = HIDDEN; else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
        set.write(i);
      });
      set.done();
    }
  }
  return { update };
}
