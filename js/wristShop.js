// The SHOP buttons on your wrists (headset only). They open the ordinary shop: this file holds no shop of its own.
// A controller can't point at its own wrist, so each hand has a button and you use the other controller on it.
import * as THREE from 'three';

const W = 0.22, H = 0.09;
function face(background, border, text, word = 'SHOP') {
  const c = document.createElement('canvas'); c.width = 320; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = border; g.fillRect(0, 0, 320, 128);
  g.fillStyle = background; g.fillRect(10, 10, 300, 108);
  g.fillStyle = text; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 84px Arial'; g.fillText(word, 160, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createWristShop(rig, camera, display) {
  const normal = face('#b8892f', '#fff6dc', '#ffffff'), lit = face('#fff1a8', '#ffffff', '#1a1a14');
  const make = () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: normal, transparent: true, depthTest: false }));
    m.renderOrder = 22; m.frustumCulled = false; m.visible = false;
    return m;
  };
  // left: on top of the wrist display. right: under the forearm, out of the way of your gun sights
  const left = make(), right = make();
  // and a CAMOS button above each
  const camoFace = face('#6b4fa0', '#fff6dc', '#ffffff', 'CAMOS'), camoLit = face('#e2d4ff', '#ffffff', '#1a1a14', 'CAMOS');
  const extra = [left, right].map((b) => { const m = make(); m.material.map = camoFace; m.userData.camo = true; m.position.y = H + 0.012; b.add(m); return m; });
  left.position.y = 0.14;
  display.add(left);
  rig.add(right);
  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), at = new THREE.Vector3(), normalTo = new THREE.Vector3();
  const ray = new THREE.Raycaster();

  function update(arms, hands, show) {
    left.visible = right.visible = show;
    for (const m of extra) m.visible = show;
    if (!show) return;
    camera.getWorldPosition(eye);
    const i = hands.findIndex((h) => h.side > 0);
    if (i >= 0) {
      right.position.copy(arms[i].elbow.position).lerp(arms[i].hand.position, 0.75);
      right.position.y -= 0.11;
      right.lookAt(eye);
    }
    rig.updateMatrixWorld(true);
  }
  // Where is this controller pointing, compared with the button on the other wrist?
  // Only counts while you are looking towards the button, so shooting past your arm can't open the shop.
  function aim(controller, side) {
    const own = side > 0 ? left : right;
    if (!own.visible || !side) return null;
    ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    ray.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
    camera.getWorldPosition(eye); camera.getWorldDirection(forward);
    let close = null;
    for (const button of [own, own.children[0]]) {
      button.getWorldPosition(at);
      if (normalTo.copy(at).sub(eye).normalize().dot(forward) < 0.82) continue; // more than 35 degrees away
      const found = ray.intersectObject(button, false)[0];
      if (found) return { button, over: true, distance: found.distance, camo: !!button.userData.camo };
      const distance = Math.max(0, normalTo.copy(at).sub(ray.ray.origin).dot(ray.ray.direction));
      if (distance && ray.ray.distanceToPoint(at) < 0.3) close ||= { button, over: false, distance }; // close: show the pointer
    }
    return close;
  }
  function highlight(pointedAt) {
    for (const b of [left, right, ...extra]) {
      const on = pointedAt.includes(b), camo = b.userData.camo;
      b.material.map = on ? (camo ? camoLit : lit) : (camo ? camoFace : normal);
      b.scale.setScalar(on ? 1.15 : 1);
    }
  }
  return { update, aim, highlight, left, right };
}
