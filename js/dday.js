// D-DAY: two alliances, four rounds, one beach. No graphics: this runs in the game and on the multiplayer server.
import { step, floorAt, terrain } from './world.js';
import { TEAMS } from './teams.js';
import { buildNav } from './nav.js';
import { OX, DECK, BOARDING, SHIP_SHOP, BUNKER_SHOP, STATIONS, POSTS, boatAt, seatAt } from './ddayMap.js';

export const ALLIANCE = { A: ['gorillas', 'baboons'], B: ['sprigs', 'apes'] };
export const ALLIANCE_NAME = { A: 'GORILLAS + BABOONS', B: 'SPRIGS + APES' };
export const allianceOf = (team) => (ALLIANCE.A.includes(team) ? 'A' : 'B');
export const ROUNDS = 4;
export const TIMES = { intro: 12, ship: 60, board: 12, crossing: 24, battle: 330, results: 14, final: 40 };
export const attackerOf = (round) => (round % 2 ? 'A' : 'B');
const other = (s) => (s === 'A' ? 'B' : 'A');
const MOUNTED_RANGE = 85;
let NAV;
const nav = () => (NAV ||= buildNav([{ x: OX + 30, z: 0 }, { x: OX - 181, z: 10, y: DECK }, { x: OX + 95, z: 5 }], 0));

// what both the server's copy and a player's copy of the match need to know
export function ddayShared(m) {
  m.side = allianceOf;
  // attackers face east (towards the coast), defenders west (out to sea)
  m.yawFor = (t) => (allianceOf(t) === m.ex.att ? -Math.PI / 2 : Math.PI / 2);
  m.shops = () => [{ ...SHIP_SHOP, turn: Math.PI / 2, side: m.ex.att }, { ...BUNKER_SHOP, turn: -Math.PI / 2, side: other(m.ex.att) }];
  // the guns on the bunker walls: only the defending side, and only while standing at one
  m.mounted = (u) => (m.ex.p === 'battle' && !u.out && allianceOf(u.team) !== m.ex.att && STATIONS.find((q) => Math.hypot(q.x - u.x, q.z - u.z) < 1.7 && Math.abs(q.y - u.y) < 1.2)) || null;
}
export const warmDDay = () => { nav(); };

