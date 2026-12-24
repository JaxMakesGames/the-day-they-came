// Things you see: your arms and gun, the bots, tracers and the wrist display.
import * as THREE from 'three';
import { model, flagModel } from './models.js';
import { createScope } from './scope.js';
const lambert = (color) => new THREE.MeshLambertMaterial({ color });
const FUR = { gorillas: 0x33302e, baboons: 0xa57c4c }, SKIN = { gorillas: 0x6b5d54, baboons: 0xd2a679 };

export function createAvatar(controls) {
  const { rig, camera, hands } = controls;
  const fur = lambert(FUR.gorillas), skin = lambert(SKIN.gorillas), up = new THREE.Vector3(0, 1, 0);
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
  for (const [id, parts] of Object.entries({
    pistol: [[0.05, 0.07, 0.22, 0, 0.09, -0.08, 0x999999], [0.045, 0.13, 0.06, 0, 0.01, 0, 0x444444]],
    rifle: [[0.07, 0.09, 0.45, 0, 0.09, -0.12, 0x707780], [0.03, 0.03, 0.3, 0, 0.1, -0.48, 0x222222], [0.05, 0.16, 0.07, 0, -0.02, -0.18, 0x222222], [0.06, 0.09, 0.2, 0, 0.07, 0.18, 0x8a5a30]],
    grenade: [[0.11, 0.13, 0.11, 0, 0.1, -0.03, 0x667a35], [0.04, 0.05, 0.04, 0, 0.19, -0.03, 0xbbbbbb]] })) {
    const g = model(id); gun.add(g); models[id] = g;
  }
  mags.pistol = models.pistol.userData.mag; mags.rifle = models.rifle.userData.mag;
  const pin = models.grenade.userData.pin;
  const play = (type) => { anim = { type, t: 0, dur: type === 'reload' ? 1.2 : 0.45 }; };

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
    scope.group.visible = !!wear.scope && (weapon === 'rifle' || weapon === 'pistol');
    scope.group.position.set(0, weapon === 'rifle' ? 0.215 : 0.175, weapon === 'rifle' ? -0.08 : -0.03);
    if (anim && (anim.t += dt) >= anim.dur) anim = null;
    const p = anim ? anim.t / anim.dur : 0, drop = p < 0.5 ? p * 2 : (1 - p) * 2;
    if (anim?.type === 'pin') weapon = 'grenade';
    const right = hands.find((h) => h.side > 0)?.local;
    if (mags.pistol) { mags.pistol.position.y = 0; mags.rifle.position.y = 0; pin.position.x = 0; }
    if (anim?.type === 'reload' && mags[weapon]) mags[weapon].position.y -= drop * 0.25;
    if (anim?.type === 'pin' && p > 0.5) pin.position.x = -(p - 0.5) * 0.5;
    fur.color.set(FUR[team]); skin.color.set(SKIN[team]);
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
      }
      if (side < 0) {
        hud.position.copy(elbow).lerp(target, 0.75); hud.position.y += 0.13;
      }
    });
    for (const [id, g] of Object.entries(models)) g.visible = id === weapon;
    hud.lookAt(camera.getWorldPosition(new THREE.Vector3()));
    const text = lines.join('\n');
    if (text !== shown) {
      shown = text;
      const c = canvas.getContext('2d');
      c.fillStyle = 'rgba(8,16,22,0.92)'; c.fillRect(0, 0, 512, 384);
      c.fillStyle = '#fff2cc'; c.font = 'bold 40px Arial';
      lines.forEach((line, i) => c.fillText(line, 20, 52 + i * 60, 470));
      texture.needsUpdate = true;
    }
  }
  return { update, play, hud, scope, vest, gun, models, mags, pin, arms };
}

