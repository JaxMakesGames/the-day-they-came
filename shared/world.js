// Map layout and collision. No graphics here, so it can be tested on its own.
import { TEAMS, TEAM, local } from './teams.js';
// one base near each edge of the map; yaw = the way you face when you spawn (towards the middle)
export const BASES = Object.fromEntries(TEAMS.map((t) => [t, { x: TEAM[t].at[0], z: TEAM[t].at[1], yaw: Math.atan2(-TEAM[t].f[0], -TEAM[t].f[1]) }]));
// level ground kept clear: each base, the spot each statue stands on, and the airfield
const rect = (t, a0, a1, b0, b1) => {
  const p = local(t, a0, b0), q = local(t, a1, b1);
  return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) };
};
export const STATUE_AT = 16; // metres in front of each spawn
export const AIRFIELD = { x0: -212, x1: -92, z0: 62, z1: 104 };
const pads = [...TEAMS.map((t) => rect(t, -20, 9, -50, 50)), ...TEAMS.map((t) => rect(t, STATUE_AT - 5, STATUE_AT + 5, -6, 6)), AIRFIELD];
const outside = (pad, x, z) => Math.hypot(Math.max(pad.x0 - x, 0, x - pad.x1), Math.max(pad.z0 - z, 0, z - pad.z1));
export const inBase = (x, z, margin = 0) => pads.some((p) => outside(p, x, z) <= margin);
export const boxes = [];
export const BOUNDS = { x0: -411, x1: 31, z: 230 }; // twice as wide and twice as long as the old -190..31, ±115
// boxes: {x,y,z,w,h,d,color,solid}   y = bottom
export const props = []; // scenery that is not a box: {type,x,y,z,rot,s}
export const campfires = [];

// A grid, so collision and height checks only look at things that are close by
const CELL = 8, COLS = 72, ROWS = 72, X0 = -480, Z0 = -288, NONE = [];
const cellOf = (v, from, n) => Math.max(0, Math.min(n - 1, Math.floor((v - from) / CELL)));
function addToGrid(grid, item, x0, x1, z0, z1) {
  for (let i = cellOf(x0, X0, COLS); i <= cellOf(x1, X0, COLS); i++) for (let j = cellOf(z0, Z0, ROWS); j <= cellOf(z1, Z0, ROWS); j++) (grid[i * ROWS + j] ||= []).push(item);
}
const lookup = (grid, x, z) => grid[cellOf(x, X0, COLS) * ROWS + cellOf(z, Z0, ROWS)] || NONE;
const boxGrid = [], segGrid = [], craterGrid = [];
let indexed = 0;
export function boxesNear(x, z) { // every box within 2 m of this spot (and a few more)
  if (x > FAR) return zoneBoxes(x, z);
  while (indexed < boxes.length) { const b = boxes[indexed++]; addToGrid(boxGrid, b, b.x - b.w / 2 - 2, b.x + b.w / 2 + 2, b.z - b.d / 2 - 2, b.z + b.d / 2 + 2); }
  return lookup(boxGrid, x, z);
}

