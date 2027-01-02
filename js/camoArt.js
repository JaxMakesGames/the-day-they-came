// Your camo pictures. Drop them into img/camos/ with the names in camos.js. Until a picture is there
// that camo shows a labelled placeholder and guns keep their normal paint.
import * as THREE from 'three';
import { camoById } from './camos.js';

const known = new Map(), listeners = new Set();
export const onCamoArt = (fn) => listeners.add(fn); // told when a picture has arrived
// forgiving about where the file was uploaded to, and how it is named
const places = (file) => [...['jpg', 'png', 'jpeg'].map((ext) => `img/camos/${file}.${ext}`), `${file}.jpg`, `${file}.png`];

// { status: 'loading' | 'ready' | 'missing', texture, picture }
export function camoArt(id) {
  const camo = camoById(id);
  if (!camo) return null;
  let art = known.get(id);
  if (art) return art;
  known.set(id, (art = { status: 'loading', texture: null, picture: null }));
  const list = places(camo.file);
  const tryNext = (i) => {
    if (i >= list.length) { art.status = 'missing'; for (const fn of listeners) fn(id); return; }
    const img = new Image();
    img.onerror = () => tryNext(i + 1);
    img.onload = () => {
      const size = 512, c = document.createElement('canvas'); c.width = c.height = size; // small enough for a headset
      c.getContext('2d').drawImage(img, 0, 0, size, size);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; // mirrored, so no picture shows a join
      t.userData.keep = true;
      Object.assign(art, { status: 'ready', texture: t, picture: c });
      for (const fn of listeners) fn(id);
    };
    img.src = list[i];
  };
  tryNext(0);
  return art;
}
