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
// the bunker machine guns
export const MG = { mag: 30, reload: 8, gap: 0.75, range: 75, bots: 10 }; // bots: how many guns bots work at once
// bots per team for a chosen size: the side coming ashore gets many more
export const ddayFill = (bots, attacking) => (bots ? Math.min(18, Math.ceil(bots * (attacking ? 1.75 : 1.125))) : 0);
const LANES = [-58, -36, -14, 10, 32, 56]; // ways up the beach
let NAV;
const nav = () => (NAV ||= buildNav([{ x: OX + 30, z: 0 }, { x: OX - 181, z: 10, y: DECK }, { x: OX + 95, z: 5 }], 0));

// what both the server's copy and a player's copy of the match need to know
export function ddayShared(m) {
  m.side = allianceOf;
  // attackers face east (towards the coast), defenders west (out to sea)
  m.yawFor = (t) => (allianceOf(t) === m.ex.att ? -Math.PI / 2 : Math.PI / 2);
  m.guns = STATIONS.map(() => ({ ammo: MG.mag, reload: 0, cool: 0, crew: null, claim: null, yaw: -Math.PI / 2, aim: null, look: 0, manual: -9 }));
  m.gunOf = (u) => m.guns.find((g) => g.crew === u) || null; // the gun this fighter is working
  m.shops = () => [{ ...SHIP_SHOP, turn: Math.PI / 2, side: m.ex.att }, { ...BUNKER_SHOP, turn: -Math.PI / 2, side: other(m.ex.att) }];
  // the guns on the bunker walls: only the defending side, and only while standing at one
  m.mounted = (u) => (m.ex.p === 'battle' && !u.out && allianceOf(u.team) !== m.ex.att && STATIONS.find((q) => Math.hypot(q.x - u.x, q.z - u.z) < 1.7 && Math.abs(q.y - u.y) < 1.2)) || null;
}
export const warmDDay = () => { nav(); };

