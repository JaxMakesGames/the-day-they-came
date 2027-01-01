// The SHOP buttons on your wrists (headset only). They open the ordinary shop: this file holds no shop of its own.
// A controller can't point at its own wrist, so each hand has a button and you use the other controller on it.
import * as THREE from 'three';

const W = 0.22, H = 0.09;
function face(background, border, text) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = border; g.fillRect(0, 0, 320, 128);
  g.fillStyle = background; g.fillRect(10, 10, 300, 108);
  g.fillStyle = text; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 84px Arial'; g.fillText('SHOP', 160, 68);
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
  left.position.y = 0.14;
  display.add(left);
  rig.add(right);
  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), at = new THREE.Vector3(), normalTo = new THREE.Vector3();
  const ray = new THREE.Raycaster();

  function update(arms, hands, show) {
    left.visible = right.visible = show;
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
    const button = side > 0 ? left : right;
    if (!button.visible || !side) return null;
    ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    ray.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
    button.getWorldPosition(at);
    camera.getWorldPosition(eye); camera.getWorldDirection(forward);
    if (normalTo.copy(at).sub(eye).normalize().dot(forward) < 0.82) return null; // more than 35 degrees away
    const found = ray.intersectObject(button)[0];
    if (found) return { button, over: true, distance: found.distance };
    const distance = Math.max(0, normalTo.copy(at).sub(ray.ray.origin).dot(ray.ray.direction));
    return distance && ray.ray.distanceToPoint(at) < 0.3 ? { button, over: false, distance } : null; // close: show the pointer
  }
  function highlight(pointedAt) {
    for (const b of [left, right]) {
      const on = pointedAt.includes(b);
      b.material.map = on ? lit : normal;
      b.scale.setScalar(on ? 1.15 : 1);
    }
  }
  return { update, aim, highlight, left, right };
}
