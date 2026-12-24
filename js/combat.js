// Weapons the player owns. The shop inventory is the single record of what you have.
import { buy, shield } from './shop.js';
export const GUNS = { pistol: { mag: 20, damage: 20, gap: 0.35 }, rifle: { mag: 60, damage: 12, gap: 0.1 } };

export function createArms(inv, player) {
  const a = { weapon: null, rounds: {}, wait: 0, last: {} };
  a.list = () => ['rifle', 'pistol', 'grenade'].filter((id) => inv.owned[id] > 0);
  a.purchase = (id, now) => {
    if (now - (a.last[id] ?? -9) < 0.5) return { ok: false, message: 'Already processing.' };
    a.last[id] = now;
    const coins = inv.coins, message = buy(inv, id);
    const ok = inv.coins < coins;
    if (ok) {
      if (GUNS[id]) { a.rounds[id] = GUNS[id].mag; a.weapon = id; }
      else if (id === 'grenade') a.weapon = id;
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
  a.swap = () => { const l = a.list(); a.weapon = l[(l.indexOf(a.weapon) + 1) % l.length] || null; };
  a.reload = () => {
    const g = GUNS[a.weapon];
    if (!g || !inv.owned.ammo || a.rounds[a.weapon] === g.mag) return false;
    inv.owned.ammo--; a.rounds[a.weapon] = g.mag; a.wait = 1.2;
    return true;
  };
  // returns 'pistol', 'rifle', 'grenade', 'empty' or null
  a.fire = () => {
    if (a.wait > 0 || !a.weapon) return null;
    if (a.weapon === 'grenade') { inv.owned.grenade--; a.wait = 1; if (!inv.owned.grenade) a.swap(); return 'grenade'; }
    if (!a.rounds[a.weapon]) { a.wait = 0.4; return 'empty'; }
    a.rounds[a.weapon]--; a.wait = GUNS[a.weapon].gap;
    return a.weapon;
  };
  a.ammoText = () => GUNS[a.weapon] ? `${a.rounds[a.weapon]}/${GUNS[a.weapon].mag}  spare ${inv.owned.ammo || 0}`
    : a.weapon ? `x${inv.owned.grenade || 0}` : '-';
  a.armour = () => shield(inv);
  return a;
}
