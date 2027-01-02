// Tanks and jets: driving, weapons, bombs, damage and bot crews. No graphics.
import { BOUNDS, boxesNear, terrain, floorAt } from './world.js';
import { TEAMS, TEAM, local } from './teams.js';
export const STATS = { tank: { hp: 900, ammo: 5 }, plane: { hp: 500, ammo: 3 } };
export const BLAST = 9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const turnTo = (from, to, max) => from + clamp(Math.atan2(Math.sin(to - from), Math.cos(to - from)), -max, max);
const ground = (v) => v.type === 'plane' ? terrain(v.x, v.z) : // tanks bridge trenches
  Math.max(...[-2.6, 0, 2.6].map((d) => terrain(v.x + Math.sin(v.yaw) * d, v.z + Math.cos(v.yaw) * d)));

function reset(v) {
  Object.assign(v, { x: v.home.x, z: v.home.z, yaw: v.home.yaw, pitch: 0, speed: 0, hp: STATS[v.type].hp, ammo: STATS[v.type].ammo, dead: 0, falling: false, driver: null, claim: null, cool: 0, hit: 0, idle: 0 });
  v.y = ground(v);
}
export function createFleet(m) {
  m.vehicles = []; m.bombs = []; m.crewAt = Object.fromEntries(TEAMS.map((t, i) => [t, 8 + i * 3]));
  for (const team of TEAMS) {
    const yaw = Math.atan2(TEAM[team].f[0], TEAM[team].f[1]);
    // every team gets the same: three tanks to the right of the spawn, three jets to the left, facing the middle
    for (const [type, spots] of [['tank', [14, 21, 28]], ['plane', [-14, -23, -32]]]) for (const b of spots) {
      const v = { type, team, home: { ...local(team, -3, b), yaw } }; reset(v); m.vehicles.push(v);
    }
  }
}
export function enter(m, u, v) {
  if (v.dead || v.falling || v.driver || u.dead || u.vehicle || v.team !== u.team || m.carrying(u)) return false;
  v.driver = u; v.claim = null; u.vehicle = v; u.claim = null;
  if (u.human) (m.used ||= {})[`${u.id} ${v.type}`] = v;
  return true;
}
export function leave(v) {
  const u = v.driver; if (!u) return;
  v.driver = null; u.vehicle = null;
  u.x = v.x + Math.cos(v.yaw) * 3.2; u.z = v.z - Math.sin(v.yaw) * 3.2; u.y = floorAt(u.x, u.z, v.y); u.vy = 0;
}
export function damage(m, v, amount, by) {
  if (v.dead || v.falling || (by && by.team === v.team)) return;
  v.hp -= amount; v.hit = 0.15;
  if (v.hp > 0) return;
  v.hp = 0;
  if (v.type === 'plane' && v.y - terrain(v.x, v.z) > 4) v.falling = true; else explode(m, v, by);
}
function explode(m, v, by) {
  const d = v.driver; v.falling = false; v.dead = 25; v.y = ground(v); v.speed = 0;
  if (d) { leave(v); m.eliminate(d, by); }
  for (const u of m.units) if (!u.vehicle && dist(u, v) < 8 && Math.abs(u.y - v.y) < 5) m.eliminate(u, by);
  m.events.push({ type: 'boom', x: v.x, y: v.y + 1, z: v.z });
}
// Where a bomb released now would land, and how long it falls
export function predict(v) {
  const vx = Math.sin(v.yaw) * Math.cos(v.pitch) * v.speed, vz = Math.cos(v.yaw) * Math.cos(v.pitch) * v.speed;
  let x = v.x, y = v.y, z = v.z, vy = Math.sin(v.pitch) * v.speed, t = 0;
  while (y > terrain(x, z) && t < 20) { t += 0.05; vy -= 12 * 0.05; x = clamp(x + vx * 0.05, BOUNDS.x0, BOUNDS.x1); z = clamp(z + vz * 0.05, -BOUNDS.z, BOUNDS.z); y += vy * 0.05; }
  return { x, z, y: terrain(x, z), t: Math.max(3, t) }; // never less than 3 s of warning
}
export function fire(m, v, pitch = 0) {
  if (v.dead || v.falling || !v.driver || v.cool > 0 || v.ammo < 1) return false;
  if (v.type === 'tank') {
    v.cool = 0.7;
    const d = clamp(20 + pitch * 50, 9, 45), x = clamp(v.x + Math.sin(v.aim ?? v.yaw) * d, BOUNDS.x0, BOUNDS.x1), z = clamp(v.z + Math.cos(v.aim ?? v.yaw) * d, -BOUNDS.z, BOUNDS.z);
    const from = { x: v.x + Math.sin(v.yaw) * 4, y: v.y + 1.8, z: v.z + Math.cos(v.yaw) * 4 };
    m.projectiles.push({ kind: 'molotov', shell: true, from, to: { x, y: terrain(x, z), z }, k: 0, ...from, by: v.driver });
  } else {
    if (v.y - terrain(v.x, v.z) < 6) return false;
    v.cool = 1;
    const to = predict(v);
    m.bombs.push({ from: { x: v.x, y: v.y - 1, z: v.z }, x: v.x, y: v.y, z: v.z, to, k: 0, t: to.t, by: v.driver });
  }
  v.ammo--;
  m.events.push({ type: v.type === 'tank' ? 'launch' : 'bomb', x: v.x, z: v.z });
  return true;
}
export function restock(m, inv, type, team, price) {
  const empty = (v) => v && v.team === team && v.type === type && !v.dead && v.ammo < STATS[type].ammo;
  const mine = Object.entries(m.used || {}).filter(([k]) => k.endsWith(type)).map(([, o]) => o).find(empty);
  const v = mine || m.vehicles.find(empty);
  if (!v) return 'Already fully loaded.';
  if (inv.coins < price) return 'Not enough coins.';
  inv.coins -= price; v.ammo = STATS[type].ammo;
  return type === 'tank' ? 'Tank reloaded: 5 Molotovs.' : 'Jet rearmed: 3 bombs.';
}
function move(m, v, dt) {
  const i = v.input || { throttle: 0, yaw: v.yaw, pitch: 0 };
  v.aim = i.yaw;
  if (v.type === 'tank') {
    v.yaw = turnTo(v.yaw, i.yaw, 1.1 * dt);
    v.speed += clamp(i.throttle * 8 - v.speed, -10 * dt, 6 * dt);
    const x = clamp(v.x + Math.sin(v.yaw) * v.speed * dt, BOUNDS.x0 + 3, BOUNDS.x1 - 3), z = clamp(v.z + Math.cos(v.yaw) * v.speed * dt, -BOUNDS.z + 3, BOUNDS.z - 3);
    const hits = (o) => boxesNear(o.x, o.z).some((b) => b.solid && b.h > 1.3 && Math.abs(o.x - b.x) < b.w / 2 + 1.8 && Math.abs(o.z - b.z) < b.d / 2 + 1.8) ||
      m.vehicles.some((w) => w !== v && w.type === 'tank' && dist(o, w) < 4.5 && dist(o, w) < dist(v, w));
    if (!hits({ x, z })) { v.x = x; v.z = z; } else v.speed = 0;
    v.y = ground(v);
  } else {
    v.speed = clamp(v.speed + (i.throttle > 0.2 ? 9 : i.throttle < -0.2 ? -12 : v.y > terrain(v.x, v.z) + 2 ? 0 : -4) * dt, 0, 42);
    v.yaw = turnTo(v.yaw, i.yaw, (v.speed > 1 ? 1.1 : 0) * dt);
    v.pitch = turnTo(v.pitch, v.speed > 14 ? clamp(i.pitch, -1, 1) : 0, 0.9 * dt);
    v.x = clamp(v.x + Math.sin(v.yaw) * Math.cos(v.pitch) * v.speed * dt, BOUNDS.x0, BOUNDS.x1);
    v.z = clamp(v.z + Math.cos(v.yaw) * Math.cos(v.pitch) * v.speed * dt, -BOUNDS.z, BOUNDS.z);
    v.y += Math.sin(v.pitch) * v.speed * dt - (v.speed < 14 ? (14 - v.speed) * 0.8 * dt : 0);
    const floor = terrain(v.x, v.z);
    if (v.y <= floor) {
      if (v.pitch < -0.35 && v.speed > 18) return damage(m, v, 9999);
      v.y = floor; v.pitch = Math.max(0, v.pitch);
    }
  }
}
// ---- bot crews ----
function botDrive(m, v) {
  const u = v.driver;
  let t = v.prey;
  if (!t || t.dead || t.out || t.vehicle || m.time > (v.look || 0)) {
    v.look = m.time + 3;
    // in Last Tower Standing every other crew goes for the nearest enemy statue
    const statue = m.mode === 'TOWER' && u.id % 2 === 0 && Object.values(m.statues).filter((s) => !s.out && s.team !== v.team).sort((a, b) => dist(a, v) - dist(b, v))[0];
    if (statue) v.look = m.time + 12;
    t = v.prey = statue || m.units.filter((o) => o.team !== v.team && !o.dead && !o.vehicle).sort((a, b) => dist(a, v) - dist(b, v))[u.id % 6];
  }
  if (!t) return;
  const clear = !m.units.some((o) => o.team === v.team && !o.dead && !o.vehicle && dist(o, t) < BLAST + 1);
  if (v.type === 'tank') {
    const d = dist(v, t);
    v.input = { throttle: d > 20 ? 0.7 : 0, yaw: Math.atan2(t.x - v.x, t.z - v.z), pitch: 0 };
    if (v.input.throttle && v.speed === 0) v.input.yaw += u.id % 2 ? 1.6 : -1.6; // go round obstacles
    if (d > 10 && d < 40 && clear && m.time > (v.next || 0) && fire(m, v, (d - 20) / 50)) v.next = m.time + 6;
    if (!v.ammo) leave(v);
  } else {
    const goal = v.ammo ? t : v.home, high = v.y - terrain(v.x, v.z);
    v.input = { throttle: v.speed < 26 ? 1 : 0, yaw: Math.atan2(goal.x - v.x, goal.z - v.z), pitch: clamp((28 - high) / 25, -0.4, 0.5) };
    if (v.ammo && high > 15 && m.time > (v.next || 0)) { // release when enemies are under the sight
      const at = predict(v), under = (o, r) => !o.dead && !o.vehicle && dist(o, at) < r;
      if ((m.units.some((o) => o.team !== v.team && under(o, BLAST)) || (t.max && !t.out && dist(t, at) < BLAST)) && !m.units.some((o) => o.team === v.team && under(o, BLAST + 1)) && fire(m, v)) v.next = m.time + 5;
    }
    if (!v.ammo && dist(v, v.home) < 25) { leave(v); u.x = v.home.x; u.z = v.home.z; u.y = floorAt(u.x, u.z, 0); const a = v.ammo; reset(v); v.ammo = a; }
  }
}
function crews(m) {
  for (const team of TEAMS) {
    if (m.time < m.crewAt[team]) continue;
    m.crewAt[team] = m.time + 6; // one volunteer at a time
    for (const v of m.vehicles) if (v.claim && (v.claim.dead || v.claim.claim !== v)) v.claim = null;
    const busy = (type) => m.vehicles.filter((v) => v.team === team && v.type === type && (v.claim || (v.driver && !v.driver.human))).length;
    const type = busy('tank') < 1 ? 'tank' : busy('plane') < 1 ? 'plane' : null; // one of each per team
    if (!type) continue;
    const v = m.vehicles.find((o) => o.team === team && o.type === type && !o.dead && !o.driver && !o.claim && o.ammo);
    const u = v && m.units.filter((o) => o.team === team && o.role === 'patrol' && !o.dead && !o.human && !o.vehicle && !o.claim).sort((a, b) => dist(a, v) - dist(b, v))[0];
    if (u) { v.claim = u; u.claim = v; }
  }
}
export function updateVehicles(m, dt) {
  crews(m);
  for (const v of m.vehicles) {
    v.cool -= dt; v.hit -= dt;
    if (v.dead) { if ((v.dead -= dt) <= 0) reset(v); continue; }
    if (v.falling) { v.y -= 14 * dt; v.x += Math.sin(v.yaw) * 10 * dt; v.z += Math.cos(v.yaw) * 10 * dt; if (v.y <= terrain(v.x, v.z)) explode(m, v); continue; }
    if (v.driver?.dead) v.driver = null;
    if (v.driver && !v.driver.human) botDrive(m, v);
    if (!v.driver) { // abandoned: coast down; crews rearm empty vehicles after a while
      v.input = { throttle: v.speed > 0 ? -1 : 0, yaw: v.yaw, pitch: v.y > terrain(v.x, v.z) + 1 ? -0.3 : 0 };
      if (!v.ammo && (v.idle += dt) > 60) { v.ammo = STATS[v.type].ammo; v.idle = 0; }
    }
    move(m, v, dt);
    const u = v.driver;
    if (u) { u.x = v.x; u.y = v.y; u.z = v.z; }
  }
  for (const f of m.fires) for (const v of m.vehicles) if (dist(v, f) < 5 && v.y - f.y < 3) damage(m, v, 18 * dt, f.by);
  for (const b of m.bombs) {
    b.k = Math.min(1, b.k + dt / b.t);
    b.x = b.from.x + (b.to.x - b.from.x) * b.k; b.z = b.from.z + (b.to.z - b.from.z) * b.k;
    b.y = b.from.y + (b.to.y - b.from.y) * b.k * b.k;
    if (b.k < 1) continue;
    for (const u of m.units) if (!u.vehicle && dist(u, b.to) < BLAST && Math.abs(u.y - b.to.y) < 6) m.eliminate(u, b.by);
    for (const v of m.vehicles) if (dist(v, b.to) < BLAST && v.y - b.to.y < 6) damage(m, v, 600, b.by);
    for (const s of Object.values(m.statues || {})) if (dist(s, b.to) < BLAST) m.hurtStatue(s, 1800, b.by);
    m.events.push({ type: 'boom', ...b.to });
  }
  m.bombs = m.bombs.filter((b) => b.k < 1);
}
