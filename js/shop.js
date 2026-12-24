// Prices and purchases. Both teams use this one list.
export const ITEMS = [
  { id: 'rifle', name: 'RAPID RIFLE', price: 400, max: 1 },
  { id: 'pistol', name: 'PISTOL', price: 150, max: 1 },
  { id: 'grenade', name: 'GRENADE', price: 100, max: 4 },
  { id: 'helmet', name: 'HELMET', price: 200, max: 1 },
  { id: 'armour', name: 'BODY ARMOUR', price: 250, max: 1 },
  { id: 'ammo', name: 'SPARE AMMO', price: 50, max: 6 }];
export const newInventory = () => ({ coins: 1000, owned: {} });
export function buy(inv, id) {
  const item = ITEMS.find((i) => i.id === id), have = inv.owned[id] || 0;
  if (have >= item.max) return 'You already have the most allowed.';
  if (inv.coins < item.price) return 'Not enough coins.';
  inv.coins -= item.price;
  inv.owned[id] = have + 1;
  return 'Bought ' + item.name + '.';
}
export const shield = (inv) => 25 * ((inv.owned.helmet || 0) + (inv.owned.armour || 0));
export const summary = (inv) => ITEMS.filter((i) => inv.owned[i.id]).map((i) => `${i.name} x${inv.owned[i.id]}`).join(', ') || 'empty';
