import * as THREE from 'three';
import { step, floorAt, touching, terrain, pushOut, handOutside, boundsAt } from './world.js';
import { play } from './sfx.js';

export function createControls(renderer, scene, settings) {
  const rig = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 700);
  rig.add(camera);
  scene.add(rig);
  const pos = { x: 0, y: 0, z: 0, vy: 0, grounded: true };
  const keys = new Set(), momentum = { x: 0, z: 0 }, held = {};
  const safe = { x: 0, z: 0 };
  let yaw = 0, pitch = 0, canTurn = true, recentre = 3, walked = 0, active = false, mouseDown = false;

  const hands = [0, 1].map((i) => {
    const grip = renderer.xr.getControllerGrip(i), aim = renderer.xr.getController(i);
    rig.add(grip, aim);
    const hand = { grip, aim, side: i ? 1 : -1, source: null, prev: null, planted: false, curl: false,
      stroke: null, local: new THREE.Vector3(i ? 0.3 : -0.3, 1.1, -0.3), quat: new THREE.Quaternion() };
    grip.addEventListener('connected', (e) => { hand.source = e.data; hand.side = e.data.handedness === 'left' ? -1 : 1; });
    grip.addEventListener('disconnected', () => { hand.source = null; hand.prev = null; });
    return hand;
  });

  function spawn(at, facing) {
    Object.assign(pos, { x: at.x, y: at.y, z: at.z, vy: 0, grounded: true });
    if (facing !== undefined) yaw = facing;
    momentum.x = momentum.z = 0; recentre = 3;
    for (const h of hands) h.prev = null;
  }
  const jump = () => { if (!seat && active && pos.grounded) { pos.vy = 6.5; pos.grounded = false; play('jump'); } };
  addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); jump(); } });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouseDown = false; });
  addEventListener('mousedown', (e) => { mouseDown = e?.button !== 2 && active && !!document.pointerLockElement; });
  addEventListener('mouseup', () => { mouseDown = false; });
  const canvas = renderer.domElement;
  addEventListener('mousemove', (e) => {
    if (!active || (document.pointerLockElement !== canvas && !(e.buttons === 1 && e.target === canvas))) return;
    yaw -= e.movementX * 0.0025;
    pitch = Math.max(-1.4, Math.min(1.4, pitch - e.movementY * 0.0025));
  });
  // true only on the frame a button goes down
  const edge = (name, down) => { const hit = down && !held[name]; held[name] = down; return hit; };
  // rotate a headset-space vector into the world
  const turn = (x, z) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];

  let seat = null, seatHead = null;
  // Sitting in a vehicle: look around to steer; the view is carried with the vehicle
  function drive(dt) {
    const vr = renderer.xr.isPresenting, head = camera.position;
    const look = vr ? new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ') : { y: 0, x: pitch };
    const out = { fire: false, exit: false, menu: false, throttle: 0 };
    if (!vr) {
      const down = (a) => (keys.has(a) ? 1 : 0);
      yaw += (down('KeyA') - down('KeyD')) * 1.4 * dt;
      out.throttle = down('KeyW') - down('KeyS');
      out.fire = edge('vfire', keys.has('Space')); out.exit = edge('vexit', keys.has('KeyE'));
    } else for (const h of hands) {
      const pad = h.source?.gamepad; h.prev = null;
      if (!pad) continue;
      if (h.side > 0) { const y = pad.axes[3] || 0; out.throttle = Math.abs(y) > 0.15 ? -y : 0; out.fire = edge('vfire', !!pad.buttons[0]?.pressed); out.exit = edge('a', !!pad.buttons[4]?.pressed); }
      out.menu = edge('menu', !!pad.buttons[5]?.pressed) || out.menu;
      h.local.set(head.x + h.side * 0.18, head.y - 0.45, head.z - 0.45);
    }
    if (!vr) for (const h of hands) h.local.set(h.side * 0.2, 1.2, -0.5);
    out.look = { yaw: yaw + look.y + Math.PI, pitch: look.x };
    if (!vr) camera.position.set(0, 1.6, 0), camera.rotation.set(pitch, 0, 0, 'YXZ'), seatHead = null;
    else seatHead ||= camera.position.clone();
    const hx = vr ? seatHead.x : 0, hy = vr ? seatHead.y : 1.6, hz = vr ? seatHead.z : 0;
    rig.rotation.y = yaw;
    rig.position.set(seat.x - hx * Math.cos(yaw) - hz * Math.sin(yaw), seat.y - hy, seat.z + hx * Math.sin(yaw) - hz * Math.cos(yaw));
    rig.updateMatrixWorld(true);
    return out;
  }
  function update(dt, playing) {
    active = playing;
    const vr = renderer.xr.isPresenting, head = camera.position;
    const pace = { SLOW: 0.7, NORMAL: 1, FAST: 1.4 }[settings.speed];
    const input = { menu: false, fire: false, reload: false, swap: false, scope: false, grab: false };
    const look = vr ? new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y : 0;
    let dx = 0, dz = 0, climbY = null, mx = 0, mz = 0, turned = false;
    const walk = (right, forward, speed) => {
      const h = yaw + look, len = Math.max(1, Math.hypot(right, forward));
      dx += (right * Math.cos(h) - forward * Math.sin(h)) / len * speed * pace * dt;
      dz += (-right * Math.sin(h) - forward * Math.cos(h)) / len * speed * pace * dt;
    };
    // The body is wherever your head is. The camera is never dragged back to an old spot.
    if (vr && !recentre) {
      const [hx, hz] = turn(head.x, head.z);
      const edge = boundsAt(pos.x);
      pos.x = Math.max(edge.x0, Math.min(edge.x1, rig.position.x + hx));
      pos.z = Math.max(edge.z0, Math.min(edge.z1, rig.position.z + hz));
      if (playing) { // physically walking into something solid: push back just far enough
        const rx = rig.position.x + hx, rz = rig.position.z + hz;
        if (terrain(pos.x, pos.z) - pos.y > 0.7) { pos.x = safe.x; pos.z = safe.z; }
        pushOut(pos);
        rig.position.x += pos.x - rx; rig.position.z += pos.z - rz;
      }
    }

    if (!vr) {
      const down = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
      if (playing) {
        yaw += (down('ArrowLeft') - down('ArrowRight')) * 2 * dt;
        walk(down('KeyD') - down('KeyA'), down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'), keys.has('ShiftLeft') ? 7 : 4.5);
      }
      for (const h of hands) {
        h.local.set(h.side * 0.3, 1.35 + Math.sin(walked * 4 + h.side) * 0.03, -0.55);
        h.quat.setFromEuler(new THREE.Euler(pitch, 0, 0));
      }
      input.fire = mouseDown;
      input.reload = edge('r', keys.has('KeyR'));
      input.swap = edge('q', keys.has('KeyQ'));
      input.scope = edge('v', keys.has('KeyV'));
      input.grab = keys.has('KeyF');
    } else {
      let pushes = 0, climbs = 0, px = 0, pz = 0, cy = 0, lift = 0, menu = false;
      for (const h of hands) {
        const pad = h.source?.gamepad;
        if (!pad || !h.grip.visible) { h.prev = null; continue; }
        const x = pad.axes[2] || 0, y = pad.axes[3] || 0, b = (n) => !!pad.buttons[n]?.pressed;
        menu ||= b(5);
        if (h.side < 0) {
          const reload = edge('reload', b(0)), swap = edge('swap', b(4));
          input.reload = playing && reload; input.swap = playing && swap;
          input.scope = edge('scope', b(3)) && playing;
          if (playing && Math.hypot(x, y) > 0.18) walk(x, -y, 3.5);
        } else {
          input.fire = b(0);
          if (playing) {
            if (settings.turn === 'SMOOTH') { if (Math.abs(x) > 0.2) { yaw -= x * 1.8 * dt; turned = true; } }
            else if (Math.abs(x) > 0.7 && canTurn) { yaw -= Math.sign(x) * Math.PI / 6; canTurn = false; turned = true; }
            if (Math.abs(x) < 0.3) canTurn = true;
            if (edge('a', b(4))) jump();
          }
        }
        // gorilla reach: arms are 1.5x longer than yours
        const rel = h.grip.position.clone().sub(head).multiplyScalar(1.5);
        h.local.copy(head).add(rel);
        h.quat.copy(h.aim.quaternion);
        const [wx, wz] = turn(h.local.x, h.local.z);
        const x0 = rig.position.x + wx, z0 = rig.position.z + wz, y0 = rig.position.y + h.local.y;
        const surface = floorAt(x0, z0, pos.y + 0.6);
        // the end of a held weapon can push off things too
        let poke = false;
        if (h.side > 0 && rig.userData?.reach) {
          const tip = new THREE.Vector3(0, 0.09, -rig.userData.reach).applyQuaternion(h.quat).add(h.local), [qx, qz] = turn(tip.x, tip.z);
          poke = touching(rig.position.x + qx, rig.position.y + tip.y, rig.position.z + qz);
        }
        h.squeeze = b(1); h.world = { x: x0, y: y0, z: z0 };
        const contact = playing && settings.arms === 'ON' && (y0 <= surface + 0.08 || touching(x0, y0, z0) || poke);
        h.curl = b(1) || contact;
        if (contact) {
          if (h.prev) {
            // measured from your real hand movement, so moving your head is not mistaken for a push
            const now = h.grip.position;
            const [ax, az] = turn((h.prev.x - now.x) * 1.5, (h.prev.z - now.z) * 1.5), ay = (h.prev.y - now.y) * 1.5;
            if (b(1)) { climbs++; px += ax; pz += az; cy += ay; }
            // A lifting hand, or one reversing its stroke, is swinging back: it must not drag you
            else if (-ay / dt < 0.3 && !(h.stroke && ax * h.stroke[0] + az * h.stroke[1] < 0)) {
              pushes++; px += ax; pz += az; lift = Math.max(lift, ay / dt);
              if (Math.hypot(ax, az) / dt > 0.3) h.stroke = [ax, az];
            }
          } else play('push', 0.8);
          h.prev = h.grip.position.clone();
        } else h.prev = h.stroke = null;
        // hands rest on the ground and walls instead of passing through
        const out = handOutside(x0, Math.max(y0, surface + 0.05), z0);
        const ox = out.x - x0, oz = out.z - z0;
        h.local.x += ox * Math.cos(yaw) - oz * Math.sin(yaw);
        h.local.z += ox * Math.sin(yaw) + oz * Math.cos(yaw);
        h.local.y += out.y - y0;
      }
      input.menu = edge('menu', menu);
      const n = pushes + climbs;
      if (n) {
        dx += px / n; dz += pz / n;
        mx = px / n / dt; mz = pz / n / dt;
        momentum.x = mx; momentum.z = mz;
        if (climbs) climbY = cy / climbs;
        else if (lift > 1) { pos.vy = Math.max(pos.vy, Math.min(5, lift * 1.3)); pos.grounded = false; }
      } else if (!pos.grounded) { // carry a swing through the air, never along the ground
        const speed = Math.min(1, 5 / (Math.hypot(momentum.x, momentum.z) || 1));
        dx += momentum.x * speed * dt; dz += momentum.z * speed * dt;
      }
    }
    if (pos.grounded && climbY === null && !mx && !mz) momentum.x = momentum.z = 0;

    const x = pos.x, z = pos.z, y = pos.y, wasAir = !pos.grounded, fall = pos.vy;
    if (playing) step(pos, dx, dz, dt, climbY);
    if (wasAir && pos.grounded && fall < -3) play('land');
    if (pos.grounded) walked += Math.hypot(pos.x - x, pos.z - z);
    if (walked > 1.7) { walked = 0; play('step'); }

    safe.x = pos.x; safe.z = pos.z;
    rig.rotation.y = yaw;
    if (!vr) {
      rig.position.set(pos.x, pos.y, pos.z);
      camera.position.set(0, 1.6, 0);
      camera.rotation.set(pitch, 0, 0, 'YXZ');
    } else if (recentre || turned) { // place or turn around your own head
      const [hx, hz] = turn(head.x, head.z);
      rig.position.set(pos.x - hx, pos.y, pos.z - hz);
      if (recentre) recentre--;
    } else {
      rig.position.x += pos.x - x; rig.position.z += pos.z - z; rig.position.y = pos.y;
    }
    rig.updateMatrixWorld(true);
    return input;
  }
  return { rig, camera, pos, hands, spawn, update, drive, sit: (at) => { if (at && !seat) seatHead = null; if (!at && seat) recentre = 3; seat = at; }, tracked: () => hands.filter((h) => h.source?.gamepad && h.grip.visible).length,
    level: () => { pitch = 0; keys.clear(); mouseDown = false; recentre = 3; } };
}
