// The abandoned city for the zombie mode. No graphics (the server uses it too).
// Numbers are measured from CX. A 5 x 5 grid of blocks, 30 m each, with 10 m streets between them.
import { addZone, seeded } from './world.js';

export const CX = 4000;
export const HALF = 100;
export const DEEP = -3.2;
// holes in the ground: the car park and two tunnels. ramp = which way it climbs back to the street
const CARPARK = { x0: 26, x1: 54, z0: 26, z1: 54 };
export const pits = [
  { x0: 26, x1: 37, z0: 26, z1: 32, ramp: '-x' }, { ...CARPARK, z0: 32 }, { x0: 37, x1: 54, z0: 26, z1: 32 },
  ...[[-40, -40], [40, -2]].flatMap(([x, z]) => [
    { x0: x - 22, x1: x - 14, z0: z - 3, z1: z + 3, ramp: '-x' }, { x0: x - 14, x1: x + 14, z0: z - 3, z1: z + 3 },
    { x0: x + 14, x1: x + 22, z0: z - 3, z1: z + 3, ramp: '+x' }])
];
export function groundAt(x, z) {
  const d = x - CX;
  for (const p of pits) if (d >= p.x0 && d < p.x1 && z >= p.z0 && z < p.z1) {
    if (!p.ramp) return DEEP;
    const k = (d - p.x0) / (p.x1 - p.x0);
    return DEEP * (p.ramp === '-x' ? k : 1 - k);
  }
  return 0;
}
export const zone = addZone({ bounds: { x0: CX - HALF + 1, x1: CX + HALF - 1, z0: -HALF + 1, z1: HALF - 1 }, ground: groundAt });
export const windows = []; // [x, y, z, facing along x?, lit]
export const signs = [];   // {x, y, z, turn, text}
export const lamps = [];   // {x, z, works}
export const plants = [];  // [x, z, size]
export const cars = [];    // {x, y, z, turn, color}
const box = (x, z, w, h, d, color, solid = true, y = 0, kind) => zone.add(CX + x, z, w, h, d, color, solid, y, kind ? { kind } : undefined);
const r = seeded(20268);
const pick = (list) => list[Math.floor(r() * list.length)];
const CONCRETE = 0x6f6e69, BRICK = 0x6d4033, PLASTER = 0x86806f, GREY = 0x555a60, BLUEGREY = 0x46525e, TAN = 0x7d6a4e, WHITE = 0xb9bcb6, POLICE = 0x3a4a66, ASPHALT = 0x2b2d30;

// ceilings over the underground places: you can walk on top of them and under them
for (const [x0, x1, z0, z1] of [[26, 54, 32, 54], [37, 54, 26, 32], [-54, -26, -43, -37], [26, 54, -5, 1]])
  box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0, ASPHALT, true, -0.2, 'slab');
for (const x of [32, 40, 48]) for (const z of [38, 46]) box(x, z, 0.7, 3, 0.7, CONCRETE, true, DEEP);

