import * as THREE from 'three';
import { terrain, boxes, BASES } from './world.js';

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2c3542);
  scene.fog = new THREE.Fog(0x2c3542, 16, 115);
  scene.add(new THREE.HemisphereLight(0x9fb4d8, 0x3a3328, 1.5));
  const sun = new THREE.DirectionalLight(0x93a6c8, 0.8);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  // Ground in tiles that use the same height function as collision. Off-screen tiles are not drawn.
  const ground = new THREE.MeshLambertMaterial({ vertexColors: true }), c = new THREE.Color();
  const green = new THREE.Color(0x3fff70), red = new THREE.Color(0xff4030);
  for (let tx = -200; tx < 40; tx += 40) for (let tz = -120; tz < 120; tz += 40) {
    const detail = tx >= -40 && tz >= -80 && tz < 80 ? 56 : 28;
    const geo = new THREE.PlaneGeometry(40, 40, detail, detail);
    geo.rotateX(-Math.PI / 2); geo.translate(tx + 20, 0, tz + 20);
    const p = geo.attributes.position, colors = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = terrain(x, z);
      p.setY(i, h);
      c.set(x > 24 ? 0x8f7c55 : h < -0.3 ? 0x6b5232 : h > 1 ? 0x6f7a45 : x < -10 ? 0xa49360 : 0xcfb67e);
      c.multiplyScalar(0.93 + 0.07 * Math.sin(x * 3.1) * Math.sin(z * 2.3));
      for (const [team, tint] of [['gorillas', green], ['baboons', red]]) c.lerp(tint, 0.55 * Math.max(0, 1 - Math.hypot(x - BASES[team].x, z - BASES[team].z) / 16));
      c.multiplyScalar(h < -0.3 ? 0.6 : 0.78);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, ground));
  }
  // cloudy sky and soft contact shadows
  const paint = document.createElement('canvas'); paint.width = 512; paint.height = 256;
  const g = paint.getContext('2d'); g.fillStyle = '#242d3a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) { g.fillStyle = i % 3 ? 'rgba(12,16,24,0.16)' : 'rgba(110,122,142,0.09)'; g.beginPath(); g.ellipse((i * 97) % 512, (i * 41) % 150, 20 + i % 50, 6 + i % 13, 0, 0, 7); g.fill(); }
  const clouds = new THREE.CanvasTexture(paint); clouds.colorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(520, 24, 12), new THREE.MeshBasicMaterial({ map: clouds, side: THREE.BackSide, fog: false })));
  const blot = new THREE.CircleGeometry(0.75, 16); blot.rotateX(-Math.PI / 2);
  const grounded = boxes.filter(b => b.color !== null && Math.abs(b.y - terrain(b.x, b.z)) < 0.05);
  const shade = new THREE.InstancedMesh(blot, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }), grounded.length);
  const o = new THREE.Object3D();
  grounded.forEach((b, i) => { o.position.set(b.x, b.y + 0.03, b.z); o.scale.set(b.w, 1, b.d); o.updateMatrix(); shade.setMatrixAt(i, o.matrix); });
  scene.add(shade);
  const sky = scene.children.find(c => c.isHemisphereLight);
  let flash = 8;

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
  // a far-off flash on the horizon
  const far = new THREE.Mesh(new THREE.SphereGeometry(14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  far.visible = false; scene.add(far);
  let boom = 0, last = 0;
  function explosion() {
    const a = Math.random() * Math.PI * 2;
    far.position.set(Math.cos(a) * 150, 8, Math.sin(a) * 150); boom = 0.6;
  }
  function update(time, at) {
    if (at) scene.fog.far = 130 + Math.max(0, at.y - 4) * 7; // see further from the air
    boom = Math.max(0, boom - Math.min(0.1, (time - last) / 1000)); last = time;
    far.visible = boom > 0; far.material.opacity = boom;
    const t = time / 1000;
    if (t > flash + 0.25) flash = t + 6 + Math.random() * 10;
    if (sky) sky.intensity = t > flash ? 3 : 1.5;
    for (const s of puffs) {
      const { x, z, offset } = s.userData, rise = (time / 1000 + offset) % 20;
      s.position.set(x + rise * 0.3, 2 + rise, z);
      s.scale.setScalar(1.5 + rise * 0.2);
    }
  }
  return { scene, update, explosion };
}
