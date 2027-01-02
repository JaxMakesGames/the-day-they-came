// Finding the way round walls, up stairs and down ramps. The map is explored once by walking it with the same
// rules players move by, so a route it finds is always one that can really be walked.
import { blocked, floorAt, terrain, boundsAt } from './world.js';

const CELL = 1.5;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// can you walk in a straight line from a to (x,z)? Returns the height you arrive at, or null.
export function walk(a, x, z) {
  const dx = x - a.x, dz = z - a.z, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.45));
  let y = a.y;
  for (let i = 1; i <= n; i++) {
    const px = a.x + dx * i / n, pz = a.z + dz * i / n;
    if (blocked(px, pz, y, dx / n, dz / n)) return null;
    const floor = floorAt(px, pz, y);
    if (y - floor > 3.6) return null;
    y = floor;
  }
  return y;
}

export function buildNav(seeds, room = 0.18) { // room: how far clear of corners a route has to stay
  const edge = boundsAt(seeds[0].x), nodes = [], cells = new Map();
  const key = (i, j) => i * 4096 + j;
  const cx = (i) => edge.x0 + i * CELL, cz = (j) => edge.z0 + j * CELL;
  function node(i, j, y) {
    let list = cells.get(key(i, j));
    if (!list) cells.set(key(i, j), (list = []));
    for (const n of list) if (Math.abs(nodes[n].y - y) < 0.7) return n;
    list.push(nodes.length);
    nodes.push({ i, j, x: cx(i), z: cz(j), y, out: [], into: [] });
    return nodes.length - 1;
  }
  const queue = seeds.map((s) => node(Math.round((s.x - edge.x0) / CELL), Math.round((s.z - edge.z0) / CELL), floorAt(s.x, s.z, s.y ?? terrain(s.x, s.z))));
  const done = new Set();
  while (queue.length) {
    const a = queue.pop();
    if (done.has(a)) continue;
    done.add(a);
    const from = nodes[a];
    for (const [di, dj] of AROUND) {
      const i = from.i + di, j = from.j + dj, x = cx(i), z = cz(j);
      if (x < edge.x0 || x > edge.x1 || z < edge.z0 || z > edge.z1) continue;
      const y = walk(from, x, z);
      if (y === null) continue;
      // ...and with a little room to spare either side, so nobody snags a shoulder on a corner
      const len = Math.hypot(di, dj), ox = -dj / len * room, oz = di / len * room;
      if (walk({ x: from.x + ox, y: from.y, z: from.z + oz }, x + ox, z + oz) === null
        || walk({ x: from.x - ox, y: from.y, z: from.z - oz }, x - ox, z - oz) === null) continue;
      const b = node(i, j, y);
      from.out.push(b); nodes[b].into.push(a);
      if (!done.has(b)) queue.push(b);
    }
  }
  function at(p) {
    const i = Math.round((p.x - edge.x0) / CELL), j = Math.round((p.z - edge.z0) / CELL);
    let spare = -1;
    for (let r = 0; r <= 3; r++) {
      const near = [];
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        for (const n of cells.get(key(i + di, j + dj)) || []) {
          if (Math.abs(nodes[n].y - p.y) < 1.4) near.push([Math.abs(nodes[n].y - p.y) * 3 + Math.hypot(nodes[n].x - p.x, nodes[n].z - p.z), n]);
        }
      }
      near.sort((a, b) => a[0] - b[0]);
      // it has to be a spot you can really step to: not the top of a ramp you are standing beside
      for (const [, n] of near) {
        const y = walk(p, nodes[n].x, nodes[n].z);
        if (y !== null && Math.abs(y - nodes[n].y) < 0.7) return n;
        if (spare < 0) spare = n;
      }
    }
    return spare;
  }
  // distances from every spot to the nearest of the targets
  function flow(targets) {
    const far = new Int32Array(nodes.length).fill(1e9);
    let front = [];
    for (const t of targets) { const n = at(t); if (n >= 0 && far[n]) { far[n] = 0; front.push(n); } }
    for (let step = 1; front.length; step++) {
      const next = [];
      for (const n of front) for (const m of nodes[n].into) if (far[m] > step) { far[m] = step; next.push(m); }
      front = next;
    }
    return far;
  }
  // where to head next from p, following a flow. Looks two steps on, to cut corners smoothly.
  function next(p, far) {
    let n = at(p);
    if (n < 0 || far[n] >= 1e9) return null;
    const best = (k) => { let out = k; for (const m of nodes[k].out) if (far[m] < far[out]) out = m; return out; };
    const one = best(n), two = best(one);
    const can = (k) => walk(p, nodes[k].x, nodes[k].z) !== null;
    // if a corner is in the way, line up on the spot we are standing on first, then squeeze past
    const lined = Math.hypot(nodes[n].x - p.x, nodes[n].z - p.z) < 0.5;
    const aim = nodes[can(two) ? two : can(one) || lined ? one : n];
    return { x: aim.x, y: aim.y, z: aim.z, steps: far[n] };
  }
  return { nodes, at, flow, next };
}
