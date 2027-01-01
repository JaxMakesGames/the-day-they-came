// The 50 v 50 battle and Capture the Flag. No graphics, so matches can be simulated.
import { createFleet, updateVehicles, enter, damage } from './vehicles.js';
import { BOUNDS, boxesNear, terrain, floorAt, step } from './world.js';
import { TEAMS, TEAM, PER_TEAM, local } from './teams.js';
export const TARGET = 100, CAPTURES = 5;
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

export function createMatch(team, rnd = Math.random, mode = 'FLAG') {
  const m = { mode, score: each(() => 0), caps: each(() => 0), flags: {}, winner: null, over: 0, events: [], units: [], fires: [], projectiles: [], nextThrow: each(() => 0),
    escorts: each(() => ({ of: null, list: [] })) };
  for (const side of TEAMS) {
    const enemies = TEAMS.filter((t) => t !== side);
    for (let i = 0; i < PER_TEAM; i++)
      m.units.push({ team: side, isPlayer: side === team && i === 0, skill: 0.25 + rnd() * 0.45, id: m.units.length,
        role: ['attack', 'defend', 'patrol', 'support', 'attack', 'defend', 'support', 'patrol'][i % 8], lane: LANES[(i * 3) % 7],
        mark: enemies[(i >> 2) % enemies.length] }); // which enemy this one goes after
  }
  m.player = m.units.find((u) => u.isPlayer);
  const say = (text) => m.events.push({ type: 'flag', text });
  const sendHome = (f) => { const h = flagHome(f.team); Object.assign(f, { x: h.x, z: h.z, y: floorAt(h.x, h.z, 0), carrier: null, home: true, timer: 0 }); };
  for (const t of TEAMS) sendHome(m.flags[t] = { team: t });

  m.spawn = (u) => {
    const beside = (rnd() - 0.5) * 20; // leave a little room round the player's own spawn point
    const { x, z } = u.isPlayer ? local(u.team, 0, 0) : local(u.team, rnd() * 6 - 4, beside + Math.sign(beside) * 2.5);
    Object.assign(u, { x, z, y: floorAt(x, z, 0), vy: 0, grounded: true, hp: 150, shield: u.isPlayer ? u.shield || 0 : rnd() < 0.3 ? 25 : 0,
      weapon: u.id % 8 === 1 ? 'sniper' : u.id % 4 === 2 ? 'pistol' : 'rifle', rounds: 0, reload: 0, vehicle: null, claim: null, dead: 0, safe: 2.5, cool: rnd(), nades: u.id % 2 ? 2 : 0, mollies: u.id % 5 === 0 ? 1 : 0, throwing: null, throwAt: Math.max(u.throwAt || 0, (m.time || 0) + 4 + rnd() * 10), think: rnd() * 0.6, target: null, sees: false, dir: 0, side: 0, acc: 0, goal: null });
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
  function win(t) { m.winner = t; m.over = 8; m.events.push({ type: 'win', team: t }); }
  m.hurt = (u, amount, by) => {
    if (u.dead || u.safe > 0 || m.over || u.vehicle || u.team === by.team) return false;
    const used = Math.min(u.shield, amount);
    u.shield -= used; u.hp -= amount - used;
    if (u.isPlayer) m.events.push({ type: 'hurt' });
    if (u.hp > 0) return false;
    u.hp = 0; u.dead = 4;
    for (const t of TEAMS) { // a carried flag drops where its carrier fell
      const f = m.flags[t];
      if (f.carrier === u) { f.carrier = null; f.y = floorAt(u.x, u.z, u.y); f.timer = 20; }
    }
    if (u.role === 'attack') { // someone else takes over the attack
      const next = m.units.find((o) => o.team === u.team && o.role === 'patrol' && !o.dead && !o.isPlayer);
      if (next) { next.role = 'attack'; u.role = 'patrol'; }
    }
    m.events.push({ type: 'kill', victim: u, by });
    if (by.team && ++m.score[by.team] >= TARGET && m.mode === 'KILLS') win(by.team);
    return true;
  };
  // Molotov game effect: a short-lived damage circle that stays inside the map
  m.addFire = (x, y, z, by) => {
    if (x < BOUNDS.x0 || x > BOUNDS.x1 || Math.abs(z) > BOUNDS.z) return false;
    m.fires.push({ x, y, z, t: 8, tick: 0, radius: 3.5, by });
    if (m.fires.length > 6) { // drop a bot's fire before the player's
      const i = m.fires.findIndex((f) => !f.by.isPlayer);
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
    }
    m.fires = m.fires.filter((f) => f.t > 0);
  }
  // grenades and Molotovs: limited, with a wait per bot and per team
  const mateNear = (team, at) => m.units.some((o) => o.team === team && !o.dead && dist(o, at) < 6);
  function tryThrow(u) {
    const t = u.target;
    if (!(u.nades || u.mollies) || !u.sees || !t || t.dead || m.carrying(u) || m.time < u.throwAt || m.time < m.nextThrow[u.team]) return;
    const d = dist(u, t);
    if (d < 7 || d > 20 || mateNear(u.team, t)) return;
    const crowd = m.units.filter((o) => o.team !== u.team && !o.dead && dist(o, t) < 5).length;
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
  function fly(dt) {
    for (const p of m.projectiles) {
      p.k = Math.min(1, p.k + dt / 0.9);
      for (const a of ['x', 'y', 'z']) p[a] = p.from[a] + (p.to[a] - p.from[a]) * p.k;
      p.y += Math.sin(p.k * Math.PI) * 3;
      if (p.k < 1) continue;
      if (p.kind === 'molotov') m.addFire(p.x, p.y, p.z, p.by);
      else for (const o of m.units) if (dist(o, p) < 5 && Math.abs(o.y - p.y) < 2.5) m.hurt(o, 70, p.by);
      m.events.push({ type: p.kind === 'molotov' ? 'molotov' : 'boom', x: p.x, y: p.y, z: p.z });
    }
    m.projectiles = m.projectiles.filter((p) => p.k < 1);
  }
  // exactly five helpers for whoever carries the flag; replaced if they fall
  function escorts() {
    for (const team of TEAMS) {
      const c = TEAMS.map((t) => m.flags[t].carrier).find((u) => u?.team === team) || null, e = m.escorts[team];
      if (e.of !== c) { e.of = c; e.list = []; }
      if (!c) continue;
      e.list = e.list.filter((u) => !u.dead);
      if (e.list.length < 5) e.list.push(...m.units
        .filter((u) => u.team === team && !u.dead && !u.isPlayer && u !== c && u.role !== 'defend' && !e.list.includes(u))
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
  function goal(u) {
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
    let g = goal(u);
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
    if (u.role === 'attack' || u.role === 'support') m.pickUp(u);
  }
  m.time = 0;
  m.update = (dt) => {
    m.time += dt;
    if (m.over) { m.over -= dt; if (m.over <= 0) m.reset(); return; }
    const p = m.player;
    escorts();
    for (const u of m.units) {
      if (u.vehicle && !u.dead) { u.safe -= dt; continue; }
      if (u.dead) { u.dead -= dt; if (u.dead <= 0) { m.spawn(u); if (u.isPlayer) m.events.push({ type: 'respawn' }); } continue; }
      u.safe -= dt;
      if (u.isPlayer) continue;
      u.acc += dt;
      if (u.acc < (dist(u, p) > 30 ? 0.09 : 0.025)) continue;
      const t = Math.min(u.acc, 0.1); u.acc = 0;
      if ((u.think -= t) <= 0) { u.think = 0.5 + rnd() * 0.4; think(u); }
      if (u.target?.dead) { u.target = null; u.sees = false; }
      if (u.throwing) { windUp(u, t); continue; }
      tryThrow(u);
      move(u, t);
      if (u.claim && dist(u, u.claim) < 5) enter(m, u, u.claim);
      if (u.vehicle) continue;
      u.reload -= t;
      if ((u.cool -= t) <= 0 && u.reload <= 0 && u.sees && u.target) {
        const gun = GUNS[u.weapon];
        u.cool = gun.wait + rnd();
        if (++u.rounds >= gun.mag) { u.rounds = 0; u.reload = 2; }
        const tank = rnd() < 0.15 && m.vehicles.find((v) => v.team !== u.team && !v.dead && dist(u, v) < gun.range);
        m.events.push({ type: 'shot', from: u, to: tank || u.target });
        if (tank) damage(m, tank, gun.dmg / 2, u);
        else if (rnd() < u.skill * (1 - dist(u, u.target) / (gun.range * 1.6)) * (u.target.isPlayer ? 0.5 : u.target.role === 'attack' || m.carrying(u.target) ? 0.2 : 1)) m.hurt(u.target, gun.dmg, u);
      }
    }
    fly(dt);
    burn(dt);
    updateVehicles(m, dt);
    flags(dt);
  };
  m.reset = () => {
    for (const t of TEAMS) { m.score[t] = m.caps[t] = 0; sendHome(m.flags[t]); }
    m.winner = null; m.over = 0; m.fires = []; m.projectiles = []; createFleet(m); m.units.forEach(m.spawn);
    m.events.push({ type: 'newmatch' }, { type: 'respawn' });
  };
  createFleet(m);
  m.units.forEach(m.spawn);
  return m;
}
