// The few words in the house: one name plate below every room. Drawn when the page runs, because the names come from the agents.
// A plate has its own light, so that one can still read whose dark room that is.
import { CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { letterOn } from './colours.js';
import { W } from './plan.js';

const SIZE = { w: 1.72, h: 0.205 }, FONT = '800 150px "National Park", sans-serif', LIGHT = 0.95;

export async function namePlate({ name, own }) {
  await document.fonts.load(FONT).catch(() => 0);
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d');
  canvas.width = 1536; canvas.height = Math.round((1536 * SIZE.h) / SIZE.w);
  ink.fillStyle = own; ink.beginPath(); ink.roundRect(0, 0, canvas.width, canvas.height, 34); ink.fill();
  ink.font = FONT; ink.fillStyle = letterOn(own); ink.textAlign = 'center'; ink.textBaseline = 'middle'; ink.letterSpacing = '8px';
  ink.fillText(name.toUpperCase(), canvas.width / 2, canvas.height / 2 + 11);
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  const paint = new MeshBasicMaterial({ map, alphaTest: 0.5, color: new Color(LIGHT, LIGHT, LIGHT) });
  const sign = new Mesh(new PlaneGeometry(SIZE.w, SIZE.h).rotateX(Math.PI / 2), paint);
  sign.position.set((W.x0 + W.x1) / 2, W.y0 - 0.016, -W.slab / 2); sign.userData.noShadow = true; sign.name = `plate ${name}`;
  return sign;
}
