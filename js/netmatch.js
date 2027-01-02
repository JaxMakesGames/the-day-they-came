// The online match as this device sees it. It has the same shape as a local match, but nothing is decided
// here: the server's snapshots are copied in and smoothed, and actions are sent to the server.
import { TEAMS, local } from './teams.js';
import { STATUES, terrain } from './world.js';
import { WEAPONS } from './protocol.js';
import { STATUE_HP } from './bots.js';
import { ddayShared, TIMES } from './dday.js';
import { zombieShared } from './zombie.js';
import { seatAt } from './ddayMap.js';

const each = (value) => Object.fromEntries(TEAMS.map((t) => [t, value(t)]));
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export function createNetMatch({ mode, team, id, send }) {
  const byId = new Map(), spot = local(team, 0, 0);
  const player = { id, team, isPlayer: true, human: true, x: spot.x, y: terrain(spot.x, spot.z), z: spot.z, dir: 0, hp: 150, shield: 0, dead: 0, weapon: null, vehicle: null, out: false, seq: 0 };
  byId.set(id, player);
  const m = { online: true, mode, player, units: [player], vehicles: [], flags: each((t) => ({ team: t, x: 0, y: -50, z: 0, carrier: null, home: true })),
    statues: each((t) => ({ team: t, x: STATUES[t].x, y: STATUES[t].y, z: STATUES[t].z, hp: STATUE_HP, max: STATUE_HP, out: false })),
    score: each(() => 0), caps: each(() => 0), fires: [], projectiles: [], bombs: [], events: [], clock: 0, countdown: 0, winner: null, over: 0, ready: false };

  const dead = new Map(); // zombies by number
  if (mode === 'DDAY') { ddayShared(m); m.ex = { p: 'wait', t: 0, r: 0, att: 'A', wins: { A: 0, B: 0 }, alive: {}, seats: {} }; }
  if (mode === 'ZOMBIE') { zombieShared(m); m.zombies = []; m.ex = { p: 'wait', t: 0, r: 0, left: 0, kills: 0, time: 0, stats: [] }; }
  m.apply = (s) => {
    if (s.x) m.ex = s.x;
    if (s.z) {
      m.zombies = s.z.map(([zid, type, x, y, z, dir, bits, hp]) => {
        const to = { x: x / 20, y: y / 20, z: z / 20, dir: dir / 50 };
        let o = dead.get(zid);
        if (!o) dead.set(zid, (o = { id: zid, type, ...to }));
        Object.assign(o, { to, swing: bits & 1 ? 0.3 : 0, hit: bits & 2 ? 0.1 : 0, dead: bits & 4 ? o.dead || 1.4 : 0, hp, max: 100 });
        return o;
      });
      const here = new Set(m.zombies.map((z) => z.id));
      for (const zid of dead.keys()) if (!here.has(zid)) dead.delete(zid);
    }
    const [clock, countdown, winner, score, caps] = s.m;
    m.clock = clock / 10; m.countdown = countdown / 10; m.winner = winner; m.over = winner ? 1 : 0;
    TEAMS.forEach((t, i) => { m.score[t] = score[i]; m.caps[t] = caps[i]; Object.assign(m.statues[t], { hp: s.s[i][0], out: !!s.s[i][1] }); });
    s.v.forEach((row, i) => {
      const [x, y, z, yaw, pitch, speed, bits, cool, hp, ammo] = row;
      let v = m.vehicles[i];
      const next = { x: x / 20, y: y / 20, z: z / 20, yaw: yaw / 100, pitch: pitch / 100 };
      if (!v) v = m.vehicles[i] = { type: Math.floor(i / 3) % 2 ? 'plane' : 'tank', team: TEAMS[Math.floor(i / 6)], ...next };
      Object.assign(v, { to: next, speed: speed / 10, dead: bits & 1, falling: !!(bits & 2), hit: bits & 4 ? 0.1 : 0, cool: cool / 10, hp, ammo });
    });
    const seen = new Set();
    for (const [uid, ti, x, y, z, dir, bits, weapon, vi, camo] of s.u) {
      let u = byId.get(uid);
      const at = { x: x / 20, y: y / 20, z: z / 20, dir: dir / 50 };
      if (!u) { u = { id: uid, team: TEAMS[ti], isPlayer: false, ...at }; byId.set(uid, u); m.units.push(u); }
      seen.add(uid);
      Object.assign(u, { name: m.names?.get(uid), human: !!(bits & 2), dead: bits & 1, out: !!(bits & 16), aboard: !!(bits & 64), vehicle: m.vehicles[vi] || null, camo: camo || 0 });
      if (bits & 128) u.stabUntil = m.clock + 0.15;
      if (u.isPlayer) continue; // where you are is yours to say (except in a vehicle)
      Object.assign(u, { to: at, sees: !(bits & 4), throwing: bits & 8 ? { t: 0.3 } : null, reload: bits & 32 ? 1 : 0, weapon: WEAPONS[weapon] });
    }
    if (m.units.length !== seen.size) {
      m.units = m.units.filter((u) => u.isPlayer || seen.has(u.id));
      for (const uid of byId.keys()) if (uid !== id && !seen.has(uid)) byId.delete(uid);
    }
    if (s.g) s.g.forEach(([crew, ammo, reload, yaw], i) => { Object.assign(m.guns[i], { crew: byId.get(crew) || null, ammo, reload: reload / 10, yaw: yaw / 50 }); });
    m.vehicles.forEach((v, i) => { v.driver = byId.get(s.v[i][10]) || null; });
    TEAMS.forEach((t, i) => {
      const [x, y, z, carrier, home] = s.f[i];
      Object.assign(m.flags[t], { x: x / 20, y: y / 20, z: z / 20, carrier: byId.get(carrier) || null, home: !!home });
    });
    m.fires = s.fi.map(([x, y, z, t, radius]) => ({ x: x / 20, y: y / 20, z: z / 20, t: t / 10, radius: radius / 10, by: {} }));
    m.projectiles = s.p.map(([k, x, y, z]) => ({ kind: k ? 'molotov' : 'grenade', x: x / 20, y: y / 20, z: z / 20 }));
    m.bombs = s.b.map(([x, y, z, tx, ty, tz, k, fx, fz]) => ({ x: x / 20, y: y / 20, z: z / 20, to: { x: tx / 20, y: ty / 20, z: tz / 20 }, k: k / 100, from: { x: fx / 20, z: fz / 20 } }));
    m.ready = true;
  };
  m.unit = (uid) => byId.get(uid);
  // the server names people by number: turn the numbers back into people
  m.receive = (list) => {
    for (const e of list) {
      const who = (uid) => byId.get(uid) || { id: uid, team: null, ...player, isPlayer: false };
      if (typeof e.by === 'number') e.by = byId.get(e.by) || { team: e.byTeam };
      if (typeof e.unit === 'number') e.unit = who(e.unit);
      if (typeof e.victim === 'number') e.victim = who(e.victim);
      if (e.fromAt) { const [x, y, z, dir, weapon] = e.fromAt; e.from = { x, y, z, dir, weapon }; }
      if (typeof e.to === 'number') e.to = byId.get(e.to);
      if (e.type === 'respawn' && e.at) { const [x, y, z, seq] = e.at; Object.assign(player, { x, y, z, seq, dead: 0 }); }
      if (e.type === 'shot' && !e.to) continue;
      m.events.push(e);
    }
  };
  // glide towards what the server last said
  m.update = (dt) => {
    m.clock += dt;
    const k = Math.min(1, dt * 14);
    const glide = (o, angle) => {
      const t = o.to;
      if (!t) return;
      if (Math.hypot(t.x - o.x, t.z - o.z) > 8) { o.x = t.x; o.y = t.y; o.z = t.z; }
      else { o.x += (t.x - o.x) * k; o.y += (t.y - o.y) * k; o.z += (t.z - o.z) * k; }
      o[angle] = turn(o[angle], t[angle], k);
      if (angle === 'yaw') o.pitch += (t.pitch - o.pitch) * k;
    };
    for (const v of m.vehicles) glide(v, 'yaw');
    for (const u of m.units) if (!u.isPlayer) glide(u, 'dir');
    for (const z of m.zombies || []) { glide(z, 'dir'); if (z.dead) z.dead = Math.max(0.01, z.dead - dt); }
    if (m.ex) {
      m.ex.t = Math.max(0, m.ex.t - dt); // count on smoothly between updates
      if (mode === 'DDAY' && (m.ex.p === 'board' || m.ex.p === 'crossing')) for (const u of m.units) { // boats move the same everywhere
        const s = m.ex.seats[u.id];
        if (s && !u.out) { const at = seatAt(s[0], s[1], m.ex.p === 'board' ? 0 : 1 - m.ex.t / TIMES.crossing); Object.assign(u, { x: at.x, y: at.y, z: at.z, to: null }); }
      }
    }
    if (player.vehicle) { const v = player.vehicle; Object.assign(player, { x: v.x, y: v.y, z: v.z }); }
  };
  // ---- things you do, sent to the server ----
  const vec = (v) => [v.x, v.y, v.z].map((n) => Math.round(n * 100) / 100);
  m.standing = () => TEAMS.filter((t) => !m.statues[t].out);
  m.carrying = (u) => TEAMS.some((t) => m.flags[t].carrier === u);
  m.pickUp = () => { if (mode === 'FLAG') send({ t: 'pickup' }); return false; };
  m.shoot = (u, from, dir, kind) => {
    send({ t: 'shoot', kind, from: vec(from), dir: vec(dir) });
    return { x: from.x + dir.x * 40, y: from.y + dir.y * 40, z: from.z + dir.z * 40 };
  };
  m.knife = (u, dir) => { send({ t: 'knife', dir: vec(dir) }); return false; };
  m.gunShot = (u, from, dir) => { m.shoot(u, from, dir, 'mounted'); return { x: from.x + dir.x * 40, y: from.y + dir.y * 40, z: from.z + dir.z * 40 }; };
  m.reloadGun = () => send({ t: 'reloadGun' });
  m.throwItem = (u, kind, from, velocity) => send({ t: 'throw', kind, from: vec(from), vel: vec(velocity) });
  m.enter = (u, v) => { send({ t: 'enter', v: m.vehicles.indexOf(v) }); return false; };
  m.leave = () => send({ t: 'exit' });
  let lastDrive = 0;
  m.drive = (input) => { if (m.clock - lastDrive > 0.06) { lastDrive = m.clock; send({ t: 'drive', throttle: input.throttle, yaw: input.yaw, pitch: input.pitch }); } };
  m.fireVehicle = (v, pitch) => { if (v.ammo < 1 || v.cool > 0) return false; send({ t: 'fire', pitch }); return true; };
  m.again = () => send({ t: 'again' });
  m.restock = (inv, type, side, price) => { send({ t: 'restock', type }); return 'Asking the server…'; };
  m.hurt = () => false; m.addFire = () => false; m.blast = () => {};
  return m;
}
