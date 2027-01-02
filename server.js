// THE DAY THEY CAME multiplayer server.  Start:  node server.js   (PORT sets the port; 8787 by default)
import http from 'node:http';
import crypto from 'node:crypto';
import { accept, prepare } from './websocket.js';
import { open as openWallet, message as walletMessage, SECRET } from './wallet.js';
import { newWallet, buyCamo, equipCamo, camoNumber } from './shared/camos.js';
import { Room, clean } from './room.js';
import { VERSION } from './shared/protocol.js';
import { warmDDay } from './shared/dday.js';
import { warmZombie } from './shared/zombie.js';

const PORT = Number(process.env.PORT) || 8787;
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 14, MAX_CONNECTIONS = Number(process.env.MAX_CONNECTIONS) || 200, PER_ADDRESS = Number(process.env.PER_ADDRESS) || 48;
// set ALLOW_ORIGIN to your site (https://yourname.github.io) to turn away other web pages
const ORIGIN = process.env.ALLOW_ORIGIN || '';
const MODES = ['FLAG', 'KILLS', 'TOWER', 'DDAY', 'ZOMBIE'], MAPS = ['WARZONE']; // D-Day and Zombie bring their own maps
warmDDay(); warmZombie(); // learn the routes round both maps now, not in the middle of someone's game

const rooms = new Map();
const open = (options) => { const room = new Room(options); rooms.set(room.id, room); return room; };
open({ id: 'flags', name: 'PUBLIC - FLAGS', mode: 'FLAG', permanent: true });
open({ id: 'kills', name: 'PUBLIC - KILLS', mode: 'KILLS', permanent: true });
open({ id: 'tower', name: 'PUBLIC - LAST TOWER', mode: 'TOWER', permanent: true });
open({ id: 'dday', name: 'PUBLIC - D-DAY', mode: 'DDAY', permanent: true });
open({ id: 'zombie', name: 'PUBLIC - ZOMBIES', mode: 'ZOMBIE', permanent: true });

function newCode() { // no letters that look like numbers
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do code = Array.from({ length: 5 }, () => letters[crypto.randomInt(letters.length)]).join('');
  while ([...rooms.values()].some((r) => r.code === code));
  return code;
}

let connections = 0;
const addresses = new Map(), clients = new Set();
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
  const players = [...rooms.values()].reduce((n, r) => n + r.clients.size, 0);
  res.end(`THE DAY THEY CAME multiplayer server is running. Rooms: ${rooms.size}. Players: ${players}.\n`);
});

server.on('upgrade', (req, socket) => {
  const address = String(req.headers['x-forwarded-for'] || socket.remoteAddress).split(',')[0];
  if (connections >= MAX_CONNECTIONS || (addresses.get(address) || 0) >= PER_ADDRESS || (ORIGIN && req.headers.origin !== ORIGIN)) return socket.destroy();
  const ws = accept(req, socket);
  if (!ws) return;
  connections++; addresses.set(address, (addresses.get(address) || 0) + 1);
  const c = { room: null, team: null, unit: null, name: 'PLAYER', budget: 120, joins: 5, send: (m) => ws.send(JSON.stringify(m)), sendPrepared: ws.sendPrepared, ws };
  clients.add(c);
  ws.onclose = () => {
    c.room?.leave(c); clients.delete(c); connections--;
    const n = addresses.get(address) - 1; if (n) addresses.set(address, n); else addresses.delete(address);
  };
  ws.onmessage = (text) => {
    if (--c.budget < 0) return ws.close(); // far more messages than the game ever sends
    let msg; try { msg = JSON.parse(text); } catch { return ws.close(); }
    if (!msg || typeof msg.t !== 'string') return;
    try { handle(c, msg); } catch (error) { console.error(error); }
  };
});

// Camo Coins and camos. A player can ask to buy or equip; the balance is never taken from them
function camoRequest(c, msg) {
  if (msg.t === 'wallet') { // once per connection: hand back what this server signed before
    if (c.wallet) return;
    const saved = msg.token ? openWallet(msg.token) : null;
    c.wallet = saved || newWallet();
    return c.send(walletMessage(c.wallet, msg.token && !saved ? { rejected: true } : {}));
  }
  if (!c.wallet) c.wallet = newWallet();
  const result = msg.t === 'camoBuy' ? buyCamo(c.wallet, msg.id) : equipCamo(c.wallet, msg.id ?? null);
  if (c.unit) c.unit.camo = camoNumber(c.wallet.equipped);
  c.send(walletMessage(c.wallet, result));
}

function handle(c, msg) {
  const fail = (message) => c.send({ t: 'error', message });
  if (['wallet', 'camoBuy', 'camoEquip'].includes(msg.t)) return camoRequest(c, msg);
  if (msg.t === 'hello') { if (msg.v !== VERSION) fail('Your game is out of date. Reload the page.'); return; }
  if (msg.t === 'list') return c.send({ t: 'servers', list: [...rooms.values()].filter((r) => !r.code).map((r) => r.summary()) });
  if (msg.t === 'create' || msg.t === 'join' || msg.t === 'joinCode') {
    if (--c.joins < 0) return fail('Too many tries. Wait a moment.');
    c.name = clean(msg.player, 12) || 'PLAYER ' + crypto.randomInt(100, 999);
    c.room?.leave(c);
    let room;
    if (msg.t === 'create') {
      if (rooms.size >= MAX_ROOMS) return fail('The server is full of rooms. Try again later.');
      const o = msg.options || {};
      room = open({ id: crypto.randomUUID(), code: newCode(), name: clean(msg.name, 18) || `${c.name}'S SERVER`,
        mode: MODES.includes(o.mode) ? o.mode : 'FLAG', map: MAPS.includes(o.map) ? o.map : 'WARZONE',
        limit: Math.max(2, Math.min(40, Math.floor(o.limit) || 10)), bots: Math.max(0, Math.min(15, Math.floor(o.bots) || 0)) });
    } else room = msg.t === 'join' ? [...rooms.values()].find((r) => r.id === msg.id && !r.code) : [...rooms.values()].find((r) => r.code && r.code === clean(msg.code, 5));
    if (!room) return fail(msg.t === 'joinCode' ? 'No server has that code.' : 'That server has gone. Refresh the list.');
    if (!room.join(c)) fail('That server is full.');
    return;
  }
  const room = c.room;
  if (!room) return;
  if (msg.t === 'leave') return room.leave(c);
  if (msg.t === 'team') return room.pickTeam(c, msg.team);
  if (msg.t === 'restock') return room.restock(c, msg.type);
  room.action(c, msg);
}

let last = performance.now(), slow = 0, beat = 0;
setInterval(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const room of rooms.values()) {
    try { room.tick(dt); } catch (error) { console.error('room', room.name, error); room.restart(); }
    if (!room.permanent && room.emptyFor > 90) rooms.delete(room.id);
  }
  if ((beat += dt) > 1) { // refill allowances, and drop connections that stopped answering
    beat = 0; slow++;
    for (const c of clients) { c.budget = 120; if (slow % 5 === 0) c.joins = 5; if (slow % 20 === 0) { if (!c.ws.alive) c.ws.close(); else { c.ws.alive = false; c.ws.ping(); } } }
  }
}, 33);

server.listen(PORT, () => console.log(`Multiplayer server listening on port ${PORT}${SECRET ? '' : ' (no WALLET_SECRET set: online Camo Coins are not kept)'}`));
