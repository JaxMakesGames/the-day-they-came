// Tank and jet models, steering wheels, bomb warning rings and damage smoke.
import * as THREE from 'three';
import { mergeParts } from './actors.js';
import { STATS, BLAST } from './vehicles.js';
import { terrain } from './world.js';
import { TEAM } from './teams.js';
const PAINT = Object.fromEntries(Object.entries(TEAM).map(([team, t]) => [team, t.paint]));

function tankParts([a, b]) {
  const body = [['box', 3.4, .8, 6.4, 0, 1.1, 0, a], ['box', 3.2, .5, 1.4, 0, 1.15, 3.3, b, .45]];
  for (const s of [-1, 1]) {
    body.push(['box', .18, .7, 6.6, s * 1.85, 1.15, 0, a], ['box', .6, .25, 6.2, s * 1.6, .12, 0, 0x222222], ['box', .6, .18, 5.6, s * 1.6, .95, 0, 0x2b2b2b]);
    for (let i = 0; i < 7; i++) body.push(['drum', .8, .45, .8, s * 1.6, .5, -2.55 + i * .85, b, 0, 0, 1.5708], ['drum', .3, .5, .3, s * 1.62, .5, -2.55 + i * .85, 0x555555, 0, 0, 1.5708]);
    for (let i = 0; i < 4; i++) body.push(['box', .04, .6, .05, s * 1.96, 1.15, -2.2 + i * 1.5, b]);
  }
  // Molotov launcher pipe on the front
  body.push(['drum', .42, 1.3, .42, 1.0, 1.75, 3.2, 0x333333, 1.4], ['drum', .5, .14, .5, 1.0, 1.85, 3.75, 0xd9641e, 1.4]);
  const top = [['box', 2.7, .75, 3.0, 0, 1.9, -.4, a], ['box', 1.9, .7, 1.2, 0, 1.88, 1.3, a, .18], ['box', 2.9, .45, 1.1, 0, 1.85, -2.2, b],
    ['drum', .28, 4.2, .28, 0, 1.9, 3.7, a, 1.5708], ['drum', .42, .6, .42, 0, 1.9, 3.3, b, 1.5708], ['drum', .34, .3, .34, 0, 1.9, 5.8, b, 1.5708],
    ['drum', .9, .25, .9, -.6, 2.38, -.6, b], ['box', .5, .4, .5, .6, 2.45, .1, a], ['box', .09, .09, 1.5, -.6, 2.72, .1, 0x1c1c1c],
    ['drum', .04, 2.6, .04, -1.2, 3.4, -2.4, 0x222222], ['drum', .04, 2.0, .04, 1.2, 3.1, -2.4, 0x222222]];
  for (const s of [-1, 1]) { top.push(['box', .06, .06, 1.3, s * 1.45, 2.25, -2.1, b]); for (let i = 0; i < 3; i++) top.push(['drum', .16, .45, .16, s * 1.4, 2.15 + i * .14, .35 - i * .18, 0x333333, 1.1]); }
  return [...body, ...top];
}
function jetParts([a, b]) {
  const p = [['drum', 1.3, 7, 1.15, 0, 1.6, -.6, a, 1.5708], ['cone', 1.3, 3, 1.15, 0, 1.6, 4.4, a, 1.5708], ['ball', .8, .75, 2.4, 0, 2.15, 2.2, 0x1b2a38], ['box', .5, .2, 4, 0, 2.25, -.8, b]];
  for (const s of [-1, 1]) p.push(
    ['box', .8, .8, 4.6, s * .85, 1.45, -1.2, b], ['drum', .62, .9, .62, s * .5, 1.55, -4.5, 0x2a2a2a, 1.5708],
    ['box', 3.6, .14, 2.0, s * 2.7, 1.55, -1.1, a, 0, s * .28], ['box', 2.4, .1, 1.1, s * .9, 1.75, 1.6, b, 0, s * 1.1],
    ['box', 2.0, .1, 1.2, s * 1.8, 1.5, -4.0, a, 0, s * .45], ['box', .1, 2.0, 1.4, s * 1.05, 2.8, -3.3, a, -.45, 0, -s * .35],
    ['drum', .18, 2.6, .18, s * 4.5, 1.55, -1.7, 0xdddddd, 1.5708], ['box', .12, .35, .8, s * 2.4, 1.3, -1.1, b],
    ['drum', .1, .8, .1, s * .6, .7, -1.5, 0x777777], ['drum', .45, .25, .45, s * .6, .25, -1.5, 0x111111, 0, 0, 1.5708]);
  p.push(['drum', .1, .8, .1, 0, .7, 2.8, 0x777777], ['drum', .4, .2, .4, 0, .25, 2.8, 0x111111, 0, 0, 1.5708]);
  return p;
}
export function createFleetView(scene, rig) {
  const meshes = new Map();
  const bombShape = mergeParts([['drum', .45, 1.4, .45, 0, 0, 0, 0x3c4432, 1.5708], ['cone', .45, .5, .45, 0, 0, .95, 0x3c4432, 1.5708], ['box', .8, .06, .35, 0, 0, -.75, 0x222222], ['box', .06, .8, .35, 0, 0, -.75, 0x222222]]);
  const painted = () => new THREE.MeshLambertMaterial({ vertexColors: true });
  const pool = (n, make) => Array.from({ length: n }, () => { const m = make(); m.visible = false; scene.add(m); return m; });
  const ring = (geo, opacity) => () => { geo.rotateX(-Math.PI / 2); return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff1010, transparent: true, opacity, fog: false, depthWrite: false, side: THREE.DoubleSide })); };
  const rings = pool(12, ring(new THREE.RingGeometry(BLAST - 1, BLAST, 40), 0.95)), discs = pool(12, ring(new THREE.CircleGeometry(BLAST, 40), 0.3));
  const bombs = pool(12, () => new THREE.Mesh(bombShape, painted()));
  const puffs = pool(40, () => new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 5), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.5, depthWrite: false })));
  const steering = () => {
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x151515 });
    g.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 8, 24), mat), new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.02), mat), new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.02), mat));
    g.visible = false; return g;
  };
  const prompt = steering(), held = steering();
  prompt.scale.setScalar(1.6); scene.add(prompt); rig.add(held);
  let time = 0;
  const flame = new THREE.ConeGeometry(0.34, 2.2, 8); flame.rotateX(-Math.PI / 2); flame.translate(0, 0, -1.1);
  const burn = new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending });
  // own = the vehicle you are sitting in. In VR it is never tilted, which keeps the cockpit steady
  function update(match, dt, own, vr) {
    time += dt;
    let puff = 0;
    match.vehicles.forEach((v, i) => {
      let mesh = meshes.get(i);
      if (!mesh) {
        mesh = new THREE.Mesh(mergeParts((v.type === 'tank' ? tankParts : jetParts)(PAINT[v.team])), painted());
        mesh.rotation.order = 'YXZ'; scene.add(mesh); meshes.set(i, mesh);
        mesh.userData.move = { pitch: 0, roll: 0, yaw: v.yaw, kick: 0, cool: 0 };
        if (v.type === 'plane') mesh.userData.burners = [-0.5, 0.5].map((x) => { const f = new THREE.Mesh(flame, burn); f.position.set(x, 1.55, -4.9); f.visible = false; mesh.add(f); return f; });
        if (v.type === 'plane') mesh.userData.load = [-2, 0, 2].map((x) => { const b = new THREE.Mesh(bombShape, painted()); b.position.set(x, x ? 1.05 : 0.75, -0.9); mesh.add(b); return b; });
      }
      // suspension, engine shake, recoil and banking: looks only, the driving itself is unchanged
      const move = mesh.userData.move, steady = v === own && vr, ease = Math.min(1, dt * 5);
      if (v.cool > move.cool + 0.3 && v.type === 'tank') move.kick = 0.35;
      move.cool = v.cool; move.kick = Math.max(0, move.kick - dt * 1.2);
      let pitch = 0, roll = 0, bob = 0;
      if (v.type === 'tank' && !v.dead) {
        const sx = Math.sin(v.yaw), sz = Math.cos(v.yaw), slope = (a, b) => Math.max(-0.16, Math.min(0.16, Math.atan2(terrain(v.x + a, v.z + b) - terrain(v.x - a, v.z - b), 5)));
        pitch = -slope(sx * 2.5, sz * 2.5) - move.kick * 0.12; roll = slope(sz * 2.5, -sx * 2.5);
        bob = v.driver ? Math.sin(time * 31 + i) * 0.012 + Math.abs(Math.sin(time * 9 + i)) * Math.abs(v.speed) * 0.006 : 0;
      } else if (v.type === 'plane' && dt > 0) {
        const turn = Math.atan2(Math.sin(v.yaw - move.yaw), Math.cos(v.yaw - move.yaw)) / dt;
        if (v.y - terrain(v.x, v.z) > 3) roll = Math.max(-0.6, Math.min(0.6, -turn * 0.55));
      }
      move.yaw = v.yaw;
      move.pitch += (pitch - move.pitch) * ease; move.roll += (roll - move.roll) * ease;
      if (steady) { move.pitch = move.roll = bob = 0; }
      const back = steady ? 0 : move.kick * 0.5;
      mesh.position.set(v.x - Math.sin(v.yaw) * back, v.y + bob, v.z - Math.cos(v.yaw) * back);
      mesh.rotation.set(v.falling ? 0.6 : -v.pitch + move.pitch, v.yaw, v.dead ? 0.25 : v.falling ? time * 4 : move.roll);
      mesh.userData.burners?.forEach((f) => { f.visible = !v.dead && v.speed > 8; f.scale.set(1, 1, 0.3 + v.speed / 40 + Math.random() * 0.25); });
      mesh.material.color.set(v.dead ? 0x2a2622 : v.hit > 0 ? 0xff7060 : 0xffffff);
      mesh.userData.load?.forEach((b, n) => { b.visible = n < v.ammo; });
      if (v.dead || v.falling || v.hp < STATS[v.type].hp * 0.5) for (let k = 0; k < 4 && puff < 40; k++) {
        const rise = (time * 0.6 + k / 4 + i * 0.13) % 1, s = puffs[puff++];
        s.visible = true; s.position.set(v.x + Math.sin(k * 2) * rise, v.y + 2 + rise * 4, v.z + Math.cos(k * 2) * rise); s.scale.setScalar(0.6 + rise * 2);
      }
    });
    for (let i = puff; i < 40; i++) puffs[i].visible = false;
    for (let i = 0; i < 12; i++) {
      const b = match.bombs[i];
      rings[i].visible = discs[i].visible = bombs[i].visible = !!b;
      if (!b) continue;
      rings[i].position.set(b.to.x, b.to.y + 0.35, b.to.z); discs[i].position.set(b.to.x, b.to.y + 0.25, b.to.z);
      discs[i].material.opacity = 0.22 + 0.18 * Math.sin(time * 12);
      bombs[i].position.set(b.x, b.y, b.z); bombs[i].rotation.set(b.k * 1.4, Math.atan2(b.to.x - b.from.x, b.to.z - b.from.z), 0);
    }
  }
  return { update, prompt, held };
}
