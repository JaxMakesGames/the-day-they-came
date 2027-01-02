// ZOMBIE APOCALYPSE: every team together against waves that never end. No graphics: this runs in the game
// and on the multiplayer server, which is the only one that decides what the dead do.
import { step, floorAt, terrain } from './world.js';
import { TEAMS } from './teams.js';
import { buildNav, walk } from './nav.js';
import { CX, SAFE, CITY_SHOP, SPAWNS } from './cityMap.js';

// hp, walking speed, damage, how far it reaches, body radius and height
export const TYPES = [
  { name: 'WALKER', hp: 40, speed: 1.6, damage: 12, reach: 1.4, r: 0.45, h: 1.8 },
  { name: 'RUNNER', hp: 30, speed: 4.4, damage: 10, reach: 1.4, r: 0.4, h: 1.7 },
  { name: 'BRUTE', hp: 300, speed: 1.5, damage: 32, reach: 2.1, r: 0.8, h: 2.7 },
  { name: 'CRAWLER', hp: 24, speed: 2.7, damage: 8, reach: 1.3, r: 0.5, h: 0.75 },
  { name: 'ARMOURED', hp: 150, speed: 1.9, damage: 20, reach: 1.5, r: 0.5, h: 1.9, armour: 0.45 }
];
export const COINS_PER_ZOMBIE = 10; // normal coins, the same for every kind. No Camo Coins in this mode
export const MOST = 40; // never more than this many on their feet at once, so headsets keep up
export const tierOf = (r) => (r <= 5 ? 'EASY' : r <= 10 ? 'MEDIUM' : r <= 20 ? 'HARD' : r <= 30 ? 'VERY HARD' : r <= 50 ? 'EXTREME' : 'NIGHTMARE');
// everything about a round follows from its number and how many people are playing
export function waveFor(r, players = 1) {
  const p = Math.max(1, players), share = (from, per, most) => (r < from ? 0 : Math.min(most, per * (r - from + 1)));
  const runner = share(3, 0.04, 0.3), crawler = share(6, 0.035, 0.18), brute = share(8, 0.012, 0.12), armoured = share(11, 0.018, 0.22);
  return {
    total: Math.round(Math.min(220, 5 + r * 3) * (0.65 + 0.35 * Math.min(p, 16))),
    atOnce: Math.min(MOST, 7 + r + p * 2),
    // tougher for ever, but each round only a little more than the last
    hp: 1 + Math.min(r - 1, 10) * 0.04 + Math.max(0, r - 11) * 0.025,
    speed: 1 + Math.min(0.3, (r - 1) * 0.008), damage: 1 + Math.min(1, (r - 1) * 0.02), gap: Math.max(0.35, 1.5 - r * 0.05),
    mix: [1 - runner - crawler - brute - armoured, runner, brute, crawler, armoured]
  };
}
export const PREP = 18, FIRST = 15;
let NAV;
const nav = () => (NAV ||= buildNav([SAFE, ...SPAWNS]));
let best = { round: 0, kills: 0, time: 0 }; // on a server: the best run since it started

export function zombieShared(m) {
  m.side = (t) => (t === 'zombie' ? 'zombie' : 'all'); // every team is on the same side
  m.yawFor = () => 0;
  m.shops = () => [{ ...CITY_SHOP, turn: Math.PI / 2, side: 'all' }];
  m.mounted = () => null;
}
export const warmZombie = () => { nav(); };