// one wall with an optional doorway, windows above
function wall(x, z, len, alongX, h, color, door) {
  const piece = (from, to, y0, y1) => {
    if (to - from < 0.2) return;
    const m = (from + to) / 2;
    box(alongX ? x + m : x, alongX ? z : z + m, alongX ? to - from : 0.5, y1 - y0, alongX ? 0.5 : to - from, color, true, y0);
  };
  if (door) { piece(-len / 2, -1.5, 0, h); piece(1.5, len / 2, 0, h); piece(-1.5, 1.5, 2.6, h); }
  else piece(-len / 2, len / 2, 0, h);
}
function glaze(x, z, w, d, from, to) { // rows of windows on all four sides
  for (let y = from; y < to; y += 3.2) for (const side of [-1, 1]) {
    for (let a = -w / 2 + 2; a <= w / 2 - 2; a += 3) windows.push([CX + x + a, y, z + side * (d / 2 + 0.27), 1, r() < 0.05 ? 1 : 0]);
    for (let a = -d / 2 + 2; a <= d / 2 - 2; a += 3) windows.push([CX + x + side * (w / 2 + 0.27), y, z + a, 0, r() < 0.05 ? 1 : 0]);
  }
}
// a building you can walk into. doors: which sides (n s e w). up: floors above that you only see
function building(x, z, w, d, color, { h = 3.6, doors = 'ns', up = 0, roof = true, furnish = true } = {}) {
  wall(x, z - d / 2, w, true, h, color, doors.includes('n'));
  wall(x, z + d / 2, w, true, h, color, doors.includes('s'));
  wall(x - w / 2, z, d, false, h, color, doors.includes('w'));
  wall(x + w / 2, z, d, false, h, color, doors.includes('e'));
  if (roof) box(x, z, w + 0.5, 0.4, d + 0.5, 0x3c3d40, true, h);
  if (up) { box(x, z, w, up, d, color, false, h + 0.4, 'tower'); glaze(x, z, w, d, h + 1.8, h + up - 0.5); }
  if (furnish) for (let i = 0; i < 4; i++) { // counters and shelves along the walls, away from the doors
    const sx = i % 2 ? 1 : -1, sz = i < 2 ? 1 : -1;
    box(x + sx * (w / 2 - 1.4), z + sz * (d / 2 - 1.1), 2, 0.9 + r(), 0.7, pick([0x5a4630, 0x44484c, 0x6a4a3a]), true, 0);
  }
}
function sign(x, y, z, turn, text, tint = '#c9b27a') { signs.push({ x: CX + x, y, z, turn, text, tint }); }
function rubble(x, z, n, spread) { for (let i = 0; i < n; i++) box(x + (r() - 0.5) * spread, z + (r() - 0.5) * spread, 0.4 + r(), 0.2 + r() * 0.4, 0.4 + r(), pick([CONCRETE, BRICK, GREY])); }
function car(x, z, turn, y = 0) {
  const alongX = Math.abs(Math.cos(turn)) < 0.5;
  cars.push({ x: CX + x, y, z, turn, color: pick([0x6a2b26, 0x2d4a63, 0x77705f, 0x3f5a3a, 0x8a8a88, 0x22242a]) });
  box(x, z, alongX ? 4.2 : 2, 1.5, alongX ? 2 : 4.2, null, true, y);
}

