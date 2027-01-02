// One game room: the one true copy of a match. Players send what they want to do; this decides what happens.
import { createMatch, ARMS, MAX_TEAM } from './shared/bots.js';
import { boundsAt } from './shared/world.js';
import { TEAMS } from './shared/teams.js';
import { ddayFill } from './shared/dday.js';
import { packSnapshot, packEvent, PER_TEAM_PLAYERS } from './shared/protocol.js';
import { prepare } from './websocket.js';
import { message as walletMessage } from './wallet.js';
import { PER_KILL, camoNumber } from './shared/camos.js';

const finite = (list) => Array.isArray(list) && list.length === 3 && list.every(Number.isFinite);
const point = ([x, y, z]) => ({ x, y, z });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const clean = (text, max) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9 ._-]/g, '').trim().slice(0, max);

export class Room {
  constructor({ id, name, code = null, mode = 'FLAG', map = 'WARZONE', limit = 40, bots = 8, permanent = false }) {
    Object.assign(this, { id, name, code, mode, map, limit, bots, permanent, clients: new Set(), emptyFor: 0, sinceSnap: 0, ended: 0 });
    this.restart();
  }
  restart() {
    this.match = createMatch(null, Math.random, this.mode, { bots: Math.min(this.bots, MAX_TEAM) });
    this.match.events.length = 0;
    this.balance();
    for (const c of this.clients) if (c.team) { c.unit = null; this.seat(c, c.team); }
    this.balance();
  }
  humans(team) { return [...this.clients].filter((c) => c.team === team).length; }
  summary() {
    return { id: this.id, name: this.name, players: this.clients.size, limit: this.limit, map: this.map, mode: this.mode,
      free: Object.fromEntries(TEAMS.map((t) => [t, PER_TEAM_PLAYERS - this.humans(t)])) };
  }
  lobby() {
    const players = [...this.clients].map((c) => ({ name: c.name, team: c.team, unit: c.unit?.id ?? null }));
    const count = Object.fromEntries(TEAMS.map((t) => [t, this.humans(t)]));
    for (const c of this.clients) c.send({ t: 'lobby', name: this.name, code: this.code, map: this.map, mode: this.mode, limit: this.limit, perTeam: PER_TEAM_PLAYERS, count, players, you: c.team });
  }
  join(c) {
    if (this.clients.size >= this.limit) return false;
    if (!this.clients.size && this.emptyFor > 5) this.restart(); // an empty room starts a new battle for its first visitor
    this.clients.add(c); c.room = this; c.team = null; c.unit = null; this.emptyFor = 0;
    c.send({ t: 'joined' });
    this.lobby();
    return true;
  }
  leave(c) {
    if (!this.clients.delete(c)) return;
    this.unseat(c); c.room = null; c.team = null;
    this.balance(); this.lobby();
  }
  // bots fill each team up to the chosen size and make way for people
  balance() {
    const m = this.match;
    // D-Day keeps a round's fighters until it ends; Zombie Apocalypse has at most one helper for each empty team
    const keep = this.mode === 'DDAY' && !['wait', 'intro', 'ship'].includes(m.ex.p);
    for (const team of TEAMS) {
      const bots = m.units.filter((u) => u.team === team && !u.human), fill = this.mode === 'ZOMBIE' ? Math.min(1, this.bots)
        : this.mode === 'DDAY' ? ddayFill(this.bots, m.side(team) === m.ex.att) : Math.min(this.bots, MAX_TEAM);
      const want = Math.max(0, fill - this.humans(team));
      for (let i = bots.length; i < want; i++) m.addUnit(team, false);
      if (keep) continue;
      bots.sort((a, b) => (a.vehicle ? 1 : 0) - (b.vehicle ? 1 : 0));
      for (let i = 0; i < bots.length - want; i++) m.removeUnit(bots[i]);
    }
  }
  seat(c, team) {
    let u = this.match.addUnit(team, true);
    if (!u) { // the team is full of bots: one gives up its place
      const bot = this.match.units.find((o) => o.team === team && !o.human);
      if (bot) { this.match.removeUnit(bot); u = this.match.addUnit(team, true); }
    }
    if (!u) return false;
    u.name = c.name;
    u.camo = camoNumber(c.wallet?.equipped); // the server says which camo you wear
    c.team = team; c.unit = u; u.seq = 1; u.seen = Date.now(); u.cool = 0; u.throwReady = 0;
    c.inVehicle = null;
    c.send({ t: 'seat', team, id: u.id, mode: this.mode, at: [u.x, u.y, u.z, u.seq] });
    return true;
  }
  unseat(c) { if (c.unit) this.match.removeUnit(c.unit); c.unit = null; }
  pickTeam(c, team) {
    if (!TEAMS.includes(team) || c.team === team) return;
    if (this.humans(team) >= PER_TEAM_PLAYERS) return c.send({ t: 'notice', message: `${team.toUpperCase()} IS FULL` });
    if (this.match.statues[team].out) return c.send({ t: 'notice', message: 'That team has been eliminated. Wait for the next match.' });
    this.unseat(c); c.team = null;
    if (this.seat(c, team)) { this.balance(); this.lobby(); }
  }
  teleport(c) { const u = c.unit; u.seq++; c.send({ t: 'tp', at: [u.x, u.y, u.z, u.seq] }); }

