// The D-Day map: transport ship, sea, beach, bluff and bunkers. No graphics (the server uses it too).
// Every number in this file is measured from OX, which places the map well away from the war zone.
import { addZone, seeded } from './world.js';

export const OX = 2000;
export const DECK = 6, SEA = -0.35;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const craters = [];
{
  const r = seeded(1944);
  while (craters.length < 38) {
    const x = 4 + r() * 58, z = (r() - 0.5) * 150, size = 1.8 + r() * 3.2;
    craters.push([x, z, size, Math.min(0.75, size * 0.18)]);
  }
}
function ground(x, z) {
  const d = x - OX;
  if (d < -22) return -4;
  let h = d < 0 ? -4 + 4 * smooth(-22, 0, d) : 0.9 * smooth(0, 55, d) + 2.6 * smooth(52, 72, d);
  if (d > 2 && d < 66) for (const [cx, cz, r, deep] of craters) {
    const q = Math.hypot(d - cx, z - cz) / r;
    if (q < 1) h -= deep * (1 - q * q);
  }
  return h;
}
export const zone = addZone({ bounds: { x0: OX - 198, x1: OX + 140, z0: -82, z1: 82 }, ground });

// kind tells the drawing code what a box is; boxes with no colour are only there to be bumped into
const box = (x, z, w, h, d, color, solid = true, y = null, kind) => zone.add(OX + x, z, w, h, d, color, solid, y ?? ground(OX + x, z), kind ? { kind } : undefined);
const STEEL = 0x5b666f, DARK = 0x343b42, PLANK = 0x7a6244, CONCRETE = 0x8d8c84, SAND = 0xa8946a, TIMBER = 0x4a3826, RUST = 0x5e4334;

// ---- the transport ship ----
export const SHIP = { x0: -196, x1: -166, z0: -26, z1: 26 };
export const BOARDING = { x: -171 }; // walk east of this line to get into a boat
box(-181, 0, 30, 0.6, 52, PLANK, true, DECK - 0.6, 'deck');
box(-181, 0, 30, 6.2, 52, DARK, false, -0.8, 'hull');
box(-181, 0, 30.4, 0.5, 52.4, 0x7a2f28, false, -0.2, 'hull');
for (const z of [-26, 26]) box(-181, z, 30, 1.25, 0.4, STEEL, true, DECK);
box(-196, 0, 0.4, 1.25, 52, STEEL, true, DECK);
for (const z of [-24, -8, 8, 24]) box(-166, z, 0.4, 1.25, z === -24 || z === 24 ? 4 : 2, STEEL, true, DECK); // open boarding side
for (const z of [-24, -15, -6, 6, 15, 24]) { box(-166, z, 0.5, 4, 0.5, TIMBER, true, DECK); box(-166, z, 3, 0.25, 0.25, TIMBER, false, DECK + 3.8); }
// superstructure with windows at the back
for (let z = -18; z <= 18; z += 4) box(-190, z, 0.5, 3.6, 1.6, STEEL, true, DECK); // posts between the windows
box(-190, 0, 0.5, 1, 38, STEEL, false, DECK); box(-190, 0, 0.5, 1.2, 38, STEEL, false, DECK + 2.4);
box(-193, 0, 6.4, 0.35, 38, DARK, true, DECK + 3.6, 'roof');
box(-193.5, 0, 4, 3, 14, STEEL, false, DECK + 3.95); box(-193.5, 0, 4.2, 0.9, 12, 0x2c4f60, false, DECK + 4.9);
box(-193.5, -8, 2, 6, 2, 0x8a3a2e, false, DECK + 3.9); box(-193.5, 8, 2, 6, 2, 0x8a3a2e, false, DECK + 3.9);
box(-184, 0, 0.5, 14, 0.5, DARK, true, DECK); box(-184, 0, 0.3, 0.3, 14, DARK, false, DECK + 11);
for (const [x, z] of [[-186, -22], [-186, 22], [-177, -2], [-177, 2]]) box(x, z, 1.4, 1, 1.4, PLANK, true, DECK); // crates
export const SHIP_SHOP = { x: OX - 187, z: 0, y: DECK };
box(-188.2, 0, 1, 1.05, 4, PLANK, true, DECK, 'counter');

// ---- landing boats: four, two for each attacking team. They only ever run from the ship to the sand ----
export const BOATS = [-20, -7, 7, 20].map((z, i) => ({ from: { x: OX - 158, z }, to: { x: OX - 7, z: [-42, -15, 15, 42][i] } }));
export function boatAt(i, k) { // k: 0 alongside the ship, 1 on the beach
  const b = BOATS[i], e = k * k * (3 - 2 * k), side = Math.sin(e * Math.PI) * 0.5;
  return { x: b.from.x + (b.to.x - b.from.x) * e, y: SEA + 0.15 + Math.sin(k * 55 + i) * 0.1 * (1 - k), z: b.from.z + (b.to.z - b.from.z) * Math.min(1, e * 1.25) + side * (i - 1.5), yaw: Math.PI / 2 };
}
export function seatAt(i, seat, k) {
  const b = boatAt(i, k);
  return { x: b.x + 2.2 - Math.floor(seat / 3) * 1.15, y: b.y + 0.35, z: b.z + (seat % 3 - 1) * 1.05 };
}

