// Static scenery for the large map: camp and forest models, and moving grass.
// Everything is merged or instanced per area, so only what is nearby gets drawn.
import * as THREE from 'three';
import { mergeParts } from './actors.js';
import { terrain, floorAt, props, boxesNear, seeded, BASES, STATIONS } from './world.js';

const SECTOR = 80;
const key = (x, z, size = SECTOR) => Math.floor(x / size) + ',' + Math.floor(z / size);
export function bySector(list, size = SECTOR) {
  const out = new Map();
  for (const item of list) { const k = key(item.x, item.z, size); if (!out.has(k)) out.set(k, []); out.get(k).push(item); }
  return out;
}
const CAP = 0x3f8cff, SPOT = 0xe8f2ff, STEM = 0xd8cdb2, LEAF = 0x2f6b34, LOG = 0x5e4428, ORANGE = 0xe08a1c, CANVAS = 0x4c4a38, DARK = 0x17150f, BARK = 0x2a231c, RUST = 0x4a2f22, WOOD = 0x4d3a26;
const SHAPES = {
  tent: [['box', 1.5, .08, 2.2, -.55, .62, 0, CANVAS, 0, 0, 1.02], ['box', 1.5, .08, 2.2, .55, .62, 0, CANVAS, 0, 0, -1.02], ['box', .9, .8, .05, 0, .4, -1.05, DARK], ['box', .06, 1.35, .06, 0, .67, 1.1, WOOD]],
  fallenTent: [['box', 2.2, .06, 2.2, 0, .12, 0, CANVAS, .05, 0, .12], ['box', 1.3, .05, 1.2, .5, .35, .3, CANVAS, .2, 0, -.4], ['box', .06, .06, 2, -.7, .3, .2, WOOD, .15, .6, 0]],
  crate: [['box', 1, .8, 1, 0, .4, 0, WOOD], ['box', 1.04, .1, 1.04, 0, .62, 0, DARK], ['box', .6, .4, .6, .2, 1, .1, WOOD, 0, .5, 0]],
  barrel: [['drum', .7, 1, .7, 0, .5, 0, RUST], ['drum', .74, .08, .74, 0, .75, 0, DARK], ['drum', .74, .08, .74, 0, .25, 0, DARK]],
  campfire: [['drum', 1.3, .08, 1.3, 0, .04, 0, DARK], ['box', .9, .14, .16, 0, .14, 0, BARK, 0, .5, .1], ['box', .9, .14, .16, 0, .17, 0, BARK, 0, 2.1, -.1], ['box', .25, .16, .25, .75, .08, .2, 0x55524a], ['box', .25, .16, .25, -.6, .08, -.55, 0x55524a], ['box', .25, .16, .25, -.5, .08, .6, 0x55524a]],
  tree: [['rod', .45, 4.2, .45, 0, 2.1, 0, BARK, 3.14159], ['rod', .18, 1.8, .18, .55, 3.2, 0, BARK, 0, 0, -.85], ['rod', .14, 1.5, .14, -.45, 2.6, .1, BARK, 0, 0, .95], ['rod', .12, 1.3, .12, 0, 3.8, -.4, BARK, -.75], ['cone', .25, .9, .25, .05, 4.5, 0, BARK, 0, 0, .25]],
  stump: [['rod', .55, .9, .55, 0, .45, 0, BARK, 3.14159], ['cone', .3, .6, .3, .1, 1.05, 0, BARK, 0, 0, -.3], ['box', 1.8, .22, .25, .9, .12, .5, BARK, 0, -.6, 0]],
  // Sprig village
  toadstool: [['rod', .7, 2.2, .7, 0, 1.1, 0, STEM, 3.14159], ['cone', 2.9, 1.2, 2.9, 0, 2.7, 0, CAP], ['drum', 2.9, .14, 2.9, 0, 2.1, 0, STEM], ['ball', .42, .2, .42, .55, 2.85, .35, SPOT], ['ball', .35, .18, .35, -.6, 2.75, .45, SPOT], ['ball', .3, .16, .3, 0, 3.15, -.25, SPOT], ['box', .36, .6, .05, 0, .3, .34, 0x4a3520]],
  burrow: [['ball', 2.6, 2.8, 2.6, 0, .3, 0, 0x3c7f4a], ['drum', .9, .1, .9, 0, .55, 1.25, 0xf2c53d, 1.5708], ['drum', .68, .14, .68, 0, .55, 1.27, DARK, 1.5708], ['rod', .1, .7, .1, 0, 1.9, 0, LEAF], ['ball', .3, .3, .3, 0, 2.3, 0, 0xf2c53d]],
  glowbud: [['rod', .09, 1.1, .09, 0, .55, 0, LEAF, 3.14159], ['ball', .38, .38, .38, 0, 1.2, 0, 0xffe27a], ['box', .5, .05, .18, .22, .5, 0, LEAF, 0, 0, .5], ['box', .5, .05, .18, -.22, .35, 0, LEAF, 0, 0, -.5]],
  // Ape stockade
  stake: [['rod', .5, 2.6, .5, 0, 1.3, 0, LOG, 3.14159], ['cone', .5, .7, .5, 0, 2.95, 0, 0x8a6a40], ['box', 1.5, .14, .1, .75, 1.7, .22, 0x3b2c1e]],
  palm: [['rod', .42, 5, .42, 0, 2.5, 0, LOG, 3.14159], ...[0, 1, 2, 3, 4, 5].map((i) => ['box', 2.6, .07, .55, Math.cos(i * 1.047) * 1.15, 4.75, -Math.sin(i * 1.047) * 1.15, LEAF, 0, i * 1.047, -.28]), ['ball', .45, .45, .45, .2, 4.8, .1, 0x6e4a2a]],
  totem: [['box', 1, 1.2, .9, 0, .6, 0, LOG], ['box', .9, 1.1, .85, 0, 1.75, 0, ORANGE], ['box', 1, 1.1, .9, 0, 2.85, 0, LOG], ['box', 2, .25, .3, 0, 3.2, 0, ORANGE], ['cone', .7, .6, .7, 0, 3.7, 0, ORANGE], ['box', .22, .16, .1, -.22, 2, .45, DARK], ['box', .22, .16, .1, .22, 2, .45, DARK], ['box', .5, .14, .1, 0, 1.55, .45, DARK], ['box', .22, .16, .1, -.22, 3, .47, DARK], ['box', .22, .16, .1, .22, 3, .47, DARK]],
  thatch: [['cone', 5.8, 1.8, 5.8, 0, 5.3, 0, 0x9a7b3a], ['box', .12, 1.4, .12, -1.8, 4, -1.8, LOG], ['box', .12, 1.4, .12, 1.8, 4, -1.8, LOG], ['box', .12, 1.4, .12, -1.8, 4, 1.8, LOG], ['box', .12, 1.4, .12, 1.8, 4, 1.8, LOG]],
  wire: [-1, 0, 1].map((i) => ['box', .1, 1.05, .1, i * 1.4, .5, 0, WOOD, 0, 0, i * .2]).concat([.35, .65, .9].map((h, i) => ['box', 2.9, .025, .025, 0, h, 0, 0x6a655c, 0, 0, (i - 1) * .06]))
};