  // ---- what a player asks to do. Everything is checked here ----
  action(c, msg) {
    const u = c.unit, m = this.match, now = Date.now();
    if (!u) return;
    if (msg.t === 'pos') {
      if (msg.seq !== u.seq || u.dead && !u.out || u.vehicle || u.aboard || !finite(msg.p)) return;
      const [x, y, z] = msg.p, moved = Math.hypot(x - u.x, z - u.z), dt = Math.min(1, (now - u.seen) / 1000);
      const edge = boundsAt(u.x);
      if (x < edge.x0 - 1 || x > edge.x1 + 1 || z < edge.z0 - 1 || z > edge.z1 + 1 || y < -5 || y > 40 || moved > 15 * dt + 2) return this.teleport(c);
      u.moving = moved > 0.03; u.x = x; u.y = y; u.z = z; u.seen = now;
      if (Number.isFinite(msg.dir)) u.dir = msg.dir;
      if ([null, 'knife', 'rifle', 'pistol', 'sniper', 'grenade', 'molotov'].includes(msg.weapon)) u.weapon = msg.weapon;
      return;
    }
    if (msg.t === 'shield') { u.shield = clamp(Number(msg.value) || 0, 0, 50); return; } // armour from the shop
    if (msg.t === 'again') { if (['over', 'final'].includes(m.ex?.p)) m.reset(); return; } // PLAY AGAIN
    if (u.dead || m.over || m.countdown > 0) return;
    if (msg.t === 'pickup') return void m.pickUp(u);
    if (msg.t === 'knife') { // the server picks who is hit: nearest enemy in front, within reach
      if (u.vehicle || !finite(msg.dir) || now < (u.knifeReady || 0)) return;
      u.knifeReady = now + 550;
      m.knife(u, point(msg.dir));
      return;
    }
    if (msg.t === 'reloadGun') return void m.reloadGun?.(u);
    if (msg.t === 'shoot') {
      const gun = ARMS[msg.kind];
      if (!gun || u.vehicle || !finite(msg.from) || !finite(msg.dir) || now < u.cool) return;
      if (msg.kind === 'mounted' && !m.mounted?.(u)) return;
      const from = point(msg.from), dir = point(msg.dir), length = Math.hypot(dir.x, dir.y, dir.z);
      if (!length || Math.hypot(from.x - u.x, from.z - u.z) > 5 || Math.abs(from.y - u.y - 1.3) > 4) return;
      u.cool = now + gun.gap * 1000 * 0.75;
      for (const k of ['x', 'y', 'z']) dir[k] /= length;
      m.shoot(u, from, dir, msg.kind);
      return;
    }
    if (msg.t === 'throw') {
      if (!['grenade', 'molotov'].includes(msg.kind) || u.vehicle || !finite(msg.from) || !finite(msg.vel) || now < u.throwReady) return;
      const from = point(msg.from), v = point(msg.vel), speed = Math.hypot(v.x, v.y, v.z);
      if (Math.hypot(from.x - u.x, from.z - u.z) > 5 || Math.abs(from.y - u.y - 1.3) > 4) return;
      u.throwReady = now + 800;
      const k = Math.min(1, 19 / (speed || 1));
      m.throwItem(u, msg.kind, from, { x: v.x * k, y: v.y * k, z: v.z * k });
      return;
    }
    if (msg.t === 'enter') {
      const v = m.vehicles[msg.v];
      if (v && !u.vehicle && Math.hypot(v.x - u.x, v.z - u.z) < 8 && Math.abs(v.y - u.y) < 4) m.enter(u, v);
      return;
    }
    const v = u.vehicle;
    if (!v) return;
    if (msg.t === 'exit') { if (v.type === 'tank' || (v.speed < 4 && v.y < 3)) m.leave(u); }
    else if (msg.t === 'drive' && [msg.throttle, msg.yaw, msg.pitch].every(Number.isFinite)) v.input = { throttle: clamp(msg.throttle, -1, 1), yaw: msg.yaw, pitch: clamp(msg.pitch, -1.5, 1.5) };
    else if (msg.t === 'fire') m.fireVehicle(v, clamp(Number(msg.pitch) || 0, -1.5, 1.5));
  }
  restock(c, type) { // can be used from the shop, dead or alive
    if (!c.unit || !['tank', 'plane'].includes(type)) return;
    const price = type === 'tank' ? 150 : 200, purse = { coins: price };
    const message = this.match.restock(purse, type, c.team, price);
    c.send({ t: 'restocked', message, paid: price - purse.coins });
  }