// ---- separate maps for other game modes ----
// Each lives far to the east of the war zone with its own ground, walls and edges, so nothing has to be swapped:
// one server can run every map at once.
const FAR = 600;
export const zones = [];
const zoneAt = (x) => zones.find((q) => x >= q.bounds.x0 - 200 && x <= q.bounds.x1 + 200);
export function addZone({ bounds, ground }) {
  const zone = { bounds, ground, boxes: [], grid: new Map() };
  zone.add = (x, z, w, h, d, color, solid = true, y = 0, more) => {
    const b = { x, z, w, h, d, color, solid, y, ...more };
    zone.boxes.push(b);
    if (!solid) return b;
    for (let i = Math.floor((x - w / 2 - 2) / CELL); i <= Math.floor((x + w / 2 + 2) / CELL); i++)
      for (let j = Math.floor((z - d / 2 - 2) / CELL); j <= Math.floor((z + d / 2 + 2) / CELL); j++) {
        const key = i * 4096 + j;
        if (!zone.grid.has(key)) zone.grid.set(key, []);
        zone.grid.get(key).push(b);
      }
    return b;
  };
  zones.push(zone);
  return zone;
}
const zoneBoxes = (x, z) => zoneAt(x)?.grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || NONE;
export const boundsAt = (x) => (x > FAR && zoneAt(x)?.bounds) || { x0: BOUNDS.x0, x1: BOUNDS.x1, z0: -BOUNDS.z, z1: BOUNDS.z };

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Trench: 1.6 m deep. Walls are steep except at ramps (every 20 m), which you can walk up.
function cut(dist, along) {
  const ramp = Math.abs(along - 20 * Math.round(along / 20)) < 2.5;
  return 1 - smooth(1.2, ramp ? 5 : 1.8, dist);
}
// ---- the expanded war zone: trench networks, dugouts, covered passages and craters ----
export const segments = [];
function line(points, depth = 1.6, width = 1.2, covered = false) {
  let along = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], len = Math.hypot(bx - ax, bz - az);
    const s = { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, along, depth, width, covered,
      head: i === 1 && !covered, tail: i === points.length - 1 && !covered };
    segments.push(s);
    addToGrid(segGrid, s, Math.min(ax, bx) - 7, Math.max(ax, bx) + 7, Math.min(az, bz) - 7, Math.max(az, bz) + 7);
    along += len;
  }
}
// links out from the old trenches
line([[-22, 30], [-44, 34], [-58, 28], [-70, 30]]);
line([[-22, -30], [-42, -37], [-56, -30], [-70, -30]]);
line([[-70, 91], [-78, 112], [-66, 128], [-84, 146], [-80, 166]]);
line([[-70, -91], [-60, -114], [-76, -130], [-62, -150], [-68, -170]]);
// north network
line([[-14, 166], [-30, 160], [-48, 170], [-66, 160], [-80, 166], [-98, 158], [-116, 170], [-136, 162], [-154, 172], [-176, 166], [-200, 176]]);
line([[-40, 204], [-62, 196], [-78, 210], [-100, 200], [-124, 212], [-150, 202], [-170, 214]]);
for (const pts of [[[-48, 170], [-52, 184], [-62, 196]], [[-98, 158], [-96, 180], [-100, 200]], [[-154, 172], [-146, 188], [-150, 202]]]) line(pts);
// south network
line([[-6, -148], [-26, -156], [-46, -148], [-68, -170], [-90, -160], [-112, -174], [-134, -164], [-160, -178], [-186, -168], [-214, -180]]);
line([[-30, -200], [-54, -208], [-84, -194], [-106, -212], [-140, -200], [-166, -214]]);
for (const pts of [[[-46, -148], [-40, -176], [-54, -208]], [[-112, -174], [-104, -190], [-106, -212]], [[-160, -178], [-150, -190], [-140, -200]]]) line(pts);
// western front: two long lines joined by crawl trenches, linked to the old outer trench
line([[-150, 0], [-172, 4], [-196, -6], [-224, 0]]);
line([[-224, -150], [-232, -112], [-220, -76], [-234, -40], [-224, 0], [-236, 38], [-222, 74], [-232, 112], [-218, 150]]);
line([[-316, -170], [-304, -132], [-318, -94], [-306, -56], [-320, -18], [-308, 22], [-322, 62], [-306, 100], [-318, 140], [-304, 176]]);
for (const [a, m, b] of [[-112, -104, -94], [-40, -48, -56], [38, 30, 22], [112, 106, 100]]) line([[a === 38 ? -236 : a === -40 ? -234 : a === -112 ? -232 : -232, a], [-270, m], [a === -40 ? -313 : a === 38 ? -312 : a === -112 ? -313 : -310, b]]);
line([[-200, 176], [-218, 150]]); line([[-214, -180], [-224, -150]]);
// dugouts (wide pits with a roof) and covered passages: [x, z, along x?]
// the last six of each list are the underground bunkers and the secret tunnels between them
export const bunkers = [[-184, -44, 0], [-184, -100, 0], [-44, -54, 0], [-44, -110, 0], [-244, 10, 1], [-300, 10, 1]];
const tunnels = [[-184, -60, 0], [-184, -84, 0], [-44, -70, 0], [-44, -94, 0], [-260, 10, 1], [-284, 10, 1]];
export const dugouts = [[-132, 188, 1], [-72, -190, 1], [-256, -18, 0], [-270, 66, 1], [-342, -60, 0], [-196, 120, 0], ...bunkers];
export const passages = [[-260, -162, 1], [-262, 158, 1], [-348, 20, 0], [-120, -140, 1], [-122, 140, 1], ...tunnels];
for (const [x, z, ax] of dugouts) line(ax ? [[x - 4, z], [x + 4, z]] : [[x, z - 4], [x, z + 4]], 2, 2.6, true);
for (const [x, z, ax] of passages) line(ax ? [[x - 14, z], [x + 14, z]] : [[x, z - 14], [x, z + 14]], 2, 1.4, true);
// their entrances
for (const pts of [[[-200, -30], [-191, -37], [-184, -43]], [[-184, -101], [-192, -110], [-202, -114]], [[-58, -42], [-49, -48], [-44, -53]],
  [[-44, -111], [-52, -121], [-62, -124]], [[-231, 20], [-237, 14], [-243, 10]], [[-301, 10], [-308, 3], [-313, -4]]]) line(pts);
line([[-136, 162], [-140, 180], [-136, 188]]); line([[-68, -170], [-76, -182], [-76, -190]]);
line([[-234, -40], [-250, -30], [-256, -22]]); line([[-270, 30], [-280, 50], [-274, 66]]);
line([[-320, -18], [-340, -36], [-342, -56]]); line([[-218, 150], [-196, 140], [-196, 124]]);
line([[-232, -112], [-250, -140], [-246, -162]]); line([[-274, -162], [-296, -158], [-304, -132]]);
line([[-232, 112], [-244, 140], [-248, 158]]); line([[-276, 158], [-296, 150], [-306, 100]]);
line([[-320, -18], [-340, 0], [-348, 6]]); line([[-348, 34], [-340, 52], [-322, 62]]);
line([[-112, -174], [-106, -150], [-106, -140]]); line([[-134, -140], [-142, -156], [-134, -164]]);
line([[-116, 170], [-108, 150], [-108, 140]]); line([[-136, 140], [-146, 152], [-136, 162]]);

// flat ground around roofed places so the roofs sit properly
const flats = [...dugouts.map(([x, z]) => [x, z, 12]), ...passages.map(([x, z]) => [x, z, 22])];

// craters: [x, z, radius, depth]. Scattered with a fixed seed so every player sees the same map
export function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
export const craters = [];
{
  const r = seeded(91);
  for (let i = 0; i < 230; i++) {
    const x = -400 + r() * 420, z = (r() - 0.5) * 450, size = 2.5 + r() * r() * 6;
    if (x > -52 && Math.abs(z) < 92) continue; // the original battlefield stays as it was
    const c = [x, z, size, Math.min(1.3, size * 0.22)];
    craters.push(c);
    addToGrid(craterGrid, c, x - size * 1.5, x + size * 1.5, z - size * 1.5, z + size * 1.5);
  }
}
const HILLS = [[-35, -30, 9, 4], [-36, 12, 11, 5], [-33, 48, 8, 3],
  [-178, -92, 26, 6], [-268, 104, 30, 8], [-372, -120, 38, 10], [-368, 96, 34, 9], [-276, -76, 22, 5], [-30, 122, 14, 4],
  [-18, -118, 16, 4.5], [-190, 206, 24, 7], [-40, -224, 20, 5], [-380, 196, 40, 11], [-356, -208, 36, 9], [-150, 92, 16, 4], [-128, -96, 14, 3.5]];
