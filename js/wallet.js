// Your Camo Coins and camos on this device. There are two wallets:
//   OFFLINE (against bots) is kept here on the device.
//   ONLINE is decided by the multiplayer server. This device only keeps the server's signed copy of it,
//   which the server checks, so changing it here does nothing.
import { CAMOS, PER_KILL, newWallet, buyCamo, equipCamo } from './camos.js';

const known = (list) => [...new Set(Array.isArray(list) ? list : [])].filter((id) => CAMOS.some((c) => c.id === id));
export function createWallets(storage) {
  const read = (key, fallback) => { try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const write = (key, value) => { try { storage.setItem(key, JSON.stringify(value)); } catch {} };
  const saved = read('tdtc-camo', newWallet());
  const offline = { coins: Math.max(0, Math.floor(saved.coins) || 0), owned: known(saved.owned), equipped: saved.equipped ?? null };
  let online = null; // what the server last said
  const mirror = () => known(read('tdtc-camo-online', [])); // camos bought online are yours offline too
  const save = () => write('tdtc-camo', offline);
  const all = () => known([...offline.owned, ...mirror()]);
  if (!all().includes(offline.equipped)) offline.equipped = null;
  return {
    view(isOnline) {
      if (isOnline) return online ? { ...online, online: true } : { ...newWallet(), online: true, waiting: true };
      return { coins: offline.coins, owned: all(), equipped: offline.equipped, online: false, saved: true };
    },
    kill() { offline.coins += PER_KILL; save(); },
    buy(id) { const w = { coins: offline.coins, owned: all() }, r = buyCamo(w, id); if (r.ok) { offline.coins = w.coins; offline.owned.push(id); save(); } return r; },
    equip(id) { const r = equipCamo({ owned: all() }, id); if (r.ok) { offline.equipped = id; save(); } return r; },
    token: () => read('tdtc-camo-token', null),
    // the server's answer
    server(msg) {
      online = { coins: msg.coins, owned: known(msg.owned), equipped: msg.equipped, saved: !!msg.saved };
      if (msg.rejected && read('tdtc-camo-token', null)) write('tdtc-camo-token-old', read('tdtc-camo-token', null)); // never throw a save away
      if (msg.token) { write('tdtc-camo-token', msg.token); write('tdtc-camo-online', online.owned); }
    },
    forget() { online = null; }
  };
}
