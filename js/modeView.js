// What D-Day and Zombie Apocalypse look like. Each map is built the first time it is needed,
// from the same data the rules use, and hidden whenever another mode is being played.
import * as THREE from 'three';
import { mergeParts } from './actors.js';
import { bySector } from './scenery.js';
import { label } from './menu3d.js';
import { TEAM } from './teams.js';
import { seeded } from './world.js';
import * as D from './ddayMap.js';
import * as C from './cityMap.js';
import { ALLIANCE, ALLIANCE_NAME, TIMES } from './dday.js';

const lambert = (color, more) => new THREE.MeshLambertMaterial({ color, ...more });
const vertex = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const basic = (color, more) => new THREE.MeshBasicMaterial({ color, ...more });
const cube = new THREE.BoxGeometry(1, 1, 1);
const dummy = new THREE.Object3D(), tint = new THREE.Color();

// boxes from a map, drawn an area at a time so what is far off costs nothing
function drawBoxes(group, boxes, size = 60) {
  const material = new THREE.MeshLambertMaterial(), meshes = [];
  for (const list of bySector(boxes.filter((b) => b.color !== null), size).values()) {
    const mesh = new THREE.InstancedMesh(cube, material, list.length), centre = new THREE.Vector3();
    list.forEach((b, i) => {
      dummy.position.set(b.x, b.y + b.h / 2, b.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(b.w, b.h, b.d); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, tint.set(b.color)); centre.add(dummy.position);
    });
    mesh.computeBoundingSphere();
    mesh.userData.centre = centre.divideScalar(list.length);
    mesh.userData.tower = list.some((b) => b.h > 8);
    group.add(mesh); meshes.push(mesh);
  }
  return meshes;
}
function instances(group, geometry, material, list, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
  list.forEach((item, i) => { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); const color = place(item, dummy); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); if (color !== undefined) mesh.setColorAt(i, tint.set(color)); });
  mesh.count = list.length; mesh.computeBoundingSphere(); group.add(mesh); return mesh;
}
function textPlane(text, color, w, h, back = '#14181c') {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d'); g.fillStyle = back; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${Math.round(c.height * 0.5)}px Arial Narrow, Arial`;
  g.fillText(text, c.width / 2, c.height / 2 + 4, c.width - 36);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
}
// readable from both sides
function twoSided(...args) {
  const m = textPlane(...args), back = new THREE.Mesh(m.geometry, m.material);
  back.rotation.y = Math.PI; m.add(back); return m;
}
function smokeColumns(group, spots, color = 0x3c3d42) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), basic(color, { transparent: true, opacity: 0.4, depthWrite: false }), spots.length * 5);
  mesh.frustumCulled = false; group.add(mesh);
  return (t) => {
    let n = 0;
    for (const [x, y, z] of spots) for (let i = 0; i < 5; i++) {
      const rise = (t + i * 3.6) % 18;
      dummy.position.set(x + rise * 0.5, y + 0.5 + rise, z + Math.sin(rise * 0.4 + x) * 0.9); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.5 + rise * 0.24); dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- D-DAY
function buildDDay(scene) {
  const group = new THREE.Group(); scene.add(group);
  // sand, darker where it is wet, turning to grass on the bluff
  const geo = new THREE.PlaneGeometry(180, 176, 150, 120); geo.rotateX(-Math.PI / 2); geo.translate(D.OX + 60, 0, 0);
  const p = geo.attributes.position, colors = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = x - D.OX, h = D.zone.ground(x, z);
    p.setY(i, h);
    c.set(d < 6 ? 0x6f5f45 : d < 56 ? 0xb39a6a : d < 72 ? 0x9a8a5c : d < 100 ? 0x857a58 : 0x667048);
    c.multiplyScalar(0.86 + 0.1 * Math.sin(x * 2.3) * Math.sin(z * 1.9) + 0.08 * Math.sin(x * 0.31 + z * 0.23));
    if (d > 2 && d < 66) for (const [cx, cz, r] of D.craters) if (Math.hypot(d - cx, z - cz) < r * 0.9) c.multiplyScalar(0.7);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, vertex()));
  const sea = new THREE.PlaneGeometry(520, 700, 60, 80); sea.rotateX(-Math.PI / 2); sea.translate(D.OX - 258, D.SEA, 0);
  const water = new THREE.Mesh(sea, lambert(0x24485a, { transparent: true, opacity: 0.93 }));
  group.add(water);
  const base = Float32Array.from(sea.attributes.position.array);
  // lines of surf rolling in
  const foam = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 172), basic(0xdfe8ea, { transparent: true, opacity: 0.3, depthWrite: false })); m.rotation.x = -Math.PI / 2; group.add(m); return m; });
  // headlands closing the bay at both ends, and inland hills
  const r = seeded(77), hills = [];
  for (let i = 0; i < 26; i++) hills.push(i < 14 ? [D.OX - 20 + r() * 180, (i % 2 ? 1 : -1) * (98 + r() * 22), 14 + r() * 16, 5 + r() * 16] : [D.OX + 165 + r() * 40, -110 + (i - 14) * 20, 18 + r() * 14, 8 + r() * 14]);
  instances(group, new THREE.ConeGeometry(1, 1, 7), lambert(0x4d5640), hills, ([x, z, w, h], o) => { o.position.set(x, h / 2 - 0.5, z); o.scale.set(w, h, w); });
  const blocks = drawBoxes(group, D.zone.boxes);
  // steel beach obstacles: three crossed beams
  const beams = [];
  for (const [x, z, turn] of D.hedgehogs) for (const [rx, rz] of [[0.8, 0], [-0.8, 0.5], [0, -0.9]]) beams.push([x, D.zone.ground(x, z) + 0.62, z, rx, turn, rz]);
  instances(group, cube, lambert(0x3d3430), beams, ([x, y, z, rx, ry, rz], o) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(0.16, 1.9, 0.16); });
  // mounted guns
  const gun = mergeParts([['drum', .18, .9, .18, 0, -.45, 0, 0x2b2d30], ['box', .22, .22, .6, 0, 0, 0, 0x3c4044], ['drum', .09, .9, .09, 0, .03, .7, 0x17181a, 1.5708], ['box', .34, .2, .16, 0, -.02, -.05, 0x6b5a34], ['box', .7, .5, .05, 0, .08, .2, 0x4a5040]]);
  const guns = D.STATIONS.map((s) => { const m = new THREE.Mesh(gun, vertex()); m.position.set(s.x, s.y + 1.12, s.z); m.rotation.y = -Math.PI / 2; group.add(m); return m; });
  // bunker banners and numbers in the defenders' colours; deck markings for the attackers
  const banners = [], deck = [];
  D.bunkers.forEach((z, i) => {
    for (const side of [-4.6, 4.6]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2), basic(0xffffff, { side: THREE.DoubleSide })); m.position.set(D.OX + 73.55, 4.9, z + side); m.rotation.y = -Math.PI / 2; group.add(m); banners.push([m, i % 2]); }
    const name = twoSided('BUNKER ' + (i + 1), '#e8e2cc', 3.4, 0.7); name.position.set(D.OX + 83.4, 5.9, z); name.rotation.y = Math.PI / 2; group.add(name);
  });
  [-1, 1].forEach((half, i) => {
    const area = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), basic(0xffffff, { transparent: true, opacity: 0.35, depthWrite: false })); area.rotation.x = -Math.PI / 2; area.position.set(D.OX - 178, D.DECK + 0.02, half * 13); group.add(area); deck.push([area, i]);
    for (const z of [9, 21]) { const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.2), basic(0xffffff, { side: THREE.DoubleSide })); flag.position.set(D.OX - 189.6, D.DECK + 2.1, half * z); flag.rotation.y = Math.PI / 2; group.add(flag); deck.push([flag, i]); }
  });
  let names = [], namedFor = '';
  const line = textPlane('WALK PAST THIS LINE TO BOARD', '#ffd966', 12, 1); line.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); line.position.set(D.BOARDING.x - 0.6 + D.OX, D.DECK + 0.03, 0); group.add(line);
  // the big countdown, on both faces of the bridge and out over the bow
  const clockCanvas = document.createElement('canvas'); clockCanvas.width = 512; clockCanvas.height = 192;
  const clockMap = new THREE.CanvasTexture(clockCanvas); clockMap.colorSpace = THREE.SRGBColorSpace;
  for (const [x, y, z, w] of [[-189.5, D.DECK + 5.2, 0, 8], [-165.4, D.DECK + 4.6, 0, 6]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), basic(0xffffff, { map: clockMap, side: THREE.DoubleSide })); m.position.set(D.OX + x, y, z); m.rotation.y = x < -180 ? Math.PI / 2 : -Math.PI / 2; group.add(m);
  }
  let shownClock = '';
  function clockFace(title, value) {
    const text = title + value;
    if (text === shownClock) return;
    shownClock = text;
    const g = clockCanvas.getContext('2d'); g.fillStyle = '#0c1318'; g.fillRect(0, 0, 512, 192);
    g.textAlign = 'center'; g.fillStyle = '#e8d9a8'; g.font = 'bold 40px Arial'; g.fillText(title, 256, 48, 490);
    g.fillStyle = '#fff'; g.font = 'bold 118px Arial'; g.fillText(value, 256, 166, 490); clockMap.needsUpdate = true;
  }
  // landing boats
  const boatShape = mergeParts([
    ['box', 7.2, .25, 3.8, -.2, -.05, 0, 0x4c5557], ['box', 7.4, 1.25, .18, -.2, .55, -1.95, 0x66706f], ['box', 7.4, 1.25, .18, -.2, .55, 1.95, 0x66706f],
    ['box', .25, 1.5, 3.9, -3.85, .6, 0, 0x59625f], ['box', .9, .7, 1.2, -4.3, .3, 0, 0x2c3032], ['box', 7.4, .14, .3, -.2, 1.2, -1.95, 0x2e3436], ['box', 7.4, .14, .3, -.2, 1.2, 1.95, 0x2e3436],
    ['box', 1.1, 1, .12, -3.2, 1.2, -1.2, 0x4a5040], ['rod', .06, 1.6, .06, -3.6, 1.6, 1.5, 0x222222]]);
  // team colour along both sides (not across the inside, where people sit)
  const stripeShape = mergeParts([['box', 2.4, .22, .06, 0, 0, -2.06, 0xffffff], ['box', 2.4, .22, .06, 0, 0, 2.06, 0xffffff]]);
  const boats = D.BOATS.map(() => {
    const boat = new THREE.Group(), hull = new THREE.Mesh(boatShape, vertex()), hinge = new THREE.Group();
    const ramp = new THREE.Mesh(cube, lambert(0x59625f)); ramp.scale.set(0.18, 1.5, 3.7); ramp.position.y = 0.75;
    hinge.position.set(3.55, 0, 0); hinge.add(ramp);
    const stripe = new THREE.Mesh(stripeShape, basic(0xffffff)); stripe.position.set(-1.6, 0.75, 0);
    boat.add(hull, hinge, stripe); group.add(boat);
    return { boat, hinge, stripe };
  });
  const wake = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 6, 4), basic(0xdfe8ea, { transparent: true, opacity: 0.35, depthWrite: false }), 60);
  wake.frustumCulled = false; group.add(wake);
  // other ships out to sea, for scale
  const ship = mergeParts([['box', 40, 5, 9, 0, 2, 0, 0x454d55], ['box', 10, 6, 7, -8, 7, 0, 0x565f67], ['drum', 2.4, 5, 2.4, -6, 12, 0, 0x33383d], ['box', .6, 9, .6, 10, 8, 0, 0x2b2f33]]);
  for (const [x, z] of [[-330, -140], [-380, 60], [-300, 190], [-420, -30]]) { const m = new THREE.Mesh(ship, vertex()); m.position.set(D.OX + x, D.SEA - 0.5, z); group.add(m); }
  const smoke = smokeColumns(group, [[D.OX + 20, 1, -52], [D.OX + 45, 1.5, 66], [D.OX + 104, 3.5, -56], [D.OX + 112, 3.5, 22], [D.OX + 128, 3.5, -8], [D.OX - 190, D.DECK + 9, -8]]);

  return {
    group,
    shops: [{ ...D.SHIP_SHOP, turn: Math.PI / 2 }, { ...D.BUNKER_SHOP, turn: -Math.PI / 2 }],
    update(match, t, eye, fog) {
      const ex = match.ex, att = ALLIANCE[ex.att], def = ALLIANCE[ex.att === 'A' ? 'B' : 'A'];
      for (const [m, i] of banners) m.material.color.set(TEAM[def[i]].color);
      for (const [m, i] of deck) m.material.color.set(TEAM[att[i]].color);
      if (namedFor !== ex.att) {
        namedFor = ex.att;
        for (const n of names) group.remove(n);
        names = att.map((team, i) => { const m = twoSided(TEAM[team].name + ' AREA', TEAM[team].css, 7, 1.1); m.position.set(D.OX - 189.5, D.DECK + 3.1, (i ? 1 : -1) * 15); m.rotation.y = Math.PI / 2; group.add(m); return m; });
      }
      const secs = Math.ceil(ex.t);
      clockFace(ex.p === 'ship' ? 'PREPARE · ROUND ' + ex.r : ex.p === 'intro' ? 'D-DAY' : ex.p === 'board' ? 'BOARD THE BOATS' : ex.p === 'crossing' ? 'LANDING IN' : ex.p === 'battle' ? 'BEACH MUST HOLD' : 'D-DAY',
        ex.p === 'wait' || ex.p === 'final' || ex.p === 'results' ? '—' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
      for (let i = 0; i < guns.length; i++) {
        const s = D.STATIONS[i], m = guns[i];
        const user = match.units.find((u) => !u.out && Math.hypot(u.x - s.x, u.z - s.z) < 1.7 && Math.abs(u.y - s.y) < 1.2);
        if (user) m.rotation.y = user.isPlayer ? Math.atan2(-eye.fx, -eye.fz) + Math.PI : user.dir;
      }
      const k = ex.p === 'crossing' ? 1 - ex.t / TIMES.crossing : ['battle', 'results', 'final'].includes(ex.p) ? 1 : 0;
      let puff = 0;
      boats.forEach((b, i) => {
        const at = D.boatAt(i, k);
        b.boat.position.set(at.x, at.y + Math.sin(t * 2.1 + i * 2) * (k < 1 ? 0.08 : 0), at.z);
        b.boat.rotation.set(Math.sin(t * 1.3 + i) * (k < 1 ? 0.02 : 0), 0, Math.sin(t * 1.7 + i) * (k < 1 ? 0.025 : 0));
        b.hinge.rotation.z = k >= 1 ? -1.85 : 0;
        b.stripe.material.color.set(TEAM[att[i >> 1]].color);
        if (k > 0 && k < 1) for (let j = 0; j < 15; j++) {
          const back = (t * 1.6 + j / 15) % 1;
          dummy.position.set(at.x - 4.4 - back * 12, D.SEA + 0.05, at.z + (j % 2 ? 1 : -1) * (1 + back * 3)); dummy.rotation.set(0, 0, 0); dummy.scale.set(1 + back * 2.5, 0.2, 0.6 + back); dummy.updateMatrix(); wake.setMatrixAt(puff++, dummy.matrix);
        }
      });
      wake.count = puff; wake.instanceMatrix.needsUpdate = true;
      const sp = sea.attributes.position;
      for (let i = 0; i < sp.count; i++) sp.array[i * 3 + 1] = base[i * 3 + 1] + Math.sin(base[i * 3] * 0.18 + t * 1.4) * 0.12 + Math.sin(base[i * 3 + 2] * 0.23 + t) * 0.1;
      sp.needsUpdate = true;
      foam.forEach((m, i) => { const w = (t * 0.16 + i / 3) % 1; m.position.set(D.OX - 16 + w * 16, Math.max(D.SEA + 0.25, D.zone.ground(D.OX - 16 + w * 16, 0) + 0.06), 0); m.material.opacity = 0.4 * Math.sin(w * Math.PI); });
      for (const b of blocks) b.visible = Math.hypot(b.userData.centre.x - eye.x, b.userData.centre.z - eye.z) < fog + 60;
      smoke(t);
    }
  };
}

