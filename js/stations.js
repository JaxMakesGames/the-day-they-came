import * as THREE from 'three';
import { STATIONS, terrain } from './world.js';
import { label } from './menu3d.js';

export function addStations(scene) {
  for (const [team, s] of Object.entries(STATIONS)) {
    const g = new THREE.Group();
    g.position.set(s.x, terrain(s.x, s.z), s.z);
    g.rotation.y = s.front > 0 ? 0 : Math.PI; // front faces the spawn point
    scene.add(g);
    const box = (w, h, d, x, y, z, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.2 }));
      m.position.set(x, y, z); g.add(m);
    };
    const gorilla = team === 'gorillas', colour = gorilla ? 0x3fae5a : 0xc8402f;
    for (const x of [-1.9, 1.9]) {
      box(0.18, 3.2, 0.18, x, 1.6, 0, 0x6e4a2a);
      box(0.25, 0.25, 0.25, x, 2.2, 0.25, colour); // lamp
      // team statue: head, face, muzzle
      box(0.6, 0.6, 0.5, x * 1.4, 1.3, 0, gorilla ? 0x33302e : 0xa57c4c);
      box(0.4, 0.3, 0.1, x * 1.4, 1.25, 0.27, gorilla ? 0x6b5d54 : 0xd2a679);
      box(gorilla ? 0.3 : 0.16, 0.14, gorilla ? 0.12 : 0.4, x * 1.4, 1.17, 0.4, gorilla ? 0x1c1c1a : 0xd23b3b);
      box(0.3, 1, 0.3, x * 1.4, 0.5, 0, colour);
    }
    box(3.8, 0.12, 1.4, 0, 3.2, 0, colour); // roof
    box(0.9, 0.12, 0.18, -0.9, 1.08, 0, 0x222222); // rifle on display
    box(0.18, 0.2, 0.18, 0.1, 1.12, 0, 0x556b2f); // grenade on display
    box(0.45, 0.25, 0.45, 0.9, 1.15, 0, 0x4a5040); // helmet on display
    const sign = label([(gorilla ? 'GORILLA' : 'BABOON') + ' WEAPON SHOP'], 3.8, 0.7, 120, gorilla ? '#1f6b34' : '#8c2a1e', 0, false);
    sign.position.set(0, 3.65, 0.72);
    g.add(sign);
  }
}