const SHOPS = ['CORNER MART', 'NOODLE HOUSE', 'PHONE FIX', 'BAKERY', 'TOY BARN', 'LAUNDRY', 'BOOK NOOK', 'PAWN & GOLD'];
let shop = 0;
const PLAN = [ // north row first
  'sky  home shop roof sky ',
  'roof hosp shop park home',
  'shop home safe sky  shop',
  'home tube poli roof park',
  'sky  shop home park sky '
].map((row) => row.match(/.{1,5}/g).map((s) => s.trim()));
// rows run from +z to -z, so the south-east car park sits at (40, 40)
PLAN.forEach((row, j) => row.forEach((kind, i) => {
  const x = (i - 2) * 40, z = (2 - j) * 40;
  if (x === 40 && z === 40) { // the car park, with a pay office on top
    building(x + 4, z + 4, 14, 12, CONCRETE, { doors: 'nsw', furnish: false });
    sign(26.5, 2.6, 25.5, Math.PI, 'PARKING  P', '#8fc3ff');
    for (const [dx, dz] of [[-6, 0], [-1, 6], [7, -2], [8, 8]]) car(x + dx, z + dz, 0, DEEP);
    for (const [a, b] of [[25.6, 40], [54.4, 40]]) box(a, b, 0.5, 1, 28, CONCRETE);
    box(40, 54.4, 28, 1, 0.5, CONCRETE); box(45, 25.6, 18, 1, 0.5, CONCRETE);
    return;
  }
  if (kind === 'sky') {
    building(x, z, 24, 24, pick([BLUEGREY, GREY, 0x3d4650]), { h: 4, doors: pick(['ns', 'ew', 'nsew']), up: 34 + Math.floor(r() * 5) * 8 });
    for (const a of [-6, 6]) for (const b of [-6, 6]) box(x + a, z + b, 0.8, 4, 0.8, CONCRETE);
    rubble(x + 13.5, z, 5, 3);
  } else if (kind === 'shop') { // two shops back to back with a gap between: an alleyway
    for (const s of [-1, 1]) {
      building(x + s * 8.2, z, 11, 22, pick([PLASTER, TAN, BRICK]), { doors: s < 0 ? 'wns' : 'ens', up: 3 + Math.floor(r() * 3) * 2 });
      sign(x + s * 14.1, 3, z + 5, s < 0 ? -Math.PI / 2 : Math.PI / 2, SHOPS[shop++ % SHOPS.length], pick(['#c9b27a', '#d88a7a', '#9ac9a0']));
    }
    rubble(x, z + r() * 10 - 5, 3, 2); box(x - 1.6, z - 6, 1.2, 1.3, 2, 0x2f4a38); box(x + 1.6, z + 7, 1.2, 1.3, 2, 0x2f4a38);
  } else if (kind === 'home') { // homes round a courtyard
    for (const [dx, dz, doors] of [[-8, -8, 'se'], [8, -8, 'sw'], [-8, 8, 'ne'], [8, 8, 'nw']]) building(x + dx, z + dz, 10, 10, pick([BRICK, PLASTER, TAN]), { doors, up: 6 + Math.floor(r() * 4) * 3 });
    for (let k = 0; k < 5; k++) plants.push([CX + x + (r() - 0.5) * 5, z + (r() - 0.5) * 5, 0.6 + r()]);
  } else if (kind === 'roof') { // low flat roofs you can climb to, by the stairs on the west side
    building(x + 2, z, 18, 16, pick([GREY, BRICK, PLASTER]), { h: 3.6, doors: 'ns' });
    for (let k = 0; k < 13; k++) box(x - 8.5, z + 9.6 - k * 0.7, 3, (k + 1) * 4 / 13, 0.7, CONCRETE, true, 0, 'stair');
    for (const [a, b, w, d] of [[2, 8, 18, 0.3], [2, -8, 18, 0.3], [11, 0, 0.3, 16]]) box(x + a, z + b, w, 0.7, d, CONCRETE, true, 4);
    box(x + 4, z + 3, 2.4, 1.2, 2, 0x4b5258, true, 4); box(x - 1, z - 4, 1.4, 0.9, 1.4, 0x5a4630, true, 4);
  } else if (kind === 'hosp') {
    building(x, z, 26, 22, WHITE, { h: 4, doors: 'nsew', up: 12 });
    wall(x, z, 14, true, 2.8, WHITE, true);
    for (const a of [-9, -5, 5, 9]) for (const b of [-6, 6]) box(x + a, z + b, 1.1, 0.7, 2.2, 0x9fb4b8);
    sign(x, 5.4, z - 11.6, Math.PI, 'CITY HOSPITAL  +', '#ff8a80'); sign(x, 5.4, z + 11.6, 0, 'EMERGENCY  +', '#ff8a80');
  } else if (kind === 'poli') {
    building(x, z, 22, 20, POLICE, { h: 4, doors: 'nsw', up: 5 });
    wall(x + 3, z, 20, false, 3, POLICE, true);
    for (const b of [-5, -1, 3, 7]) box(x + 8.5, z + b, 4, 2.6, 0.25, 0x2a2c30);
    sign(x, 5.4, z - 10.6, Math.PI, 'POLICE STATION', '#8fb8ff'); sign(x - 11.6, 5.4, z, -Math.PI / 2, 'POLICE', '#8fb8ff');
    car(x - 12.5, z + 7, 0.1); car(x - 12.5, z - 7, -0.1);
  } else if (kind === 'tube') { // a block of sheds above the tunnel
    building(x, z + 9, 20, 9, TAN, { doors: 'ns', up: 3 });
    building(x, z - 9, 20, 9, BRICK, { doors: 'ns', up: 3 });
    sign(x - 23, 2.4, z - 3.6, -Math.PI / 2, 'UNDERPASS', '#c9b27a');
  } else if (kind === 'park') {
    for (let k = 0; k < 34; k++) {
      const px = x + (r() - 0.5) * 27, pz = z + (r() - 0.5) * 27;
      plants.push([CX + px, pz, 0.8 + r() * 1.8]);
      if (k < 7) box(px, pz, 0.6, 3.5, 0.6, 0x2f241a);
    }
    for (const s of [-1, 1]) { box(x + s * 14, z - 8, 0.4, 1.4, 9, BRICK); box(x + s * 14, z + 8, 0.4, 1.4, 9, BRICK); }
    rubble(x, z, 8, 22);
  }
}));
// ---- the safe zone in the middle: barricades with four ways in, a supply counter and a fire ----
for (const s of [-1, 1]) {
  for (const a of [-10, 10]) { box(a, s * 13.5, 8, 1.15, 0.8, 0x7a6a48, true, 0, 'barricade'); box(s * 13.5, a, 0.8, 1.15, 8, 0x7a6a48, true, 0, 'barricade'); }
  for (const t of [-1, 1]) { box(s * 14, t * 14, 1, 3.4, 1, 0x4a4036); lamps.push({ x: CX + s * 12.8, z: t * 12.8, works: true }); }
}
export const SAFE = { x: CX, z: 0, y: 0 };
export const CITY_SHOP = { x: CX - 7, z: 7, y: 0 };
box(-8.2, 7, 1, 1.05, 4, 0x6e4a2a, true, 0, 'counter');
box(7, -7, 2.4, 1, 1.4, 0x3f5a3a); box(8.4, -5, 1.4, 1.6, 1.4, 0x5a4630); box(6, 9, 2.2, 1.6, 2.2, 0x4c4a38);
sign(0, 4.4, -14.2, Math.PI, 'SAFE ZONE', '#9fe0a0'); sign(0, 4.4, 14.2, 0, 'SAFE ZONE', '#9fe0a0');
for (const s of [-1, 1]) { box(0, s * 14.2, 0.25, 5, 0.25, 0x3a3a3c, false, 0); }