// how far below the ground a trench, dugout or passage is here
function dug(x, z) {
  let deep = 0;
  for (const s of lookup(segGrid, x, z)) {
    const px = x - s.ax, pz = z - s.az, t = Math.max(0, Math.min(s.len, px * s.dx + pz * s.dz));
    const dist = Math.hypot(px - s.dx * t, pz - s.dz * t);
    if (dist > s.width + 4) continue;
    const a = s.along + t, ramp = !s.covered && (Math.abs(a - 18 * Math.round(a / 18)) < 2.5 || (s.head && t < 2) || (s.tail && s.len - t < 2));
    deep = Math.max(deep, s.depth * (1 - smooth(s.width, ramp ? s.width + 3.8 : s.width + 0.6, dist)));
  }
  return deep;
}

export function terrain(x, z) {
  if (x > FAR) return zoneAt(x)?.ground(x, z) ?? 0;
  let trench = 0;
  if (Math.abs(z) < 48) for (const tx of [-22, -6]) trench = Math.max(trench, cut(Math.abs(x - tx), z) * (1 - smooth(44, 48, Math.abs(z))));
  if (x > -22 && x < -6) for (const tz of [-30, 0, 30]) trench = Math.max(trench, cut(Math.abs(z - tz), x + 14));
  let h = 0;
  for (const [hx, hz, r, top] of HILLS) {
    const q = (x - hx) ** 2 + (z - hz) ** 2;
    if (q < r * r * 5) h += top * Math.exp(-q / (r * r / 2));
  }
  // the wider war zone: hills and more trenches outside the original battlefield
  const out = smooth(0, 12, Math.max(-42 - x, Math.abs(z) - 74, 0));
  if (out) {
    h += out * Math.max(0, 2.2 * Math.sin(x * 0.07) * Math.cos(z * 0.055) + 1.4 * Math.sin(x * 0.031 + z * 0.043));
    if (x < -50 && Math.abs(z) < 95) for (const tx of [-70, -110, -150]) trench = Math.max(trench, cut(Math.abs(x - tx), z) * (1 - smooth(91, 95, Math.abs(z))));
  }
  for (const [fx, fz, r] of flats) {
    const q = (x - fx) ** 2 + (z - fz) ** 2;
    if (q < r * r) h *= smooth(r * 0.65, r, Math.sqrt(q));
  }
  let keep = 1; // no trenches or craters inside a base
  for (const pad of pads) {
    const out = outside(pad, x, z);
    if (out < 14) h *= smooth(0, 14, out);
    if (out < 1.5) keep = Math.min(keep, out / 1.5);
  }
  for (const [cx, cz, r, d] of lookup(craterGrid, x, z)) {
    const q = Math.hypot(x - cx, z - cz) / r;
    if (q < 1.5) h += keep * (q < 1 ? -d * (1 - q * q) + d * 0.3 * q * q : d * 0.3 * (1.5 - q) * 2);
  }
  h -= keep * Math.max(1.6 * trench, dug(x, z));
  return h - 1.5 * smooth(26, 36, x); // beach slopes into the sea
}

function add(x, z, w, h, d, color, solid = true, lift = 0) {
  boxes.push({ x, z, w, h, d, color, solid, y: terrain(x, z) + lift });
}
const WOOD = 0x6e4a2a, CONCRETE = 0x8b8a80, METAL = 0x4a5040, SAND = 0xa89465;
// Wooden barriers and beach obstacles
for (let z = -40; z <= 40; z += 10) {
  add(8, z + 2, 0.4, 1, 4, WOOD);
  add(18, z - 3, 1.4, 1.2, 1.4, METAL);
  add(18, z - 3, 0.25, 2, 0.25, WOOD, false);
  add(1, z + 6, 3, 0.8, 0.9, SAND); // sandbags
}
// Bunkers: open on the side facing away from the sea
for (const z of [-20, 14, 38]) {
  add(2.5, z, 0.5, 2.4, 6, CONCRETE);
  for (const s of [-3, 3]) add(0.5, z + s, 4.5, 2.4, 0.5, CONCRETE);
  add(0.5, z, 5, 0.4, 6.8, CONCRETE, true, 2.4);
  add(2.8, z, 0.15, 0.3, 3, 0x111111, false, 1.4); // firing slit
}
// Destroyed vehicles
for (const [x, z] of [[14, -24], [12, 8], [20, 33], [-14, -12], [-14, 18]]) {
  add(x, z, 2.6, 1.1, 4.4, METAL);
  add(x + 0.3, z - 0.5, 1.6, 0.7, 1.8, 0x353a2e, true, 1.1);
  add(x + 0.3, z + 1.4, 0.2, 0.2, 2.6, 0x222222, false, 1.4);
  for (const s of [-1.45, 1.45]) add(x + s, z, 0.4, 0.6, 4.6, 0x1c1c1a);
}
// Landing craft
for (const z of [-35, -5, 28]) add(37, z, 7, 1.6, 4, 0x56605f, false, 0.6);
// Move a body that has physically walked into a solid object back to its surface
export function pushOut(pos, r = 0.25) {
  for (const b of boxesNear(pos.x, pos.z)) {
    if (!b.solid || pos.y >= b.y + b.h - 0.35 || pos.y + 1.5 <= b.y) continue;
    const dx = pos.x - b.x, dz = pos.z - b.z, ox = b.w / 2 + r - Math.abs(dx), oz = b.d / 2 + r - Math.abs(dz);
    if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) pos.x += dx < 0 ? -ox : ox; else pos.z += dz < 0 ? -oz : oz;
  }
}
// Same for a hand: returns the nearest point outside any solid box
export function handOutside(x, y, z, r = 0.06) {
  const p = { x, y, z };
  for (const b of boxesNear(x, z)) {
    if (!b.solid) continue;
    const dx = p.x - b.x, dz = p.z - b.z, ox = b.w / 2 + r - Math.abs(dx), oz = b.d / 2 + r - Math.abs(dz), top = b.y + b.h + r - p.y;
    if (ox <= 0 || oz <= 0 || top <= 0 || p.y < b.y) continue;
    if (top < ox && top < oz) p.y += top; else if (ox < oz) p.x += dx < 0 ? -ox : ox; else p.z += dz < 0 ? -oz : oz;
  }
  return p;
}

