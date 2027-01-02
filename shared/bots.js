// The four-team battle: Capture the Flag, Kills and Last Tower Standing.
// No graphics, so matches can be simulated here and run by the multiplayer server.
import { createFleet, updateVehicles, enter, leave, fire, restock, damage } from './vehicles.js';
import { boundsAt, boxesNear, terrain, floorAt, step, touching, STATUES } from './world.js';
import { TEAMS, TEAM, PER_TEAM, local } from './teams.js';
import { ddayRules } from './dday.js';
import { zombieRules } from './zombie.js';
export const SPECIAL = { DDAY: ddayRules, ZOMBIE: zombieRules };
export const TARGET = 100, CAPTURES = 5;
export const STATUE_HP = 24000, COUNTDOWN = 10, MAX_TEAM = 25;
// the guns people carry (bots use the weaker set below)
export const ARMS = { pistol: { damage: 20, gap: 0.35, range: 60 }, rifle: { damage: 12, gap: 0.1, range: 60 }, sniper: { damage: 999, gap: 6, range: 150 },
  mounted: { damage: 50, gap: 0.6, range: 90 } }; // the D-Day bunker guns: slow, and three hits finish anyone
export const KNIFE = { reach: 2.4 }; // one hit is enough
// no alliances: everyone who is not on your own team is an enemy
const LANES = [-36, -24, -12, 0, 12, 24, 36]; // how far to the side of the straight route each bot likes to go
const each = (value) => Object.fromEntries(TEAMS.map((t) => [t, value()]));
export const GUNS = { rifle: { dmg: 10, mag: 20, wait: 0.9, range: 32 }, pistol: { dmg: 12, mag: 10, wait: 1.2, range: 24 }, sniper: { dmg: 55, mag: 5, wait: 6, range: 70 } };
export function muzzle(u) {
  const f = u.weapon === 'sniper' ? 1.75 : u.weapon === 'rifle' ? 1.4 : 1.05;
  return { x: u.x + Math.sin(u.dir) * f + Math.cos(u.dir) * 0.12, y: u.y + 1.18, z: u.z + Math.cos(u.dir) * f - Math.sin(u.dir) * 0.12 };
}
export const flagHome = (team) => local(team, 2, 6);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function canSee(a, b) {
  const n = Math.ceil(dist(a, b));
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t + 1.3;
    if (y < terrain(x, z)) return false;
    for (const q of boxesNear(x, z)) if (q.solid && y > q.y && y < q.y + q.h && Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) return false;
  }
  return true;
}

