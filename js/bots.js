// The 50 v 50 battle and Capture the Flag. No graphics, so matches can be simulated.
import { BASES, boxes, terrain, floorAt, step } from './world.js';
export const TARGET = 250, CAPTURES = 5;
const TEAMS = ['gorillas', 'baboons'], other = (t) => (t === 'gorillas' ? 'baboons' : 'gorillas');
const LANES = [-30, -22, -14, -6, 4, 12, 22];
export const flagHome = (team) => ({ x: -10, z: BASES[team].z * 0.97 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function canSee(a, b) {
  const n = Math.ceil(dist(a, b));
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t + 1.3;
    if (y < terrain(x, z)) return false;
    for (const q of boxes) if (q.solid && y > q.y && y < q.y + q.h && Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) return false;
  }
  return true;
}

export function createMatch(team, rnd = Math.random, mode = 'FLAG') {
  const m = { mode, score: { gorillas: 0, baboons: 0 }, caps: { gorillas: 0, baboons: 0 }, flags: {}, winner: null, over: 0, events: [], units: [] };
  for (const side of TEAMS) for (let i = 0; i < 50; i++)
    m.units.push({ team: side, isPlayer: side === team && i === 0, skill: 0.25 + rnd() * 0.45, id: m.units.length,
      role: ['attack', 'defend', 'patrol', 'support', 'patrol', 'defend', 'support', 'patrol'][i % 8], lane: LANES[(i * 3) % 7] });
  m.player = m.units.find((u) => u.isPlayer);
  const say = (text) => m.events.push({ type: 'flag', text });
  const sendHome = (f) => { const h = flagHome(f.team); Object.assign(f, { x: h.x, z: h.z, y: floorAt(h.x, h.z, 0), carrier: null, home: true, timer: 0 }); };
  for (const t of TEAMS) sendHome(m.flags[t] = { team: t });

  m.spawn = (u) => {
    const b = BASES[u.team], inward = -Math.sign(b.z);
    const x = u.isPlayer ? b.x : b.x + (rnd() - 0.5) * 26, z = u.isPlayer ? b.z : b.z + inward * (rnd() * 7 - 2);
    Object.assign(u, { x, z, y: floorAt(x, z, 0), vy: 0, grounded: true, hp: 150, shield: u.isPlayer ? u.shield || 0 : rnd() < 0.3 ? 25 : 0,
      dead: 0, safe: 2.5, cool: rnd(), think: rnd() * 0.6, target: null, sees: false, dir: 0, side: 0, acc: 0, goal: null });
  };
  m.pickUp = (u) => {
    const f = m.flags[other(u.team)];
    if (u.dead || f.carrier || m.over || m.mode !== 'FLAG' || dist(u, f) > 1.8) return false;
    f.carrier = u; f.home = false;
    say(`${u.team.toUpperCase()} TOOK THE ${f.team.toUpperCase().slice(0, -1)} FLAG`);
    return true;
  };
  m.carrying = (u) => m.flags[other(u.team)].carrier === u;
  function win(t) { m.winner = t; m.over = 8; m.events.push({ type: 'win', team: t }); }
  m.hurt = (u, amount, by) => {
    if (u.dead || u.safe > 0 || m.over || u.team === by.team) return false;
    const used = Math.min(u.shield, amount);
    u.shield -= used; u.hp -= amount - used;
    if (u.isPlayer) m.events.push({ type: 'hurt' });
    if (u.hp > 0) return false;
    u.hp = 0; u.dead = 4;
    const f = m.flags[by.team];
    if (f.carrier === u) { f.carrier = null; f.y = floorAt(u.x, u.z, u.y); f.timer = 20; }
    if (u.role === 'attack') { // someone else takes over the attack
      const next = m.units.find((o) => o.team === u.team && o.role === 'patrol' && !o.dead && !o.isPlayer);
      if (next) { next.role = 'attack'; u.role = 'patrol'; }
    }
    m.events.push({ type: 'kill', victim: u, by });
    if (++m.score[by.team] >= TARGET && m.mode === 'KILLS') win(by.team);
    return true;
  };
  function flags(dt) {
    for (const t of TEAMS) {
      const f = m.flags[t], c = f.carrier;
      if (c) {
        f.x = c.x; f.y = c.y; f.z = c.z;
        if (dist(c, flagHome(c.team)) < 3.5) {
          sendHome(f); m.caps[c.team]++;
          say(`${c.team.toUpperCase()} SCORE! ${m.caps[c.team]}/${CAPTURES}`);
          if (m.caps[c.team] >= CAPTURES) win(c.team);
        }
      } else if (!f.home) {
        const friend = m.units.some((u) => u.team === t && !u.dead && dist(u, f) < 1.8);
        if (friend || (f.timer -= dt) <= 0) { sendHome(f); say(`${t.toUpperCase()} FLAG RETURNED`); }
      }
    }
  }
  function think(u) {
    let best = null, d = 1e9;
    for (const o of m.units) {
      if (o.team === u.team || o.dead) continue;
      const q = dist(o, u) * (m.flags[u.team].carrier === o ? 0.4 : 0.8 + rnd() * 0.4);
      if (q < d) { best = o; d = q; }
    }
    u.target = best;
    u.sees = !!best && dist(u, best) < 32 && canSee(u, best);
  }
  function goal(u) {
    const mine = m.flags[u.team], theirs = m.flags[other(u.team)];
    if (theirs.carrier === u) return flagHome(u.team);
    if (u.role === 'attack') return theirs.carrier || theirs;
    if (!mine.home && (u.role === 'defend' || dist(u, mine) < 30)) return mine.carrier || mine;
    if (u.role === 'support') {
      const c = theirs.carrier || m.units.find((o) => o.team === u.team && o.role === 'attack' && !o.dead);
      if (c && c !== u) return { x: c.x + (u.id % 5) - 2, z: c.z + (u.id % 3) - 1 };
    }
    if (!u.goal || dist(u, u.goal) < 3) { // guards roam their base, patrols roam the whole field
      const h = flagHome(u.team);
      u.goal = u.role === 'defend' ? { x: h.x + rnd() * 24 - 8, z: h.z * (0.6 + rnd() * 0.38) }
        : { x: LANES[Math.floor(rnd() * 7)], z: (rnd() - 0.5) * 100 };
    }
    return u.goal;
  }
  function move(u, dt) {
    let g = goal(u);
    const carrier = m.carrying(u);
    // travel up your own lane first, so the team spreads over different routes
    if (Math.abs(g.z - u.z) > 18) g = { x: u.lane, z: u.z + Math.sign(g.z - u.z) * 14 };
    const fighting = !carrier && u.sees && u.role !== 'attack' && dist(u, u.target) < 14;
    u.dir = fighting ? Math.atan2(u.target.x - u.x, u.target.z - u.z) : Math.atan2(g.x - u.x, g.z - u.z) + u.side;
    const heading = fighting ? u.dir + (u.id % 2 ? 1.57 : -1.57) * (Math.floor(m.time / 1.5 + u.id) % 2 ? 1 : -1) : u.dir;
    const x = u.x, z = u.z, v = (dist(u, g) > 0.6 ? (fighting ? 1.6 : carrier ? 3.6 : 3.3) : 0) * dt;
    step(u, Math.sin(heading) * v, Math.cos(heading) * v, dt);
    if (v && !fighting && Math.hypot(u.x - x, u.z - z) < v * 0.4) {
      if (u.grounded) { u.vy = 7.5; u.grounded = false; }
      u.side ||= (rnd() < 0.5 ? -1 : 1) * 1.4;
    } else if (rnd() < dt * 0.8) u.side = 0;
    if ((u.checkAt ??= 0) < m.time) { // stuck for 2 s: pick a new route
      if (u.last && dist(u, u.last) < 1 && !fighting) { u.goal = null; u.lane = LANES[Math.floor(rnd() * 7)]; u.side = rnd() < 0.5 ? -1.8 : 1.8; }
      u.last = { x: u.x, z: u.z }; u.checkAt = m.time + 2;
    }
    if (u.role === 'attack' || u.role === 'support') m.pickUp(u);
  }
  m.time = 0;
  m.update = (dt) => {
    m.time += dt;
    if (m.over) { m.over -= dt; if (m.over <= 0) m.reset(); return; }
    const p = m.player;
    for (const u of m.units) {
      if (u.dead) { u.dead -= dt; if (u.dead <= 0) { m.spawn(u); if (u.isPlayer) m.events.push({ type: 'respawn' }); } continue; }
      u.safe -= dt;
      if (u.isPlayer) continue;
      u.acc += dt;
      if (u.acc < (dist(u, p) > 30 ? 0.09 : 0.025)) continue;
      const t = Math.min(u.acc, 0.1); u.acc = 0;
      if ((u.think -= t) <= 0) { u.think = 0.5 + rnd() * 0.4; think(u); }
      if (u.target?.dead) { u.target = null; u.sees = false; }
      move(u, t);
      if ((u.cool -= t) <= 0 && u.sees && u.target) {
        u.cool = 0.9 + rnd();
        m.events.push({ type: 'shot', from: u, to: u.target });
        if (rnd() < u.skill * (1 - dist(u, u.target) / 50) * (u.target.isPlayer ? 0.5 : u.target.role === 'attack' || m.carrying(u.target) ? 0.2 : 1)) m.hurt(u.target, 10, u);
      }
    }
    flags(dt);
  };
  m.reset = () => {
    for (const t of TEAMS) { m.score[t] = m.caps[t] = 0; sendHome(m.flags[t]); }
    m.winner = null; m.over = 0; m.units.forEach(m.spawn);
    m.events.push({ type: 'newmatch' }, { type: 'respawn' });
  };
  m.units.forEach(m.spawn);
  return m;
}