export function zombieRules(m, api) {
  const { rnd, options, team, makeUnit, fly, burn, canSee, say, dist, MAX_TEAM } = api;
  // a knife finishes any of them, even the big ones
  m.stabDead = (u, inReach) => {
    let best = null, near = 1e9;
    for (const z of m.zombies) {
      if (z.dead) continue;
      const d = inReach(z, TYPES[z.type].r);
      if (d !== null && d < near) { best = z; near = d; }
    }
    if (best) damage(best, 1e6, u);
    return !!best;
  };
  const ex = m.ex = { p: 'wait', t: 0, r: 0, left: 0, kills: 0, time: 0, stats: [], last: null, best };
  zombieShared(m);
  m.vehicles = []; m.bombs = []; m.time = 0;
  m.zombies = [];
  let queue = 0, spawnIn = 0, nextId = 1, flowAt = 0, toPeople = null, toHumans = null, wave = waveFor(1), roundKills = 0;
  const alive = () => m.units.filter((u) => !u.out);
  const tell = (u, type, more) => { if (u.human) m.events.push({ type, unit: u, ...more }); };

  m.spawn = (u) => {
    const a = u.id * 2.39, ring = 3 + (u.id % 5);
    const x = SAFE.x + Math.cos(a) * ring, z = Math.sin(a) * ring;
    Object.assign(u, { x, z, y: 0, vy: 0, grounded: true, hp: 150, shield: u.human ? u.shield || 0 : 25, dead: 0, out: false, waiting: false, safe: 3, vehicle: null, knifing: 0, knifeAt: 0, stabUntil: 0, mgHits: 0,
      weapon: u.human ? u.weapon || null : 'rifle', rounds: 0, reload: 0, cool: rnd(), think: 0, target: null, sees: false, dir: a, side: 0, acc: 0 });
    if (ex.p === 'wave' || ex.p === 'over') Object.assign(u, { out: true, waiting: true, dead: 1e9, hp: 0 });
  };
  m.died = (u) => { u.dead = 1e9; u.out = true; u.fell = (u.fell || 0) + 1; say(`${u.name || (u.human ? 'YOU' : 'A SURVIVOR')} ${u.human ? 'IS' : 'HAS GONE'} DOWN`); };

  // ---- hurting the dead ----
  function damage(z, amount, by) {
    if (z.dead) return;
    const t = TYPES[z.type];
    z.hp -= amount * (1 - (t.armour || 0));
    z.hit = 0.25; z.alert = true;
    if (z.hp > 0) return;
    z.dead = 1.4; ex.kills++; roundKills++;
    if (by?.id !== undefined) { by.kills = (by.kills || 0) + 1; tell(by, 'zkill', { coins: COINS_PER_ZOMBIE }); }
  }
  // a person's bullet: the nearest body on the line, with extra for the head
  m.rayHit = (u, from, dir, kind, range) => {
    let hit = null, head = false, at = range;
    for (const z of m.zombies) {
      if (z.dead) continue;
      const t = TYPES[z.type], flat = dir.x * dir.x + dir.z * dir.z || 1e-6;
      const along = Math.max(0, ((z.x - from.x) * dir.x + (z.z - from.z) * dir.z) / flat);
      if (along >= at || Math.hypot(from.x + dir.x * along - z.x, from.z + dir.z * along - z.z) > t.r) continue;
      const y = from.y + dir.y * along - z.y;
      if (y < -0.1 || y > t.h + 0.15) continue;
      if (!canSee({ x: from.x, y: from.y - 1.3, z: from.z }, { x: from.x + dir.x * along, y: from.y + dir.y * along - 1.3, z: from.z + dir.z * along })) continue;
      hit = z; at = along; head = y > t.h * 0.78;
    }
    if (!hit) return null;
    damage(hit, (kind === 'sniper' ? 320 : kind === 'rifle' ? 14 : 24) * (head ? 2 : 1), u);
    return at;
  };
  const blast = m.blast;
  m.blast = (p, radius, amount, by) => {
    for (const z of m.zombies) if (dist(z, p) < radius && Math.abs(z.y - p.y) < 3) damage(z, amount * 2.2, by);
    blast(p, radius, amount, by);
  };
  let fireTick = 0;
  function scorch(dt) {
    if ((fireTick -= dt) > 0) return;
    fireTick = 0.5;
    for (const f of m.fires) for (const z of m.zombies) if (Math.hypot(z.x - f.x, z.z - f.z) < f.radius && Math.abs(z.y - f.y) < 2) damage(z, 30, f.by);
  }

  // ---- the dead ----
  function kind() {
    let k = rnd();
    for (let i = 0; i < wave.mix.length; i++) if ((k -= wave.mix[i]) <= 0) return i;
    return 0;
  }
  function raise() {
    const people = alive();
    const good = SPAWNS.filter((s) => { const d = Math.min(...people.map((u) => dist(u, s))); return d > 22 && d < 85; });
    const list = good.length ? good : SPAWNS;
    const s = list[Math.floor(rnd() * list.length)], type = kind();
    const x = s.x + (rnd() - 0.5) * 3, z = s.z + (rnd() - 0.5) * 3;
    m.zombies.push({ id: nextId++, type, x, z, y: floorAt(x, z, s.y + 0.4), vy: 0, grounded: true, dir: 0, hp: TYPES[type].hp * wave.hp, max: TYPES[type].hp * wave.hp,
      speed: TYPES[type].speed * wave.speed * (0.9 + rnd() * 0.2), dead: 0, hit: 0, swing: 0, cool: 0, alert: false, side: 0, last: null, checkAt: 0, stuck: 0, closest: 1e9, since: m.time });
  }
  function shamble(z, dt) {
    const t = TYPES[z.type];
    let target = null, d = 1e9;
    for (const u of m.units) {
      if (u.out) continue;
      const q = dist(u, z) + Math.abs(u.y - z.y) * 2;
      if (q < d) { d = q; target = u; }
    }
    if (!target) return;
    if (d < 28) z.alert = true;
    z.cool -= dt;
    if (z.swing > 0) { // winding up a blow
      if ((z.swing -= dt) <= 0 && dist(z, target) < t.reach + 0.4 && Math.abs(target.y - z.y) < 1.8) m.hurt(target, Math.round(t.damage * wave.damage), { team: 'zombie' });
      return step(z, 0, 0, dt);
    }
    if (dist(z, target) < t.reach && Math.abs(target.y - z.y) < 1.5) {
      z.dir = Math.atan2(target.x - z.x, target.z - z.z);
      if (z.cool <= 0) { z.swing = 0.45; z.cool = 1.25; }
      return step(z, 0, 0, dt);
    }
    // straight at someone close and in the open, otherwise along the route round the buildings
    let to = dist(z, target) < 9 && walk(z, target.x, target.z) !== null ? target : toPeople && nav().next(z, toPeople);
    if (!to) to = target;
    const dx = to.x - z.x, dz = to.z - z.z;
    z.dir = Math.atan2(dx, dz) + z.side;
    // those who have not noticed anyone yet drift; round the end of a wave they hurry
    const v = z.speed * (z.alert || queue === 0 ? 1 : 0.65) * dt, bx = z.x, bz = z.z;
    step(z, Math.sin(z.dir) * v, Math.cos(z.dir) * v, dt);
    // keep from walking through each other
    for (const o of m.zombies) {
      if (o === z || o.dead) continue;
      const ox = z.x - o.x, oz = z.z - o.z, q = Math.hypot(ox, oz), room = (t.r + TYPES[o.type].r) * 0.8;
      if (q > 0.01 && q < room && Math.abs(z.y - o.y) < 1) step(z, ox / q * (room - q) * 0.4, oz / q * (room - q) * 0.4, 0);
    }
    if (Math.hypot(z.x - bx, z.z - bz) < v * 0.3) z.side ||= (z.id % 2 ? 1 : -1) * 1.2;
    else if (rnd() < dt * 2) z.side = 0;
    if (m.time > z.checkAt) { // truly stuck, or getting no nearer to anyone: climb out somewhere else
      if (z.last && dist(z, z.last) < 0.8) z.stuck++; else z.stuck = 0;
      z.last = { x: z.x, z: z.z }; z.checkAt = m.time + 3;
      if (d < z.closest - 2 || d < 10) { z.closest = d; z.since = m.time; }
      if (z.stuck >= 3 || m.time - z.since > 45) { m.zombies.splice(m.zombies.indexOf(z), 1); queue++; }
    }
  }

  // ---- survivors that are not people ----
  function companion(u, dt) {
    u.reload -= dt; u.cool -= dt;
    if ((u.think -= dt) <= 0) {
      u.think = 0.35 + rnd() * 0.25;
      const near = m.zombies.filter((z) => !z.dead).map((z) => [dist(u, z), z]).filter(([d]) => d < 32).sort((a, b) => a[0] - b[0]).slice(0, 4);
      u.target = near.find(([, z]) => canSee(u, z))?.[1] || null;
      u.sees = !!u.target;
    }
    const z = u.target?.dead ? null : u.target;
    const humans = m.units.filter((o) => o.human && !o.out), lead = humans.sort((a, b) => dist(a, u) - dist(b, u))[0];
    if (lead && dist(u, lead) > 5 + (u.id % 3) && toHumans) {
      const to = nav().next(u, toHumans) || lead;
      u.dir = Math.atan2(to.x - u.x, to.z - u.z);
      step(u, Math.sin(u.dir) * 4.6 * dt, Math.cos(u.dir) * 4.6 * dt, dt);
    } else step(u, 0, 0, dt);
    if (!z) return;
    u.dir = Math.atan2(z.x - u.x, z.z - u.z);
    // one that has got right up to them gets the knife
    if (m.time >= u.knifeAt && dist(u, z) < 1.9 && Math.abs(z.y - u.y) < 1.4) {
      u.knifeAt = m.time + 2.5; u.stabUntil = m.clock + 0.45;
      damage(z, 1e6, u);
      m.events.push({ type: 'knife', by: u, hit: true });
      return;
    }
    if (u.cool > 0 || u.reload > 0) return;
    u.cool = 0.8 + rnd() * 0.5;
    if (++u.rounds >= 24) { u.rounds = 0; u.reload = 2.2; }
    m.events.push({ type: 'shot', from: u, to: { x: z.x, y: z.y, z: z.z } });
    if (rnd() < 0.55) damage(z, 9, u); // backing the players up, not doing it for them
  }

  // ---- rounds ----
  function prepare() {
    ex.r++; ex.p = 'prep'; ex.t = ex.r === 1 ? FIRST : PREP; m.noFire = false;
    m.zombies = m.zombies.filter((z) => z.dead);
    for (const u of m.units) {
      if (u.out) { m.spawn(u); tell(u, 'respawn'); } else u.hp = 150;
      tell(u, 'supply', { coins: ex.r > 1 ? 150 : 0, ammo: true });
    }
    say(`ROUND ${ex.r} IN ${ex.t} SECONDS`);
    m.events.push({ type: 'zombie', at: 'prep', r: ex.r });
  }
  function start() {
    const players = m.units.filter((u) => u.human).length;
    wave = waveFor(ex.r, players + m.units.filter((u) => !u.human).length * 0.35);
    queue = wave.total; spawnIn = 1; roundKills = 0; ex.p = 'wave'; ex.t = 0;
    say(`ROUND ${ex.r} · ${tierOf(ex.r)}`);
    m.events.push({ type: 'zombie', at: 'wave', r: ex.r });
  }
  function end() {
    ex.p = 'over'; ex.t = m.online ? 45 : 1e9;
    const done = ex.r - (queue || m.zombies.some((z) => !z.dead) ? 1 : 0);
    ex.final = { round: ex.r, cleared: done, kills: ex.kills, time: Math.round(ex.time), names: m.units.filter((u) => u.human).map((u) => u.name || 'YOU') };
    if (ex.r > best.round || (ex.r === best.round && ex.kills > best.kills)) best = { round: ex.r, kills: ex.kills, time: Math.round(ex.time) };
    ex.best = best;
    m.events.push({ type: 'zombie', at: 'over' });
  }

  m.update = (dt) => {
    m.clock += dt; m.time += dt;
    const humans = m.units.filter((u) => u.human);
    if (ex.p === 'wait') { if (humans.length) prepare(); return stats(); }
    if (!humans.length) return fresh();
    for (const u of m.units) if (!u.out) u.safe -= dt;
    for (const z of m.zombies) { z.hit -= dt; if (z.dead) z.dead -= dt; }
    m.zombies = m.zombies.filter((z) => !z.dead || z.dead > 0);
    if (ex.p === 'over') { if ((ex.t -= dt) <= 0) m.reset(); return stats(); }
    ex.time += dt;
    if ((flowAt -= dt) <= 0) {
      flowAt = 0.4;
      toPeople = nav().flow(alive());
      toHumans = nav().flow(humans.filter((u) => !u.out));
    }
    for (const u of alive()) {
      if (u.human) continue;
      u.acc += dt;
      if (u.acc < 0.05) continue;
      const t = Math.min(u.acc, 0.1); u.acc = 0;
      companion(u, t);
    }
    fly(dt); burn(dt); scorch(dt);
    if (ex.p === 'prep') { if ((ex.t -= dt) <= 0) start(); }
    else {
      if ((spawnIn -= dt) <= 0 && queue > 0 && m.zombies.filter((z) => !z.dead).length < wave.atOnce) {
        spawnIn = wave.gap * (0.6 + rnd() * 0.8);
        const n = Math.min(queue, 1 + Math.floor(rnd() * 3));
        for (let i = 0; i < n; i++) { raise(); queue--; }
      }
      for (const z of [...m.zombies]) if (!z.dead) shamble(z, dt);
      if (!queue && !m.zombies.some((z) => !z.dead)) {
        ex.last = { r: ex.r, kills: roundKills, up: alive().length, of: m.units.length };
        for (const u of humans) if (!u.waiting) { u.cleared = (u.cleared || 0) + 1; tell(u, 'supply', { coins: 150 + ex.r * 10 }); }
        say(`ROUND ${ex.r} SURVIVED`);
        prepare();
      }
    }
    // it is over when no person is left standing
    if (ex.p !== 'prep' && !humans.some((u) => !u.out)) end();
    stats();
  };
  function stats() {
    ex.left = queue + m.zombies.filter((z) => !z.dead).length;
    ex.stats = m.units.filter((u) => u.human).map((u) => [u.name || 'YOU', u.team, u.kills || 0, u.fell || 0, u.cleared || 0, u.out ? 0 : 1]);
    ex.helpers = m.units.filter((u) => !u.human).reduce((n, u) => n + (u.kills || 0), 0);
  }
  function fresh() {
    Object.assign(ex, { p: 'wait', t: 0, r: 0, left: 0, kills: 0, time: 0, stats: [], last: null, final: null, best });
    m.zombies = []; m.fires = []; m.projectiles = []; queue = 0;
    for (const u of m.units) { u.kills = 0; u.fell = 0; u.cleared = 0; m.spawn(u); }
  }
  m.reset = () => {
    fresh();
    m.events.push({ type: 'newmatch' });
    for (const u of m.units) tell(u, 'respawn');
  };
  m.addUnit = (side, human) => {
    if (m.units.filter((o) => o.team === side).length >= MAX_TEAM) return null;
    const u = makeUnit(side, human);
    m.spawn(u);
    return u;
  };
  // offline: you, and three others so all four teams are in it together
  if (!options.bots && options.bots !== 0) {
    m.player = makeUnit(team, true);
    Object.assign(m.player, { isPlayer: true, human: true, role: 'human' });
    for (const t of TEAMS) if (t !== team) makeUnit(t, false);
  }
  fresh();
}
zombieRules.bots = 0;
