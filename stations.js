import * as THREE from 'three';
import { STATIONS, BASES, terrain } from './world.js';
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
      box(0.6, 0.6, 0.5, x * 1.4, 1.3, 0, gorilla ? 0x24262b : 0xe6e2d8);
      box(0.4, 0.3, 0.1, x * 1.4, 1.25, 0.27, gorilla ? 0x4a4340 : 0x8a6f68);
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
    // recognition board for the original playtesters
    const toward = s.front > 0 ? 5 : -5;
    box(2.6, 2.4, 0.16, toward, 1.6, -0.06, 0x3d4a2a);
    const board = label(["OG'S LEADERBOARD", "2/5 OG's", '1.  Lendogg', '2.  capybara.72', '3.  ________', '4.  ________', '5.  ________'], 2.4, 2.2, 95, '#1d2616', 0, false);
    board.position.set(toward, 1.6, 0.05); g.add(board);
    // vehicle instructions, beside the tanks and beside the jets
    const right = team === 'gorillas' ? -1 : 1, base = BASES[team];
    for (const [x, lines] of [[base.x + right * 9, ['TANKS', 'Look at the wheel and click to drive', 'PC: W S drive, A D turn', 'SPACE fire Molotov, E get out', 'VR: right stick drive, look to steer', 'Right trigger fire, A get out']],
      [base.x - right * 9, ['JETS', 'Look at the wheel and click to fly', 'PC: W faster, S slower, look UP to take off', 'SPACE drop bomb, E get out (landed)', 'VR: right stick speed, look to steer', 'Right trigger bomb, A get out (landed)']]]) {
      const note = label(lines, 3.6, 2.2, 80, '#222a33', 0, false);
      note.position.set(x, terrain(x, base.z) + 2.4, base.z * 1.13);
      note.rotation.y = base.z < 0 ? 0 : Math.PI;
      scene.add(note);
    }
  }
}