  tick(dt) {
    if (!this.clients.size) { this.emptyFor += dt; return; }
    const m = this.match;
    m.update(dt);
    // tell people when the server moved them: out of a vehicle
    for (const c of this.clients) {
      if (!c.unit) continue;
      if (c.inVehicle && !c.unit.vehicle && !c.unit.dead) this.teleport(c);
      c.inVehicle = c.unit.vehicle;
      if (c.unit.vehicle) c.unit.seen = Date.now();
    }
    // a new D-Day round is the moment to even the teams up again
    const newRound = m.events.some((e) => e.type === 'dday' && e.at === 'round');
    if (m.events.length) {
      // Camo Coins: only the server counts them. One confirmed death, one reward; none in Zombie Apocalypse
      if (this.mode !== 'ZOMBIE') for (const e of m.events) {
        if (e.type !== 'kill' || !e.by?.human) continue;
        const c = [...this.clients].find((o) => o.unit === e.by);
        if (!c?.wallet) continue;
        c.wallet.coins += PER_KILL;
        c.send(walletMessage(c.wallet));
      }
      const shared = [], mine = new Map();
      for (const e of m.events.splice(0)) {
        const personal = ['hurt', 'respawn', 'capture', 'statueHit', 'supply', 'zkill'].includes(e.type) || (e.type === 'dday' && !!e.unit);
        const who = e.unit || e.by;
        if (e.type === 'respawn') { who.seq++; who.seen = Date.now(); }
        if (personal) { if (!mine.has(who)) mine.set(who, []); mine.get(who).push(packEvent(e)); }
        else shared.push(packEvent(e));
      }
      for (const c of this.clients) {
        const list = [...shared, ...(mine.get(c.unit) || [])];
        if (list.length) c.send({ t: 'events', list });
      }
    }
    if (newRound) { this.balance(); this.lobby(); }
    if (m.winner && m.mode === 'TOWER' && (this.ended += dt) > 25) { this.ended = 0; m.reset(); this.lobby(); }
    else if (!m.winner) this.ended = 0;
    if ((this.sinceSnap += dt) >= 0.083) { // about 10 updates a second
      this.sinceSnap = 0;
      const shared = prepare(JSON.stringify(packSnapshot(m))); // compressed once for the whole room
      for (const c of this.clients) {
        c.sendPrepared(shared);
        if (c.unit) c.send({ t: 'me', hp: Math.ceil(c.unit.hp), shield: Math.ceil(c.unit.shield) });
      }
    }
  }
}