// bunkers, sandbags and wrecks across the new ground
for (let x = -60; x >= -180; x -= 20) for (let z = -90; z <= 90; z += 36) {
  const clear = (bx, bz, w, d) => [-w / 2, 0, w / 2].every((i) => [-d / 2, 0, d / 2].every((j) => dug(bx + i, bz + j) < 0.2));
  if (clear(x, z, 4, 1)) add(x, z, 4, 0.9, 1, SAND);
  if (clear(x + 7, z + 14, 0.5, 5)) add(x + 7, z + 14, 0.5, 2.2, 5, CONCRETE);
  if ((x + z) % 40 && clear(x - 5, z - 9, 2.6, 4.4)) add(x - 5, z - 9, 2.6, 1.2, 4.4, METAL);
}

// ---- scenery across the new ground: ruins, camps, dead woods, wire and rubble ----
const STONE = 0x6f6a60, BRICK = 0x6b4438, TIMBER = 0x3b2c1e, EARTH = 0x453827, ASH = 0x2b2a28;
{
  const r = seeded(4021);
  const clear = (x, z, w, d) => x > BOUNDS.x0 + 4 && x < 20 && Math.abs(z) < BOUNDS.z - 4 && !(x > -50 && Math.abs(z) < 88) &&
    [-w / 2 - 1, 0, w / 2 + 1].every((i) => [-d / 2 - 1, 0, d / 2 + 1].every((j) => dug(x + i, z + j) < 0.2)) &&
    !boxes.some((b) => Math.abs(x - b.x) < (w + b.w) / 2 + 0.5 && Math.abs(z - b.z) < (d + b.d) / 2 + 0.5);
  const put = (type, x, z, rot = 0, size = 1) => props.push({ type, x, z, y: terrain(x, z), rot, s: size });
  // roofs over dugouts and passages: walk on top, pass underneath
  for (const [list, long, wide] of [[dugouts, 7, 6.4], [passages, 24, 4.4]]) for (const [x, z, ax] of list) {
    const w = ax ? long : wide, d = ax ? wide : long;
    boxes.push({ x, z, w, h: 0.2, d, color: EARTH, solid: true, y: 0.02, glow: true });
    for (const a of [-long / 2 - 0.1, -long / 6, long / 6, long / 2 + 0.1]) // timber beams showing at the edges
      boxes.push({ x: x + (ax ? a : 0), z: z + (ax ? 0 : a), w: ax ? 0.3 : wide + 0.5, h: 0.22, d: ax ? wide + 0.5 : 0.3, color: TIMBER, solid: false, y: 0.03 });
  }
  // ruined buildings, in small villages
  for (const [vx, vz, n] of [[-110, 120, 5], [-180, -132, 6], [-272, 10, 6], [-356, -96, 5], [-358, 130, 6], [-262, -204, 4], [-270, 204, 4], [-92, -108, 4], [-188, 62, 4], [-20, 150, 3], [-24, -136, 3]]) {
    for (let k = 0, made = 0; k < 40 && made < n; k++) {
      const x = vx + (r() - 0.5) * 50, z = vz + (r() - 0.5) * 50, w = 6 + 2 * Math.floor(r() * 3), d = 6 + 2 * Math.floor(r() * 2);
      if (!clear(x, z, w, d)) continue;
      made++;
      const color = r() < 0.5 ? STONE : BRICK, base = terrain(x, z) - 0.25;
      const wall = (px, pz, ww, wd) => {
        if (r() < 0.22) return; // knocked through: a doorway or a shell hole
        const tall = r() < 0.2 ? 3.4 : 0.5 + r() * r() * 3;
        boxes.push({ x: px, z: pz, w: ww, h: tall + 0.25, d: wd, color, solid: true, y: base });
      };
      for (let a = -w / 2 + 1; a < w / 2; a += 2) { wall(x + a, z - d / 2, 2, 0.45); wall(x + a, z + d / 2, 2, 0.45); }
      for (let a = -d / 2 + 1; a < d / 2; a += 2) { wall(x - w / 2, z + a, 0.45, 2); wall(x + w / 2, z + a, 0.45, 2); }
      if (r() < 0.5) boxes.push({ x: x - w / 2 + 0.7, z: z - d / 2 + 0.7, w: 0.9, h: 5.2, d: 0.9, color: BRICK, solid: true, y: base }); // chimney still standing
      for (let i = 0; i < 6; i++) add(x + (r() - 0.5) * (w - 2), z + (r() - 0.5) * (d - 2), 0.4 + r(), 0.2 + r() * 0.35, 0.4 + r(), r() < 0.5 ? color : ASH);
      for (let i = 0; i < 3; i++) add(x + (r() - 0.5) * (w - 2), z + (r() - 0.5) * (d - 2), r() < 0.5 ? 3 : 0.22, 0.18, r() < 0.5 ? 0.22 : 3, TIMBER, false, 0.2 + r());
    }
  }
  // abandoned camps
  for (const [cx, cz, lit] of [[-96, 188, 1], [-170, 150, 0], [-150, -206, 1], [-204, -50, 1], [-288, -130, 0], [-292, 96, 1], [-380, 8, 1], [-340, 204, 0], [-330, -200, 1], [-128, 46, 0], [-136, -52, 1], [-2, 196, 1], [-4, -184, 0], [-388, -172, 0]]) {
    let x = cx, z = cz;
    for (let k = 0; k < 30 && !clear(x, z, 12, 12); k++) { x = cx + (r() - 0.5) * 30; z = cz + (r() - 0.5) * 30; }
    if (!clear(x, z, 2, 2)) continue;
    put('campfire', x, z);
    if (lit) campfires.push({ x, y: terrain(x, z), z });
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + r() * 0.4, d = 4 + r() * 3, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!clear(px, pz, 2.4, 2.4)) continue;
      if (i < 3) { put(r() < 0.3 ? 'fallenTent' : 'tent', px, pz, -a); add(px, pz, 2.2, 1.2, 2.2, null); }
      else if (i < 6) { put('crate', px, pz, r(), 0.8 + r() * 0.4); add(px, pz, 1, 1, 1, null); }
      else { put('barrel', px, pz); add(px, pz, 0.7, 1, 0.7, null); }
    }
  }
  // dead woods and lone trunks
  for (const [wx, wz, n] of [[-150, 130, 40], [-250, -110, 55], [-330, 40, 60], [-390, -60, 35], [-240, 190, 35], [-120, -212, 30], [-390, 150, 30], [-44, 112, 14], [-56, -108, 14], [-200, 30, 20], [-150, -130, 20]])
    for (let i = 0; i < n; i++) {
      const x = wx + (r() - 0.5) * 56, z = wz + (r() - 0.5) * 56;
      if (!clear(x, z, 1.4, 1.4)) continue;
      put(r() < 0.8 ? 'tree' : 'stump', x, z, r() * 6.3, 0.7 + r() * 0.7);
      add(x, z, 0.5, 2.5, 0.5, null);
    }
  // broken wire, rubble, burnt wrecks
  for (let i = 0; i < 520; i++) {
    const x = BOUNDS.x0 + r() * (BOUNDS.x1 - BOUNDS.x0 - 12), z = (r() - 0.5) * 2 * BOUNDS.z, kind = r();
    if (!clear(x, z, 3, 3)) continue;
    if (kind < 0.35) { put('wire', x, z, r() * 3.14); }
    else if (kind < 0.9) for (let k = 0; k < 3; k++) add(x + r() * 2, z + r() * 2, 0.3 + r() * 1.2, 0.15 + r() * 0.5, 0.3 + r() * 1.2, r() < 0.5 ? STONE : ASH);
    else { add(x, z, 2.4, 1.1, 4, ASH); add(x, z + 0.4, 1.5, 0.7, 1.7, ASH, true, 1.1); add(x + 0.3, z + 2, 0.2, 0.2, 2.4, ASH, false, 1.3); }
  }
}

