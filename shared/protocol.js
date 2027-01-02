// What travels between the multiplayer server and the game. Both sides use this one file.
import { TEAMS } from './teams.js';
export const VERSION = 3, PER_TEAM_PLAYERS = 10;
export const WEAPONS = [null, 'rifle', 'pistol', 'sniper', 'grenade', 'molotov', 'knife'];
const r = (v, k = 20) => Math.round(v * k);

export function packSnapshot(m) {
  const index = new Map(m.vehicles.map((v, i) => [v, i]));
  return {
    x: m.ex, // round, phase and timers of D-Day and Zombie Apocalypse
    z: m.zombies?.map((z) => [z.id, z.type, r(z.x), r(z.y), r(z.z), r(z.dir, 50), (z.swing > 0 ? 1 : 0) | (z.hit > 0 ? 2 : 0) | (z.dead ? 4 : 0), Math.max(0, Math.round(z.hp / z.max * 100))]),
    t: 'snap',
    g: m.guns?.map((g) => [g.crew ? g.crew.id : -1, g.ammo, r(Math.max(0, g.reload), 10), r(g.yaw, 50)]),
    m: [r(m.clock, 10), r(m.countdown, 10), m.winner, TEAMS.map((t) => m.score[t]), TEAMS.map((t) => m.caps[t])],
    u: m.units.map((u) => [u.id, TEAMS.indexOf(u.team), r(u.x), r(u.y), r(u.z), r(u.dir, 50),
      (u.dead ? 1 : 0) | (u.human ? 2 : 0) | ((u.human ? u.moving : !u.sees) ? 4 : 0) | (u.throwing ? 8 : 0) | (u.out ? 16 : 0) | (u.reload > 0 ? 32 : 0) | (u.aboard ? 64 : 0) | (u.stabUntil > m.clock ? 128 : 0),
      Math.max(0, WEAPONS.indexOf(u.weapon)), u.vehicle ? index.get(u.vehicle) : -1, u.camo || 0]),
    v: m.vehicles.map((v) => [r(v.x), r(v.y), r(v.z), r(v.yaw, 100), r(v.pitch, 100), r(v.speed, 10),
      (v.dead ? 1 : 0) | (v.falling ? 2 : 0) | (v.hit > 0 ? 4 : 0), r(Math.max(0, v.cool), 10), Math.ceil(v.hp), v.ammo, v.driver ? v.driver.id : -1]),
    f: TEAMS.map((t) => { const f = m.flags[t]; return [r(f.x), r(f.y), r(f.z), f.carrier ? f.carrier.id : -1, f.home ? 1 : 0]; }),
    s: TEAMS.map((t) => [Math.ceil(m.statues[t].hp), m.statues[t].out ? 1 : 0]),
    fi: m.fires.map((f) => [r(f.x), r(f.y), r(f.z), r(f.t, 10), r(f.radius, 10)]),
    p: m.projectiles.map((p) => [p.kind === 'grenade' ? 0 : 1, r(p.x), r(p.y), r(p.z)]),
    b: m.bombs.map((b) => [r(b.x), r(b.y), r(b.z), r(b.to.x), r(b.to.y), r(b.to.z), r(b.k, 100), r(b.from.x), r(b.from.z)])
  };
}

// events name people by number, so they can be sent as text
export function packEvent(e) {
  const out = { ...e };
  for (const key of ['by', 'unit', 'victim', 'from', 'to']) {
    const o = out[key];
    if (o && o.id !== undefined) { out[key] = o.id; if (key === 'by') out.byTeam = o.team; if (key === 'from') out.fromAt = [o.x, o.y, o.z, o.dir, o.weapon]; }
    else if (key === 'by' && o) { out.byTeam = o.team; out.by = -1; }
    else if (o) out[key] = { x: o.x, y: o.y, z: o.z }; // a place, or a vehicle someone is sitting in
  }
  if (e.type === 'respawn') out.at = [e.unit.x, e.unit.y, e.unit.z, e.unit.seq];
  return out;
}
