// The giant team statues: the figure, its health bar, cracks, collapse and rubble.
// Decorative in other modes; in Last Tower Standing they are the objectives. The rules live in bots.js.
import * as THREE from 'three';
import { mergeParts } from './actors.js';
import { SPECIES } from './species.js';
import { STATUES } from './world.js';
import { TEAMS, TEAM } from './teams.js';

const SCALE = 5.6, BASE = 1.75; // height of the plinth top

// the team's own character, larger than life, one arm raised, weathered towards stone
function figure(team) {
  const s = SPECIES[team], parts = [];
  const add = (list, side, x, y, tilt, lean) => {
    const geo = mergeParts(list, side);
    geo.rotateZ(lean); geo.rotateX(tilt); geo.translate(x * side, y, 0);
    parts.push(geo);
  };
  add(s.body, 1, 0, 0, 0, 0);
  for (const side of [-1, 1]) {
    add(s.arm, side, s.shoulder[0], s.shoulder[1], side > 0 ? -2.75 : -0.25, side > 0 ? 0 : -0.35);
    add(s.leg, side, s.hip[0], s.hip[1], 0, 0);
  }
  const pos = [], nor = [], col = [], stone = new THREE.Color(0x8d8a80), c = new THREE.Color(), accent = new THREE.Color(TEAM[team].color);
  for (const g of parts) {
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    const k = g.attributes.color.array;
    for (let i = 0; i < k.length; i += 3) {
      c.setRGB(k[i], k[i + 1], k[i + 2]).lerp(stone, 0.3).lerp(accent, 0.08);
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, list] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  out.scale(SCALE, SCALE, SCALE);
  out.computeBoundingBox();
  out.translate(0, BASE - out.boundingBox.min.y, 0); // stand on the plinth
  out.computeBoundingSphere();
  return out;
}

// jagged dark lines that follow the surface: found by aiming rays at the figure from outside
function cracks(mesh, seed, count) {
  let n = seed;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const ray = new THREE.Raycaster(), from = new THREE.Vector3(), dir = new THREE.Vector3(), seg = new THREE.Object3D();
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), unit = box.attributes.position.array, pos = [], v = new THREE.Vector3();
  const height = mesh.geometry.boundingBox.max.y - BASE;
  for (let i = 0; i < count; i++) {
    let angle = (rnd() - 0.5) * 3.4, y = BASE + height * (0.15 + rnd() * 0.65), last = null;
    for (let step = 0; step < 14; step++) {
      from.set(Math.sin(angle) * 14, y, Math.cos(angle) * 14);
      dir.set(-Math.sin(angle), 0, -Math.cos(angle));
      ray.set(from, dir);
      const hit = ray.intersectObject(mesh, false)[0];
      const at = hit ? hit.point.addScaledVector(dir, -0.06) : null;
      if (at && last && at.distanceTo(last) < 1.8) {
        seg.position.copy(last).lerp(at, 0.5); seg.lookAt(at); seg.scale.set(0.09 + rnd() * 0.08, 0.09, last.distanceTo(at) + 0.08); seg.updateMatrix();
        for (let k = 0; k < unit.length; k += 3) { v.set(unit[k], unit[k + 1], unit[k + 2]).applyMatrix4(seg.matrix); pos.push(v.x, v.y, v.z); }
      }
      last = at;
      angle += (rnd() - 0.5) * 0.16; y += (rnd() - 0.68) * 0.95;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x0c0a09 }));
}

function rubble(team, count, spread, size, seed) {
  let n = seed;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshLambertMaterial({ color: new THREE.Color(0x77746b).lerp(new THREE.Color(TEAM[team].color), 0.15) }), count);
  const o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = rnd() * 6.3, d = 2 + rnd() * spread, s = size * (0.4 + rnd());
    o.position.set(Math.sin(a) * d, d < 3.6 ? BASE + s * 0.3 : s * 0.3, Math.cos(a) * d);
    o.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); o.scale.setScalar(s); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  return mesh;
}