// ---- radio towers, ruined warehouses and the abandoned airfield ----
export const towers = [[-60, 122], [-262, -120], [-384, 148]];
{
  const STEEL = 0x6a6f76, RED = 0x8a2a22, DARKSTEEL = 0x34383d, TARMAC = 0x2c2d30, PAINTLINE = 0xb9b7a8, HULL = 0x9a9c94, GLASS = 0x27404a;
  const clearOut = (x, z, w, d) => { for (let i = boxes.length - 1; i >= 0; i--) { const b = boxes[i]; if (Math.abs(b.x - x) < (w + b.w) / 2 && Math.abs(b.z - z) < (d + b.d) / 2) boxes.splice(i, 1); }
    for (let i = props.length - 1; i >= 0; i--) if (Math.abs(props[i].x - x) < w / 2 && Math.abs(props[i].z - z) < d / 2) props.splice(i, 1); };
  for (const [x, z] of towers) {
    clearOut(x, z, 8, 8);
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) add(x + dx, z + dz, 0.3, 26, 0.3, STEEL);
    for (let y = 3; y < 26; y += 3.8) for (const side of [-1.6, 1.6]) { add(x, z + side, 3.5, 0.18, 0.18, y % 7 > 3 ? RED : STEEL, false, y); add(x + side, z, 0.18, 0.18, 3.5, y % 7 > 3 ? RED : STEEL, false, y); }
    add(x, z, 0.25, 7, 0.25, DARKSTEEL, false, 26); add(x, z, 0.6, 0.6, 0.6, 0xff3020, false, 33);
    add(x + 4.5, z, 3, 2.6, 4, CONCRETE); add(x + 4.5, z, 3.4, 0.25, 4.4, DARKSTEEL, true, 2.6); // radio hut
  }
  // abandoned warehouses: tall shells you can fight through
  for (const [x, z] of [[-128, 34], [-92, -34], [-262, 62], [-258, -58], [-290, 112], [-346, 74], [-128, -34], [-290, -188]]) {
    if (dug(x, z) > 0.1 || dug(x - 7, z - 6) > 0.1 || dug(x + 7, z + 6) > 0.1 || dug(x - 7, z + 6) > 0.1 || dug(x + 7, z - 6) > 0.1) continue;
    clearOut(x, z, 16, 14);
    for (const side of [-6, 6]) for (const a of [-5, 5]) add(x + a, z + side, 4, 5, 0.5, 0x5d6266);
    for (const side of [-7, 7]) { add(x + side, z, 0.5, 5, 5, 0x5d6266); add(x + side, z - 5, 0.5, 2, 2, 0x5d6266); add(x + side, z + 5, 0.5, 3.4, 2, 0x5d6266); }
    for (const a of [-4, 4]) add(x + a, z, 3.5, 0.25, 12.5, 0x4a3026, false, 5);
    add(x - 3, z - 2, 1.4, 1.4, 1.4, WOOD); add(x - 1.4, z - 2.4, 1.2, 1.2, 1.2, WOOD); add(x + 3, z + 2.5, 2.4, 1, 1.4, METAL);
  }
  // the airfield: runway, two hangars, control tower and wrecked aircraft
  add(-152, 72, 112, 0.04, 12, TARMAC, false);
  for (let x = -204; x <= -100; x += 8) add(x, 72, 3.5, 0.06, 0.35, PAINTLINE, false);
  for (const z of [66.4, 77.6]) add(-152, z, 112, 0.06, 0.25, PAINTLINE, false);
  for (let x = -208; x <= -96; x += 14) for (const z of [65, 79]) add(x, z, 0.2, 0.35, 0.2, 0xffc040, false);
  add(-150, 83, 80, 0.035, 10, 0x3a3a3a, false); // apron
  for (const x of [-188, -160]) { // hangars, open towards the runway
    add(x, 101, 20, 6, 0.6, 0x57605e);
    for (const s of [-10, 10]) { add(x + s, 95, 0.6, 6, 12.6, 0x57605e); add(x + s, 88.6, 1, 6.4, 0.8, 0x8a4a2a); }
    add(x, 95, 21, 0.35, 13, 0x474d4b, true, 6); add(x, 95, 15, 0.6, 9, 0x3e4442, false, 6.35);
    add(x - 5, 97, 2, 1.2, 2, WOOD); add(x + 6, 98, 3, 0.9, 1.2, METAL);
  }
  add(-104, 95, 4.5, 11, 4.5, 0x8b8a80); add(-104, 95, 7, 0.4, 7, DARKSTEEL, true, 11);
  add(-104, 95, 6, 2.2, 6, GLASS, false, 11.4); add(-104, 95, 7, 0.4, 7, DARKSTEEL, false, 13.6); add(-104, 95, 0.2, 3, 0.2, STEEL, false, 14);
  // a wrecked airliner, broken in two
  add(-128, 88, 14, 2.6, 3, HULL); add(-113, 86.5, 8, 2.4, 2.8, HULL); add(-135.5, 88, 1.5, 1.8, 2.2, DARKSTEEL);
  for (let x = -133; x <= -123; x += 1.4) add(x, 86.4, 0.5, 0.5, 0.1, GLASS, false, 1.5);
  add(-127, 82.5, 3, 0.3, 8, HULL, true, 0.9); add(-126, 93.5, 3, 0.3, 7, HULL, false, 0.2); add(-111, 86.5, 0.3, 3.4, 2, 0x8a4a2a, false, 2.4);
  add(-127, 81, 1.4, 1.2, 2.4, DARKSTEEL);
  for (const [x, z] of [[-200, 90], [-170, 63.5], [-118, 100]]) { add(x, z, 1.4, 1.2, 5, 0x4d5a45); add(x, z + 0.5, 7, 0.2, 1.4, 0x4d5a45, false, 1); add(x, z - 2.2, 0.15, 1.4, 1, 0x4d5a45, false, 1.2); }
  for (const [x, z] of [[-206, 86], [-144, 99], [-97, 82], [-176, 84]]) { add(x, z, 2.6, 1.6, 5, 0x6b5a2a); add(x, z + 1.8, 2.4, 1, 1.4, DARKSTEEL, true, 1.6); } // fuel trucks
}

