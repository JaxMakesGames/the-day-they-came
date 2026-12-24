// Detailed models built in code, with generated textures (no files to load).
import * as THREE from 'three';
function texture(base, streak, n) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = streak;
  for (let i = 0; i < n; i++) { const y = (i * 37) % 128, x = (i * 53) % 128; g.globalAlpha = 0.15 + (i % 5) * 0.08; g.beginPath(); g.moveTo(x - 40, y); g.lineTo(x + 40, y + (i % 3) - 1); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let T;
export function model(id) {
  T ||= { steel: texture('#565c62', '#c8ced4', 220), black: texture('#24272a', '#777d84', 120), wood: texture('#6b4022', '#2a1408', 260),
    olive: texture('#4d5634', '#1f2414', 300), brass: texture('#b08a35', '#ffe6a0', 90),
    poly: texture('#2b2d30', '#55595e', 400), frag: texture('#6a6142', '#2f2a18', 320), yellow: texture('#c9a520', '#4a3a08', 180), red: texture('#9a2a20', '#3a0a06', 60) };
  const g = new THREE.Group();
  const add = (geo, kind, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const metal = kind === 'steel' || kind === 'black' || kind === 'brass';
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: T[kind], metalness: metal ? 0.35 : 0.05, roughness: metal ? 0.38 : 0.8, emissive: 0x111111 }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  const box = (w, h, d, k, x, y, z, rx) => add(new THREE.BoxGeometry(w, h, d), k, x, y, z, rx);
  const tube = (r, len, k, x, y, z, rx = Math.PI / 2) => add(new THREE.CylinderGeometry(r, r, len, 14), k, x, y, z, rx);
  const ring = (r, t, k, x, y, z, ry = 0, rx = 0) => add(new THREE.TorusGeometry(r, t, 8, 18), k, x, y, z, rx, ry);
  // a flat shape drawn from the side (u = forward, v = up) and given thickness
  const plate = (points, width, kind, holes = [], parent = g) => {
    const path = (list, P) => new P(list.map(([u, v]) => new THREE.Vector2(u, v)));
    const shape = path(points, THREE.Shape);
    shape.holes = holes.map((h) => path(h, THREE.Path));
    const m = add(new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.002, bevelSegments: 1 }), kind, -width / 2, 0, 0, 0, Math.PI / 2);
    const uv = m.geometry.attributes.uv; // extrusions measure in metres: repeat the texture so it stays sharp
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 8);
    parent.add(m);
    return m;
  };
  const group = (name) => { const x = new THREE.Group(); g.add(x); g.userData[name] = x; return x; };
  if (id === 'rifle') { // traced from the reference side view, in picture pixels
    const k = 0.000492, at = (list) => list.map(([x, y]) => [(x - 665) * k, (590 - y) * k]);
    const part = (list, w, kind, holes = [], parent) => plate(at(list), w, kind, holes.map(at), parent);
    const bar = (x1, x2, y, r, kind) => tube(r * k, (x2 - x1) * k, kind, 0, (590 - y) * k, -((x1 + x2) / 2 - 665) * k);
    part([[132,350],[155,343],[243,343],[260,340],[440,340],[450,353],[590,355],[590,420],[500,438],[405,445],[390,492],[330,495],[240,525],[235,495],[180,510],[140,565],[132,565]], 0.042, 'poly', [[[165,465],[180,432],[230,412],[285,420],[280,445],[240,470],[185,478]]]);
    part([[590,343],[625,335],[1030,335],[1030,430],[590,430]], 0.05, 'steel');
    part([[605,428],[1025,428],[1000,470],[1000,540],[865,558],[855,500],[735,500],[730,540],[660,520],[650,480],[610,462]], 0.046, 'black');
    part([[725,500],[862,500],[868,566],[730,568]], 0.016, 'black', [[[746,512],[848,505],[858,540],[836,556],[760,556],[744,535]]]);
    part([[768,505],[792,505],[780,525],[783,548],[771,546],[765,525]], 0.008, 'steel');
    part([[655,505],[730,505],[725,565],[700,590],[715,610],[690,620],[655,690],[665,698],[565,672],[660,530]], 0.034, 'poly');
    part([[655,335],[665,290],[680,285],[690,250],[720,243],[760,252],[1015,272],[1032,290],[1032,335]], 0.024, 'black', [[[768,290],[1003,290],[1003,320],[775,320]]]);
    part([[1420,372],[1425,345],[1485,258],[1515,258],[1518,372]], 0.018, 'black', [[[1442,348],[1478,292],[1498,295],[1498,348]]]);
    const mag = group('mag');
    part([[868,545],[978,540],[1000,660],[1030,742],[918,778],[890,700],[875,620]], 0.028, 'steel', [], mag);
    for (const o of [22, 48, 74]) part([[868+o,556],[874+o,556],[890+o,660],[922+o,752],[915+o,755],[884+o,662]], 0.032, 'black', [], mag);
    bar(1032, 1075, 393, 55, 'steel'); part([[1075,333],[1405,333],[1405,455],[1075,455]], 0.056, 'poly');
    for (let x = 1080; x < 1400; x += 42) {
      part([[x,310],[x+24,310],[x+24,333],[x,333]], 0.03, 'black'); part([[x,455],[x+24,455],[x+24,478],[x,478]], 0.03, 'black');
      for (const y of [346, 441]) add(new THREE.CylinderGeometry(12 * k, 12 * k, 0.061, 10), 'black', 0, (590 - y) * k, -(x + 16 - 665) * k, 0, 0, Math.PI / 2);
    }
    part([[680,380],[797,380],[797,410],[680,410]], 0.058, 'black');
    bar(1405, 1640, 393, 18, 'steel'); bar(1640, 1795, 393, 23, 'steel'); bar(1795, 1860, 393, 25, 'black');
    const fx = -(1263 - 665) * k;
    tube(32 * k, 222 * k, 'poly', 0, (590 - 590) * k, fx, 0);
    for (let y = 510; y < 690; y += 30) ring(33 * k, 0.002, 'black', 0, (590 - y) * k, fx, 0, Math.PI / 2);
  } else if (id === 'pistol') {
    plate([[-.055,.068],[-.05,.11],[-.035,.118],[.134,.118],[.141,.11],[.141,.068]], 0.031, 'black');
    for (const u of [-.045,-.036,-.027,-.018, .072,.085,.098,.111]) plate([[u,.076],[u+.004,.076],[u+.009,.108],[u+.005,.108]], 0.0355, 'steel');
    plate([[-.055,.066],[.139,.066],[.139,.047],[.064,.043],[.062,.012],[.018,.01],[.008,.026],[-.004,-.058],[-.056,-.052],[-.043,.018],[-.066,.06]], 0.028, 'poly', [[[.012,.042],[.052,.042],[.051,.021],[.019,.019]]]);
    plate([[-.04,.02],[-.002,.02],[-.01,-.045],[-.049,-.043]], 0.033, 'poly'); // textured grip panel
    plate([[.022,.042],[.03,.042],[.026,.03],[.031,.022],[.025,.022],[.02,.032]], 0.008, 'black');
    for (let u = .072; u < .13; u += .016) plate([[u,.038],[u+.009,.038],[u+.009,.047],[u,.047]], 0.024, 'poly');
    box(0.02, 0.011, 0.012, 'black', 0, 0.123, 0.04); box(0.007, 0.012, 0.012, 'steel', 0, 0.123, -0.128);
    tube(0.0085, 0.004, 'steel', 0, 0.095, -0.143); tube(0.006, 0.006, 'black', 0, 0.095, -0.1435); tube(0.006, 0.004, 'steel', 0, 0.077, -0.142);
    box(0.036, 0.016, 0.03, 'steel', 0, 0.1, -0.035); // ejection port
    plate([[-.05,-.056],[.002,-.062],[.001,-.075],[-.052,-.069]], 0.034, 'black', [], group('mag'));
  } else if (id === 'grenade') { // segmented body, coloured neck bands, lever and pull ring
    const cz = -0.02, cy = 0.07;
    add(new THREE.SphereGeometry(0.04, 14, 10), 'frag', 0, cy, cz).scale.set(1, 1.25, 1);
    [[-.04,.031],[-.02,.042],[0,.046],[.02,.043],[.038,.033]].forEach(([y, r]) => {
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add(new THREE.BoxGeometry(r * 0.66, 0.0175, 0.01), 'frag', Math.sin(a) * r, cy + y, cz + Math.cos(a) * r, 0, a); }
    });
    add(new THREE.CylinderGeometry(0.018, 0.033, 0.022, 14), 'frag', 0, cy + 0.056, cz);
    tube(0.0195, 0.008, 'yellow', 0, cy + 0.068, cz, 0); tube(0.017, 0.004, 'red', 0, cy + 0.074, cz, 0);
    tube(0.012, 0.026, 'steel', 0, cy + 0.089, cz, 0); box(0.042, 0.016, 0.022, 'steel', 0.008, cy + 0.107, cz);
    [[.033,.095,.6],[.047,.068,.3],[.054,.033,.1],[.055,-.004,-.05]].forEach(([x, y, lean]) => add(new THREE.BoxGeometry(0.006, 0.04, 0.016), 'steel', x, cy + y, cz, 0, 0, lean));
    ring(0.027, 0.0028, 'steel', -0.002, cy + 0.076, cz + 0.026); g.userData.pin = group('pin'); g.userData.pin.add(g.children[g.children.length - 2]);
  } else if (id === 'scope') {
    tube(0.028, 0.14, 'black', 0, 0, 0); tube(0.04, 0.05, 'black', 0, 0, -0.09); ring(0.047, 0.006, 'steel', 0, 0, 0.078);
    tube(0.012, 0.03, 'steel', 0, 0.036, 0, 0); for (const z of [-0.045, 0.045]) box(0.02, 0.03, 0.018, 'steel', 0, -0.032, z);
  } else if (id === 'armour') {
    for (const z of [-0.13, 0.11]) { box(0.36, 0.34, 0.035, 'olive', 0, 0, z); box(0.26, 0.2, 0.02, 'black', 0, 0.03, z + Math.sign(z) * 0.026); }
    for (const x of [-0.12, 0.12]) box(0.075, 0.035, 0.25, 'olive', x, 0.175, -0.01);
    for (const x of [-0.18, 0.18]) box(0.025, 0.16, 0.24, 'black', x, -0.07, -0.01);
    for (const x of [-0.11, 0, 0.11]) { box(0.085, 0.11, 0.045, 'olive', x, -0.11, -0.165); box(0.088, 0.02, 0.05, 'black', x, -0.055, -0.166); box(0.012, 0.012, 0.006, 'brass', x, -0.065, -0.195); }
  } else if (id === 'helmet') {
    add(new THREE.SphereGeometry(0.13, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 'olive', 0, 0, 0); ring(0.132, 0.011, 'olive', 0, 0, 0, 0, Math.PI / 2);
    box(0.265, 0.018, 0.02, 'black', 0, 0.045, -0.115); for (const x of [-0.11, 0.11]) box(0.012, 0.1, 0.015, 'black', x, -0.05, 0);
  } else { // ammunition crate and magazines
    box(0.16, 0.08, 0.1, 'olive', 0, 0, 0); box(0.168, 0.012, 0.108, 'black', 0, 0.046, 0);
    for (let i = 0; i < 4; i++) { tube(0.012, 0.07, 'brass', -0.052 + i * 0.035, 0.085, 0, 0); tube(0.006, 0.02, 'steel', -0.052 + i * 0.035, 0.13, 0, 0); }
  }
  return g;
}
export function flagModel(color) {
  const g = new THREE.Group();
  const add = (geo, c, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, fog: false })); m.position.set(x, y, z); g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), 0x8a7a5a, 0, 1.3, 0);
  add(new THREE.SphereGeometry(0.09, 10, 8), 0xd9b24a, 0, 2.65, 0);
  const cloth = new THREE.PlaneGeometry(1, 0.65, 8, 1), p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 7) * 0.07);
  add(cloth, color, 0.52, 2.2, 0); add(new THREE.CircleGeometry(0.16, 16), 0x111111, 0.52, 2.2, 0.09);
  return g;
}
