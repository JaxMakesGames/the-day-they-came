import * as THREE from 'three';
import { terrain, boxes, BASES, campfires } from './world.js';
import { createScenery, bySector } from './scenery.js';
import { TEAMS, TEAM, local } from './teams.js';

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x161c26);
  scene.fog = new THREE.Fog(0x161c26, 10, 105);
  scene.add(new THREE.HemisphereLight(0x8fa6d0, 0x3a2f22, 1.45));
  const sun = new THREE.DirectionalLight(0x8fa2ce, 0.9);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  // Ground in tiles that use the same height function as collision. Off-screen tiles are not drawn.
  const ground = new THREE.MeshLambertMaterial({ vertexColors: true }), c = new THREE.Color();
  const tints = TEAMS.map((t) => [t, new THREE.Color(TEAM[t].color)]), mud = new THREE.Color(0x4f3f2c);
  const tiles = [];
  for (let tx = -440; tx < 40; tx += 40) for (let tz = -240; tz < 240; tz += 40) {
    // detail only where it is needed: the old battlefield, then trenches and craters, then open ground
    let dips = 0;
    for (let x = tx + 1; x < tx + 40; x += 2.5) for (let z = tz + 1; z < tz + 40; z += 2.5) if (terrain(x, z) < -0.6) dips++;
    const detail = tx >= -40 && tz >= -80 && tz < 80 ? 56 : dips > 3 ? 32 : 16;
    const geo = new THREE.PlaneGeometry(40, 40, detail, detail);
    geo.rotateX(-Math.PI / 2); geo.translate(tx + 20, 0, tz + 20);
    const p = geo.attributes.position, colors = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = terrain(x, z);
      p.setY(i, h);
      c.set(x > 24 ? 0x8f7c55 : h < -0.3 ? 0x6b5232 : h > 1 ? 0x6f7a45 : x < -10 ? 0xa49360 : 0xcfb67e);
      // patches of churned mud and scorched earth on the new ground
      const patch = Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.sin(z * 0.13 + Math.sin(x * 0.05) * 3);
      if ((x < -48 || Math.abs(z) > 85) && patch > 0.25 && x < 20) c.lerp(mud, Math.min(1, (patch - 0.25) * 2));
      c.multiplyScalar(0.93 + 0.07 * Math.sin(x * 3.1) * Math.sin(z * 2.3));
      for (const [team, tint] of tints) c.lerp(tint, 0.55 * Math.max(0, 1 - Math.hypot(x - BASES[team].x, z - BASES[team].z) / 22));
      c.multiplyScalar(h < -0.3 ? 0.52 : 0.72);
      colors.push(c.r, c.g, c.b);
    }
    // a short skirt round each tile hides any gap against a neighbour with less detail
    const index = Array.from(geo.index.array), pos = Array.from(p.array), n = detail + 1;
    for (const edge of [(i) => i, (i) => n * (n - 1) + i, (i) => i * n, (i) => i * n + n - 1]) for (let i = 0; i < n; i++) {
      const v = edge(i), base = pos.length / 3;
      pos.push(pos[v * 3], pos[v * 3 + 1] - 2.5, pos[v * 3 + 2]); colors.push(colors[v * 3], colors[v * 3 + 1], colors[v * 3 + 2]);
      if (i) { const w = edge(i - 1); index.push(w, v, base, w, base, base - 1, v, w, base, base, w, base - 1); }
    }
    geo.computeVertexNormals();
    const normals = Array.from(geo.attributes.normal.array);
    for (let i = normals.length; i < pos.length; i += 3) normals.push(0, 1, 0);
    const land = new THREE.BufferGeometry();
    land.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    land.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    land.setIndex(index);
    geo.dispose();
    const tile = new THREE.Mesh(land, ground);
    tile.userData.centre = new THREE.Vector3(tx + 20, 0, tz + 20);
    scene.add(tile); tiles.push(tile);
  }
  // cloudy sky and soft contact shadows
  const paint = document.createElement('canvas'); paint.width = 512; paint.height = 256;
  const g = paint.getContext('2d'); g.fillStyle = '#242d3a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) { g.fillStyle = i % 3 ? 'rgba(12,16,24,0.16)' : 'rgba(110,122,142,0.09)'; for (const wrap of [-512, 0, 512]) { g.beginPath(); g.ellipse((i * 97) % 512 + wrap, (i * 41) % 150, 20 + i % 50, 6 + i % 13, 0, 0, 7); g.fill(); } } // wrapped, so the sky has no seam
  const clouds = new THREE.CanvasTexture(paint); clouds.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 12), new THREE.MeshBasicMaterial({ map: clouds, color: 0x9a9aa4, side: THREE.BackSide, fog: false }));
  scene.add(dome);
  const blot = new THREE.CircleGeometry(0.75, 16); blot.rotateX(-Math.PI / 2);
  const grounded = boxes.filter(b => b.color !== null && Math.abs(b.y - terrain(b.x, b.z)) < 0.05);
  const shade = new THREE.InstancedMesh(blot, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }), grounded.length);
  const o = new THREE.Object3D();
  grounded.forEach((b, i) => { o.position.set(b.x, b.y + 0.03, b.z); o.scale.set(b.w, 1, b.d); o.updateMatrix(); shade.setMatrixAt(i, o.matrix); });
  scene.add(shade);
  const sky = scene.children.find(c => c.isHemisphereLight);
  let flash = 8, lit = false;
  const light = { hemi: 1.45, sun: 0.9, fog: 1, storm: 0, dome: null };

  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 900), new THREE.MeshLambertMaterial({ color: 0x1f4554 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(130, -0.5, 0);
  scene.add(sea);

  // One instanced mesh per area keeps draw calls low on Quest, and far areas are skipped
  const cube = new THREE.BoxGeometry(1, 1, 1), m = new THREE.Object3D(), paintBox = new THREE.Color();
  const solid = new THREE.MeshLambertMaterial(), blocks = [];
  for (const list of bySector(boxes.filter(b => b.color !== null && !b.glow)).values()) {
    const mesh = new THREE.InstancedMesh(cube, solid, list.length);
    const centre = new THREE.Vector3();
    list.forEach((b, i) => {
      m.position.set(b.x, b.y + b.h / 2, b.z);
      m.scale.set(b.w, b.h, b.d);
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
      mesh.setColorAt(i, paintBox.set(b.color));
      centre.add(m.position);
    });
    mesh.userData.centre = centre.divideScalar(list.length);
    scene.add(mesh); blocks.push(mesh);
  }
  // dugout roofs are lit a little from beneath by their lanterns, so they are not a black slab
  const roof = new THREE.MeshLambertMaterial({ color: 0x453827, emissive: 0x1d1207 });
  for (const b of boxes.filter(b => b.glow)) {
    const mesh = new THREE.Mesh(cube, roof);
    mesh.position.set(b.x, b.y + b.h / 2, b.z); mesh.scale.set(b.w, b.h, b.d);
    mesh.userData.centre = mesh.position.clone();
    scene.add(mesh); blocks.push(mesh);
  }
  const scenery = createScenery(scene);
  // a beam of team-coloured light over each base, visible right across the map
  const shaft = new THREE.CylinderGeometry(0.9, 0.9, 70, 8, 1, true);
  for (const team of TEAMS) {
    const beam = new THREE.Mesh(shaft, new THREE.MeshBasicMaterial({ color: TEAM[team].color, transparent: true, opacity: 0.3, fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    const p = local(team, -17, 0);
    beam.position.set(p.x, 53, p.z);
    scene.add(beam);
  }
  const puff = new THREE.SphereGeometry(1, 8, 6);
  const smoke = new THREE.MeshBasicMaterial({ color: 0x45464a, transparent: true, opacity: 0.45, depthWrite: false });
  // columns of smoke, all drawn in one go
  const columns = [[-48, -50], [-50, 20], [55, -20], [10, 82], [-180, -130], [-272, 12], [-356, 128], [-110, 122], [-262, -202], ...campfires.map((f) => [f.x, f.z])];
  const puffs = new THREE.InstancedMesh(puff, smoke, columns.length * 5), drift = new THREE.Object3D();
  puffs.frustumCulled = false; scene.add(puffs);
  // a far-off flash on the horizon
  const far = new THREE.Mesh(new THREE.SphereGeometry(14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  far.visible = false; scene.add(far);
  let boom = 0, last = 0;
  const eye = { x: 0, z: 0 };
  function explosion() {
    const a = Math.random() * Math.PI * 2;
    far.position.set(eye.x + Math.cos(a) * 150, 8, eye.z + Math.sin(a) * 150); boom = 0.6;
  }
  // returns true on the moment lightning strikes, so thunder can follow it
  function update(time, at, vr) {
    if (at) { // see further from the air
      scene.fog.far = Math.min(320, 105 + Math.max(0, at.y - 4) * 8) * light.fog;
      scene.fog.near = 10 * light.fog;
      eye.x = at.x; eye.z = at.z;
      dome.position.set(at.x, 0, at.z);
      const range = scene.fog.far + 35;
      for (const list of [tiles, blocks]) for (const t of list) t.visible = Math.hypot(t.userData.centre.x - at.x, t.userData.centre.z - at.z) < range;
      scenery(time / 1000, at, scene.fog.far, vr);
    }
    boom = Math.max(0, boom - Math.min(0.1, (time - last) / 1000)); last = time;
    far.visible = boom > 0; far.material.opacity = boom;
    const t = time / 1000;
    let struck = false;
    // thunderstorms bring lightning every few seconds; otherwise it is now and then, far off
    if (t > flash + 0.35) { flash = t + (light.storm > 0.5 ? 3 + Math.random() * 5 : 24 + Math.random() * 30); }
    else if (t > flash && !lit) struck = true;
    lit = t > flash;
    if (sky) sky.intensity = lit && (t - flash < 0.08 || t - flash > 0.16) ? light.hemi + 2.4 : light.hemi; // a double flicker
    sun.intensity = light.sun;
    let n = 0;
    for (const [x, z] of columns) for (let i = 0; i < 5; i++) {
      const rise = (t + i * 4) % 20;
      drift.position.set(x + rise * 0.45 + Math.sin(t * 0.3 + x) * rise * 0.08, terrain(x, z) + 1 + rise, z + Math.sin(rise * 0.4) * 0.8);
      drift.scale.setScalar(0.6 + rise * 0.22); drift.updateMatrix();
      puffs.setMatrixAt(n++, drift.matrix);
    }
    puffs.instanceMatrix.needsUpdate = true;
    return struck;
  }
  const setLight = (next) => {
    Object.assign(light, next);
    if (next.dome) dome.material.color.copy(next.dome);
  };
  return { scene, update, explosion, setLight };
}
