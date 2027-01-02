// Weapons the player owns. The shop inventory is the single record of what you have.
import { buy, shield } from './shop.js';
export const GUNS = { pistol: { mag: 20, damage: 20, gap: 0.35, range: 60 }, rifle: { mag: 60, damage: 12, gap: 0.1, range: 60 },
  sniper: { mag: 5, damage: 999, gap: 6, range: 150 } };

export function createArms(inv, player) {
  const a = { weapon: 'knife', // the knife is always yours: free, and it never runs out
    rounds: {}, wait: 0, cool: {}, last: {} };
  const spare = (id) => inv.owned[id + 'Ammo'] || 0;
  a.tick = (dt) => { a.wait -= dt; for (const id in a.cool) a.cool[id] -= dt; };
  a.list = () => ['knife', ...['rifle', 'pistol', 'sniper', 'grenade', 'molotov'].filter((id) => inv.owned[id] > 0)];
  a.purchase = (id, now) => {
    if (now - (a.last[id] ?? -9) < 0.5) return { ok: false, message: 'Already processing.' };
    a.last[id] = now;
    const coins = inv.coins, message = buy(inv, id);
    const ok = inv.coins < coins;
    if (ok) {
      if (id === 'sniper') { inv.owned.scope = 1; inv.off.scope = false; }
      if (GUNS[id]) { a.rounds[id] = GUNS[id].mag; a.weapon = id; }
      else if (id === 'grenade' || id === 'molotov') a.weapon = id;
      else if (id === 'helmet' || id === 'armour') player.shield = Math.min(50, player.shield + 25);
    }
    return { ok, message };
  };
  const stored = {};
  a.worn = (id) => !!inv.owned[id] && !inv.off[id];
  a.toggle = (id) => { // wear/remove armour and helmet, attach/remove scope
    if (!inv.owned[id]) return false;
    inv.off[id] = !inv.off[id];
    if (id !== 'scope') {
      if (inv.off[id]) { stored[id] = Math.min(25, player.shield); player.shield -= stored[id]; }
      else player.shield = Math.min(50, player.shield + (stored[id] ?? 25));
    }
    return true;
  };
  a.swap = () => { const l = a.list(); a.weapon = l[(l.indexOf(a.weapon) + 1) % l.length]; };
  a.reload = () => {
    const g = GUNS[a.weapon];
    if (!g || !spare(a.weapon) || a.rounds[a.weapon] === g.mag) return false;
    inv.owned[a.weapon + 'Ammo']--; a.rounds[a.weapon] = g.mag; a.wait = 1.2;
    return true;
  };
  // returns 'pistol', 'rifle', 'grenade', 'empty' or null
  a.fire = () => {
    const w = a.weapon;
    if (a.wait > 0 || !w || a.cool[w] > 0) return null;
    if (w === 'knife') { a.cool.knife = 0.6; return 'knife'; }
    if (w === 'grenade' || w === 'molotov') { if (!inv.owned[w]) return null; inv.owned[w]--; a.wait = 1; if (!inv.owned[w]) a.swap(); return w; }
    if (w === 'sniper' && !a.worn('scope')) { a.wait = 0.5; return 'noscope'; }
    if (!a.rounds[a.weapon]) { a.wait = 0.4; return 'empty'; }
    a.rounds[a.weapon]--; a.cool[a.weapon] = GUNS[a.weapon].gap;
    return a.weapon;
  };
  a.ammoText = () => GUNS[a.weapon] ? `${a.rounds[a.weapon]}/${GUNS[a.weapon].mag}  spare ${spare(a.weapon)}${a.weapon === 'sniper' && a.cool.sniper > 0 ? '  wait ' + Math.ceil(a.cool.sniper) + 's' : ''}`
    : a.weapon === 'knife' ? 'no ammo needed' : a.weapon ? `x${inv.owned[a.weapon] || 0}` : '-';
  a.armour = () => shield(inv);
  return a;
}
