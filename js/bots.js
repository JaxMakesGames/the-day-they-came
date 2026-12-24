// The 50 v 50 battle. No graphics here, so whole matches can be simulated in tests.
import { BASES, boxes, terrain, floorAt, step } from './world.js';
export const TARGET = 250;
const TEAMS = ['gorillas', 'baboons'];

export function canSee(a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t + 1.3;
    if (y < terrain(x, z)) return false;
    for (const q of boxes) if (q.solid && y > q.y && y < q.y + q.h && Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) return false;
  }
  return true;
}

export function createMatch(team, rnd = Math.random) {
  const m = { score: { gorillas: 0, baboons: 0 }, winner: null, over: 0, events: [], units: [] };
  for (const side of TEAMS) for (let i = 0; i < 50; i++)
    m.units.push({ team: side, isPlayer: side === team && i === 0, skill: 0.25 + rnd() * 0.45, defend: i % 8 === 7, id: m.units.length });
  m.player = m.units.find((u) => u.isPlayer);

  m.spawn = (u) => {
    const b = BASES[u.team], inward = -Math.sign(b.z);
    const x = u.isPlayer ? b.x : b.x + (rnd() - 0.5) * 26, z = u.isPlayer ? b.z : b.z + inward * (rnd() * 7 - 2);
    Object.assign(u, { x, z, y: floorAt(x, z, 0), vy: 0, grounded: true, hp: 150, shield: u.isPlayer ? u.shield || 0 : rnd() < 0.3 ? 25 : 0,
      dead: 0, safe: 2.5, cool: rnd(), think: rnd() * 0.6, target: null, sees: false, dir: inward > 0 ? 0 : Math.PI, side: 0, acc: 0 });
  };
  m.hurt = (u, amount, by) => {
    if (u.dead || u.safe > 0 || m.over || u.team === by.team) return false;
    const used = Math.min(u.shield, amount);
    u.shield -= used; u.hp -= amount - used;
    if (u.isPlayer) m.events.push({ type: 'hurt' });
    if (u.hp > 0) return false;
    u.hp = 0; u.dead = 4;
    m.events.push({ type: 'kill', victim: u, by });
    if (++m.score[by.team] >= TARGET) { m.winner = by.team; m.over = 7; m.events.push({ type: 'win', team: by.team }); }
    return true;
  };

  function think(u) {
    let best = null, d = 1e9;
    for (const o of m.units) {
      if (o.team === u.team || o.dead) continue;
      const q = Math.hypot(o.x - u.x, o.z - u.z) * (0.8 + rnd() * 0.4);
      if (q < d) { best = o; d = q; }
    }
    if (u.defend && d > 35) best = null;
    u.target = best;
    u.sees = !!best && d < 32 && canSee(u, best);
  }
  function move(u, dt) {
    const t = u.target;
    let gx, gz;
    if (t) { gx = t.x; gz = t.z; }
    else { const b = BASES[u.defend ? u.team : TEAMS.find((s) => s !== u.team)]; gx = b.x + (u.id % 11 - 5) * 2; gz = b.z * (u.defend ? 0.85 : 1); }
    const d = Math.hypot(gx - u.x, gz - u.z);
    if (u.sees && d < 18) { u.dir = Math.atan2(gx - u.x, gz - u.z); step(u, 0, 0, dt); return; }
    u.dir = Math.atan2(gx - u.x, gz - u.z) + u.side;
    const x = u.x, z = u.z, v = d > 1 ? 3.2 * dt : 0;
    step(u, Math.sin(u.dir) * v, Math.cos(u.dir) * v, dt);
    if (v && Math.hypot(u.x - x, u.z - z) < v * 0.4) { // blocked: jump and go round
      if (u.grounded) { u.vy = 7.5; u.grounded = false; }
      u.side ||= (rnd() < 0.5 ? -1 : 1) * 1.3;
    } else if (rnd() < dt * 0.7) u.side = 0;
  }

  m.update = (dt) => {
    if (m.over) { m.over -= dt; if (m.over <= 0) m.reset(); return; }
    const p = m.player;
    for (const u of m.units) {
      if (u.dead) { u.dead -= dt; if (u.dead <= 0) { m.spawn(u); if (u.isPlayer) m.events.push({ type: 'respawn' }); } continue; }
      u.safe -= dt;
      if (u.isPlayer) continue;
      u.acc += dt;
      // far-away bots move less often to save headset time
      const far = Math.hypot(u.x - p.x, u.z - p.z) > 30;
      if (u.acc < (far ? 0.09 : 0.025)) continue;
      const t = Math.min(u.acc, 0.1); u.acc = 0;
      if ((u.think -= t) <= 0) { u.think = 0.5 + rnd() * 0.4; think(u); }
      if (u.target?.dead) { u.target = null; u.sees = false; }
      move(u, t);
      if ((u.cool -= t) <= 0 && u.sees && u.target) {
        u.cool = 0.5 + rnd() * 0.7;
        const d = Math.hypot(u.target.x - u.x, u.target.z - u.z);
        m.events.push({ type: 'shot', from: u, to: u.target });
        if (rnd() < u.skill * (1 - d / 50) * (u.target.isPlayer ? 0.5 : 1)) m.hurt(u.target, 14, u);
      }
    }
  };
  m.reset = () => { m.score.gorillas = m.score.baboons = 0; m.winner = null; m.over = 0; m.units.forEach(m.spawn); m.events.push({ type: 'respawn' }); };
  m.units.forEach(m.spawn);
  return m;
}