// ---------------------------------------------------------------- THE CITY
function buildCity(scene) {
  const group = new THREE.Group(); scene.add(group);
  // streets, pavements and the ramps down
  const flat = [], slope = [], quad = (x0, x1, z0, z1, y0, y1, color) => { // y0 at x0, y1 at x1
    const c = tint.set(color);
    for (const [x, y, z] of [[x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x0, y0, z0], [x1, y1, z1], [x1, y1, z0]]) { flat.push(C.CX + x, y, z); slope.push(c.r, c.g, c.b); }
  };
  // ground in strips, leaving out the holes
  const cuts = [-C.HALF - 8, C.HALF + 8, ...C.pits.flatMap((p) => [p.x0, p.x1])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const x0 = cuts[i], x1 = cuts[i + 1];
    if (x1 - x0 < 0.1) continue;
    const holes = C.pits.filter((p) => p.x0 < x1 - 0.05 && p.x1 > x0 + 0.05).sort((a, b) => a.z0 - b.z0);
    let z = -C.HALF - 8;
    for (const h of holes) { if (h.z0 > z) quad(x0, x1, z, h.z0, 0, 0, 0x2a2c2f); z = Math.max(z, h.z1); }
    quad(x0, x1, z, C.HALF + 8, 0, 0, 0x2a2c2f);
  }
  for (const p of C.pits) quad(p.x0, p.x1, p.z0, p.z1, !p.ramp ? C.DEEP : p.ramp === '-x' ? 0 : C.DEEP, !p.ramp ? C.DEEP : p.ramp === '-x' ? C.DEEP : 0, 0x34363a);
  for (let x = -80; x <= 80; x += 40) for (let z = -80; z <= 80; z += 40) if (!(Math.abs(x - 40) < 1 && (z === 40 || z === 0)) && !(x === -40 && z === -40)) quad(x - 15, x + 15, z - 15, z + 15, 0.012, 0.012, x === 0 && z === 0 ? 0x4a4436 : 0x45464a);
  for (const a of [-60, -20, 20, 60]) for (let b = -92; b <= 92; b += 8) { if (!C.pits.some((p) => a > p.x0 - 1 && a < p.x1 + 1 && b > p.z0 - 4 && b < p.z1 + 4)) quad(a - 0.12, a + 0.12, b, b + 3, 0.02, 0.02, 0x9a8f5a); quad(b, b + 3, a - 0.12, a + 0.12, 0.02, 0.02, 0x9a8f5a); }
  const land = new THREE.BufferGeometry();
  land.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3)); land.setAttribute('color', new THREE.Float32BufferAttribute(slope, 3)); land.computeVertexNormals();
  group.add(new THREE.Mesh(land, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  // walls round the holes, and lights down there
  const sides = [];
  const inPit = (x, z) => C.groundAt(C.CX + x, z) < -0.05;
  for (const p of C.pits) {
    for (const z of [p.z0, p.z1]) if (!inPit((p.x0 + p.x1) / 2, z === p.z0 ? z - 0.3 : z + 0.3)) sides.push([(p.x0 + p.x1) / 2, z, p.x1 - p.x0, 0.1]);
    for (const x of [p.x0, p.x1]) if (!inPit(x === p.x0 ? x - 0.3 : x + 0.3, (p.z0 + p.z1) / 2) && !(p.ramp === (x === p.x0 ? '-x' : '+x'))) sides.push([x, (p.z0 + p.z1) / 2, 0.1, p.z1 - p.z0]);
  }
  instances(group, cube, lambert(0x4a4a46), sides, ([x, z, w, d], o) => { o.position.set(C.CX + x, C.DEEP / 2 - 0.1, z); o.scale.set(w, -C.DEEP, d); });
  const bulbs = [[32, 40], [48, 40], [40, 50], [-48, -40], [-40, -40], [-32, -40], [32, -2], [48, -2]];
  instances(group, cube, basic(0xffd9a0), bulbs, ([x, z], o) => { o.position.set(C.CX + x, -0.3, z); o.scale.set(1.2, 0.12, 0.25); });
  const blocks = drawBoxes(group, C.zone.boxes, 50);
  const panes = (lit) => C.windows.filter((w) => w[4] === lit);
  const pane = new THREE.PlaneGeometry(1.3, 1.5);
  const windows = [];
  for (const [lit, color] of [[0, 0x18242e], [1, 0xffd27a]]) {
    for (const list of bySector(panes(lit).map((w) => ({ x: w[0], z: w[2], w })), 80).values()) {
      const m = instances(group, pane, basic(color, { side: THREE.DoubleSide }), list, ({ w }, o) => { o.position.set(w[0], w[1], w[2]); o.rotation.y = w[3] ? 0 : Math.PI / 2; });
      m.userData.centre = new THREE.Vector3(list[0].x, 0, list[0].z); windows.push(m);
    }
  }
  for (const s of C.signs) { const m = twoSided(s.text, s.tint, Math.min(9, 1.2 + s.text.length * 0.5), 1.1); m.position.set(s.x, s.y, s.z); m.rotation.y = s.turn; group.add(m); }
  instances(group, cube, basic(0xffe2a8), C.lamps.filter((l) => l.works), (l, o) => { o.position.set(l.x - 0.5, 4.6, l.z); o.scale.set(1.1, 0.18, 0.4); });
  instances(group, cube, lambert(0x24272b), C.lamps.filter((l) => !l.works), (l, o) => { o.position.set(l.x - 0.4, 4.35, l.z); o.rotation.z = 0.7; o.scale.set(1.1, 0.18, 0.4); });
  const pool = new THREE.CircleGeometry(3.6, 14); pool.rotateX(-Math.PI / 2);
  instances(group, pool, basic(0xffc978, { transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending }), C.lamps.filter((l) => l.works), (l, o) => o.position.set(l.x - 1, 0.05, l.z));
  const tuft = mergeParts([['cone', .5, 1, .5, 0, .45, 0, 0x4d6a34], ['cone', .35, .8, .35, .3, .35, .1, 0x5b7a3a, 0, 0, -.4], ['cone', .35, .7, .35, -.25, .3, -.15, 0x3f5a2e, 0, 0, .4]]);
  instances(group, tuft, vertex(), C.plants, ([x, z, s], o) => { o.position.set(x, 0, z); o.scale.setScalar(s); o.rotation.y = x * 7; });
  const carShape = mergeParts([['box', 1.9, .6, 4.1, 0, .65, 0, 0xffffff], ['box', 1.75, .55, 2, 0, 1.2, -.25, 0xbfc4c8], ['box', 1.78, .35, 1.7, 0, 1.22, -.25, 0x1a242c],
    ...[-1, 1].flatMap((x) => [-1.35, 1.35].map((z) => ['drum', .68, .26, .68, x * .93, .34, z, 0x141414, 0, 0, 1.5708])), ['box', 1.4, .14, .08, 0, .7, 2.07, 0x222222]]);
  instances(group, carShape, vertex(), C.cars, (c, o) => { o.position.set(c.x, c.y, c.z); o.rotation.y = c.turn; return c.color; });
  // the safe zone: a fire in a drum and a ring of light
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 7), basic(0xff8a20, { transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); fire.position.set(C.CX + 3, 1.5, 3); group.add(fire);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1, 10), lambert(0x4a2f22)); drum.position.set(C.CX + 3, 0.5, 3); group.add(drum);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(12, 30), basic(0xffb060, { transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending })); glow.rotation.x = -Math.PI / 2; glow.position.set(C.CX, 0.06, 0); group.add(glow);
  const smoke = smokeColumns(group, [[C.CX + 62, 0, 74], [C.CX - 74, 0, -18], [C.CX + 20, 0, -62], [C.CX - 22, 0, 60], [C.CX + 3, 1.6, 3]], 0x2c2c30);
  return {
    group,
    shops: [{ ...C.CITY_SHOP, turn: Math.PI / 2 }],
    update(match, t, eye, fog, vr) {
      const range = fog + (vr ? 20 : 40);
      for (const b of blocks) b.visible = b.userData.tower ? true : Math.hypot(b.userData.centre.x - eye.x, b.userData.centre.z - eye.z) < range;
      for (const w of windows) w.visible = Math.hypot(w.userData.centre.x - eye.x, w.userData.centre.z - eye.z) < range + 20;
      fire.scale.set(1, 0.85 + Math.sin(t * 13) * 0.12 + Math.sin(t * 29) * 0.08, 1); glow.material.opacity = 0.09 + Math.sin(t * 7) * 0.012;
      smoke(t);
    }
  };
}

