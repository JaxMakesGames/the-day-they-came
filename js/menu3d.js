import * as THREE from 'three';
import { view } from './menuData.js';
import { ITEMS, summary, shield } from './shop.js';

function textTexture(lines, w, h, size, background) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (background) { g.fillStyle = background; g.fillRect(0, 0, w, h); }
  g.fillStyle = '#fff6dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${size}px Arial Narrow, Arial, sans-serif`;
  lines.forEach((t, i) => g.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.35, w - 20));
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
// Drawn over the world, so the menu is never hidden inside a wall or hill
const flat = (params, order) => {
  const material = new THREE.MeshBasicMaterial({ ...params, transparent: true, depthTest: false, depthWrite: false });
  const make = (geometry) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; return m; };
  return { material, make };
};

export function label(lines, width, height, size, background, order, onTop = true) {
  const map = textTexture(lines, width * 640, height * 640, size, background);
  if (onTop) return flat({ map }, order).make(new THREE.PlaneGeometry(width, height));
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }));
}
// Small 3D model of each shop item: [w, h, d, x, y, colour]
const SHAPES = {
  rifle: [[0.34, 0.07, 0.05, 0, 0, '#777d80'], [0.06, 0.12, 0.05, -0.04, -0.08, '#444'], [0.1, 0.09, 0.05, -0.2, -0.03, '#8a5a30']],
  pistol: [[0.2, 0.07, 0.05, 0, 0.02, '#999'], [0.07, 0.13, 0.05, -0.06, -0.06, '#555']],
  grenade: [[0.12, 0.14, 0.12, 0, -0.02, '#667a35'], [0.05, 0.05, 0.05, 0, 0.08, '#bbb']],
  helmet: [[0.22, 0.12, 0.2, 0, 0, '#657050'], [0.28, 0.03, 0.24, 0, -0.07, '#4a5040']],
  armour: [[0.22, 0.24, 0.08, 0, 0, '#59624a'], [0.08, 0.08, 0.02, 0, -0.03, '#c9a95a']],
  ammo: [[0.09, 0.17, 0.06, -0.06, 0, '#b8892f'], [0.09, 0.17, 0.06, 0.06, 0, '#8d6a24']]
};

export function createMenu(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const ray = new THREE.Raycaster();
  let buttons = [];

  function add(mesh, x, y, z, parent = group) { mesh.position.set(x, y, z); parent.add(mesh); return mesh; }
  function button(id, text, color, x, y, width) {
    const g = new THREE.Group();
    g.userData.id = id;
    const block = flat({ color }, 12).make(new THREE.BoxGeometry(width, 0.19, 0.09));
    add(block, 0, 0, 0, g);
    add(label([text], width - 0.04, 0.17, 62, null, 13), 0, 0, 0.047, g);
    add(g, x, y, 0);
    buttons.push({ button: g, block, color });
  }
  function drawShop({ inv, message }) {
    add(label([`WEAPON SHOP    COINS: ${inv.coins}`, message || `Health 150   Shield ${shield(inv)}`,
      'Inventory: ' + summary(inv)], 2.1, 0.36, 46, 'rgba(12,20,26,0.95)', 11), 0, 0.72, 0);
    ITEMS.forEach((item, i) => {
      const x = (i % 3 - 1) * 0.72, y = i < 3 ? 0.28 : -0.38;
      add(label([item.name, item.price + ' coins'], 0.68, 0.6, 44, 'rgba(30,48,58,0.95)', 11), x, y, -0.01);
      // the text sits mid-card, the model above it and BUY below
      SHAPES[item.id].forEach(([w, h, d, mx, my, color], n) =>
        add(flat({ color }, 14 + n).make(new THREE.BoxGeometry(w, h, d)), x + mx, y + 0.19 + my, 0.05));
      button('buy:' + item.id, 'BUY', inv.coins >= item.price ? '#2f8a46' : '#666666', x, y - 0.2, 0.5);
    });
    button('close', 'CLOSE SHOP', '#b33a2c', 0, -0.83, 1.1);
  }

  function draw(state) {
    group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
    group.clear();
    buttons = [];
    if (state.screen === 'shop') return drawShop(state);
    if (state.screen === 'open') return button('open', 'OPEN SHOP', '#b8892f', 0, 0, 1.1);
    const { title, lines = [], buttons: list } = view(state);
    let y = 0.75;
    add(label([title], 1.5, 0.22, 80, 'rgba(12,20,26,0.9)', 11), 0, y, 0);
    y -= 0.15;
    if (lines.length) {
      const h = lines.length * 0.09 + 0.04;
      add(label(lines, 1.5, h, 38, 'rgba(12,20,26,0.8)', 11), 0, y - h / 2, 0);
      y -= h + 0.03;
    }
    for (const [id, text, color = '#37505e'] of list) {
      button(id, text, color, 0, y - 0.1, 1.1);
      y -= 0.23;
    }
  }
  // Put the menu 2 m in front of the player's head, facing them
  function place(camera) {
    const head = camera.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    dir.y = 0; dir.normalize();
    group.position.set(head.x + dir.x * 2, head.y - 0.15, head.z + dir.z * 2);
    group.rotation.set(0, Math.atan2(-dir.x, -dir.z), 0);
    group.updateMatrixWorld(true);
  }
  // Which button does this ray hit?
  function hit(raycaster) {
    if (!group.visible) return null;
    const found = raycaster.intersectObjects(buttons.map((b) => b.block))[0];
    return found ? buttons.find((b) => b.block === found.object) : null;
  }
  function highlight(active) {
    for (const b of buttons) {
      const on = active.includes(b);
      b.button.position.z = on ? 0.07 : 0; // pops towards you
      b.button.scale.setScalar(on ? 1.06 : 1);
      b.block.material.color.set(on ? '#d9a93f' : b.color);
    }
  }
  return { group, ray, draw, place, hit, highlight };
}
