import * as THREE from 'three';
import { STATIONS, terrain } from './world.js';
import { TEAM, local } from './teams.js';
import { label } from './menu3d.js';

export function addStations(scene) {
  for (const [team, s] of Object.entries(STATIONS)) {
    const g = new THREE.Group();
    g.position.set(s.x, terrain(s.x, s.z), s.z);
    g.rotation.y = s.turn; // front faces the spawn point
    scene.add(g);
    const box = (w, h, d, x, y, z, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.2 }));
      m.position.set(x, y, z); g.add(m);
    };
    const colour = TEAM[team].color;
    // each team's shop has its own statues: head, face, then the part that makes them different
    const [head, face, snout, sw, sd] = { gorillas: [0x24262b, 0x4a4340, 0x1c1c1a, 0.3, 0.12], baboons: [0xe6e2d8, 0x8a6f68, 0xd23b3b, 0.16, 0.4],
      sprigs: [0x3f7fd6, 0xe8f2ff, 0xf2a03d, 0.12, 0.2], apes: [0x77716a, 0xc9a27a, 0x2a2018, 0.24, 0.16] }[team];
    for (const x of [-1.9, 1.9]) {
      box(0.18, 3.2, 0.18, x, 1.6, 0, 0x6e4a2a);
      box(0.25, 0.25, 0.25, x, 2.2, 0.25, colour); // lamp
      box(0.6, 0.6, 0.5, x * 1.4, 1.3, 0, head);
      box(0.4, 0.3, 0.1, x * 1.4, 1.25, 0.27, face);
      box(sw, 0.14, sd, x * 1.4, 1.17, 0.4, snout);
      if (team === 'sprigs') for (const e of [-1, 1]) box(0.14, 0.45, 0.06, x * 1.4 + e * 0.34, 1.75, 0, 0x55b04a); // leaf ears
      if (team === 'apes') { box(0.12, 0.3, 0.45, x * 1.4, 1.72, 0, colour); for (const e of [-1, 1]) box(0.14, 0.26, 0.1, x * 1.4 + e * 0.37, 1.35, 0, face); } // crest and ears
      box(0.3, 1, 0.3, x * 1.4, 0.5, 0, colour);
    }
    box(3.8, 0.12, 1.4, 0, 3.2, 0, colour); // roof
    box(0.9, 0.12, 0.18, -0.9, 1.08, 0, 0x222222); // rifle on display
    box(0.18, 0.2, 0.18, 0.1, 1.12, 0, 0x556b2f); // grenade on display
    box(0.45, 0.25, 0.45, 0.9, 1.15, 0, 0x4a5040); // helmet on display
    const sign = label([TEAM[team].one + ' WEAPON SHOP'], 3.8, 0.7, 120, TEAM[team].css, 0, false);
    sign.position.set(0, 3.65, 0.72);
    g.add(sign);
    // recognition board for the original playtesters
    const toward = -5;
    box(2.6, 2.4, 0.16, toward, 1.6, -0.06, 0x3d4a2a);
    const board = label(["OG'S LEADERBOARD", "2/5 OG's", '1.  Lendogg', '2.  capybara.72', '3.  ________', '4.  ________', '5.  ________'], 2.4, 2.2, 95, '#1d2616', 0, false);
    board.position.set(toward, 1.6, 0.05); g.add(board);
    // vehicle instructions, beside the tanks and beside the jets
    for (const [side, lines] of [[10, ['TANKS', 'Look at the wheel and click to drive', 'PC: W S drive, A D turn', 'SPACE fire Molotov, E get out', 'VR: right stick drive, look to steer', 'Right trigger fire, A get out']],
      [-10, ['JETS', 'Look at the wheel and click to fly', 'PC: W faster, S slower, look UP to take off', 'SPACE drop bomb, E get out (landed)', 'VR: right stick speed, look to steer', 'Right trigger bomb, A get out (landed)']]]) {
      const note = label(lines, 3.6, 2.2, 80, '#222a33', 0, false);
      const at = local(team, -8.5, side);
      note.position.set(at.x, terrain(at.x, at.z) + 2.4, at.z);
      note.rotation.y = Math.atan2(TEAM[team].f[0], TEAM[team].f[1]);
      scene.add(note);
    }
  }
}
