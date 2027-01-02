import * as THREE from 'three';
import { view, camoView } from './menuData.js';
import { model, flagModel, paint } from './models.js';
import { camoArt } from './camoArt.js';
import { TEAMS } from './teams.js';
import { ITEMS, summary, shield, priceOf } from './shop.js';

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
const pictures = new Map(); // kept, so a picture is only fetched once
function picture(url) {
  if (!pictures.has(url)) {
    // if it isn't in img/, it may have been uploaded beside index.html
    const map = new THREE.TextureLoader().load(url, undefined, undefined, () => new THREE.ImageLoader().load(url.split('/').pop(), (image) => { map.image = image; map.needsUpdate = true; }));
    map.colorSpace = THREE.SRGBColorSpace; map.userData.keep = true;
    pictures.set(url, map);
  }
  return pictures.get(url);
}
export function createMenu(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const ray = new THREE.Raycaster();
  let buttons = [], shown = '';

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
  function drawShop({ inv, message, load }) {
    const title = add(label([`WEAPON SHOP    COINS: ${inv.coins}`, message || load || `Armour ${shield(inv)}/50`, 'Inventory: ' + summary(inv)], 2.5, 0.36, 46, 'rgba(12,20,26,0.95)', 11), 0, 0.72, 0);
    title.onBeforeRender = (renderer) => renderer.clearDepth(); // then the item models are drawn over the scenery
    ITEMS.forEach((item, i) => {
      const x = (i % 7 - 3) * 0.49, y = i < 7 ? 0.22 : -0.45;
      add(label([item.name, `${priceOf(item, inv.mode)} coins`, item.note || `have ${inv.owned[item.id] || 0}`], 0.47, 0.65, 34, 'rgba(30,48,58,0.95)', 11), x, y, -0.01);
      const shown = model({ tankAmmo: 'molotov', planeBombs: 'grenade' }[item.id] || item.id);
      if (item.id === 'tankAmmo') for (const dx of [-0.08, 0.08]) { const m = model('molotov'); m.position.x = dx; shown.add(m); }
      if (item.id === 'sniper') { const sc = model('scope'); sc.position.set(0, 0.175, -0.08); shown.add(sc); }
      shown.rotation.y = item.id === 'armour' ? 2.7 : item.id === 'molotov' ? 0 : 1.3;
      shown.scale.setScalar({ sniper: 0.32, rifle: 0.45, armour: 0.45 }[item.id] || 0.8);
      shown.traverse((m) => { if (m.isMesh) { m.material.transparent = true; m.renderOrder = 15; } });
      add(shown, x + (item.id === 'rifle' ? 0.07 : item.id === 'sniper' ? 0.07 : 0), y + 0.16, 0.14);
      button('buy:' + item.id, 'BUY', inv.coins >= priceOf(item, inv.mode) ? '#2f8a46' : '#666666', x, y - 0.24, 0.4);
    });
    ['scope', 'armour', 'helmet'].forEach((id, i) => button('wear:' + id,
      `${id.toUpperCase()}: ${!inv.owned[id] ? '-' : inv.off[id] ? 'OFF' : 'ON'}`, '#37505e', (i - 1) * 0.72, -0.84, 0.68));
    button('close', 'CLOSE SHOP', '#b33a2c', -0.6, -1.07, 1.1);
    button('camos', 'CAMO SHOP', '#6b4fa0', 0.6, -1.07, 1.1);
    button('close', 'X CLOSE', '#b33a2c', 1.52, 0.72, 0.5); // a second one beside the title, at eye level
  }
  // a camo's picture, or a clearly marked empty slot
  const slots = new Map();
  function swatch(card) {
    const art = camoArt(card.id);
    if (art.texture) return art.texture;
    const text = art.status === 'loading' ? ['loading…'] : ['IMAGE NOT ADDED', card.file + '.png'];
    const key = text.join();
    if (!slots.has(key)) { const t = textTexture(text, 256, 192, 24, '#3a4147'); t.userData.keep = true; slots.set(key, t); }
    return slots.get(key);
  }
  function drawCamos({ wallet, camoPick, message }) {
    const { sections, chosen, action } = camoView(wallet, camoPick);
    const head = add(label([`CAMO SHOP    CAMO COINS: ${wallet.coins}`, message || (wallet.online ? (wallet.saved ? 'Online balance, kept by the server' : wallet.waiting ? 'Asking the server…' : 'This server is not saving camos yet (no WALLET_SECRET)') : '10 coins for every enemy you defeat')], 3.1, 0.26, 44, 'rgba(12,20,26,0.95)', 11), -0.15, 1.1, 0);
    head.onBeforeRender = (renderer) => renderer.clearDepth();
    sections.forEach((s, row) => {
      const y = 0.75 - row * 0.4;
      add(label([s.title, s.note], 0.74, 0.37, 31, s.locked ? 'rgba(48,40,40,0.95)' : 'rgba(30,48,58,0.95)', 11), -1.31, y, 0);
      s.cards.forEach((card, i) => {
        const x = -0.72 + i * 0.4, g = new THREE.Group();
        const id = 'camoPick:' + card.id, color = card.picked || chosen.id === card.id ? '#f0f0f0' : card.state === 'equipped' ? '#2f8a46' : card.state === 'owned' ? '#37707e' : card.state === 'locked' ? '#3a3232' : '#6b5a34';
        const block = flat({ color }, 12).make(new THREE.PlaneGeometry(0.38, 0.37));
        g.userData.id = id; g.add(block);
        const art = flat({ map: swatch(card) }, 13).make(new THREE.PlaneGeometry(0.34, 0.2));
        if (card.state === 'locked') art.material.color.set(0x999999);
        add(art, 0, 0.065, 0.005, g);
        add(label([card.name, card.text], 0.36, 0.14, 30, 'rgba(12,20,26,0.9)', 14), 0, -0.11, 0.008, g);
        add(g, x, y, 0);
        buttons.push({ button: g, block, color });
      });
    });
    // the chosen camo, close up, on a rifle
    add(label([chosen.name, `Stage ${chosen.stage} · ${chosen.price} Camo Coins`], 0.8, 0.2, 34, 'rgba(12,20,26,0.95)', 11), 1.62, 0.74, 0);
    add(flat({ map: swatch(chosen) }, 11).make(new THREE.PlaneGeometry(0.8, 0.5)), 1.62, 0.36, 0);
    add(label([''], 0.8, 0.42, 20, 'rgba(70,84,92,0.95)', 11), 1.62, -0.13, -0.01);
    const gun = model('rifle');
    paint(gun, camoArt(chosen.id).texture);
    gun.rotation.y = Math.PI / 2; gun.scale.setScalar(0.62);
    gun.traverse((m) => { if (m.isMesh) { m.material.transparent = true; m.renderOrder = 15; } });
    add(gun, 1.64, -0.14, 0.14);
    button(action[0], action[1], action[2] ? '#2f8a46' : '#666666', 1.62, -0.48, 0.8);
    button('camoClose', 'CLOSE CAMO SHOP', '#b33a2c', 1.62, -0.74, 0.8);
    button('camoClose', 'X CLOSE', '#b33a2c', 1.65, 1.1, 0.45);
  }
  function draw(state) {
    group.traverse((o) => { o.geometry?.dispose(); if (!o.material?.map?.userData.keep) o.material?.map?.dispose(); o.material?.dispose(); });
    group.clear();
    buttons = [];
    if (state.screen === 'shop') return drawShop(state);
    if (state.screen === 'camos') { if (shown !== 'camos') { focus = -1; shown = 'camos'; } return drawCamos(state); }
    if (state.screen === 'open') return button('open', 'OPEN SHOP', '#b8892f', 0, 0, 1.1);
    const { title, lines = [], buttons: list, columns = 1, width = 1.5, image } = view(state);
    if (state.screen !== shown) { focus = -1; shown = state.screen; }
    let y = ['results', 'lobby', 'servers', 'modeinfo', 'ddayRound', 'ddayFinal', 'zResults'].includes(state.screen) ? 0.95 : 0.8;
    add(label([title], width, 0.22, 80, 'rgba(12,20,26,0.92)', 11), 0, y, 0);
    y -= 0.15;
    if (image) {
      add(flat({ map: picture(image) }, 11).make(new THREE.PlaneGeometry(1.1, 0.55)), 0, y - 0.275, 0);
      y -= 0.58;
    }
    if (lines.length) {
      const h = lines.length * 0.09 + 0.04;
      add(label(lines, width, h, 38, 'rgba(12,20,26,0.85)', 11), 0, y - h / 2, 0);
      y -= h + 0.03;
    }
    if (list.some(([, , , at]) => at?.row !== undefined)) { // a grid: the keyboard and the lobby
      const keys = list[0][3].width < 0.5;
      for (const [id, text, color = '#37505e', at] of list) {
        const x = keys ? (at.col - 4.5) * 0.19 + (at.width > 0.2 ? 0.08 : 0) : (at.col - 0.5) * 1.06;
        button(id, text, color, x, y - 0.1 - at.row * 0.22, at.width);
      }
    } else {
      const top = y;
      list.forEach(([id, text, color = '#37505e', at], i) => {
        const x = columns === 2 ? (i % 2 - 0.5) * 1.12 : 0;
        const row = columns === 2 ? Math.floor(i / 2) : i;
        button(id, text, color, x, top - 0.1 - row * 0.22, at?.width || 1.1);
        if (state.screen === 'teams' && TEAMS.includes(id)) { // that team's flag beside its button
          const flag = flagModel(id);
          flag.scale.setScalar(0.2); flag.traverse((m) => { if (m.isMesh) { m.material.transparent = true; m.material.depthTest = false; m.renderOrder = 15; } });
          flag.children[0].visible = flag.children[1].visible = false; // just the cloth: the poles would overlap
          add(flag, -0.82, top - 0.1 - row * 0.22 - 0.44, 0.05);
        }
      });
    }
  }
  // Put the menu in front of the player's head, facing them. The wide shop sits a little further and higher.
  function place(camera, shop = false, rigYaw = null, ahead = 0) {
    const wide = shop === 'camos';
    const head = camera.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    dir.y = 0; dir.normalize();
    if (shop && rigYaw !== null) { // use where you were facing, unless you have since turned right round
      const yaw = rigYaw + ahead, before = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      if (before.dot(dir) > 0.35) dir.copy(before);
    }
    const far = wide ? 2.2 : shop ? 2.3 : 2;
    group.position.set(head.x + dir.x * far, head.y - (shop ? 0 : 0.15), head.z + dir.z * far);
    group.rotation.set(0, Math.atan2(-dir.x, -dir.z), 0);
    group.updateMatrixWorld(true);
  }
  // Which button does this ray hit?
  function hit(raycaster) {
    if (!group.visible) return null;
    const found = raycaster.intersectObjects(buttons.map((b) => b.block))[0];
    const button = found ? buttons.find((b) => b.block === found.object) : null;
    if (button) button.distance = found.distance;
    return button;
  }
  // keyboard: arrows or Tab move between buttons, Enter presses the highlighted one
  let focus = -1;
  function step(by) { if (buttons.length) focus = (focus + by + buttons.length * 2) % buttons.length; }
  const focused = () => (group.visible ? buttons[focus] || null : null);
  function highlight(active) {
    for (const b of buttons) {
      const on = active.includes(b) || b === focused();
      b.button.position.z = on ? 0.07 : 0; // pops towards you
      b.button.scale.setScalar(on ? 1.06 : 1);
      b.block.material.color.set(on ? '#d9a93f' : b.color);
    }
  }
  return { group, ray, draw, place, hit, highlight, step, focused };
}
