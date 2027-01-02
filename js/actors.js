// Things you see: your arms and gun, the bots, tracers and the wrist display.
import * as THREE from 'three';
import { model, flagModel, paint } from './models.js';
import { camoArt } from './camoArt.js';
import { camoId } from './camos.js';
import { createScope } from './scope.js';
import { SPECIES } from './species.js';
import { boundsAt } from './world.js';
import { TEAMS, TEAM, PER_TEAM } from './teams.js';
const lambert = (color) => new THREE.MeshLambertMaterial({ color });

// Merge coloured parts into one shape: [shape, w, h, d, x, y, z, colour, rx, ry, rz]
export function mergeParts(parts, mirror = 1) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [shape, w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0] of parts) {
    let geo = shape === 'ball' ? new THREE.SphereGeometry(0.5, 8, 6) : shape === 'rod' ? new THREE.CylinderGeometry(0.5, 0.4, 1, 7)
      : shape === 'drum' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 10) : shape === 'cone' ? new THREE.ConeGeometry(0.5, 1, 10) : new THREE.BoxGeometry(1, 1, 1);
    geo = geo.toNonIndexed();
    geo.scale(w, h, d); geo.rotateZ(rz); geo.rotateX(rx); geo.rotateY(ry); geo.translate(x * mirror, y, z);
    pos.push(...geo.attributes.position.array); nor.push(...geo.attributes.normal.array);
    c.set(color);
    for (let i = 0; i < geo.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, list] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  return out;
}
export function createAvatar(controls) {
  const { rig, camera, hands } = controls;
  const fur = lambert(TEAM.gorillas.fur), skin = lambert(TEAM.gorillas.skin), up = new THREE.Vector3(0, 1, 0);
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.frustumCulled = false; parent.add(mesh); return mesh;
  };
  const arms = hands.map(() => {
    const upper = add(rig, new THREE.CylinderGeometry(0.075, 0.1, 1, 8), fur), fore = add(rig, new THREE.CylinderGeometry(0.11, 0.07, 1, 8), fur);
    const elbow = add(rig, new THREE.SphereGeometry(0.085, 8, 6), fur), shoulder = add(rig, new THREE.SphereGeometry(0.13, 8, 6), fur);
    const hand = new THREE.Group(); rig.add(hand);
    add(hand, new THREE.BoxGeometry(0.13, 0.07, 0.12), skin);
    add(hand, new THREE.BoxGeometry(0.14, 0.04, 0.1), fur, 0, 0.05, 0.01);
    const fingers = [-0.048, -0.016, 0.016, 0.048].map((x) => {
      const knuckle = new THREE.Group(); knuckle.position.set(x, 0, -0.06); hand.add(knuckle);
      add(knuckle, new THREE.BoxGeometry(0.028, 0.04, 0.09), skin, 0, 0, -0.04);
      return knuckle;
    });
    const thumb = add(hand, new THREE.BoxGeometry(0.035, 0.04, 0.09), skin, 0.085, -0.02, -0.02);
    upper.name = fore.name = 'gorillaArm'; hand.name = 'gorillaHand';
    return { upper, fore, elbow, shoulder, hand, fingers, thumb };
  });
  const between = (mesh, a, b) => {
    const d = b.clone().sub(a), length = d.length();
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.scale.set(1, length, 1);
    mesh.quaternion.setFromUnitVectors(up, d.normalize());
  };

  const gun = new THREE.Group(); rig.add(gun);
  const models = {}, mags = {};
  const scope = createScope(), vest = model('armour'), helmet = model('helmet');
  rig.add(vest, helmet); gun.add(scope.group);
  let anim = null;
  for (const id of ['knife', 'pistol', 'rifle', 'sniper', 'grenade', 'molotov']) {
    const g = model(id); gun.add(g); models[id] = g;
  }
  mags.pistol = models.pistol.userData.mag; mags.rifle = models.rifle.userData.mag; mags.sniper = models.sniper.userData.mag;
  const bolt = models.sniper.userData.bolt;
  const pin = models.grenade.userData.pin;
  const play = (type) => { anim = { type, t: 0, dur: type === 'reload' ? 1.2 : type === 'bolt' ? 1.4 : type === 'stab' ? 0.35 : 0.45 }; };
  // the equipped camo, on every gun you hold
  let wanted = null, painted = null;
  function camo(id) {
    wanted = id;
    const map = id ? camoArt(id)?.texture || null : null;
    if (map === painted) return;
    painted = map;
    for (const g of Object.values(models)) paint(g, map);
  }

  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 384;
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const hud = add(rig, new THREE.PlaneGeometry(0.22, 0.165), new THREE.MeshBasicMaterial({ map: texture, depthTest: false, transparent: true }));
  hud.renderOrder = 8;
  let shown = '';

  function update(team, weapon, lines, dt = 0, wear = {}) {
    const look = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    vest.visible = !!wear.armour; helmet.visible = !!wear.helmet;
    vest.position.set(0, -0.5, 0.06).applyAxisAngle(up, look).add(camera.position); vest.rotation.y = look;
    helmet.position.set(0, 0.11, 0.02).applyAxisAngle(up, look).add(camera.position); helmet.rotation.y = look;
    scope.group.visible = !!wear.scope && (['rifle', 'pistol', 'sniper'].includes(weapon));
    scope.group.position.set(0, weapon === 'pistol' ? 0.175 : weapon === 'sniper' ? 0.175 : 0.215, weapon === 'pistol' ? -0.03 : -0.08);
    if (anim && (anim.t += dt) >= anim.dur) anim = null;
    const p = anim ? anim.t / anim.dur : 0, drop = p < 0.5 ? p * 2 : (1 - p) * 2;
    if (anim?.type === 'pin') weapon = 'grenade';
    if (anim?.type === 'stab') weapon = 'knife';
    if (wanted) camo(wanted); // the picture may have only just arrived
    const right = hands.find((h) => h.side > 0)?.local;
    if (mags.pistol) { mags.pistol.position.y = 0; mags.rifle.position.y = 0; mags.sniper.position.y = 0; pin.position.x = 0; }
    // bolt: lift, pull back, push forward, close
    const stage = anim?.type === 'bolt' ? p : 0, lifted = Math.min(1, stage * 5, (1 - stage) * 5);
    const pulled = Math.max(0, Math.min(1, (stage - 0.2) * 4, (0.8 - stage) * 4));
    if (bolt?.rotation) { bolt.rotation.z = lifted * 1.1; bolt.position.z = 0.01 + pulled * 0.08; }
    if (anim?.type === 'reload' && mags[weapon]) mags[weapon].position.y -= drop * 0.25;
    if (anim?.type === 'pin' && p > 0.5) pin.position.x = -(p - 0.5) * 0.5;
    fur.color.set(TEAM[team].fur); skin.color.set(TEAM[team].skin);
    const head = camera.position, yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    gun.visible = false;
    hands.forEach((h, i) => {
      const a = arms[i], side = h.side;
      const target = h.local.clone();
      // the free hand helps: fetching a magazine, or pulling the pin
      if (anim && side < 0 && right) {
        const help = right.clone();
        help.y += anim.type === 'reload' ? -0.1 - drop * 0.2 : 0.18;
        if (anim.type === 'pin' && p > 0.5) help.x -= (p - 0.5) * 0.5;
        target.lerp(help, Math.min(1, Math.sin(p * Math.PI) * 1.5));
      }
      const s = new THREE.Vector3(side * 0.24, -0.32, 0.12).applyAxisAngle(up, yaw).add(head);
      const out = new THREE.Vector3(side * 0.18, -0.12, 0.08).applyAxisAngle(up, yaw);
      const elbow = s.clone().add(target).multiplyScalar(0.5).add(out);
      between(a.upper, s, elbow); between(a.fore, elbow, target);
      a.shoulder.position.copy(s); a.elbow.position.copy(elbow);
      a.hand.position.copy(target); a.hand.quaternion.copy(h.quat);
      a.thumb.position.x = -side * 0.085;
      const holding = side > 0 && weapon;
      for (const f of a.fingers) f.rotation.x = holding || h.curl ? -1.3 : -0.15;
      if (holding) {
        gun.visible = true; gun.position.copy(h.local); gun.quaternion.copy(h.quat);
        if (anim?.type === 'reload') gun.rotateX(Math.sin(p * Math.PI) * 0.6);
        if (anim?.type === 'stab') { // a quick thrust, tip leading
          const jab = Math.sin(p * Math.PI);
          gun.translateZ(-jab * 0.3); gun.rotateX(-jab * 0.25); a.hand.position.copy(gun.position);
        }
      }
      if (side < 0) {
        hud.position.copy(elbow).lerp(target, 0.75); hud.position.y += 0.13;
      }
    });
    for (const [id, g] of Object.entries(models)) g.visible = id === weapon;
    if (gun.parent?.userData?.seated) gun.visible = false;
    hud.lookAt(camera.getWorldPosition(new THREE.Vector3()));
    const text = lines.join('\n');
    if (text !== shown) {
      shown = text;
      const c = canvas.getContext('2d');
      c.fillStyle = 'rgba(8,16,22,0.92)'; c.fillRect(0, 0, 512, 384);
      const gap = Math.min(60, 360 / lines.length);
      c.font = `bold ${Math.round(gap * 0.72)}px Arial`;
      lines.forEach((line, i) => {
        const team = TEAMS.find((t) => line.startsWith(TEAM[t].name)); // each score in its team colour
        c.fillStyle = team ? '#' + TEAM[team].color.toString(16).padStart(6, '0') : '#fff2cc';
        c.fillText(line, 16, gap * (i + 0.85), 482);
      });
      texture.needsUpdate = true;
    }
  }
  return { update, play, camo, hud, scope, vest, gun, models, mags, pin, arms };
}