export function createStatues(scene) {
  const smokeShape = new THREE.SphereGeometry(1, 7, 5);
  const list = TEAMS.map((team, i) => {
    const at = STATUES[team], group = new THREE.Group();
    group.position.set(at.x, at.y, at.z); group.rotation.y = at.turn;
    scene.add(group);
    const body = new THREE.Mesh(figure(team), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2c261f }));
    const holder = new THREE.Group(); holder.add(body); group.add(holder);
    const top = body.geometry.boundingBox.max.y;
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, fog: false, depthTest: false }));
    bar.renderOrder = 6; bar.visible = false; bar.position.set(at.x, at.y + top + 2, at.z); scene.add(bar);
    const debris = rubble(team, 70, 6, 1.2, 77 + i); debris.visible = false; group.add(debris);
    const chips = rubble(team, 18, 4, 0.55, 177 + i); chips.visible = false; group.add(chips);
    const smoke = new THREE.InstancedMesh(smokeShape, new THREE.MeshBasicMaterial({ color: 0x4a4744, transparent: true, opacity: 0.4, depthWrite: false }), 14);
    smoke.visible = false; smoke.frustumCulled = false; group.add(smoke);
    return { team, at, group, holder, body, bar, canvas, texture, debris, chips, smoke, layers: null, shown: '', fall: 0, top };
  });

  function drawBar(s, percent) {
    const g = s.canvas.getContext('2d'), low = percent <= 25;
    g.fillStyle = 'rgba(8,12,18,0.85)'; g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${TEAM[s.team].one} STATUE  ${percent}%${low ? '  DANGER' : ''}`, 256, 36, 490);
    g.fillStyle = '#2a2f36'; g.fillRect(16, 72, 480, 40);
    g.fillStyle = low ? '#ff3b2f' : percent <= 50 ? '#f0b323' : TEAM[s.team].css; g.fillRect(16, 72, 480 * percent / 100, 40);
    s.texture.needsUpdate = true;
  }
  const dummy = new THREE.Object3D();
  let time = 0;
  function update(match, dt, eye) {
    time += dt;
    const active = match.mode === 'TOWER';
    for (const s of list) {
      const state = match.statues[s.team], ratio = active ? state.hp / state.max : 1, gone = active && state.out;
      const percent = state.out ? 0 : Math.max(1, Math.ceil(ratio * 100));
      s.bar.visible = active && !state.out;
      if (s.bar.visible) {
        if (s.shown !== percent) drawBar(s, s.shown = percent);
        const d = Math.hypot(s.at.x - eye.x, s.at.z - eye.z), size = Math.max(5, d / 11);
        s.bar.scale.set(size, size / 4, 1);
        s.bar.position.y = s.at.y + s.top + 1.5 + size / 8;
      }
      const stage = !active ? 0 : ratio <= 0.25 ? 3 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 1 : 0;
      if (stage && !s.layers) { // built the first time it is needed
        const probe = new THREE.Mesh(s.body.geometry, s.body.material); probe.updateMatrixWorld();
        s.layers = [cracks(probe, 11, 7), cracks(probe, 23, 10), cracks(probe, 41, 14)];
        s.holder.add(...s.layers);
      }
      s.layers?.forEach((m, i) => { m.visible = stage > i; });
      s.chips.visible = stage >= 2 && !gone;
      // collapse: shudder, topple and sink into its own rubble
      s.fall = gone ? Math.min(1, s.fall + dt / 3.5) : 0;
      const k = s.fall * s.fall;
      s.holder.position.set(gone && s.fall < 1 ? Math.sin(time * 47) * 0.18 * (1 - s.fall) : 0, -k * s.top * 0.75, 0);
      s.holder.rotation.set(-k * 0.5, 0, k * 0.3);
      s.holder.visible = s.fall < 1;
      s.debris.visible = s.fall > 0.35;
      s.smoke.visible = (gone && s.fall < 1) || (active && stage === 3 && !gone);
      if (s.smoke.visible) {
        for (let i = 0; i < 14; i++) {
          const rise = (time * (gone ? 0.45 : 0.18) + i / 14) % 1, a = i * 2.4;
          dummy.position.set(Math.sin(a) * (gone ? 2 + rise * 7 : 1.5), gone ? 1 + rise * 5 : 6 + rise * 8, Math.cos(a) * (gone ? 2 + rise * 7 : 1.5));
          dummy.scale.setScalar((gone ? 1.2 : 0.4) + rise * (gone ? 2.5 : 1.2)); dummy.updateMatrix();
          s.smoke.setMatrixAt(i, dummy.matrix);
        }
        s.smoke.instanceMatrix.needsUpdate = true;
      }
    }
  }
  return { update, list };
}