export function ddayRules(m, api) {
  const { rnd, options, team, makeUnit, fly, burn, tryThrow, windUp, dist, canSee, say, stab, rush, MAX_TEAM } = api;
  const ex = m.ex = { p: 'wait', t: 0, r: 0, att: 'A', wins: { A: 0, B: 0 }, kills: { A: 0, B: 0 }, alive: {}, seats: {}, result: null, final: null };
  ddayShared(m);
  m.vehicles = []; m.bombs = []; m.noFire = true; m.time = 0;
  let flowAt = 0, toDefenders = null, toAttackers = null;
  const lanes = []; // worked out the first time they are needed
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
      gun: null, noGun: 0, laned: false, lastX: 0, lastZ: 0, checkAt: 0, nades: !u.human && n % 3 === 0 ? 1 : 0, mollies: !u.human && n % 7 === 3 ? 1 : 0, throwing: null, throwAt: m.time + 20 + rnd() * 30, post: null });
    if (s === ex.att) {
      const half = second ? 1 : -1;
      if (u.human) put(u, OX - 183 + (n % 3) * 2, DECK, half * (5 + (n % 7) * 2), -Math.PI / 2 + Math.PI);
      else put(u, OX - 180 + (n % 3) * 3.2, DECK, half * (4 + (n % 9) * 2.2), Math.PI / 2);
    } else {
      if (u.human) put(u, OX + 88, null, (second ? 1 : -1) * (8 + (n % 10) * 3), -Math.PI / 2);
      else {
        const i = (n * 2 + second) % POSTS.length, post = POSTS[i];
        put(u, post.x, post.y, post.z, -Math.PI / 2);
      }
    }
    if (!beforeBattle() && ex.p !== 'next') Object.assign(u, { out: true, waiting: true, dead: 1e9, hp: 0 });
  };
  // before each round, top the attackers up and stand a few defenders down
  function even() {
    const base = options.bots ?? ddayRules.bots;
    for (const t of TEAMS) {
      const people = m.units.filter((u) => u.team === t && u.human).length, bots = m.units.filter((u) => u.team === t && !u.human);
      const want = Math.max(0, ddayFill(base, m.side(t) === ex.att) - people);
      for (let i = bots.length; i < want; i++) m.addUnit(t, false);
      for (let i = want; i < bots.length; i++) m.removeUnit(bots[i]);
    }
  }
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
    even();
    for (const g of m.guns) Object.assign(g, { ammo: MG.mag, reload: 0, cool: 0, crew: null, claim: null, yaw: -Math.PI / 2, aim: null });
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
      const end = boatAt(s[0], 1), x = end.x + 4.5 + (s[1] % 3) + (s[1] % 2) * 1.5, z = end.z + ((s[1] % 7) - 3) * 2;
      put(u, x, terrain(x, z), z, Math.PI / 2);
      // each boat splits three ways, so the beach fills from end to end
      Object.assign(u, { aboard: false, safe: 4, sees: false, target: null, lane: s[0] + (s[1] % 3), laned: false, checkAt: m.time + 5, lastX: x, lastZ: z });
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
  const range = (u) => (u.weapon === 'sniper' ? 80 : attacking(u) ? 50 : 55);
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
    const gun = u.weapon === 'sniper' ? { dmg: 55, mag: 5, wait: 5 } : u.weapon === 'pistol' ? { dmg: 12, mag: 10, wait: 1.1 } : { dmg: 10, mag: 20, wait: 0.8 };
    u.cool = gun.wait + rnd(); u.dir = Math.atan2(o.x - u.x, o.z - u.z);
    if (++u.rounds >= gun.mag) { u.rounds = 0; u.reload = 2; }
    m.events.push({ type: 'shot', from: u, to: o });
    const chance = u.skill * (1 - dist(u, o) / (range(u) * 1.6)) * (o.human ? 0.45 : 1) * (attacking(u) ? 1.0 : 1.05) * (m.gunOf(o) ? 0.75 : 1);
    if (rnd() < chance) m.hurt(o, gun.dmg, u);
  }

  // ---- the bunker machine guns ----
  const at = (u, q) => Math.hypot(q.x - u.x, q.z - u.z) < 1.7 && Math.abs(q.y - u.y) < 1.2;
  function crews() {
    const taken = new Set();
    const fits = (u, i) => u && m.units.includes(u) && !u.out && !taken.has(u) && m.side(u.team) !== ex.att && at(u, STATIONS[i]);
    m.guns.forEach((g, i) => {
      if (!fits(g.crew, i)) g.crew = null;
      // a person takes a gun over from a bot
      if (!g.crew || !g.crew.human) g.crew = m.units.find((u) => u.human && fits(u, i)) || g.crew || m.units.find((u) => u.gun === i && fits(u, i)) || null;
      if (g.crew) taken.add(g.crew);
    });
  }
  function reloadGun(g, i) {
    if (g.reload > 0 || g.ammo >= MG.mag) return false;
    g.reload = MG.reload; g.ammo = 0;
    m.events.push({ type: 'mgreload', x: STATIONS[i].x, y: STATIONS[i].y, z: STATIONS[i].z });
    return true;
  }
  m.reloadGun = (u) => { crews(); const g = m.gunOf(u); return g ? reloadGun(g, m.guns.indexOf(g)) : false; };
  const spend = (g) => { g.ammo--; g.cool = MG.gap; if (g.ammo <= 0) reloadGun(g, m.guns.indexOf(g)); };
  // a person firing the gun by hand draws on the same belt of ammunition
  const shootAny = m.shoot;
  m.shoot = (u, from, dir, kind) => {
    if (kind !== 'mounted') return shootAny(u, from, dir, kind);
    crews();
    const g = m.gunOf(u);
    if (!g || m.noFire || g.reload > 0 || g.ammo <= 0 || g.cool > 0.2) return null;
    const to = shootAny(u, from, dir, kind);
    if (to) { spend(g); g.manual = m.time; g.yaw = Math.atan2(dir.x, dir.z); }
    return to;
  };
  // a manned gun looks for the nearest attacker coming up the beach, swings on to them and fires
  function guns(dt) {
    crews();
    m.guns.forEach((g, i) => {
      g.cool -= dt;
      if (g.reload > 0 && (g.reload -= dt) <= 0) { g.reload = 0; g.ammo = MG.mag; }
      const crew = g.crew;
      if (!crew || crew.knifing > 0) { g.aim = null; return; }
      if (m.time - g.manual < 1.2) return; // the person at it is doing the aiming
      if ((g.look -= dt) <= 0 || g.aim?.out) {
        g.look = 0.35;
        const ok = (o) => m.side(o.team) === ex.att && !o.out && !o.aboard && o.safe <= 0 && o.x < crew.x - 2 && dist(o, crew) < MG.range && Math.abs(o.z - crew.z) < (crew.x - o.x) * 3;
        g.aim = m.units.filter(ok).sort((a, b) => dist(a, crew) - dist(b, crew)).slice(0, 6).find((o) => canSee(crew, o)) || null;
      }
      const o = g.aim;
      if (!o || o.out) return;
      const want = Math.atan2(o.x - STATIONS[i].x, o.z - STATIONS[i].z), diff = Math.atan2(Math.sin(want - g.yaw), Math.cos(want - g.yaw));
      g.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.4);
      if (!crew.human) crew.dir = g.yaw;
      if (Math.abs(diff) > 0.1 || g.cool > 0 || g.reload > 0 || g.ammo <= 0) return;
      const d = dist(o, crew), hit = rnd() < (0.35) * (1 - d / (MG.range * 1.5)) * (o.human ? 0.7 : 1);
      const miss = () => (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd() * 1.6);
      m.events.push({ type: 'shot', from: crew, to: hit ? o : { x: o.x + miss(), y: o.y, z: o.z + miss() }, mg: i });
      spend(g);
      if (hit) m.mgHit(o, crew);
    });
  }
  const botGunners = () => m.units.filter((u) => !u.human && !u.out && u.gun !== null).length;
  // should this defender go to a gun, or leave the one it has?
  function useGun(u, dt, hunt) {
    const close = u.sees && u.target && dist(u, u.target) < 6;
    const leave = () => { if (u.gun !== null) { if (m.guns[u.gun].claim === u) m.guns[u.gun].claim = null; u.gun = null; } };
    if (hunt) leave();
    if (u.gun === null) {
      if (hunt || close || m.time < u.noGun || botGunners() >= MG.bots) return false;
      let best = null, near = 16;
      m.guns.forEach((g, i) => {
        if (g.crew || (g.claim && g.claim !== u && !g.claim.out && g.claim.gun === i)) return;
        const busy = m.guns.some((o, j) => j !== i && (o.crew || o.claim?.gun === j) && Math.abs(STATIONS[j].z - STATIONS[i].z) < 6);
        const d = dist(u, STATIONS[i]) + (busy ? 8 : 0);
        if (d < near && Math.abs(STATIONS[i].y - u.y) < 1.2) { near = d; best = i; }
      });
      if (best === null) { u.noGun = m.time + 2 + rnd() * 3; return false; }
      u.gun = best; u.gunBy = m.time + 8; m.guns[best].claim = u;
    }
    const g = m.guns[u.gun], s = STATIONS[u.gun];
    if (g.crew === u) { // stay on it, unless someone is about to be on top of you
      u.gunBy = m.time + 8;
      if (close) return false;
      step(u, 0, 0, dt);
      return true;
    }
    if (g.crew || m.time > u.gunBy) { leave(); u.noGun = m.time + 8 + rnd() * 6; return false; }
    walkTo(u, s.x, s.z, 3.4, dt);
    return true;
  }

  function battleBot(u, dt) {
    if ((u.think -= dt) <= 0) { u.think = 0.5 + rnd() * 0.4; think(u); }
    if (u.target?.out) { u.target = null; u.sees = false; }
    if (u.throwing) return windUp(u, dt);
    if (stab(u, dt)) return step(u, 0, 0, dt);
    const working = !!m.gunOf(u);
    if (!working) tryThrow(u);
    if (attacking(u)) {
      // bounds forward: run, then stop to fire. Each takes its own way up the beach before closing in
      const halt = u.sees && dist(u, u.target) < 34 && (m.time + u.id * 0.7) % 4 < 1.6;
      if (rush(u)) walkTo(u, u.target.x, u.target.z, 4.8, dt);
      else if (!halt && toDefenders) {
        if (!u.laned && (u.x > OX + 52 || u.lane === undefined)) u.laned = true;
        const way = u.laned ? toDefenders : (lanes[u.lane] ||= nav().flow([{ x: OX + 58, z: LANES[u.lane] }]));
        let to = nav().next(u, way);
        if (!to && !u.laned) { u.laned = true; to = nav().next(u, toDefenders); }
        if (to) walkTo(u, to.x, to.z, u.sees ? 3.6 : 4.8, dt); else step(u, 0, 0, dt);
        if (u.sees && u.target) u.dir = Math.atan2(u.target.x - u.x, u.target.z - u.z);
      } else step(u, 0, 0, dt);
      if (m.time > u.checkAt) { // hardly moved and nothing to shoot: try another way
        if (!u.sees && Math.hypot(u.x - u.lastX, u.z - u.lastZ) < 1.5) { u.laned = true; u.side = (rnd() < 0.5 ? -1 : 1) * 1.7; }
        u.checkAt = m.time + 5; u.lastX = u.x; u.lastZ = u.z;
      }
    } else {
      const left = fighting(attackers()).length, hunt = (ex.t < 100 && u.id % 2 === 0) || left <= 5;
      if (!useGun(u, dt, hunt)) {
        if (rush(u)) walkTo(u, u.target.x, u.target.z, 4, dt);
        else if (hunt && toAttackers && !(u.sees && dist(u, u.target) < 40)) {
          const to = nav().next(u, toAttackers);
          if (to) walkTo(u, to.x, to.z, 4, dt); else step(u, 0, 0, dt);
        } else if (u.post && Math.hypot(u.post.x - u.x, u.post.z - u.z) > 1 && !hunt) walkTo(u, u.post.x, u.post.z, 3, dt);
        else step(u, 0, 0, dt);
      }
    }
    if (!m.gunOf(u)) shoot(u, dt); // at a gun, the gun does the shooting
    else { u.reload -= dt; u.cool -= dt; }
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
      guns(dt);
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
    even();
    for (const g of m.guns) Object.assign(g, { ammo: MG.mag, reload: 0, cool: 0, crew: null, claim: null, yaw: -Math.PI / 2, aim: null });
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
