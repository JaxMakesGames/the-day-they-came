import * as THREE from 'three';
import { terrain, boxes, BASES } from './world.js';

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9aadb8);
  scene.fog = new THREE.Fog(0x9aadb8, 40, 150);
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x7a6845, 1.7));
  const sun = new THREE.DirectionalLight(0xffe8c0, 1.6);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  // Ground mesh uses the same height function as collision
  const geo = new THREE.PlaneGeometry(100, 160, 140, 224);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, colors = [], c = new THREE.Color();
  const green = new THREE.Color(0x3fff70), red = new THREE.Color(0xff4030);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = terrain(x, z);
    p.setY(i, h);
    c.set(x > 24 ? 0x8f7c55 : h < -0.3 ? 0x6b5232 : h > 1 ? 0x6f7a45 : x < -10 ? 0xa49360 : 0xcfb67e);
    c.multiplyScalar(0.93 + 0.07 * Math.sin(x * 3.1) * Math.sin(z * 2.3)); // grain
    for (const [team, tint] of [['gorillas', green], ['baboons', red]]) // base lighting, baked in
      c.lerp(tint, 0.55 * Math.max(0, 1 - Math.hypot(x - BASES[team].x, z - BASES[team].z) / 16));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));

  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 300), new THREE.MeshLambertMaterial({ color: 0x2f6678 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(130, -0.5, 0);
  scene.add(sea);

  // One instanced mesh per colour keeps draw calls low on Quest
  const cube = new THREE.BoxGeometry(1, 1, 1), m = new THREE.Object3D();
  for (const color of new Set(boxes.map(b => b.color).filter(c => c !== null))) {
    const list = boxes.filter(b => b.color === color);
    const mesh = new THREE.InstancedMesh(cube, new THREE.MeshLambertMaterial({ color }), list.length);
    list.forEach((b, i) => {
      m.position.set(b.x, b.y + b.h / 2, b.z);
      m.scale.set(b.w, b.h, b.d);
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
    });
    scene.add(mesh);
  }

  const puff = new THREE.SphereGeometry(1, 8, 6);
  const smoke = new THREE.MeshBasicMaterial({ color: 0x45464a, transparent: true, opacity: 0.45, depthWrite: false });
  const puffs = [];
  for (const [x, z] of [[-48, -50], [-50, 20], [55, -20], [10, 82]]) {
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(puff, smoke);
      s.userData = { x, z, offset: i * 4 };
      scene.add(s);
      puffs.push(s);
    }
  }
  function update(time) {
    for (const s of puffs) {
      const { x, z, offset } = s.userData, rise = (time / 1000 + offset) % 20;
      s.position.set(x + rise * 0.3, 2 + rise, z);
      s.scale.setScalar(1.5 + rise * 0.2);
    }
  }
  return { scene, update };
}