export function createArmy(scene) {
  // each species is merged into three shapes (body, arm, leg), so 100 bots cost few draw calls
  const merge = mergeParts;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const kinds = Object.entries(SPECIES).map(([team, s]) => {
    const make = (geo) => { const m = new THREE.InstancedMesh(geo, material, PER_TEAM); m.frustumCulled = false; scene.add(m); return m; };
    return { team, s, body: make(merge(s.body, 1)), arms: [-1, 1].map((i) => make(merge(s.arm, i))), legs: [-1, 1].map((i) => make(merge(s.leg, i))) };
  });
  const body = new THREE.Object3D(), part = new THREE.Object3D();
  // the gun each bot holds: same kind as the one it fires
  const held = Object.entries({
    knife: [['box', .02, .06, .3, 0, .03, .2, 0xd6dbe0], ['box', .05, .08, .14, 0, .02, -.02, 0x2b2d30], ['box', .06, .1, .03, 0, .03, .06, 0xb08a35]],
    rifle: [['box', .09, .12, .5, 0, 0, .1, 0x2e3236], ['drum', .05, .5, .05, 0, .02, .55, 0x111111, 1.5708], ['box', .07, .2, .1, 0, -.14, .2, 0x8a8f94, .25], ['box', .08, .13, .3, 0, -.02, -.28, 0x222222]],
    pistol: [['box', .07, .09, .28, 0, .02, .08, 0x1c1c1e], ['box', .06, .16, .08, 0, -.08, -.02, 0x333338, .25]],
    sniper: [['box', .09, .13, .75, 0, 0, .1, 0x8c7045], ['drum', .045, .75, .045, 0, .02, .8, 0x8c7045, 1.5708], ['drum', .1, .3, .1, 0, .02, 1.2, 0x8a7a62, 1.5708], ['drum', .09, .4, .09, 0, .14, .1, 0x111111, 1.5708], ['box', .08, .16, .25, 0, -.04, -.35, 0x222222]]
  }).map(([kind, parts]) => { const m = new THREE.InstancedMesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true }), 100); m.frustumCulled = false; scene.add(m); return [kind, m]; });
  body.add(part);
  const thrown = ['grenade', 'molotov'].map((kind) => {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(kind === 'grenade' ? 0.12 : 0.15, 8, 6), lambert(kind === 'grenade' ? 0x6a6142 : 0xff8a20), 16);
    m.frustumCulled = false; m.count = 0; scene.add(m); return [kind, m];
  });
  const lines = new Float32Array(40 * 6), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(lines, 3));
  const tracers = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xffd966 }));
  tracers.frustumCulled = false; scene.add(tracers);
  const life = new Array(40).fill(0);
  let next = 0, time = 0;
  const nade = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), lambert(0x667a35));
  const blast = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.5, depthWrite: false }));
  nade.visible = blast.visible = false; scene.add(nade, blast);

  // words on a dark plate with a stripe in the team colour
  const plate = (text, team) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(8,12,18,.78)'; g.fillRect(0, 0, 256, 64);
    g.fillStyle = TEAM[team].css; g.fillRect(0, 48, 256, 16); g.fillRect(0, 0, 14, 64);
    g.fillStyle = '#fff'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 134, 25, 232);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const flags = Object.fromEntries(TEAMS.map((team) => [team, flagModel(team)]));
  // a marker above every flag that grows with distance, so the objective can be found
  const markers = Object.fromEntries(TEAMS.map((team) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: plate(TEAM[team].one + ' FLAG', team), transparent: true, fog: false, depthTest: false }));
    m.renderOrder = 6; scene.add(m); return [team, m];
  }));
  scene.add(...Object.values(flags));
  // team name above every fighter: one batch per team
  const tagShape = new THREE.PlaneGeometry(0.72, 0.18), tag = new THREE.Object3D();
  const names = Object.fromEntries(TEAMS.map((team) => {
    const m = new THREE.InstancedMesh(tagShape, new THREE.MeshBasicMaterial({ map: plate(TEAM[team].name, team), transparent: true, depthWrite: false }), PER_TEAM);
    m.frustumCulled = false; m.count = 0; scene.add(m); return [team, m];
  }));
  const people = new Map(); // a name plate for each other player in an online match
  function nameTags(match, eye, yaw) {
    const seen = new Set();
    for (const u of match.units) {
      if (!u.human || u.isPlayer || u.dead || !u.name) continue;
      const key = u.team + ' ' + u.name, d = Math.hypot(u.x - eye.x, u.z - eye.z);
      let m = people.get(key);
      if (!m) { m = new THREE.Mesh(tagShape, new THREE.MeshBasicMaterial({ map: plate(u.name, u.team), transparent: true, depthWrite: false })); scene.add(m); people.set(key, m); }
      seen.add(key);
      m.visible = d < 120 && d > 2;
      m.position.set(u.x, u.y + (u.vehicle ? 4.4 : 2.48), u.z); m.rotation.set(0, yaw, 0); m.scale.setScalar(Math.max(0.7, Math.min(4, d / 14)));
    }
    for (const [key, m] of people) if (!seen.has(key)) { scene.remove(m); m.material.map.dispose(); m.material.dispose(); people.delete(key); }
  }
  function tags(match, eye, yaw) {
    nameTags(match, eye, yaw);
    for (const team of TEAMS) {
      let n = 0;
      for (const u of match.units) {
        const d = Math.hypot(u.x - eye.x, u.z - eye.z);
        if (u.team !== team || u.isPlayer || u.dead || u.vehicle || (u.human && u.name) || d > 55 || d < 3) continue;
        tag.position.set(u.x, u.y + (team === 'sprigs' ? 2.28 : 2.2), u.z); tag.rotation.set(0, yaw, 0);
        tag.scale.setScalar(Math.max(0.5, Math.min(2.2, d / 16))); tag.updateMatrix();
        names[team].setMatrixAt(n++, tag.matrix);
      }
      names[team].count = n; names[team].instanceMatrix.needsUpdate = true;
      const f = match.flags[team], marker = markers[team], d = Math.hypot(f.x - eye.x, f.z - eye.z), size = Math.max(1, d / 16);
      marker.visible = match.mode === 'FLAG' && d > 4;
      marker.position.set(f.x, f.y + 3.1 + size * 0.25, f.z); marker.scale.set(1.4 * size, 0.35 * size, 1);
    }
  }
  function placeFlags(match) {
    for (const [team, mesh] of Object.entries(flags)) {
      const f = match.flags[team], c = f.carrier;
      mesh.visible = match.mode === 'FLAG';
      mesh.position.set(f.x + (c ? 0.35 : 0), f.y + (c ? 0.2 : 0), f.z + (c ? 0.25 : 0));
      mesh.scale.setScalar(c ? 0.75 : 1);
    }
  }
  // other players who wear a camo get a real painted gun instead of the plain shared one
  const guns = new Map(), skinned = new Set();
  function camoGuns(match) {
    skinned.clear();
    for (const u of match.units) {
      const id = camoId(u.camo);
      if (!id || u.isPlayer || u.dead || u.vehicle || !['rifle', 'pistol', 'sniper'].includes(u.weapon) || u.stabUntil > match.clock) continue;
      const map = camoArt(id)?.texture;
      if (!map) continue;
      const key = `${u.id} ${u.weapon} ${id}`;
      let m = guns.get(key);
      if (!m) { m = model(u.weapon); paint(m, map); m.userData.key = key; scene.add(m); guns.set(key, m); }
      skinned.add(u.id);
      const grip = SPECIES[u.team].gun;
      body.position.set(u.x, u.y, u.z); body.rotation.set(0, u.dir, 0); body.scale.setScalar(1);
      part.position.set(grip?.[0] ?? 0.12, (grip?.[1] ?? 1.14) - 0.05, (grip?.[2] ?? 0.75) - 0.25); part.rotation.set(0, Math.PI, 0);
      body.updateMatrixWorld(true);
      part.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      m.userData.seen = time;
    }
    for (const [key, m] of guns) if (m.userData.seen !== time) { scene.remove(m); m.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); guns.delete(key); }
    part.rotation.set(0, 0, 0);
  }
  function tracer(a, b) {
    lines.set([a.x, a.y, a.z, b.x, b.y, b.z], next * 6);
    life[next] = 0.07; next = (next + 1) % 40;
  }
  function update(match, dt) {
    time += dt;
    placeFlags(match);
    fire(match.fires);
    for (const k of kinds) {
      const team = match.units.filter((u) => u.team === k.team).slice(0, PER_TEAM);
      for (const m of [k.body, ...k.arms, ...k.legs]) m.count = team.length; // online, teams are not always full
      team.forEach((u, i) => {
        // each kind moves in its own way: sprigs hop with flapping ears and feet, apes lean in and sway as they lope
        const moving = !u.sees, hop = k.s.anim === 'hop', lope = k.s.anim === 'lope';
        body.position.set(u.x, u.y + (hop && moving ? Math.abs(Math.sin(time * 7 + u.id)) * 0.28 : 0), u.z);
        body.rotation.set(lope && moving ? 0.22 : 0, u.dir, lope && moving ? Math.sin(time * 6 + u.id) * 0.12 : hop ? Math.sin(time * 3.5 + u.id) * 0.06 : 0, 'YXZ');
        body.scale.setScalar(u.isPlayer || u.dead || u.vehicle ? 0 : 1);
        const swing = !moving ? 0 : hop ? 0 : Math.sin(time * (lope ? 6 : 9) + u.id) * (lope ? 0.7 : 0.4);
        const tuck = hop && moving ? Math.abs(Math.sin(time * 7 + u.id)) * 0.7 : 0;
        const put = (mesh, x, y, tilt, inward = 0, z = 0) => {
          part.position.set(x, y, z); part.rotation.set(tilt, 0, inward);
          body.updateMatrixWorld(true);
          mesh.setMatrixAt(i, part.matrixWorld);
        };
        put(k.body, 0, 0, 0);
        const w = u.throwing ? 1 - Math.max(0, u.throwing.t) / 0.6 : 0; // arm goes back, then over
        for (const n of [0, 1]) {
          const side = n ? 1 : -1;
          // both hands forward on the gun; the throwing arm swings overhead
          const throwing = u.throwing && n === 1;
          put(k.arms[n], side * k.s.shoulder[0], k.s.shoulder[1], throwing ? (w < 0.7 ? w * 4.2 : 2.9 - (w - 0.7) * 14) : -1.25, throwing ? 0 : -side * 0.35);
          put(k.legs[n], side * k.s.hip[0], k.s.hip[1], -swing * side - tuck);
        }
      });
      for (const m of [k.body, ...k.arms, ...k.legs]) m.instanceMatrix.needsUpdate = true;
    }
    camoGuns(match);
    for (const [kind, mesh] of held) {
      let n = 0;
      for (const u of match.units) {
        const stabbing = u.stabUntil > match.clock;
        if (u.isPlayer || u.dead || u.vehicle || (stabbing ? 'knife' : u.weapon) !== kind || (!stabbing && skinned.has(u.id))) continue;
        body.position.set(u.x, u.y, u.z); body.rotation.set(0, u.dir, 0); body.scale.setScalar(1);
        const grip = SPECIES[u.team].gun;
        const jab = stabbing ? Math.max(0, Math.sin((u.stabUntil - match.clock) * 14)) * 0.35 : 0;
        part.position.set(grip?.[0] ?? 0.12, grip?.[1] ?? 1.14, (grip?.[2] ?? 0.75) + jab); part.rotation.set(!stabbing && u.reload > 0 ? 0.7 : 0, 0, !stabbing && u.reload > 0 ? 0.5 : 0);
        body.updateMatrixWorld(true);
        if (n < 100) mesh.setMatrixAt(n++, part.matrixWorld);
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [kind, m] of thrown) {
      const list = match.projectiles.filter((p) => p.kind === kind && !(p.free && p.by?.isPlayer)); // yours has its own model
      list.slice(0, 16).forEach((p, i) => { part.position.set(p.x, p.y, p.z); part.rotation.set(0, 0, 0); part.updateMatrix(); m.setMatrixAt(i, part.matrix); });
      m.count = Math.min(16, list.length); m.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < 40; i++) if (life[i] > 0 && (life[i] -= dt) <= 0) lines.fill(0, i * 6, i * 6 + 6);
    geometry.attributes.position.needsUpdate = true;
    if (blast.visible && (blast.userData.t -= dt) <= 0) blast.visible = false;
    if (blast.visible) blast.scale.setScalar(5 * (1 - blast.userData.t / 0.35));
  }
  const explode = (at) => { blast.position.set(at.x, at.y, at.z); blast.userData.t = 0.35; blast.visible = true; };
  const bottle = model('molotov'); bottle.visible = false; scene.add(bottle);
  const wick = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 8), new THREE.MeshBasicMaterial({ color: 0xff9a22 }));
  wick.position.set(-0.03, 0.26, -0.02); bottle.add(wick);
  // fire effect: three instanced meshes, whatever the number of fires
  const glow = (geo, color, opacity, count, blend) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: blend || THREE.NormalBlending }), count);
    mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh); return mesh;
  };
  const flames = glow(new THREE.ConeGeometry(0.28, 1, 6), 0xff7a18, 0.8, 168, THREE.AdditiveBlending);
  const smoke = glow(new THREE.SphereGeometry(0.45, 8, 6), 0x2a2a2e, 0.35, 70);
  const floor = new THREE.CircleGeometry(1, 20); floor.rotateX(-Math.PI / 2);
  const scorch = glow(floor, 0xb83a08, 0.45, 7, THREE.AdditiveBlending);
  const dummy = new THREE.Object3D();
  function fire(fires) {
    let nf = 0, ns = 0;
    const put = (mesh, n, x, y, z, sx, sy) => {
      const e = boundsAt(x);
      dummy.position.set(Math.max(e.x0, Math.min(e.x1, x)), y, Math.max(e.z0, Math.min(e.z1, z)));
      dummy.scale.set(sx, sy, sx); dummy.updateMatrix(); mesh.setMatrixAt(n, dummy.matrix);
    };
    fires.forEach((f, i) => {
      const spread = Math.min(1, (8 - f.t) * 1.5), fade = Math.min(1, f.t / 1.5);
      put(scorch, i, f.x, f.y + 0.05, f.z, f.radius * spread, 1);
      for (let k = 0; k < 24; k++) {
        const a = k * 2.4, r = Math.sqrt((k + 0.5) / 24) * f.radius * spread, h = (0.6 + 0.35 * Math.sin(time * 11 + k * 1.7)) * fade;
        put(flames, nf++, f.x + Math.cos(a) * r, f.y + h / 2, f.z + Math.sin(a) * r, fade, h);
      }
      for (let k = 0; k < 10; k++) {
        const rise = (time * 0.7 + k * 0.37) % 1, a = k * 2.4;
        put(smoke, ns++, f.x + Math.cos(a) * spread * 1.8, f.y + 0.8 + rise * 3.5, f.z + Math.sin(a) * spread * 1.8, (0.5 + rise * 1.5) * fade, (0.5 + rise * 1.5) * fade);
      }
    });
    flames.count = nf; smoke.count = ns; scorch.count = fires.length;
    for (const mesh of [flames, smoke, scorch]) mesh.instanceMatrix.needsUpdate = true;
  }
  return { update, tags, tracer, explode, nade, bottle, fire };
}