export function createArmy(scene) {
  const PARTS = [ // w, h, d, x, y, z, colour type
    [0.7, 0.65, 0.4, 0, 0.95, 0, 'fur'], [0.42, 0.38, 0.38, 0, 1.48, 0.03, 'fur'], [0.28, 0.2, 0.08, 0, 1.44, 0.25, 'skin'],
    [0.18, 0.85, 0.2, -0.47, 0.75, 0.1, 'fur'], [0.18, 0.85, 0.2, 0.47, 0.75, 0.1, 'fur'], [0.22, 0.62, 0.24, -0.2, 0.31, 0, 'fur'],
    [0.22, 0.62, 0.24, 0.2, 0.31, 0, 'fur'], [0.72, 0.14, 0.42, 0, 1.15, 0, 'team'], [0.08, 0.1, 0.6, 0.4, 0.8, 0.4, 'gun']];
  const cube = new THREE.BoxGeometry(1, 1, 1), material = lambert(0xffffff);
  const meshes = PARTS.map(() => { const m = new THREE.InstancedMesh(cube, material, 100); m.frustumCulled = false; scene.add(m); return m; });
  const body = new THREE.Object3D(), part = new THREE.Object3D(), color = new THREE.Color();
  body.add(part);
  const lines = new Float32Array(40 * 6), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(lines, 3));
  const tracers = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xffd966 }));
  tracers.frustumCulled = false; scene.add(tracers);
  const life = new Array(40).fill(0);
  let next = 0, painted = null, time = 0;
  const nade = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), lambert(0x667a35));
  const blast = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.5, depthWrite: false }));
  nade.visible = blast.visible = false; scene.add(nade, blast);

  const flags = { gorillas: flagModel(0x35d060), baboons: flagModel(0xf0402c) };
  scene.add(flags.gorillas, flags.baboons);
  function placeFlags(match) {
    for (const [team, mesh] of Object.entries(flags)) {
      const f = match.flags[team], c = f.carrier;
      mesh.visible = match.mode === 'FLAG';
      mesh.position.set(f.x + (c ? 0.35 : 0), f.y + (c ? 0.2 : 0), f.z + (c ? 0.25 : 0));
      mesh.scale.setScalar(c ? 0.75 : 1);
    }
  }
  function tracer(a, b) {
    lines.set([a.x, a.y, a.z, b.x, b.y, b.z], next * 6);
    life[next] = 0.07; next = (next + 1) % 40;
  }
  function update(match, dt) {
    time += dt;
    placeFlags(match);
    match.units.forEach((u, i) => {
      if (painted !== match) PARTS.forEach((p, n) => meshes[n].setColorAt(i, color.set(
        p[6] === 'fur' ? FUR[u.team] : p[6] === 'skin' ? SKIN[u.team] : p[6] === 'gun' ? 0x222222 : u.team === 'gorillas' ? 0x3fae5a : 0xc8402f)));
      body.position.set(u.x, u.y, u.z); body.rotation.y = u.dir;
      body.scale.setScalar(u.isPlayer || u.dead ? 0 : 1);
      const swing = u.sees ? 0 : Math.sin(time * 9 + u.id) * 0.18;
      PARTS.forEach((p, n) => {
        part.position.set(p[3], p[4], p[5] + (n === 5 ? swing : n === 6 ? -swing : 0));
        part.scale.set(p[0], p[1], p[2]);
        body.updateMatrixWorld(true);
        meshes[n].setMatrixAt(i, part.matrixWorld);
      });
    });
    for (const m of meshes) { m.instanceMatrix.needsUpdate = true; if (painted !== match && m.instanceColor) m.instanceColor.needsUpdate = true; }
    painted = match;
    for (let i = 0; i < 40; i++) if (life[i] > 0 && (life[i] -= dt) <= 0) lines.fill(0, i * 6, i * 6 + 6);
    geometry.attributes.position.needsUpdate = true;
    if (blast.visible && (blast.userData.t -= dt) <= 0) blast.visible = false;
    if (blast.visible) blast.scale.setScalar(5 * (1 - blast.userData.t / 0.35));
  }
  const explode = (at) => { blast.position.set(at.x, at.y, at.z); blast.userData.t = 0.35; blast.visible = true; };
  return { update, tracer, explode, nade };
}