function createProps(scene) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const templates = Object.fromEntries(Object.entries(SHAPES).map(([k, parts]) => [k, mergeParts(parts)]));
  const meshes = [];
  for (const list of bySector(props).values()) {
    let size = 0;
    for (const p of list) size += templates[p.type].attributes.position.count * 3;
    const pos = new Float32Array(size), nor = new Float32Array(size), col = new Float32Array(size);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
    let at = 0;
    for (const p of list) {
      const t = templates[p.type].attributes;
      q.setFromAxisAngle(up, p.rot);
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
      for (let i = 0; i < t.position.count; i++, at += 3) {
        v.fromBufferAttribute(t.position, i).applyMatrix4(m).toArray(pos, at);
        v.fromBufferAttribute(t.normal, i).applyQuaternion(q).toArray(nor, at);
        v.fromBufferAttribute(t.color, i).toArray(col, at);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.userData.centre = geo.boundingSphere.center;
    scene.add(mesh); meshes.push(mesh);
  }
  return meshes;
}

// Grass tufts that sway in the wind (moved on the graphics chip, so it costs almost nothing on the CPU)
function createGrass(scene, wind) {
  const blade = [];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1, c = Math.cos(a) * 0.05, s = Math.sin(a) * 0.05, ox = Math.cos(a + 1) * 0.12, oz = Math.sin(a + 1) * 0.12;
    blade.push(ox - c, 0, oz - s, ox + c, 0, oz + s, ox * 2.2, 0.55 - i * 0.07, oz * 2.2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 9 }, () => [0, 1, 0]).flat(), 3));
  const material = new THREE.MeshLambertMaterial({ color: 0x8a8a52, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = 'uniform float wind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float gust = sin(wind * 1.7 + root.x * 0.23 + root.z * 0.17) + 0.4 * sin(wind * 4.3 + root.x);
      transformed.x += gust * position.y * 0.22;
      transformed.z += gust * position.y * 0.09;`);
  };
  const r = seeded(777), dummy = new THREE.Object3D(), meshes = [];
  const bare = (x, z) => x > 20 || terrain(x, z) < -0.25 || Object.values(BASES).some((b) => Math.hypot(x - b.x, z - b.z) < 9) ||
    Object.values(STATIONS).some((b) => Math.hypot(x - b.x, z - b.z) < 6) || floorAt(x, z, terrain(x, z)) > terrain(x, z) + 0.05 ||
    boxesNear(x, z).some((b) => b.w > 1 && b.y < terrain(x, z) + 0.3 && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2);
  for (let tx = -440; tx < 40; tx += 40) for (let tz = -240; tz < 240; tz += 40) {
    const places = [];
    for (let clump = 0; clump < 26; clump++) {
      const cx = tx + r() * 40, cz = tz + r() * 40;
      for (let i = 0; i < 7; i++) {
        const x = cx + (r() - 0.5) * 3, z = cz + (r() - 0.5) * 3, size = 0.5 + r() * 0.9;
        if (!bare(x, z)) places.push([x, z, size, r() * 6.3]);
      }
    }
    if (!places.length) continue;
    const mesh = new THREE.InstancedMesh(geo, material, places.length);
    places.forEach(([x, z, size, turn], i) => {
      dummy.position.set(x, terrain(x, z) - 0.03, z); dummy.rotation.y = turn; dummy.scale.setScalar(size); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.userData.centre = new THREE.Vector3(tx + 20, 0, tz + 20);
    scene.add(mesh); meshes.push(mesh);
  }
  return meshes;
}

export function createScenery(scene) {
  const wind = { value: 0 };
  const models = createProps(scene), grass = createGrass(scene, wind);
  const show = (list, at, range) => { for (const m of list) m.visible = Math.hypot(m.userData.centre.x - at.x, m.userData.centre.z - at.z) < range; };
  return (time, at, fogFar, vr) => {
    wind.value = time;
    show(models, at, fogFar + 60);
    show(grass, at, vr ? 42 : 65);
  };
}