// ---------------------------------------------------------------- THE DEAD
// five kinds, each with its own shape and way of moving: [body, arm, leg, shoulder, hip]
const RED = 0xd8352a, EYE = 0xf4e26a, DARK = 0x14110f;
const eyes = (y, z, w, color = EYE) => [['ball', .07, .06, .04, -w, y, z, color], ['ball', .07, .06, .04, w, y, z, color]];
const BODIES = [
  { body: [['box', .55, .62, .32, 0, 1.05, 0, 0x5f6b52], ['box', .5, .2, .3, 0, .68, 0, 0x3d3a30], ['ball', .36, .38, .34, .03, 1.52, .06, 0x8fa37a], ...eyes(1.55, .22, .07), ['box', .16, .06, .04, .02, 1.41, .22, DARK], ['box', .14, .3, .02, .1, 1.1, .17, 0x6a2a22]],
    arm: [['rod', .16, .42, .16, 0, -.2, 0, 0x5f6b52], ['rod', .12, .36, .12, 0, -.55, 0, 0x8fa37a], ['ball', .16, .13, .18, 0, -.75, 0, 0x8fa37a]], leg: [['rod', .2, .62, .2, 0, -.31, 0, 0x3d3a30], ['box', .18, .1, .32, 0, -.62, .06, DARK]], shoulder: [.36, 1.3], hip: [.16, .66] },
  { body: [['box', .4, .6, .26, 0, 1.05, .05, 0x8a4a3a, .35], ['ball', .3, .34, .3, 0, 1.46, .26, 0xb08a78], ...eyes(1.49, .4, .06, RED), ['box', .14, .09, .04, 0, 1.36, .4, DARK], ['box', .42, .12, .28, 0, .72, 0, 0x2b2b33]],
    arm: [['rod', .11, .5, .11, 0, -.24, 0, 0xb08a78], ['rod', .09, .44, .09, 0, -.68, .04, 0xb08a78], ['cone', .14, .22, .14, 0, -.96, .06, 0x2a1a16, 3.14]], leg: [['rod', .15, .66, .15, 0, -.33, 0, 0x2b2b33], ['box', .13, .08, .3, 0, -.66, .07, 0x4a3a30]], shoulder: [.29, 1.3], hip: [.13, .7] },
  { body: [['ball', 1.2, 1.15, .85, 0, 1.62, 0, 0x4d5a58], ['box', .8, .5, .55, 0, 1.06, 0, 0x33302a], ['ball', .42, .38, .4, 0, 2.28, .22, 0x77857a], ...eyes(2.3, .43, .09, RED), ['box', .3, .09, .06, 0, 2.16, .42, DARK], ['ball', .5, .42, .5, -.45, 2.08, -.1, 0x66736c], ['ball', .38, .34, .38, .5, 2.02, -.12, 0x66736c]],
    arm: [['ball', .5, .5, .5, 0, 0, 0, 0x4d5a58], ['rod', .36, .7, .36, 0, -.38, 0, 0x77857a], ['rod', .46, .6, .46, 0, -.96, .06, 0x77857a], ['ball', .46, .4, .48, 0, -1.34, .1, 0x566058]], leg: [['rod', .42, .82, .44, 0, -.4, 0, 0x33302a], ['box', .42, .16, .54, 0, -.84, .08, DARK]], shoulder: [.76, 1.9], hip: [.3, .88] },
  { body: [['box', .5, .3, .8, 0, .36, -.05, 0x6a5a7a], ['ball', .32, .3, .32, 0, .5, .48, 0xa89ab0], ...eyes(.53, .63, .06), ['box', .18, .07, .05, 0, .4, .63, DARK], ['rod', .05, .3, .05, 0, .55, -.1, 0xd8d0c0, .5], ['rod', .05, .24, .05, 0, .53, -.34, 0xd8d0c0, .5]],
    arm: [['rod', .12, .4, .12, .14, -.06, 0, 0xa89ab0, 0, 0, 1.1], ['rod', .09, .36, .09, .34, -.26, .06, 0xa89ab0, -.3], ['ball', .16, .08, .2, .34, -.42, .14, 0x77687f]], leg: [['rod', .14, .4, .14, .1, -.05, -.08, 0x4a3f55, 0, 0, 1], ['rod', .11, .34, .11, .26, -.22, -.14, 0x4a3f55]], shoulder: [.24, .46], hip: [.22, .34] },
  { body: [['box', .66, .66, .4, 0, 1.12, 0, 0x4d535a], ['box', .5, .3, .1, 0, 1.22, .24, 0x8c949c], ['box', .56, .14, .36, 0, .74, 0, 0x2e3236], ['ball', .36, .36, .34, 0, 1.6, .04, 0x8fa37a], ['ball', .46, .3, .46, 0, 1.76, .02, 0x6a727a], ['box', .44, .08, .06, 0, 1.64, .23, 0x2e3236], ...eyes(1.56, .21, .07, RED), ['ball', .34, .26, .36, -.44, 1.44, 0, 0x8c949c], ['ball', .34, .26, .36, .44, 1.44, 0, 0x8c949c]],
    arm: [['rod', .2, .44, .2, 0, -.22, 0, 0x4d535a], ['box', .2, .34, .2, 0, -.58, 0, 0x8c949c], ['ball', .18, .15, .2, 0, -.82, 0, 0x8fa37a]], leg: [['rod', .24, .62, .24, 0, -.31, 0, 0x2e3236], ['box', .22, .24, .12, 0, -.34, .14, 0x8c949c], ['box', .24, .14, .36, 0, -.62, .06, 0x1c1e20]], shoulder: [.46, 1.38], hip: [.19, .66] }
];
function buildDead(scene) {
  const material = vertex(), body = new THREE.Object3D(), part = new THREE.Object3D();
  body.add(part);
  const kinds = BODIES.map((s) => {
    const make = (geo, count) => { const m = new THREE.InstancedMesh(geo, material, count); m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
    return { s, body: make(mergeParts(s.body), 44), arms: [-1, 1].map((i) => make(mergeParts(s.arm, i), 44)), legs: [-1, 1].map((i) => make(mergeParts(s.leg, i), 44)), n: 0 };
  });
  function update(list, t) {
    for (const k of kinds) k.n = 0;
    for (const z of list || []) {
      const k = kinds[z.type], i = k.n++, s = k.s, id = z.id;
      if (i >= 44) continue;
      const fall = z.dead ? Math.min(1, (1.4 - z.dead) * 2.6) : 0, go = z.dead || z.swing > 0 ? 0 : 1;
      const pace = [3.6, 11, 2.6, 13, 4.2][z.type], step = Math.sin(t * pace + id) * go;
      const lurch = z.type === 0 ? Math.sin(t * pace + id) * 0.09 : z.type === 2 ? step * 0.06 : z.type === 3 ? step * 0.12 : 0;
      body.position.set(z.x, z.y + (z.type === 1 ? Math.abs(step) * 0.1 : 0) - fall * 0.2, z.z);
      body.rotation.set(-fall * 1.45 + (z.type === 1 ? 0.2 : 0), z.dir, lurch, 'YXZ');
      body.scale.setScalar(z.dead && z.dead < 0.3 ? z.dead / 0.3 : 1);
      body.updateMatrixWorld(true);
      const put = (mesh, x, y, rx, rz = 0, ry = 0) => { part.position.set(x, y, 0); part.rotation.set(rx, ry, rz); part.updateMatrixWorld(true); mesh.setMatrixAt(i, part.matrixWorld); };
      put(k.body, 0, 0, 0);
      if (z.hit > 0) part.position.z = -0.05;
      for (const n of [0, 1]) {
        const side = n ? 1 : -1;
        let reach = [-1.35, 0.5, -0.25, 0, -0.9][z.type] + step * side * [0.15, 1.2, 0.35, 0, 0.3][z.type];
        if (z.swing > 0) reach = z.type === 3 ? -0.7 : -2.4 + Math.sin(z.swing * 7) * 0.9; // the blow
        put(k.arms[n], side * s.shoulder[0], s.shoulder[1], z.type === 3 ? step * side * 0.6 + (z.swing > 0 ? -0.8 : 0) : reach, 0, 0);
        put(k.legs[n], side * s.hip[0], s.hip[1], z.type === 3 ? -step * side * 0.6 : -step * side * [0.35, 0.9, 0.35, 0, 0.35][z.type]);
      }
    }
    for (const k of kinds) for (const m of [k.body, ...k.arms, ...k.legs]) { m.count = Math.min(44, k.n); m.instanceMatrix.needsUpdate = true; }
  }
  return { update };
}

// ---------------------------------------------------------------- skies
const look = (sky, near, far, hemi, sun, more) => ({ sky: new THREE.Color(sky), near, far, hemi, sun, rain: 0, snow: 0, storm: 0, dome: 0.8, ...more });
const DDAY_SKIES = [
  look(0x8b95a0, 25, 260, 1.9, 1.2, { dome: new THREE.Color(3.1, 3.3, 3.6) }), // a foggy morning
  look(0x5d6874, 20, 230, 1.6, 0.8, { rain: 0.7, dome: new THREE.Color(2, 2.15, 2.4) }), // rain
  look(0x303744, 15, 210, 1.35, 0.6, { rain: 1, storm: 1, dome: new THREE.Color(1.05, 1.15, 1.35) }), // storm
  look(0x9a6f58, 30, 300, 1.75, 1.35, { dome: new THREE.Color(3.6, 2.4, 1.8) }) // a smoky evening
];
const NIGHT = look(0x1d2738, 16, 105, 2.2, 1.0, { dome: 0.6 });

export function createModeView(scene) {
  let dday = null, city = null, dead = null, shopMarks = [];
  const markShops = (built) => { // a sign over each supply counter
    for (const s of built.shops) { const m = twoSided('SUPPLY SHOP', '#ffd966', 2.6, 0.55); m.position.set(s.x, s.y + 2.4, s.z); m.rotation.y = s.turn; built.group.add(m); shopMarks.push(m); }
    return built;
  };
  const view = {
    sky(match) {
      if (match.mode === 'DDAY') return DDAY_SKIES[Math.max(0, (match.ex.r || 1) - 1) % 4];
      if (match.mode === 'ZOMBIE') return match.ex.r > 20 ? { ...NIGHT, sky: new THREE.Color(0x1c1014), storm: 1, rain: 0.4 } : match.ex.r % 5 === 0 && match.ex.r ? { ...NIGHT, rain: 0.6, storm: 0.6 } : NIGHT;
      return null;
    },
    prepare(mode) { // build the map while the loading screen is up
      if (mode === 'DDAY') dday ||= markShops(buildDDay(scene));
      if (mode === 'ZOMBIE') { city ||= markShops(buildCity(scene)); dead ||= buildDead(scene); }
    },
    update(match, time, eye, vr) {
      const mode = match.mode;
      view.prepare(mode);
      if (dday) dday.group.visible = mode === 'DDAY';
      if (city) city.group.visible = mode === 'ZOMBIE';
      const sky = view.sky(match), fog = sky?.far || 0;
      if (sky) { scene.fog.near = sky.near; scene.fog.far = sky.far; }
      if (mode === 'DDAY') dday.update(match, time, eye, fog);
      if (mode === 'ZOMBIE') city.update(match, time, eye, fog, vr);
      dead?.update(mode === 'ZOMBIE' ? match.zombies : [], time);
    }
  };
  return view;
}
