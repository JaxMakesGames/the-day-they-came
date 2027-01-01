// Map layout and collision. No graphics here, so it can be tested on its own.
export const BASES = { gorillas: { x: -5, z: -60, yaw: Math.PI }, baboons: { x: -5, z: 60, yaw: 0 } };
export const boxes = [];
export const BOUNDS = { x0: -190, x1: 31, z: 115 }; // {x,y,z,w,h,d,color,solid}   y = bottom

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Trench: 1.6 m deep. Walls are steep except at ramps (every 20 m), which you can walk up.
function cut(dist, along) {
  const ramp = Math.abs(along - 20 * Math.round(along / 20)) < 2.5;
  return 1 - smooth(1.2, ramp ? 5 : 1.8, dist);
}
export function terrain(x, z) {
  let trench = 0;
  if (Math.abs(z) < 48) for (const tx of [-22, -6]) trench = Math.max(trench, cut(Math.abs(x - tx), z) * (1 - smooth(44, 48, Math.abs(z))));
  if (x > -22 && x < -6) for (const tz of [-30, 0, 30]) trench = Math.max(trench, cut(Math.abs(z - tz), x + 14));
  let h = -1.6 * trench;
  for (const [hx, hz, r, top] of [[-35, -30, 9, 4], [-36, 12, 11, 5], [-33, 48, 8, 3]])
    h += top * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r / 2));
  // the wider war zone: hills and more trenches outside the original battlefield
  const out = smooth(0, 12, Math.max(-42 - x, Math.abs(z) - 74, 0));
  if (out) {
    h += out * Math.max(0, 2.2 * Math.sin(x * 0.07) * Math.cos(z * 0.055) + 1.4 * Math.sin(x * 0.031 + z * 0.043));
    if (x < -50 && Math.abs(z) < 95) for (const tx of [-70, -110, -150]) h -= 1.6 * cut(Math.abs(x - tx), z) * (1 - smooth(91, 95, Math.abs(z)));
  }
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
// Bases
for (const [team, color] of [['gorillas', 0x3fae5a], ['baboons', 0xc8402f]]) {
  const { x, z } = BASES[team], back = Math.sign(z) * 6;
  add(x, z + back, 14, 3, 0.6, color);
  for (const s of [-7, 7]) {
    add(x + s, z + back / 2, 0.6, 1.4, 6, WOOD);
    add(x + s, z, 0.2, 5, 0.2, WOOD);
    add(x + s + 0.8, z, 1.5, 0.9, 0.08, color, false, 4);
  }
}

// Weapon shops: one in each base
export const STATIONS = { gorillas: { x: -1, z: -55, front: -1 }, baboons: { x: -1, z: 55, front: 1 } };
for (const s of Object.values(STATIONS)) boxes.push({ x: s.x, z: s.z, w: 3.4, h: 1, d: 0.8, color: WOOD, solid: true, y: terrain(s.x, s.z) });
export const nearShop = (pos, team) => !!STATIONS[team] && Math.hypot(pos.x - STATIONS[team].x, pos.z - STATIONS[team].z) < 3.5;
// Is a hand touching the ground or a solid object?
export const touching = (x, y, z) => y <= terrain(x, z) + 0.12 || boxes.some(b => b.solid &&
  Math.abs(x - b.x) < b.w / 2 + 0.12 && Math.abs(z - b.z) < b.d / 2 + 0.12 && y > b.y - 0.1 && y < b.y + b.h + 0.12);

// Invisible colliders for the shop statues and posts
for (const s of Object.values(STATIONS)) for (const [dx, w, h] of [[-2.66, 0.65, 1.6], [2.66, 0.65, 1.6], [-1.9, 0.2, 3.2], [1.9, 0.2, 3.2]])
  boxes.push({ x: s.x + dx, z: s.z, w, h, d: w > 0.5 ? 0.6 : 0.2, color: null, solid: true, y: terrain(s.x, s.z) });

// Move a body that has physically walked into a solid object back to its surface
export function pushOut(pos, r = 0.25) {
  for (const b of boxes) {
    if (!b.solid || pos.y >= b.y + b.h - 0.35 || pos.y + 1.5 <= b.y) continue;
    const dx = pos.x - b.x, dz = pos.z - b.z, ox = b.w / 2 + r - Math.abs(dx), oz = b.d / 2 + r - Math.abs(dz);
    if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) pos.x += dx < 0 ? -ox : ox; else pos.z += dz < 0 ? -oz : oz;
  }
}
// Same for a hand: returns the nearest point outside any solid box
export function handOutside(x, y, z, r = 0.06) {
  const p = { x, y, z };
  for (const b of boxes) {
    if (!b.solid) continue;
    const dx = p.x - b.x, dz = p.z - b.z, ox = b.w / 2 + r - Math.abs(dx), oz = b.d / 2 + r - Math.abs(dz), top = b.y + b.h + r - p.y;
    if (ox <= 0 || oz <= 0 || top <= 0 || p.y < b.y) continue;
    if (top < ox && top < oz) p.y += top; else if (ox < oz) p.x += dx < 0 ? -ox : ox; else p.z += dz < 0 ? -oz : oz;
  }
  return p;
}

// bunkers, sandbags and wrecks across the new ground
for (let x = -60; x >= -180; x -= 20) for (let z = -90; z <= 90; z += 36) {
  add(x, z, 4, 0.9, 1, SAND); add(x + 7, z + 14, 0.5, 2.2, 5, CONCRETE);
  if ((x + z) % 40) add(x - 5, z - 9, 2.6, 1.2, 4.4, METAL);
}
for (const s of Object.values(STATIONS)) add(s.x + 5, s.z, 2.4, 2.6, 0.3, 0x6e4a2a); // leaderboard

const R = 0.35;
// Highest surface you can stand on at (x,z) when your feet are at height y
export function floorAt(x, z, y) {
  let floor = terrain(x, z);
  for (const b of boxes) {
    const top = b.y + b.h;
    if (b.solid && top <= y + 0.35 && top > floor && Math.abs(x - b.x) < b.w / 2 + R && Math.abs(z - b.z) < b.d / 2 + R) floor = top;
  }
  return floor;
}
function blocked(x, z, y, dx, dz) {
  if (x < BOUNDS.x0 || x > BOUNDS.x1 || Math.abs(z) > BOUNDS.z) return true;
  const len = Math.hypot(dx, dz) || 1;
  if (terrain(x + dx / len * 0.4, z + dz / len * 0.4) - y > 0.5) return true; // too steep
  return boxes.some(b => b.solid && Math.abs(x - b.x) < b.w / 2 + R && Math.abs(z - b.z) < b.d / 2 + R &&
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