// options: people = how many bots to start each team with (online); without it, one local player plus bots
export function createMatch(team, rnd = Math.random, mode = 'FLAG', options = {}) {
  const m = { mode, online: !!options.bots, score: each(() => 0), caps: each(() => 0), flags: {}, statues: {}, out: [], standings: null, countdown: 0,
    winner: null, over: 0, events: [], units: [], fires: [], projectiles: [], nextThrow: each(() => 0), clock: 0,
    escorts: each(() => ({ of: null, list: [] })) };
  let nextId = 0;
  const rules = SPECIAL[mode];
  m.side = (t) => t; // who is on whose side: every team for itself, except in the two special modes
  const ROLES = ['attack', 'defend', 'patrol', 'support', 'attack', 'defend', 'support', 'patrol'];
  function makeUnit(side, human) {
    const enemies = TEAMS.filter((t) => t !== side), used = new Set(m.units.filter((u) => u.team === side).map((u) => u.slot));
    let i = 0; while (used.has(i)) i++;
    const u = { team: side, human, isPlayer: false, skill: 0.25 + rnd() * 0.45, id: nextId++, slot: i,
      role: human ? 'human' : ROLES[i % 8], lane: LANES[(i * 3) % 7], mark: enemies[(i >> 2) % enemies.length] };
    m.units.push(u);
    return u;
  }
  for (const side of TEAMS) for (let i = 0; i < (options.bots ?? (rules ? rules.bots : PER_TEAM)); i++) makeUnit(side, false);
  if (!rules && !options.bots && options.bots !== 0) {
    m.player = m.units.find((u) => u.team === team);
    Object.assign(m.player, { isPlayer: true, human: true });
  }
  for (const t of TEAMS) { const s = STATUES[t]; m.statues[t] = { team: t, x: s.x, y: s.y, z: s.z, hp: STATUE_HP, max: STATUE_HP, out: false }; }
  const say = (text) => m.events.push({ type: 'flag', text });
  const sendHome = (f) => { const h = flagHome(f.team); Object.assign(f, { x: h.x, z: h.z, y: floorAt(h.x, h.z, 0), carrier: null, home: true, timer: 0 }); };
  for (const t of TEAMS) sendHome(m.flags[t] = { team: t });

  m.spawn = (u) => {
    if (u.out) return;
    const beside = (rnd() - 0.5) * 20; // leave a little room round the player's own spawn point
    const { x, z } = u.isPlayer ? local(u.team, 0, 0) : u.human ? local(u.team, 0, (u.id % 5 - 2) * 1.2) : local(u.team, rnd() * 6 - 4, beside + Math.sign(beside) * 2.5);
    Object.assign(u, { x, z, y: floorAt(x, z, 0), vy: 0, grounded: true, hp: 150, shield: u.human ? u.shield || 0 : rnd() < 0.3 ? 25 : 0,
      weapon: u.human ? u.weapon || null : u.id % 8 === 1 ? 'sniper' : u.id % 4 === 2 ? 'pistol' : 'rifle', rounds: 0, reload: 0, vehicle: null, claim: null, dead: 0, safe: 2.5, mgHits: 0, knifing: 0, knifeAt: 0, stabUntil: 0, cool: rnd(), nades: !u.human && u.id % 2 ? 2 : 0, mollies: !u.human && u.id % 5 === 0 ? 1 : 0, throwing: null, throwAt: Math.max(u.throwAt || 0, (m.time || 0) + 4 + rnd() * 10), think: rnd() * 0.6, target: null, sees: false, dir: 0, side: 0, acc: 0, goal: null });
  };
  m.pickUp = (u) => {
    if (u.dead || u.vehicle || m.over || m.mode !== 'FLAG' || m.carrying(u)) return false;
    const f = TEAMS.filter((t) => t !== u.team).map((t) => m.flags[t]).find((f) => !f.carrier && dist(u, f) <= 1.8);
    if (!f) return false;
    f.carrier = u; f.home = false;
    say(`${TEAM[u.team].name} TOOK THE ${TEAM[f.team].one} FLAG`);
    return true;
  };
  // bombs and blown-up vehicles: everyone nearby, whatever their armour or team
  m.eliminate = (u, by) => {
    if (u.dead || u.safe > 0 || u.vehicle) return;
    u.shield = 0;
    m.hurt(u, 9999, by && by.team !== u.team ? by : { team: null }); // your own bomb earns nobody a point
  };
  m.carrying = (u) => TEAMS.some((t) => m.flags[t].carrier === u);
  function win(t) {
    m.winner = t;
    // Last Tower Standing waits for someone to press PLAY AGAIN; online the server restarts it
    m.over = m.mode === 'TOWER' ? 1e9 : 8;
    const order = m.mode === 'FLAG' ? m.caps : m.score;
    m.standings = m.mode === 'TOWER' ? [t, ...[...m.out].reverse()] : [t, ...TEAMS.filter((o) => o !== t).sort((a, b) => order[b] - order[a])];
    m.events.push({ type: 'win', team: t });
  }
  const dropFlag = (u) => { // a carried flag drops where its carrier fell
    for (const t of TEAMS) {
      const f = m.flags[t];
      if (f.carrier === u) { f.carrier = null; f.y = floorAt(u.x, u.z, u.y); f.timer = 20; }
    }
  };
  // ---- Last Tower Standing: the statues ----
  m.standing = () => TEAMS.filter((t) => !m.statues[t].out);
  m.hurtStatue = (s, amount, by) => {
    if (m.mode !== 'TOWER' || s.out || m.over || m.countdown > 0 || !by?.team || by.team === s.team) return false;
    const before = s.hp / s.max;
    const dealt = Math.min(amount, s.hp);
    s.hp -= dealt;
    if (by.human) m.events.push({ type: 'statueHit', by, amount: dealt });
    for (const at of [0.5, 0.25, 0.1]) if (before > at && s.hp / s.max <= at && s.hp > 0) m.events.push({ type: 'warning', team: s.team, percent: at * 100 });
    if (s.hp <= 0) eliminateTeam(s);
    return true;
  };
  function eliminateTeam(s) {
    s.hp = 0; s.out = true; m.out.push(s.team);
    for (const u of m.units) if (u.team === s.team) {
      if (u.vehicle) leave(u.vehicle);
      dropFlag(u);
      Object.assign(u, { out: true, dead: 1e9, hp: 0, claim: null, throwing: null });
    }
    for (const v of m.vehicles) if (v.team === s.team) Object.assign(v, { dead: 1e9, driver: null, claim: null, speed: 0, hp: 0 });
    const left = m.standing();
    m.events.push({ type: 'eliminated', team: s.team, left: left.length, x: s.x, y: s.y, z: s.z });
    if (left.length === 1) win(left[0]);
  }
  // everything a blast reaches: fighters, and statues in Last Tower Standing
  m.blast = (at, radius, damageDone, by, statueDamage = damageDone) => {
    for (const u of m.units) if (dist(u, at) < radius && Math.abs(u.y - at.y) < 3) m.hurt(u, damageDone, by);
    for (const t of TEAMS) if (dist(m.statues[t], at) < radius + 3.5 && at.y - m.statues[t].y < 14) m.hurtStatue(m.statues[t], statueDamage, by);
  };
  m.hurt = (u, amount, by) => {
    if (u.dead || u.safe > 0 || m.over || u.vehicle || m.side(u.team) === m.side(by.team)) return false;
    const used = Math.min(u.shield, amount);
    u.shield -= used; u.hp -= amount - used;
    if (u.human) m.events.push({ type: 'hurt', unit: u });
    if (u.hp > 0) return false;
    u.hp = 0; u.dead = 4;
    dropFlag(u);
    if (u.role === 'attack') { // someone else takes over the attack
      const next = m.units.find((o) => o.team === u.team && o.role === 'patrol' && !o.dead && !o.human);
      if (next) { next.role = 'attack'; u.role = 'patrol'; }
    }
    m.events.push({ type: 'kill', victim: u, by });
    m.died?.(u, by);
    if (by.team in m.score && ++m.score[by.team] >= TARGET && m.mode === 'KILLS') win(by.team);
    return true;
  };
  // three machine-gun hits, whatever armour is worn
  m.mgHit = (u, by) => {
    if (u.dead || u.safe > 0 || m.over || u.vehicle || m.side(u.team) === m.side(by.team)) return false;
    const amount = Math.ceil((u.hp + u.shield) / Math.max(1, 3 - (u.mgHits || 0)));
    u.mgHits = (u.mgHits || 0) + 1;
    return m.hurt(u, amount, by);
  };
  // a person's knife: the nearest enemy just in front of them. One hit.
  m.knife = (u, dir) => {
    if (u.dead || u.out || u.vehicle || m.over || m.noFire || m.countdown > 0) return false;
    u.stabUntil = m.clock + 0.45;
    const flat = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / flat, fz = dir.z / flat;
    const inReach = (o, size = 0) => {
      const dx = o.x - u.x, dz = o.z - u.z, d = Math.hypot(dx, dz);
      if (d > KNIFE.reach + size || Math.abs(o.y - u.y) > 1.6 || (d > 0.7 && (dx * fx + dz * fz) / d < 0.5) || !canSee(u, o)) return null;
      return d;
    };
    let best = null, near = 1e9;
    for (const o of m.units) {
      if (o === u || o.dead || o.out || o.vehicle || o.safe > 0 || m.side(o.team) === m.side(u.team)) continue;
      const d = inReach(o);
      if (d !== null && d < near) { best = o; near = d; }
    }
    let hit = false;
    if (best) { best.shield = 0; hit = m.hurt(best, 1e6, u); } else hit = !!m.stabDead?.(u, inReach);
    m.events.push({ type: 'knife', by: u, hit });
    return hit;
  };
  // bots: when someone is nearly on top of them the knife is quicker than the gun. A short wind-up gives you a chance.
  function stab(u, dt) {
    const o = u.target;
    if (u.knifing > 0) {
      if ((u.knifing -= dt) <= 0 && o && !o.dead && !o.out && dist(u, o) < KNIFE.reach && Math.abs(o.y - u.y) < 1.6) {
        const hit = o.safe <= 0 && rnd() < (o.human ? 0.65 : 0.8);
        if (hit) { o.shield = 0; m.hurt(o, 1e6, u); }
        m.events.push({ type: 'knife', by: u, hit });
      }
      return true;
    }
    if (!o || o.dead || o.out || o.vehicle || !u.sees || m.time < u.knifeAt || dist(u, o) > 1.7 || Math.abs(o.y - u.y) > 1.6) return false;
    // now and then rather than every time: guns are still the main weapon
    if (rnd() > 0.15) { u.knifeAt = m.time + 4; return false; }
    u.dir = Math.atan2(o.x - u.x, o.z - u.z);
    u.knifing = 0.45; u.knifeAt = m.time + 5; u.stabUntil = m.clock + 0.75;
    return true;
  }
  // caught reloading with someone close: go in with the knife
  const rush = (u) => !!(u.sees && u.target && !u.target.dead && !u.target.vehicle && u.reload > 0 && u.id % 3 === 0 && dist(u, u.target) < 4);
  // Molotov game effect: a short-lived damage circle that stays inside the map
  m.addFire = (x, y, z, by) => {
    const edge = boundsAt(x);
    if (x < edge.x0 || x > edge.x1 || z < edge.z0 || z > edge.z1) return false;
    m.fires.push({ x, y, z, t: 8, tick: 0, radius: 3.5, by });
    if (m.fires.length > 6) { // drop a bot's fire before the player's
      const i = m.fires.findIndex((f) => !f.by.human);
      m.fires.splice(Math.max(0, i), 1);
    }
    return true;
  };
  function burn(dt) {
    for (const f of m.fires) {
      f.t -= dt;
      if ((f.tick -= dt) > 0) continue;
      f.tick = 0.5;
      for (const u of m.units) if (Math.hypot(u.x - f.x, u.z - f.z) < f.radius && Math.abs(u.y - f.y) < 2) m.hurt(u, 15, f.by);
      for (const t of TEAMS) if (dist(m.statues[t], f) < f.radius + 3.5 && Math.abs(m.statues[t].y - f.y) < 3) m.hurtStatue(m.statues[t], 60, f.by);
    }
    m.fires = m.fires.filter((f) => f.t > 0);
  }
  // grenades and Molotovs: limited, with a wait per bot and per team
  const mateNear = (team, at) => m.units.some((o) => m.side(o.team) === m.side(team) && !o.dead && dist(o, at) < 6);
  function tryThrow(u) {
    const t = u.target;
    if (!(u.nades || u.mollies) || !u.sees || !t || t.dead || m.carrying(u) || m.time < u.throwAt || m.time < m.nextThrow[u.team]) return;
    const d = dist(u, t);
    if (d < 7 || d > 20 || mateNear(u.team, t)) return;
    const crowd = m.units.filter((o) => m.side(o.team) !== m.side(u.team) && !o.dead && dist(o, t) < 5).length;
    if (crowd < 2 && !m.carrying(t) && rnd() > 0.2) { u.throwAt = m.time + 3; return; } // not worth it
    const kind = u.mollies && (!u.nades || crowd > 1) ? 'molotov' : 'grenade';
    u.throwing = { kind, t: 0.6, to: { x: t.x, y: t.y, z: t.z } };
    u.throwAt = m.time + 18; m.nextThrow[u.team] = m.time + 7;
    u.dir = Math.atan2(t.x - u.x, t.z - u.z);
    m.events.push({ type: 'throw', kind, x: u.x, z: u.z, by: u, mate: Math.min(...m.units.filter((o) => o.team === u.team && !o.dead).map((o) => dist(o, t))) });
  }
  function windUp(u, dt) {
    const w = u.throwing;
    if ((w.t -= dt) > 0) return;
    u.throwing = null;
    if (mateNear(u.team, w.to)) return; // a teammate walked in: hold on to it
    if (w.kind === 'molotov') u.mollies--; else u.nades--;
    m.projectiles.push({ kind: w.kind, from: { x: u.x, y: u.y + 1.5, z: u.z }, to: w.to, k: 0, x: u.x, y: u.y + 1.5, z: u.z, by: u });
  }
  m.throwItem = (u, kind, from, velocity) => {
    m.projectiles.push({ kind, x: from.x, y: from.y, z: from.z, vx: velocity.x, vy: velocity.y, vz: velocity.z, life: kind === 'grenade' ? 2 : 4, free: true, k: 0, by: u });
  };
  function tumble(p, dt) {
    p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.life -= dt;
    const floor = floorAt(p.x, p.z, p.y - 0.1) + 0.12;
    if (p.kind === 'molotov') {
      if (p.y > floor && p.life > 0 && !touching(p.x, p.y, p.z)) return;
      if (p.x < 28 || p.x > 600) m.addFire(p.x, floorAt(p.x, p.z, p.y), p.z, p.by);
      m.events.push({ type: 'molotov', x: p.x, y: p.y, z: p.z });
    } else {
      if (p.y < floor) { p.y = floor; p.vx *= 0.5; p.vz *= 0.5; p.vy = 0; }
      if (p.life > 0) return;
      m.blast(p, 5, 110, p.by, 200);
      m.events.push({ type: 'boom', x: p.x, y: p.y, z: p.z });
    }
    p.k = 1;
  }
  function fly(dt) {
    for (const p of m.projectiles) {
      if (p.free) { tumble(p, dt); continue; }
      p.k = Math.min(1, p.k + dt / 0.9);
      for (const a of ['x', 'y', 'z']) p[a] = p.from[a] + (p.to[a] - p.from[a]) * p.k;
      p.y += Math.sin(p.k * Math.PI) * 3;
      if (p.k < 1) continue;
      if (p.kind === 'molotov') {
        m.addFire(p.x, p.y, p.z, p.by);
        if (p.shell) for (const t of TEAMS) if (dist(m.statues[t], p) < 7) m.hurtStatue(m.statues[t], 400, p.by);
      } else m.blast(p, 5, 70, p.by, 150);
      m.events.push({ type: p.kind === 'molotov' ? 'molotov' : 'boom', x: p.x, y: p.y, z: p.z });
    }
    m.projectiles = m.projectiles.filter((p) => p.k < 1);
  }
  // a shot from a person's gun: from and dir are plain {x,y,z}. Returns the end of the tracer.
  m.shoot = (u, from, dir, kind) => {
    const gun = ARMS[kind];
    if (!gun || u.dead || m.over || m.noFire) return null;
    const along = (x, y, z) => { // distance along the ray, and how far the ray passes from the point
      const dx = x - from.x, dy = y - from.y, dz = z - from.z, t = dx * dir.x + dy * dir.y + dz * dir.z;
      return [t, Math.hypot(dx - dir.x * t, dy - dir.y * t, dz - dir.z * t)];
    };
    let best = null, range = gun.range, vehicle = null, statue = null;
    for (const o of m.units) {
      if (o.dead || m.side(o.team) === m.side(u.team)) continue;
      const [t, off] = along(o.x, o.y + 0.95, o.z);
      if (t > 0 && t < range && off < 0.65) { best = o; range = t; }
    }
    // the ray test uses eye-to-target cover, so you can't shoot through bunkers
    if (best && !canSee(u, best)) best = null;
    for (const v of m.vehicles) { // vehicles are tough: a hit does little
      if (v.dead || v.team === u.team) continue;
      const [t, off] = along(v.x, v.y + 1.6, v.z);
      if (t > 0 && t < (best ? range : gun.range) && off < 2.4) { vehicle = v; best = null; range = t; break; }
    }
    if (m.mode === 'TOWER') for (const t of TEAMS) { // a statue is a thick upright column
      const s = m.statues[t];
      if (s.out || t === u.team) continue;
      const flat = Math.hypot(dir.x, dir.z) || 1e-6, dx = s.x - from.x, dz = s.z - from.z;
      const mid = (dx * dir.x + dz * dir.z) / flat, off = Math.hypot(dx - dir.x / flat * mid, dz - dir.z / flat * mid);
      const reach = mid / flat, y = from.y + dir.y * reach;
      if (mid > 0 && off < 2.8 && y > s.y && y < s.y + 13 && reach < (best || vehicle ? range : gun.range)) { statue = s; best = vehicle = null; range = reach; }
    }
    if (vehicle) damage(m, vehicle, Math.min(30, gun.damage), u);
    if (statue) m.hurtStatue(statue, Math.min(250, gun.damage), u);
    if (best) { if (kind === 'mounted') m.mgHit(best, u); else m.hurt(best, gun.damage, u); }
    const other = m.rayHit?.(u, from, dir, kind, best ? range : gun.range); // zombies
    if (other) { range = other; best = vehicle = statue = null; }
    const end = best || vehicle || statue || other ? range : Math.min(40, gun.range);
    const to = { x: from.x + dir.x * end, y: from.y + dir.y * end, z: from.z + dir.z * end };
    m.events.push({ type: 'gunshot', by: u, kind, from, to });
    return to;
  };
  m.enter = (u, v) => enter(m, u, v);
  m.leave = (u) => { if (u.vehicle) leave(u.vehicle); };
  m.fireVehicle = (v, pitch) => fire(m, v, pitch);
  m.restock = (inv, type, side, price) => restock(m, inv, type, side, price);
  // online: people and bots come and go
  m.addUnit = (side, human) => {
    if (m.units.filter((o) => o.team === side).length >= MAX_TEAM) return null;
    const u = makeUnit(side, human);
    m.spawn(u);
    if (m.statues[side].out) Object.assign(u, { out: true, dead: 1e9, hp: 0 });
    return u;
  };
  m.removeUnit = (u) => {
    if (u.vehicle) leave(u.vehicle);
    dropFlag(u);
    for (const v of m.vehicles) if (v.claim === u) v.claim = null;
    for (const p of m.projectiles) if (p.by === u) p.by = { team: u.team };
    for (const f of m.fires) if (f.by === u) f.by = { team: u.team };
    for (const e of Object.values(m.escorts)) { e.list = e.list.filter((o) => o !== u); if (e.of === u) e.of = null; }
    m.units.splice(m.units.indexOf(u), 1);
    for (const o of m.units) if (o.target === u) { o.target = null; o.sees = false; }
  };
  // exactly five helpers for whoever carries the flag; replaced if they fall
  function escorts() {
    for (const team of TEAMS) {
      const c = TEAMS.map((t) => m.flags[t].carrier).find((u) => u?.team === team) || null, e = m.escorts[team];
      if (e.of !== c) { e.of = c; e.list = []; }
      if (!c) continue;
      e.list = e.list.filter((u) => !u.dead);
      if (e.list.length < 5) e.list.push(...m.units
        .filter((u) => u.team === team && !u.dead && !u.human && u !== c && u.role !== 'defend' && !e.list.includes(u))
        .sort((a, b) => dist(a, c) - dist(b, c)).slice(0, 5 - e.list.length));
    }
  }
  function flags(dt) {
    for (const t of TEAMS) {
      const f = m.flags[t], c = f.carrier;
      if (c) {
        f.x = c.x; f.y = c.y; f.z = c.z;
        if (dist(c, flagHome(c.team)) < 3.5) {
          sendHome(f); m.caps[c.team]++;
          if (c.human) m.events.push({ type: 'capture', by: c });
          say(`${TEAM[c.team].name} SCORE! ${m.caps[c.team]}/${CAPTURES}`);
          if (m.caps[c.team] >= CAPTURES) win(c.team);
        }
      } else if (!f.home) {
        const friend = m.units.some((u) => u.team === t && !u.dead && dist(u, f) < 1.8);
        if (friend || (f.timer -= dt) <= 0) { sendHome(f); say(`${TEAM[t].one} FLAG RETURNED`); }
      }
    }
  }
  function think(u) {
    let best = null, d = 1e9;
    for (const o of m.units) {
      if (o.team === u.team || o.dead || o.vehicle) continue;
      const q = dist(o, u) * (m.flags[u.team].carrier === o ? 0.4 : 0.8 + rnd() * 0.4);
      if (q < d) { best = o; d = q; }
    }
    u.target = best;
    u.sees = !!best && dist(u, best) < GUNS[u.weapon].range && canSee(u, best);
  }
  // the enemy statue this bot is going after; it changes when that team is out
  function statueFor(u) {
    if (m.statues[u.mark].out) { const others = m.standing().filter((t) => t !== u.team); if (others.length) u.mark = others[u.id % others.length]; }
    const s = m.statues[u.mark];
    return s.out || s.team === u.team ? null : s;
  }
  // the spot on a statue's near side that a bot aims at
  function face(u, s) {
    const d = dist(u, s) || 1;
    return { x: s.x + (u.x - s.x) / d * 4.2, y: s.y + 2.5, z: s.z + (u.z - s.z) / d * 4.2 };
  }
  function towerGoal(u) {
    const bomb = m.bombs.find((b) => dist(u, b.to) < 12);
    if (bomb) return { x: u.x + (u.x - bomb.to.x) * 4 + 0.1, z: u.z + (u.z - bomb.to.z) * 4, escort: true };
    const home = m.statues[u.team], prize = statueFor(u);
    if (u.role !== 'defend' && prize) { // take up a firing position on a ring round it
      const a = u.id * 2.4, r = 13 + (u.id % 4) * 3, spot = { x: prize.x + Math.cos(a) * r, z: prize.z + Math.sin(a) * r };
      return dist(u, spot) < 4 ? { x: u.x, z: u.z } : spot;
    }
    if (!u.goal || dist(u, u.goal) < 3) u.goal = { x: home.x + (rnd() - 0.5) * 36, z: home.z + (rnd() - 0.5) * 36 };
    return u.goal;
  }
  function goal(u) {
    if (m.mode === 'TOWER') return towerGoal(u);
    const mine = m.flags[u.team];
    if (m.carrying(u)) return flagHome(u.team);
    if (u.claim) return { x: u.claim.x, z: u.claim.z, escort: true };
    const bomb = m.bombs.find((b) => dist(u, b.to) < 12); // run out of the red ring
    if (bomb) return { x: u.x + (u.x - bomb.to.x) * 4 + 0.1, z: u.z + (u.z - bomb.to.z) * 4, escort: true };
    const esc = m.escorts[u.team], i = esc.list.indexOf(u);
    if (i >= 0) return { x: esc.of.x + Math.cos(i * 1.26) * 2.5, z: esc.of.z + Math.sin(i * 1.26) * 2.5, escort: true };
    if (!mine.home && (u.role === 'defend' || dist(u, mine) < 40)) return mine.carrier || mine;
    // go after the chosen enemy flag; if someone already has it, pick another
    let theirs = m.flags[u.mark];
    if (theirs.carrier) theirs = TEAMS.map((t) => m.flags[t]).find((f) => f.team !== u.team && !f.carrier) || theirs;
    if (u.role === 'attack') return theirs.carrier?.team === u.team ? theirs.carrier : theirs;
    if (u.role === 'support') {
      const attackers = m.units.filter((o) => o.team === u.team && o.role === 'attack' && !o.dead);
      const c = attackers[u.id % (attackers.length || 1)];
      if (c && c !== u) return { x: c.x + (u.id % 7) - 3, z: c.z + (u.id % 5) - 2 };
    }
    if (!u.goal || dist(u, u.goal) < 3) { // guards stay round their base, patrols roam between the bases
      const h = flagHome(TEAMS[Math.floor(rnd() * 4)]), far = rnd();
      u.goal = u.role === 'defend' ? local(u.team, rnd() * 22 - 4, (rnd() - 0.5) * 36)
        : { x: -185 + (h.x + 185) * far + (rnd() - 0.5) * 60, z: h.z * far + (rnd() - 0.5) * 60 };
    }
    return u.goal;
  }
  function move(u, dt) {
    let g = rush(u) ? { x: u.target.x, z: u.target.z, escort: true } : goal(u);
    const carrier = m.carrying(u), escort = g.escort, far = dist(u, g);
    // travel a little to one side of the straight line, so a team spreads over different routes
    if (!escort && far > 30) {
      const dx = (g.x - u.x) / far, dz = (g.z - u.z) / far, side = u.lane * Math.min(1, (far - 30) / 80) * 0.4;
      g = { x: u.x + dx * 16 - dz * side * 0.5, z: u.z + dz * 16 + dx * side * 0.5 };
    }
    const fighting = !carrier && !escort && u.sees && u.role !== 'attack' && dist(u, u.target) < 14;
    u.dir = fighting ? Math.atan2(u.target.x - u.x, u.target.z - u.z) : Math.atan2(g.x - u.x, g.z - u.z) + u.side;
    const heading = fighting ? u.dir + (u.id % 2 ? 1.57 : -1.57) * (Math.floor(m.time / 1.5 + u.id) % 2 ? 1 : -1) : u.dir;
    // the bases are far apart, so they run when nobody is shooting at them
    const x = u.x, z = u.z, v = (dist(u, g) > 0.6 ? (fighting ? 1.6 : carrier ? 4.4 : escort ? 5 : u.sees ? 3.5 : 5.2) : 0) * dt;
    step(u, Math.sin(heading) * v, Math.cos(heading) * v, dt);
    if (v && !fighting && Math.hypot(u.x - x, u.z - z) < v * 0.4) {
      if (u.grounded) { u.vy = 7.5; u.grounded = false; }
      u.side ||= (rnd() < 0.5 ? -1 : 1) * 1.4;
    } else if (rnd() < dt * 0.8) u.side = 0;
    if ((u.checkAt ??= 0) < m.time) { // stuck for 2 s: pick a new route
      if (u.last && dist(u, u.last) < 1 && !fighting) { u.goal = null; u.lane = LANES[Math.floor(rnd() * 7)]; u.side = rnd() < 0.5 ? -1.8 : 1.8; }
      u.last = { x: u.x, z: u.z }; u.checkAt = m.time + 2;
    }
    if (m.mode === 'FLAG' && (u.role === 'attack' || u.role === 'support')) m.pickUp(u);
  }
  if (rules) { // D-Day and Zombie Apocalypse have their own flow; they reuse the fighting above
    rules(m, { rnd, options, team, makeUnit, fly, burn, tryThrow, windUp, dist, canSee, muzzle, say, stab, rush, MAX_TEAM });
    return m;
  }
  m.time = 0;
  m.update = (dt) => {
    m.clock += dt; // weather and time of day follow this; it never stops
    if (m.countdown > 0) { m.countdown = Math.max(0, m.countdown - dt); return; }
    m.time += dt;
    if (m.over) { m.over -= dt; if (m.over <= 0) m.reset(); return; }
    const p = m.player;
    escorts();
    for (const u of m.units) {
      if (u.out) continue;
      if (u.vehicle && !u.dead) { u.safe -= dt; continue; }
      if (u.dead) { u.dead -= dt; if (u.dead <= 0) { m.spawn(u); if (u.human) m.events.push({ type: 'respawn', unit: u }); } continue; }
      u.safe -= dt;
      if (u.human) continue;
      u.acc += dt;
      if (u.acc < (!p || dist(u, p) > 30 ? 0.09 : 0.025)) continue;
      const t = Math.min(u.acc, 0.1); u.acc = 0;
      if ((u.think -= t) <= 0) { u.think = 0.5 + rnd() * 0.4; think(u); }
      if (u.target?.dead) { u.target = null; u.sees = false; }
      if (u.throwing) { windUp(u, t); continue; }
      if (stab(u, t)) continue;
      tryThrow(u);
      move(u, t);
      if (u.claim && dist(u, u.claim) < 5) enter(m, u, u.claim);
      if (u.vehicle) continue;
      u.reload -= t;
      u.cool -= t;
      // Last Tower Standing: shoot the statue unless an enemy is right on top of you
      const prize = m.mode === 'TOWER' && u.role !== 'defend' && u.cool <= 0 && u.reload <= 0 && !(u.sees && u.target && dist(u, u.target) < 12) ? statueFor(u) : null;
      if (prize && dist(u, prize) < GUNS[u.weapon].range) {
        const at = face(u, prize);
        if (canSee(u, at)) {
          const gun = GUNS[u.weapon];
          u.cool = gun.wait + rnd(); u.dir = Math.atan2(prize.x - u.x, prize.z - u.z);
          if (++u.rounds >= gun.mag) { u.rounds = 0; u.reload = 2; }
          m.events.push({ type: 'shot', from: u, to: at });
          m.hurtStatue(prize, gun.dmg * 5, u); // bots hit stone harder than their weak guns suggest
          continue;
        }
      }
      if (u.cool <= 0 && u.reload <= 0 && u.sees && u.target) {
        const gun = GUNS[u.weapon];
        u.cool = gun.wait + rnd();
        if (++u.rounds >= gun.mag) { u.rounds = 0; u.reload = 2; }
        const tank = rnd() < 0.15 && m.vehicles.find((v) => v.team !== u.team && !v.dead && dist(u, v) < gun.range);
        m.events.push({ type: 'shot', from: u, to: tank || u.target });
        if (tank) damage(m, tank, gun.dmg / 2, u);
        else if (rnd() < u.skill * (1 - dist(u, u.target) / (gun.range * 1.6)) * (u.target.human ? 0.5 : u.target.role === 'attack' || m.carrying(u.target) ? 0.2 : 1)) m.hurt(u.target, gun.dmg, u);
      }
    }
    fly(dt);
    burn(dt);
    updateVehicles(m, dt);
    if (m.mode === 'FLAG') flags(dt);
  };
  function fresh() {
    for (const t of TEAMS) { m.score[t] = m.caps[t] = 0; sendHome(m.flags[t]); Object.assign(m.statues[t], { hp: STATUE_HP, out: false }); }
    Object.assign(m, { winner: null, standings: null, over: 0, out: [], fires: [], projectiles: [], countdown: m.mode === 'TOWER' ? COUNTDOWN : 0 });
    m.nextThrow = each(() => 0);
    for (const u of m.units) Object.assign(u, { out: false, vehicle: null, claim: null, target: null, sees: false, throwAt: 0, checkAt: 0, last: null, goal: null });
  }
  m.reset = () => {
    m.time = 0; fresh(); createFleet(m); m.units.forEach(m.spawn);
    m.events.push({ type: 'newmatch' });
    for (const u of m.units) if (u.human) m.events.push({ type: 'respawn', unit: u });
  };
  m.time = 0; fresh();
  createFleet(m);
  m.units.forEach(m.spawn);
  return m;
}