export function ddayRules(m, api) {
  const { rnd, options, team, makeUnit, fly, burn, tryThrow, windUp, dist, canSee, say, MAX_TEAM } = api;
  const ex = m.ex = { p: 'wait', t: 0, r: 0, att: 'A', wins: { A: 0, B: 0 }, kills: { A: 0, B: 0 }, alive: {}, seats: {}, result: null, final: null };
  ddayShared(m);
  m.vehicles = []; m.bombs = []; m.noFire = true; m.time = 0;
  let flowAt = 0, toDefenders = null, toAttackers = null;
  const attackers = () => ex.att, attacking = (u) => m.side(u.team) === ex.att;
  const fighting = (s) => m.units.filter((u) => m.side(u.team) === s && !u.out);
  const beforeBattle = () => ['wait', 'intro', 'ship'].includes(ex.p);
  const tell = (u, type, more) => { if (u.human) m.events.push({ type, unit: u, ...more }); };
  const put = (u, x, y, z, yaw) => {
    Object.assign(u, { x, z, y: y ?? floorAt(x, z, 20), vy: 0, grounded: true, dir: yaw });
    u.post = { x: u.x, y: u.y, z: u.z };
  };

  m.spawn = (u) => {
    const s = m.side(u.team), n = u.slot, second = ALLIANCE[s].indexOf(u.team);
    Object.assign(u, { hp: 150, shield: u.human ? u.shield || 0 : rnd() < 0.3 ? 25 : 0, dead: 0, out: false, waiting: false, aboard: false, safe: 2, vehicle: null, claim: null,
      weapon: u.human ? u.weapon || null : n % 6 === 1 ? 'sniper' : n % 5 === 2 ? 'pistol' : 'rifle', rounds: 0, reload: 0, cool: rnd(), think: rnd() * 0.6, target: null, sees: false, side: 0, acc: 0,
      nades: !u.human && n % 3 === 0 ? 1 : 0, mollies: !u.human && n % 7 === 3 ? 1 : 0, throwing: null, throwAt: m.time + 20 + rnd() * 30, post: null, station: null });
    if (s === ex.att) {
      const half = second ? 1 : -1;
      if (u.human) put(u, OX - 183 + (n % 3) * 2, DECK, half * (5 + (n % 7) * 2), -Math.PI / 2 + Math.PI);
      else put(u, OX - 180 + (n % 3) * 3.2, DECK, half * (4 + (n % 9) * 2.2), Math.PI / 2);
    } else {
      if (u.human) put(u, OX + 88, null, (second ? 1 : -1) * (8 + (n % 10) * 3), -Math.PI / 2);
      else {
        const i = (n * 2 + second) % POSTS.length, post = POSTS[i];
        put(u, post.x, post.y, post.z, -Math.PI / 2);
        u.station = STATIONS.some((q) => Math.hypot(q.x - post.x, q.z - post.z) < 2.6);
      }
    }
    if (!beforeBattle() && ex.p !== 'next') Object.assign(u, { out: true, waiting: true, dead: 1e9, hp: 0 });
  };
  m.died = (u, by) => {
    u.dead = 1e9; u.out = true; u.fell = (u.fell || 0) + 1; u.throwing = null;
    if (by.id !== undefined) by.kills = (by.kills || 0) + 1;
    if (by.team) ex.kills[m.side(by.team)]++;
  };

  function phase(p, t = TIMES[p] ?? 0) { ex.p = p; ex.t = t; m.noFire = p !== 'battle'; }
  function startRound(r) {
    ex.r = r; ex.att = attackerOf(r); ex.result = null; ex.seats = {}; ex.kills = { A: 0, B: 0 };
    ex.p = 'next';
    m.fires = []; m.projectiles = [];
    for (const u of m.units) { u.kills = u.kills || 0; u.roundKills = u.kills; m.spawn(u); tell(u, 'respawn'); tell(u, 'supply', { coins: r > 1 ? 600 : 0, ammo: true }); } // nobody lands unarmed
    phase(r === 1 ? 'intro' : 'ship');
    say(`ROUND ${r}: ${ALLIANCE_NAME[ex.att]} ATTACK`);
    m.events.push({ type: 'dday', at: 'round', r });
  }
  function endRound(winner) {
    ex.wins[winner]++;
    const count = (list) => ({ left: list.filter((u) => !u.out).length, kills: list.reduce((n, u) => n + (u.kills || 0) - (u.roundKills || 0), 0) });
    ex.result = { r: ex.r, winner, att: ex.att,
      teams: TEAMS.map((t) => [t, count(m.units.filter((u) => u.team === t && !u.waiting))]),
      bots: count(m.units.filter((u) => !u.human)),
      players: m.units.filter((u) => u.human).map((u) => [u.name || 'YOU', u.team, (u.kills || 0) - (u.roundKills || 0), u.out ? 0 : 1, u.kills || 0, u.fell || 0]).sort((a, b) => b[2] - a[2]) };
    phase('results');
    say(`${ALLIANCE_NAME[winner]} WIN ROUND ${ex.r}`);
    m.events.push({ type: 'dday', at: 'result', winner });
  }
  function finish() {
    const total = (s) => m.units.filter((u) => m.side(u.team) === s).reduce((n, u) => n + (u.kills || 0), 0);
    const { A, B } = ex.wins, kills = { A: total('A'), B: total('B') };
    // two rounds each is settled by who eliminated more fighters
    const winner = A !== B ? (A > B ? 'A' : 'B') : kills.A !== kills.B ? (kills.A > kills.B ? 'A' : 'B') : null;
    ex.final = { winner, wins: { A, B }, kills };
    phase('final', m.online ? TIMES.final : 1e9);
    m.events.push({ type: 'dday', at: 'final', winner });
  }

  // ---- boarding and the crossing ----
  function seat(u) {
    if (ex.seats[u.id]) return;
    const pair = ALLIANCE[ex.att].indexOf(u.team) * 2, used = (b) => Object.values(ex.seats).filter((s) => s[0] === b).length;
    const boat = used(pair) <= used(pair + 1) ? pair : pair + 1;
    ex.seats[u.id] = [boat, used(boat)];
    u.aboard = true;
    tell(u, 'dday', { at: 'aboard' });
  }
  function ride(k) {
    for (const u of m.units) {
      const s = ex.seats[u.id];
      if (!s || u.out) continue;
      const at = seatAt(s[0], s[1], k);
      Object.assign(u, { x: at.x, y: at.y, z: at.z, vy: 0, grounded: true, safe: 1, dir: Math.PI / 2, sees: true });
    }
  }
  function land() {
    for (const u of m.units) {
      const s = ex.seats[u.id];
      if (!s || u.out) continue;
      const end = boatAt(s[0], 1), x = end.x + 4.5 + (s[1] % 3), z = end.z + ((s[1] % 7) - 3) * 1.4;
      put(u, x, terrain(x, z), z, Math.PI / 2);
      Object.assign(u, { aboard: false, safe: 4, sees: false, target: null });
      tell(u, 'respawn');
    }
    ex.seats = {};
  }

  // ---- bots ----
  function walkTo(u, x, z, speed, dt) {
    const dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz);
    if (d < 0.5) return false;
    u.dir = Math.atan2(dx, dz) + u.side;
    const bx = u.x, bz = u.z, v = Math.min(d, speed * dt);
    step(u, Math.sin(u.dir) * v, Math.cos(u.dir) * v, dt);
    if (Math.hypot(u.x - bx, u.z - bz) < v * 0.3) u.side ||= (u.id % 2 ? 1 : -1) * 1.3;
    else if (rnd() < dt * 1.5) u.side = 0;
    return true;
  }
  const range = (u) => (u.station ? MOUNTED_RANGE : u.weapon === 'sniper' ? 80 : attacking(u) ? 50 : 55);
  function think(u) {
    const near = m.units.filter((o) => m.side(o.team) !== m.side(u.team) && !o.out && !o.aboard)
      .map((o) => [dist(o, u), o]).filter(([d]) => d < range(u)).sort((a, b) => a[0] - b[0]).slice(0, 5);
    const seen = near.find(([, o]) => canSee(u, o));
    u.target = seen?.[1] || null; u.sees = !!seen;
  }
  function shoot(u, dt) {
    u.reload -= dt; u.cool -= dt;
    const o = u.target;
    if (u.cool > 0 || u.reload > 0 || !u.sees || !o || o.out || m.noFire) return;
    const gun = u.station ? { dmg: 10, mag: 30, wait: 0.7 } : u.weapon === 'sniper' ? { dmg: 55, mag: 5, wait: 5 } : u.weapon === 'pistol' ? { dmg: 12, mag: 10, wait: 1.1 } : { dmg: 10, mag: 20, wait: 0.8 };
    u.cool = gun.wait + rnd(); u.dir = Math.atan2(o.x - u.x, o.z - u.z);
    if (++u.rounds >= gun.mag) { u.rounds = 0; u.reload = 2; }
    m.events.push({ type: 'shot', from: u, to: o });
    const chance = u.skill * (1 - dist(u, o) / (range(u) * 1.6)) * (o.human ? 0.45 : 1) * (attacking(u) ? 1.0 : 1.05) * (o.station ? 0.75 : 1);
    if (rnd() < chance) m.hurt(o, gun.dmg, u);
  }
  function battleBot(u, dt) {
    if ((u.think -= dt) <= 0) { u.think = 0.5 + rnd() * 0.4; think(u); }
    if (u.target?.out) { u.target = null; u.sees = false; }
    if (u.throwing) return windUp(u, dt);
    tryThrow(u);
    if (attacking(u)) {
      // bounds forward: run, then stop to fire
      const halt = u.sees && dist(u, u.target) < 34 && (m.time + u.id * 0.7) % 4 < 1.6;
      if (!halt && toDefenders) {
        const to = nav().next(u, toDefenders);
        if (to) walkTo(u, to.x, to.z, u.sees ? 3.6 : 4.8, dt); else step(u, 0, 0, dt);
        if (u.sees && u.target) u.dir = Math.atan2(u.target.x - u.x, u.target.z - u.z);
      } else step(u, 0, 0, dt);
    } else {
      const left = fighting(attackers()).length, hunt = (ex.t < 100 && u.id % 2 === 0) || left <= 4;
      if (hunt && toAttackers && !(u.sees && dist(u, u.target) < 40)) {
        const to = nav().next(u, toAttackers);
        if (to) walkTo(u, to.x, to.z, 4, dt); else step(u, 0, 0, dt);
      } else if (u.post && Math.hypot(u.post.x - u.x, u.post.z - u.z) > 1 && !hunt) walkTo(u, u.post.x, u.post.z, 3, dt);
      else step(u, 0, 0, dt);
    }
    shoot(u, dt);
  }

  m.update = (dt) => {
    m.clock += dt; m.time += dt;
    const humans = m.units.some((u) => u.human);
    if (ex.p === 'wait') {
      if (humans && m.units.some((u) => m.side(u.team) === 'A') && m.units.some((u) => m.side(u.team) === 'B')) startRound(1);
      return count();
    }
    if (!humans) { fresh(); return; }
    ex.t = Math.max(0, ex.t - dt);
    for (const u of m.units) if (!u.out) u.safe -= dt;
    const bots = m.units.filter((u) => !u.human && !u.out);
    if (ex.p === 'intro') { if (!ex.t) phase('ship'); }
    else if (ex.p === 'ship') {
      for (const u of bots) if (attacking(u) && u.post) { // mill about their own half of the deck
        if ((u.think -= dt) <= 0) { u.think = 3 + rnd() * 5; u.post = { x: OX - 184 + rnd() * 14, y: DECK, z: (ALLIANCE[ex.att].indexOf(u.team) ? 1 : -1) * (3 + rnd() * 20) }; }
        walkTo(u, u.post.x, u.post.z, 1.6, dt);
      }
      if (!ex.t) { phase('board'); say('TO THE BOATS!'); m.events.push({ type: 'dday', at: 'board' }); }
    } else if (ex.p === 'board') {
      for (const u of m.units) {
        if (u.out || !attacking(u) || u.aboard) continue;
        if (u.x > OX + BOARDING.x) seat(u);
        else if (!u.human) walkTo(u, OX + BOARDING.x + 3, u.z * 0.98, 4.5, dt);
      }
      ride(0);
      if (!ex.t) {
        for (const u of m.units) if (!u.out && attacking(u)) seat(u);
        ride(0); phase('crossing'); m.events.push({ type: 'dday', at: 'away' });
      }
    } else if (ex.p === 'crossing') {
      ride(1 - ex.t / TIMES.crossing);
      if (!ex.t) { land(); phase('battle'); say('ON THE BEACH!'); m.events.push({ type: 'dday', at: 'landed' }); }
    } else if (ex.p === 'battle') {
      if ((flowAt -= dt) <= 0) {
        flowAt = 1;
        toDefenders = nav().flow(fighting(other(ex.att)));
        toAttackers = nav().flow(fighting(ex.att));
      }
      for (const u of bots) {
        if (u.out) continue;
        u.acc += dt;
        if (u.acc < 0.05) continue;
        const t = Math.min(u.acc, 0.1); u.acc = 0;
        battleBot(u, t);
      }
      fly(dt); burn(dt);
      // a side wins only by leaving nobody on the other; if time runs out the beach has held
      if (!fighting(ex.att).length) endRound(other(ex.att));
      else if (!fighting(other(ex.att)).length) endRound(ex.att);
      else if (!ex.t) { say('TIME! THE BEACH HOLDS'); endRound(other(ex.att)); }
    } else if (ex.p === 'results') {
      fly(dt); burn(dt);
      if (!ex.t) { if (ex.r >= ROUNDS) finish(); else { m.events.push({ type: 'dday', at: 'nextRound' }); startRound(ex.r + 1); } }
    } else if (ex.p === 'final' && !ex.t) m.reset();
    count();
  };
  function count() {
    ex.alive = Object.fromEntries(TEAMS.map((t) => [t, m.units.filter((u) => u.team === t && !u.out).length]));
  }
  function fresh() {
    Object.assign(ex, { p: 'wait', t: 0, r: 0, att: 'A', wins: { A: 0, B: 0 }, kills: { A: 0, B: 0 }, seats: {}, result: null, final: null });
    m.noFire = true; m.fires = []; m.projectiles = [];
    for (const u of m.units) { u.kills = 0; u.fell = 0; u.roundKills = 0; m.spawn(u); }
  }
  m.reset = () => {
    fresh();
    m.events.push({ type: 'newmatch' });
    for (const u of m.units) tell(u, 'respawn');
  };
  const add = m.addUnit;
  m.addUnit = (side, human) => {
    if (m.units.filter((o) => o.team === side).length >= MAX_TEAM) return null;
    const u = makeUnit(side, human);
    m.spawn(u);
    return u;
  };
  // the offline player
  if (!options.bots && options.bots !== 0) {
    let u = m.units.find((o) => o.team === team);
    if (!u) u = makeUnit(team, true);
    Object.assign(u, { isPlayer: true, human: true, role: 'human' });
    m.player = u;
  }
  fresh();
}
ddayRules.bots = 8;