// ---- the four bases ----
const basePads = pads.slice(0, TEAMS.length * 2), inPads = (x, z) => basePads.some((p) => outside(p, x, z) <= 1);
for (let i = boxes.length - 1; i >= 0; i--) if (inPads(boxes[i].x, boxes[i].z)) boxes.splice(i, 1); // clear the ground first
for (let i = props.length - 1; i >= 0; i--) if (inPads(props[i].x, props[i].z)) props.splice(i, 1);
for (let i = campfires.length - 1; i >= 0; i--) if (inPads(campfires[i].x, campfires[i].z)) campfires.splice(i, 1);
// a clear driveway from each tank park towards the middle (the old battlefield by the east base is left alone)
const driveway = (x, z) => TEAMS.some((t) => {
  const { at: [ax, az], f: [fx, fz] } = TEAM[t], a = (x - ax) * fx + (z - az) * fz, b = (z - az) * fx - (x - ax) * fz;
  return t !== 'apes' && a > 0 && a < 48 && ((b > 9 && b < 33) || (b > -36 && b < -10));
});
const inTheWay = new Set(boxes.filter((b) => b.h > 1.3 && driveway(b.x, b.z)));
for (let i = boxes.length - 1; i >= 0; i--) if (inTheWay.has(boxes[i])) boxes.splice(i, 1);
for (let i = props.length - 1; i >= 0; i--) if (['tree', 'stump', 'tent', 'fallenTent', 'crate', 'barrel'].includes(props[i].type) && driveway(props[i].x, props[i].z)) props.splice(i, 1);
export const STATIONS = {};
export const STATUES = {};
export const BOARDS = {}; // the OG recognition board at each base
for (const team of TEAMS) {
  const { color, f } = TEAM[team], along = f[0] !== 0;
  // a = towards the middle, b = right; wa/wb = size in those directions
  const box = (a, b, wa, h, wb, colour, solid = true, lift = 0) => {
    const p = local(team, a, b);
    add(p.x, p.z, along ? wa : wb, h, along ? wb : wa, colour, solid, lift);
  };
  const put = (type, a, b, rot = 0, size = 1) => { const p = local(team, a, b); props.push({ type, x: p.x, z: p.z, y: terrain(p.x, p.z), rot, s: size }); };
  const face = Math.atan2(f[0], f[1]); // turns scenery to face the middle
  const fire = (a, b) => { const p = local(team, a, b); put('campfire', a, b); campfires.push({ x: p.x, y: terrain(p.x, p.z), z: p.z }); };
  // shared by every base: back wall, side rails, banner posts
  box(-9, 0, 0.6, 3, 14, color);
  for (const s of [-7, 7]) { box(-6, s, 6, 1.4, 0.6, WOOD); box(0, s, 0.2, 5, 0.2, WOOD); box(0, s + 0.8, 0.08, 0.9, 1.5, color, false, 4); }
  // a tall pylon in team colours, to be seen from far away
  box(-17, 0, 1.4, 18, 1.4, 0x2d2b28); for (const h of [7, 12, 18]) box(-17, 0, 2.4, 1.2, 2.4, color, false, h);
  if (team === 'gorillas') { // army fort: watchtowers, concrete blast walls, sandbags
    for (const b of [-24, 24]) {
      for (const [da, db] of [[-1.6, -1.6], [-1.6, 1.6], [1.6, -1.6], [1.6, 1.6]]) box(-15 + da, b + db, 0.35, 5.5, 0.35, TIMBER);
      box(-15, b, 4.2, 0.3, 4.2, 0x56604a, false, 4); box(-15, b, 4.6, 0.25, 4.6, color, false, 6.6);
    }
    for (const b of [-16, -9, 9, 16]) { box(-14, b, 0.8, 2.6, 5, CONCRETE); box(8, b * 1.9, 0.9, 0.9, 3, SAND); }
  } else if (team === 'baboons') { // red rock stronghold: stepped stone spires and ledges
    for (const [b, tall] of [[-34, 9], [-24, 6], [-11, 8], [11, 11], [22, 5], [31, 8]]) for (let k = 0; k < 4; k++)
      box(-15.5 + (k % 2) * 0.4, b + (k % 3) * 0.3, 5 - k, tall / 4, 5 - k, k % 2 ? 0x8a4a33 : 0x6e3a2a, true, k * tall / 4);
    for (const b of [-18, 18]) { box(-13, b, 3, 1, 6, 0x7d4430); box(-14, b, 1.6, 1.2, 4, 0x6e3a2a, true, 1); }
    for (const b of [-28, 28]) { box(-12, b, 0.25, 4, 0.25, 0xd9d2bd); box(-12, b, 0.5, 0.5, 1.4, 0xd9d2bd, false, 3.6); } // bone totems
  } else if (team === 'sprigs') { // toadstool village
    for (const [a, b, size] of [[-15, -31, 2.3], [-13, -20, 1.4], [-16, -10, 3], [-16, 11, 2.6], [-13, 22, 1.5], [-15, 30, 2], [7, -37, 1], [7, 34.5, 1.2], [-11, -4, 0.7], [-11, 5, 0.8]]) {
      put('toadstool', a, b, face, size); box(a, b, size, 2.6 * size, size, null);
    }
    for (const b of [-26, -15, 16, 26]) { put('burrow', -10.5, b, face, 1); box(-10.5, b, 2.4, 1.8, 2.4, null); }
    for (const [a, b] of [[6, -20], [6, 20], [-8, -8], [-8, 8], [4, -34], [4, 33]]) put('glowbud', a, b, face);
  } else { // jungle stockade: sharpened logs, palm trees, totems and stilt huts
    for (let b = -36; b <= 32; b += 1.5) if (Math.abs(b) > 2.5) { put('stake', -18.5, b, face); box(-18.5, b, 0.9, 3, 1.4, null); }
    for (const b of [-26, 24]) {
      for (const [da, db] of [[-1.5, -1.5], [-1.5, 1.5], [1.5, -1.5], [1.5, 1.5]]) box(-13.5 + da, b + db, 0.4, 3.2, 0.4, TIMBER);
      box(-13.5, b, 4, 0.3, 4, 0x6b4e2a, false, 3); put('thatch', -13.5, b, face);
    }
    for (const [a, b] of [[-14, -34], [-13, -12], [-13, 11], [-14, 31], [7, -33], [7, 31]]) { put('palm', a, b, b * 1.7, 1 + (b % 3) * 0.08); box(a, b, 0.6, 3, 0.6, null); }
    for (const b of [-7.5, 7.5]) { put('totem', -11, b, face); box(-11, b, 1.1, 3.6, 1.1, null); }
  }
  fire(-6.5, 3.5);

  // ---- barracks, command room, vehicle garage and the team statue ----
  const style = { gorillas: { wall: 0x77786e, roof: 0x47523a, floor: 0x55564e, trim: 0x9a9b8c },
    baboons: { wall: 0x8a4a33, roof: 0x5c2f22, floor: 0x6e4030, trim: 0xd9d2bd },
    sprigs: { wall: 0x5a7f4a, roof: 0x3f6fc4, floor: 0x6e4a2a, trim: 0xf2c53d },
    apes: { wall: 0x6e4a2a, roof: 0x9a7a3a, floor: 0x4d3a26, trim: 0xe08a1c } }[team];
  const house = (b) => { // 10 m square, doorway facing the middle of the map
    box(-8, b, 10, 0.06, 10, style.floor, false);
    box(-13, b, 0.4, 3.4, 10, style.wall);
    for (const s of [-5, 5]) { box(-8, b + s, 10, 1.3, 0.4, style.wall); box(-8, b + s, 10, 1, 0.4, style.wall, true, 2.4); for (const a of [-12, -8, -4]) box(a, b + s, 1.6, 1.1, 0.4, style.wall, true, 1.3); }
    for (const s of [-3.4, 3.4]) box(-3, b + s, 0.4, 3.4, 3.2, style.wall);
    box(-3, b, 0.4, 0.8, 3.6, style.wall, true, 2.6);
    box(-8, b, 10.8, 0.3, 10.8, style.roof, true, 3.4); box(-2.75, b, 0.15, 0.4, 3.6, color, false, 2.6);
    if (team === 'sprigs') { box(-8, b, 8, 0.8, 8, 0x3f8cff, false, 3.7); box(-8, b, 4, 0.7, 4, 0x3f8cff, false, 4.5); for (const a of [-2.5, 2]) box(-8 + a, b + a, 1, 0.15, 1, 0xe8f2ff, false, 4.5); }
    else if (team === 'apes') { box(-8, b, 11.6, 0.25, 7, style.roof, false, 3.8); box(-8, b, 11.6, 0.25, 3, style.roof, false, 4.2); }
    else if (team === 'baboons') for (const [a, c] of [[-12, -4], [-4, 4], [-12, 4]]) box(a, b + c, 1.2, 1.6, 1.2, style.wall, false, 3.7);
    else for (const c of [-5, -2.5, 0, 2.5, 5]) box(-3, b + c, 0.8, 0.6, 1.2, style.trim, false, 3.7);
  };
  house(43); // barracks: two rows of bunks and lockers
  for (const c of [-3.2, 3.2]) for (const a of [-11.4, -8, -4.8]) {
    box(a, 43 + c, 2.4, 0.5, 1.4, TIMBER); box(a, 43 + c, 2.2, 0.15, 1.2, color, false, 0.5); box(a, 43 + c, 2.4, 0.12, 1.4, TIMBER, false, 1.7); box(a - 1.1, 43 + c, 0.12, 1.8, 0.12, TIMBER, false);
  }
  house(-43); // command room: map table, radios, screens
  box(-8, -43, 3, 1, 2, TIMBER); box(-8, -43, 2.8, 0.08, 1.8, 0x7f9a6a, false, 1);
  for (const [a, c] of [[-8.6, -0.4], [-7.5, 0.5], [-7.9, -0.6], [-8.4, 0.6]]) box(a, -43 + c, 0.18, 0.18, 0.18, color, false, 1.08);
  for (const c of [-3, 0, 3]) { box(-12.4, -43 + c, 0.8, 1, 2, 0x34383d); box(-12.75, -43 + c, 0.08, 0.9, 1.6, 0x0f2a22, false, 1.4); box(-12.69, -43 + c, 0.04, 0.55, 1.2, 0x49d08a, false, 1.6); }
  box(-10, -47, 0.15, 5, 0.15, 0x6a6f76, false, 3.7); box(-10, -47, 0.5, 0.25, 1.8, 0x6a6f76, false, 7.5);
  // vehicle garage: a roof over the tank park, open front and back gaps wide enough to drive through
  for (const b of [10.5, 17.5, 24.5, 31.5]) { box(-7.8, b, 0.4, 5, 0.4, style.trim); box(0.8, b, 0.3, 5, 0.3, style.trim, false); }
  box(-3.5, 21, 9.4, 0.25, 22, style.roof, false, 5); box(1.1, 21, 0.15, 0.5, 22, color, false, 4.7);
  box(-8.2, 34, 1.6, 1.2, 2, 0x4a5040); box(-8.2, 34.2, 0.8, 0.5, 0.8, 0xd9641e, false, 1.2);
  // the statue's plinth and solid core (the figure itself is drawn by statues.js)
  box(STATUE_AT, 0, 6.4, 1.6, 6.4, 0x4a4844); box(STATUE_AT, 0, 7.2, 0.5, 7.2, 0x36342f); box(STATUE_AT, 0, 6.6, 0.18, 6.6, color, false, 1.5);
  box(STATUE_AT, 0, 3.4, 9, 3.4, null, true, 1.6);
  const statue = local(team, STATUE_AT, 0);
  STATUES[team] = { x: statue.x, z: statue.z, y: terrain(statue.x, statue.z), turn: face };
  // the weapon shop, just in front of the spawn point, facing it
  const p = local(team, 5, -5), turn = Math.atan2(-f[0], -f[1]);
  const s = STATIONS[team] = { x: p.x, z: p.z, turn };
  // solid parts, placed in the shop's own directions: counter, statues, posts
  for (const [dx, w, h, d, colour] of [[0, 3.4, 1, 0.8, WOOD], [-2.66, 0.65, 1.6, 0.6, null], [2.66, 0.65, 1.6, 0.6, null], [-1.9, 0.2, 3.2, 0.2, null], [1.9, 0.2, 3.2, 0.2, null]]) {
    const x = s.x + dx * Math.cos(turn), z = s.z - dx * Math.sin(turn);
    boxes.push({ x, z, w: along ? d : w, h, d: along ? w : d, color: colour, solid: true, y: terrain(s.x, s.z) });
  }
  // beside the shop, angled so it can be read from where you spawn
  const at = local(team, 5, -10), look = local(team, -1, -3);
  const angle = Math.atan2(look.x - at.x, look.z - at.z);
  BOARDS[team] = { x: at.x, z: at.z, turn: angle };
  for (let k = -2; k <= 2; k++) // unseen solid posts along its width
    add(at.x + Math.cos(angle) * k * 0.65, at.z - Math.sin(angle) * k * 0.65, 0.55, 3.2, 0.55, null);
}
export const nearShop = (pos, team) => !!STATIONS[team] && Math.hypot(pos.x - STATIONS[team].x, pos.z - STATIONS[team].z) < 3.5;
// Is a hand touching the ground or a solid object?
export const touching = (x, y, z) => y <= terrain(x, z) + 0.12 || boxesNear(x, z).some(b => b.solid &&
  Math.abs(x - b.x) < b.w / 2 + 0.12 && Math.abs(z - b.z) < b.d / 2 + 0.12 && y > b.y - 0.1 && y < b.y + b.h + 0.12);

