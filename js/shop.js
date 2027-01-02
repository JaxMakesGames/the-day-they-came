// Prices and purchases. Both teams use this one list.
export const ITEMS = [
  { id: 'rifle', name: 'RAPID RIFLE', price: 400, max: 1 },
  { id: 'pistol', name: 'PISTOL', price: 150, max: 1 },
  { id: 'sniper', name: 'SNIPER RIFLE', price: 750, max: 1, note: 'scope included' },
  { id: 'molotov', name: 'MOLOTOV', price: 150, max: 3 },
  { id: 'grenade', name: 'GRENADE', price: 100, max: 4 },
  { id: 'helmet', name: 'HELMET', price: 200, max: 1 },
  { id: 'armour', name: 'BODY ARMOUR', price: 250, max: 1 },
  { id: 'scope', name: 'SCOPE', price: 200, max: 1 },
  { id: 'rifleAmmo', name: 'RIFLE AMMO', price: 75, max: 6, note: '60 rounds' },
  { id: 'pistolAmmo', name: 'PISTOL AMMO', price: 40, max: 6, note: '20 rounds' },
  { id: 'sniperAmmo', name: 'SNIPER AMMO', price: 100, max: 6, note: '5 rounds' },
  { id: 'tankAmmo', name: 'TANK MOLOTOVS', price: 150, max: 1, note: 'refill to 5' },
  { id: 'planeBombs', name: 'JET BOMBS', price: 200, max: 1, note: 'refill to 3' }];
// the dead city sells ammunition cheaply, and lets you carry more of it
const CITY = { rifleAmmo: 30, pistolAmmo: 15, sniperAmmo: 40, grenade: 60, molotov: 90 };
export const priceOf = (item, mode) => (mode === 'ZOMBIE' ? CITY[item.id] ?? item.price : item.price);
export const mostOf = (item, mode) => (mode === 'ZOMBIE' && item.id.endsWith('Ammo') ? 10 : item.max);
export const newInventory = () => ({ coins: 1500, owned: {}, off: {} });
export function buy(inv, id) {
  const item = ITEMS.find((i) => i.id === id), have = inv.owned[id] || 0;
  if (have >= mostOf(item, inv.mode)) return 'You already have the most allowed.';
  if (inv.coins < priceOf(item, inv.mode)) return 'Not enough coins.';
  inv.coins -= priceOf(item, inv.mode);
  inv.owned[id] = have + 1;
  return 'Bought ' + item.name + '.';
}
export const shield = (inv) => 25 * ['helmet', 'armour'].filter((id) => inv.owned[id] && !inv.off?.[id]).length;
export const summary = (inv) => ITEMS.filter((i) => inv.owned[i.id]).map((i) => `${i.name} x${inv.owned[i.id]}`).join(', ') || 'empty';