// ---- the beach ----
export const hedgehogs = [];
{
  const r = seeded(6606);
  for (let row = 0; row < 3; row++) for (let z = -72; z <= 72; z += 9) {
    const x = 7 + row * 9 + r() * 5, at = z + r() * 5 - 2 + row * 3;
    if (row === 1 && r() < 0.35) { box(x, at, 1.1, 1.5, 1.1, CONCRETE); continue; } // concrete teeth
    hedgehogs.push([OX + x, at, r() * 3]);
    box(x, at, 1.3, 1.2, 1.3, null);
  }
  for (let z = -75; z <= 75; z += 6) { // broken posts in the shallows
    const x = -3 + r() * 4; box(x, z + r() * 3, 0.35, 1.4 + r(), 0.35, TIMBER);
  }
  // sandbag walls and wrecks to move between
  for (const [x, z] of [[33, -60], [36, -34], [31, -8], [38, 8], [33, 34], [36, 60], [50, -46], [48, -20], [52, 0], [49, 24], [51, 48]]) box(x + r() * 2, z + r() * 4 - 2, 1, 1.05, 4.2, SAND);
  for (const [x, z] of [[20, -52], [24, 4], [18, 46], [44, -68], [45, 66]]) {
    box(x, z, 4.4, 1.3, 2.4, RUST); box(x - 0.6, z, 2, 0.8, 2, DARK, true, ground(OX + x, z) + 1.3);
  }
  for (const z of [-78, -40, -2, 2, 40, 78]) for (let x = 58; x < 64; x += 2.4) box(x, z, 1.6, 1.6 + r(), 1.6, CONCRETE); // anti-landing walls
}

// ---- four bunkers on the bluff, doors at the back ----
export const bunkers = [-48, -17, 17, 48];
export const STATIONS = []; // mounted guns the defenders can use
export const POSTS = [];    // places defending bots stand
const TOP = 3.5;
for (const z of bunkers) {
  const wall = (x, dz, w, h, d, lift = 0, color = CONCRETE) => box(x, z + dz, w, h, d, color, true, TOP + lift, 'bunker');
  // front wall with a firing slit
  wall(74, 0, 0.7, 1.05, 11); wall(74, 0, 0.7, 1.15, 11, 1.75);
  for (const s of [-5.2, -1.8, 1.8, 5.2]) wall(74, s, 0.7, 0.7, 0.6, 1.05);
  wall(78.5, -5.7, 9.4, 2.9, 0.6); wall(78.5, 5.7, 9.4, 2.9, 0.6);
  wall(83, -3.4, 0.6, 2.9, 4); wall(83, 3.4, 0.6, 2.9, 4);
  box(78.5, z, 10.4, 0.5, 12.4, 0x77766e, true, TOP + 2.9, 'bunker');
  box(76, z - 4.4, 1.2, 0.8, 1.2, TIMBER, true, TOP); box(81, z + 4.4, 1.2, 0.8, 1.2, TIMBER, true, TOP);
  for (const s of [-3.5, 0, 3.5]) { STATIONS.push({ x: OX + 75.4, z: z + s, y: TOP }); }
  for (const [x, s] of [[77, -2], [77, 2], [81, 0]]) POSTS.push({ x: OX + x, z: z + s, y: TOP });
}
// open gun pits between the bunkers
for (const z of [-68, -32.5, 0, 32.5, 68]) {
  box(72.5, z, 0.8, 1.05, 5, SAND);
  for (const s of [-2.8, 2.8]) box(74, z + s, 3, 1.05, 0.7, SAND);
  STATIONS.push({ x: OX + 73.6, z, y: TOP });
  POSTS.push({ x: OX + 74.5, z: z - 1.4, y: TOP }, { x: OX + 74.5, z: z + 1.4, y: TOP });
}
export const BUNKER_SHOP = { x: OX + 95, z: 0, y: TOP };
box(96.2, 0, 1, 1.05, 4, PLANK, true, TOP, 'counter');
// abandoned houses behind the line
export const ruins = [];
{
  const r = seeded(812);
  for (const [x, z] of [[104, -56], [112, -26], [106, 22], [114, 52], [128, -8], [124, -64], [130, 34]]) {
    const w = 8 + Math.floor(r() * 3) * 2, d = 8, color = r() < 0.5 ? 0x8a8172 : 0x7a5a4a;
    for (const s of [-1, 1]) {
      for (let a = -w / 2 + 1; a < w / 2; a += 2) if (Math.abs(a) > 1.5) box(x + a, z + s * d / 2, 2, 1 + r() * 3, 0.5, color);
      for (let a = -d / 2 + 1; a < d / 2; a += 2) if (r() > 0.25) box(x + s * w / 2, z + a, 0.5, 1 + r() * 3, 2, color);
    }
  }
}
