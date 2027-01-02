// THE 15 GUN CAMOS: names, stages, prices and the rules for unlocking them. The game and the server both
// use this one file. Camo Coins buy camos and nothing else.
//
// Your pictures go in  img/camos/  with these names (.png or .jpg):
//   stage1-camo1 … stage1-camo5, stage2-camo1 … stage2-camo4, stage3-camo1 … stage3-camo3,
//   stage4-camo1, stage4-camo2, stage5-camo1
// To give a camo its own name, add it to NAMES below, for example  'stage1-camo1': 'FOREST',
export const NAMES = {
  'stage1-camo1': 'LEOPARD',
  'stage1-camo2': 'ARMY',
  'stage1-camo3': 'SILVER',
  'stage1-camo4': 'ACID GREEN',
  'stage1-camo5': 'BLOOD RED',
  'stage2-camo1': 'STONE',
  'stage2-camo2': 'ORANGE',
  'stage2-camo3': 'LIME',
  'stage2-camo4': 'RAINBOW GLITTER',
  'stage3-camo1': 'GOLD',
  'stage3-camo2': 'DIAMOND',
  'stage3-camo3': 'PLATINUM',
  'stage4-camo1': 'GALAXY',
  'stage4-camo2': 'LAVA',
  'stage5-camo1': 'STARLIGHT',
};
export const STAGES = [{ count: 5, price: 350 }, { count: 4, price: 500 }, { count: 3, price: 700 }, { count: 2, price: 1000 }, { count: 1, price: 2000 }];
export const CAMOS = STAGES.flatMap((s, i) => Array.from({ length: s.count }, (_, k) => {
  const id = `stage${i + 1}-camo${k + 1}`;
  return { id, stage: i + 1, price: s.price, file: id, name: NAMES[id] || `CAMO ${i + 1}-${k + 1}` };
}));
export const PER_KILL = 10;
export const camoById = (id) => CAMOS.find((c) => c.id === id) || null;
export const camoNumber = (id) => CAMOS.findIndex((c) => c.id === id) + 1; // 0 = no camo (sent over the network)
export const camoId = (n) => CAMOS[n - 1]?.id || null;
export const inStage = (stage) => CAMOS.filter((c) => c.stage === stage);
export const remaining = (owned, stage) => inStage(stage).filter((c) => !owned.includes(c.id)).length;
// the highest stage you may buy from: every earlier stage has to be complete
export function openStage(owned) { let s = 1; while (s < STAGES.length && !remaining(owned, s)) s++; return s; }
export const newWallet = () => ({ coins: 0, owned: [], equipped: null });
export function buyCamo(wallet, id) {
  const camo = camoById(id);
  if (!camo) return { ok: false, message: 'There is no such camo.' };
  if (wallet.owned.includes(id)) return { ok: false, message: 'You already own that camo.' };
  if (camo.stage > openStage(wallet.owned)) return { ok: false, message: `Stage ${camo.stage} is locked. Finish stage ${openStage(wallet.owned)} first.` };
  if (wallet.coins < camo.price) return { ok: false, message: 'Not enough Camo Coins.' };
  wallet.coins -= camo.price; wallet.owned.push(id);
  return { ok: true, message: `Bought ${camo.name}.` };
}
export function equipCamo(wallet, id) {
  if (id !== null && !wallet.owned.includes(id)) return { ok: false, message: 'Buy it first.' };
  wallet.equipped = id;
  return { ok: true, message: id ? `${camoById(id).name} equipped.` : 'Camo removed.' };
}