const R = 0.35;
// Highest surface you can stand on at (x,z) when your feet are at height y
export function floorAt(x, z, y) {
  let floor = terrain(x, z);
  for (const b of boxesNear(x, z)) {
    const top = b.y + b.h;
    if (b.solid && top <= y + 0.35 && top > floor && Math.abs(x - b.x) < b.w / 2 + R && Math.abs(z - b.z) < b.d / 2 + R) floor = top;
  }
  return floor;
}
export function blocked(x, z, y, dx, dz) {
  const edge = boundsAt(x - dx);
  if (x < edge.x0 || x > edge.x1 || z < edge.z0 || z > edge.z1) return true;
  const len = Math.hypot(dx, dz) || 1;
  if (terrain(x + dx / len * 0.4, z + dz / len * 0.4) - y > 0.5) return true; // too steep
  return boxesNear(x, z).some(b => b.solid && Math.abs(x - b.x) < b.w / 2 + R && Math.abs(z - b.z) < b.d / 2 + R &&
    y < b.y + b.h - 0.35 && y + 1.5 > b.y &&
    // if you are already inside it, moving outwards is allowed, so you can't get stuck
    !(Math.abs(x - dx - b.x) < b.w / 2 + R && Math.abs(z - dz - b.z) < b.d / 2 + R &&
      Math.hypot(x - b.x, z - b.z) > Math.hypot(x - dx - b.x, z - dz - b.z)));
}
// pos = {x,y,z,vy,grounded}. dx,dz = wanted movement this frame.
export function step(pos, dx, dz, dt, climbY = null) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
  for (let i = 0; i < n; i++) { // small steps so fast moves can't pass through walls
    const sx = dx / n, sz = dz / n;
    if (sx && !blocked(pos.x + sx, pos.z, pos.y, sx, 0)) pos.x += sx;
    if (sz && !blocked(pos.x, pos.z + sz, pos.y, 0, sz)) pos.z += sz;
  }
  if (climbY !== null) { // hanging on: no gravity
    pos.y = Math.max(pos.y + climbY, floorAt(pos.x, pos.z, pos.y));
    pos.vy = 0; pos.grounded = false;
    return;
  }
  pos.vy -= 15 * dt;
  let y = pos.y + pos.vy * dt;
  const floor = floorAt(pos.x, pos.z, pos.y);
  // stay on the ground when walking down slopes
  pos.grounded = y <= floor || (pos.grounded && pos.vy <= 0 && y - floor < 0.3);
  if (pos.grounded) { y = floor; pos.vy = 0; }
  pos.y = y;
}
