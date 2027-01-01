// The OG recognition board: the same at every base. Not a score table.
import * as THREE from 'three';
import { mergeParts } from './actors.js';

export const OG_NAMES = ['Lendogg', 'capybara.72', 'Jaxon', null, null]; // null = EMPTY place

function draw() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d');
  const fill = (colour, x, y, w, h) => { g.fillStyle = colour; g.fillRect(x, y, w, h); };
  const write = (text, x, y, size, colour, align = 'center', width = 930) => {
    g.fillStyle = colour; g.textAlign = align; g.textBaseline = 'middle';
    g.font = `bold ${size}px Arial, sans-serif`; g.fillText(text, x, y, width);
  };
  fill('#e8b94a', 0, 0, 1024, 1024); fill('#0d1420', 16, 16, 992, 992);
  fill('#e8b94a', 32, 32, 960, 4); fill('#e8b94a', 32, 988, 960, 4);
  write("OG'S LEADERBOARD", 512, 108, 96, '#ffd766');
  fill('#e8b94a', 312, 178, 400, 104); write(`${OG_NAMES.filter(Boolean).length}/${OG_NAMES.length} OG's`, 512, 233, 72, '#0d1420');
  OG_NAMES.forEach((name, i) => {
    const y = 380 + i * 134;
    fill(name ? '#223450' : '#161f2e', 56, y - 59, 912, 118);
    fill(name ? '#e8b94a' : '#4a5566', 56, y - 59, 14, 118);
    write(`${i + 1}.`, 175, y + 3, 82, name ? '#ffd766' : '#8d9aab', 'right');
    write(name || 'EMPTY', 215, y + 3, name ? 86 : 70, name ? '#ffffff' : '#8d9aab', 'left', 730);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; // stays sharp when seen at an angle in the headset
  return t;
}

let shared; // all four boards reuse one set of shapes and one picture
function build() {
  const wood = 0x5a3b22, dark = 0x2a1c11, gold = 0xe8b94a;
  const frame = [
    ['box', 2.64, 2.64, 0.18, 0, 1.75, -0.02, dark],
    ['box', 0.2, 3.3, 0.26, -1.42, 1.65, 0, wood], ['box', 0.2, 3.3, 0.26, 1.42, 1.65, 0, wood], // posts
    ['box', 3.2, 0.18, 0.6, 0, 3.22, 0.1, wood], ['box', 3.04, 0.1, 0.24, 0, 0.38, 0, wood], // hood and ledge
  ];
  // bright parts are unlit materials, so they glow at night without costing a real light
  const glow = [['box', 2.3, 0.08, 0.12, 0, 3.09, 0.3, 0xfff1b8], // strip light under the hood
    ['ball', 0.22, 0.22, 0.22, -1.42, 3.42, 0, gold], ['ball', 0.22, 0.22, 0.22, 1.42, 3.42, 0, gold]];
  return {
    frame: [mergeParts(frame), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1a120a })],
    glow: [mergeParts(glow), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })],
    face: [new THREE.PlaneGeometry(2.5, 2.5), new THREE.MeshBasicMaterial({ map: draw(), fog: false, toneMapped: false, transparent: true })],
  };
}

export function createOgBoard() {
  shared ||= build();
  const board = new THREE.Group();
  board.name = 'ogBoard';
  for (const [part, [geometry, material]] of Object.entries(shared)) {
    const mesh = new THREE.Mesh(geometry, material);
    if (part === 'face') { // drawn after the far-off flag markers, so they don't print over the names
      mesh.position.set(0, 1.75, 0.09); mesh.renderOrder = 7;
    }
    board.add(mesh);
  }
  return board;
}
