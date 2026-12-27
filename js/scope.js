// Zoomed view inside a black ring, with a thin cross and a red centre dot.
import * as THREE from 'three';
import { model } from './models.js';

function createLens(parent, r, onTop) {
  const lens = new THREE.Group(); parent.add(lens);
  const target = new THREE.WebGLRenderTarget(512, 512);
  const camera = new THREE.PerspectiveCamera(14, 1, 0.3, 200);
  const flat = (geo, color, z, order) => {
    const material = new THREE.MeshBasicMaterial({ color, depthTest: !onTop, transparent: onTop });
    const m = new THREE.Mesh(geo, material); m.position.z = z; m.renderOrder = order; lens.add(m); return m;
  };
  const glass = flat(new THREE.CircleGeometry(r, 48), 0x1a2a33, 0, 40);
  flat(new THREE.RingGeometry(r, r * 1.24, 48), 0x050505, r * 0.01, 41);
  flat(new THREE.PlaneGeometry(r * 2, r * 0.012), 0x000000, r * 0.02, 42);
  flat(new THREE.PlaneGeometry(r * 0.012, r * 2), 0x000000, r * 0.02, 42);
  flat(new THREE.CircleGeometry(r * 0.028, 16), 0xff1010, r * 0.03, 43);
  // view: where to look from. null switches the glass off
  function draw(renderer, scene, view, fov = 14) {
    const map = view ? target.texture : null;
    if (glass.material.map !== map) { glass.material.map = map; glass.material.color.set(view ? 0xffffff : 0x1a2a33); glass.material.needsUpdate = true; }
    if (!view) return;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    view.getWorldPosition(camera.position); view.getWorldQuaternion(camera.quaternion);
    const xr = renderer.xr.enabled, old = renderer.getRenderTarget();
    lens.visible = false; renderer.xr.enabled = false;
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    renderer.setRenderTarget(old); renderer.xr.enabled = xr; lens.visible = true;
  }
  return { group: lens, draw };
}

export function createScope() { // the 3D scope on the gun (VR)
  const group = model('scope');
  const lens = createLens(group, 0.042, false);
  lens.group.position.z = 0.079;
  function render(renderer, scene, eye, fov) {
    const at = lens.group.getWorldPosition(new THREE.Vector3());
    const near = group.visible && group.parent.visible && at.distanceTo(eye.getWorldPosition(new THREE.Vector3())) < 0.45;
    lens.draw(renderer, scene, near ? group : null, fov);
  }
  return { group, render };
}

export function createSight(camera) { // right-click view on a computer screen
  const lens = createLens(camera, 0.14, true);
  lens.group.position.z = -0.35;
  lens.group.visible = false;
  return { group: lens.group, render: (renderer, scene, fov) => lens.draw(renderer, scene, camera, fov) };
}