// ---- streets: lamps, abandoned vehicles, rubble and weeds ----
for (const a of [-60, -20, 20, 60]) for (let b = -90; b <= 90; b += 30) { lamps.push({ x: CX + a + 4.4, z: b, works: r() < 0.22 }); box(a + 4.4, b, 0.25, 4.6, 0.25, 0x3a3d42); }
for (let i = 0; i < 46; i++) {
  const street = pick([-60, -20, 20, 60]), along = (r() - 0.5) * 180, side = r() < 0.5 ? -2.6 : 2.6, ew = r() < 0.5;
  const x = ew ? along : street + side, z = ew ? street + side : along;
  if (pits.some((p) => x > p.x0 - 4 && x < p.x1 + 4 && z > p.z0 - 4 && z < p.z1 + 4) || (Math.abs(x) < 17 && Math.abs(z) < 17)) continue;
  car(x, z, (ew ? Math.PI / 2 : 0) + (r() - 0.5) * 0.25);
}
for (let i = 0; i < 260; i++) {
  const x = (r() - 0.5) * 190, z = (r() - 0.5) * 190;
  if (groundAt(CX + x, z) === 0 && Math.abs(Math.abs(x % 40) - 20) < 6) plants.push([CX + x, z, 0.3 + r() * 0.6]);
}
// the edge of the city: collapsed towers
for (const s of [-1, 1]) for (let a = -95; a <= 95; a += 10) {
  const h = 10 + r() * 22;
  box(a, s * 101, 10, h, 4, pick([GREY, BLUEGREY, BRICK, CONCRETE]), true, 0, 'tower');
  box(s * 101, a, 4, 10 + r() * 22, 10, pick([GREY, BLUEGREY, BRICK, CONCRETE]), true, 0, 'tower');
}
// where the dead climb out: ends of streets, alleys, building backs and underground
export const SPAWNS = [];
for (const a of [-60, -20, 20, 60]) for (const b of [-92, 92]) SPAWNS.push({ x: CX + a, y: 0, z: b }, { x: CX + b, y: 0, z: a });
for (const [x, y, z] of [[-80, 0, 40], [40, 0, -80], [80, 0, 0], [-80, 0, -40], [0, 0, 80], [0, 0, -40], [80, 0, -40], [-40, 0, 80], [46, DEEP, 46], [50, DEEP, 34], [-40, DEEP, -40], [40, DEEP, -2]]) SPAWNS.push({ x: CX + x, y, z });
