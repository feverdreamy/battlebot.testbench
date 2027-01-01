// The door to the display models: what somebody sees who comes as near as 7 cm. The simulation keeps its own simple shapes
// (core/catalog/forms); a display model fits the same entry: same frame, axis, bore, mounting face and ports.
//
//   dress(entry, { level, colour, mirrored })   → Display, or null when nobody has made one yet: draw the present mesh then
//       entry    from COMPONENTS, or the component of core/make.js's make(). level: 'near' | 'middle'
//       colour   what the owner had it painted, or null
//   display.object()                            → Group in metres, in the component's frame. Shares geometry and material: cheap, make as many as you like
//   display.whole()                             → all of it as one geometry (for a BatchedMesh, or a picture)
//   levelFor(radius, distance)                  which level something of this size (m) wants from there (m)
//   new Dressed(entry, { … })                   → Object3D that picks its level by itself, from the camera that draws it (like three's LOD)
//   canDress(entry)                             is there a display model of it
//
// Thousands of them at once: many.js. On a robot, with damage: worn.js. Models are made when they are first needed and kept.
import { Group, Mesh, Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from './kit.js';
import { clearMaterial, stuffMaterial } from './stuff.js';
import * as drive from './drive.js';
import * as power from './power.js';
import * as rolling from './rolling.js';
import * as moving from './moving.js';
import * as gas from './gas.js';

/*
 * Every family file exports
 *   ids    { [catalogue id]: build }        for the one part that needs its own
 *   forms  { [shape.form]: build }          the usual way: everything the catalogue draws with that form (core/catalog/forms)
 *   kinds  { [kind]: build }                whatever else is of that kind
 * build(k, s, entry) draws with the kit k from the dimensions s = entry.shape. Returning false means: not this one.
 */
export const FAMILIES = { drive, power, rolling, moving, gas };

export function builderOf(entry) {
  for (const where of ['ids', 'forms', 'kinds']) {
    const key = { ids: entry.id, forms: entry.shape?.form, kinds: entry.kind }[where];
    for (const [file, family] of Object.entries(FAMILIES)) if (family[where]?.[key]) return { file, where, build: family[where][key] };
  }
  return null;
}
export const canDress = (entry) => !!(entry?.shape && builderOf(entry));
export const madeBy = (entry) => { const b = builderOf(entry); return b && `${b.file}.js, ${b.where}`; };

// The colour somebody chose goes where the catalogue puts it: on the biggest piece
const PAINTED = { wheel: 'tyreColour', rollerwheel: 'tyreColour' };

export class Display {
  constructor(entry, level, { groups, triangles }) {
    this.entry = entry; this.level = level; this.groups = groups; this.triangles = triangles; this.uses = 0; this.seen = 0; this.radius = 0;
    for (const { geometry: g } of groups) this.radius = Math.max(this.radius, g.boundingSphere.center.length() + g.boundingSphere.radius);
  }

  /** One mesh for each piece that moves by itself: userData.moves is null, 'spin', 'slide' or 'follow'. material: instead of the shared one */
  object({ material = stuffMaterial() } = {}) {
    const group = new Group(); group.name = this.entry.id;
    for (const g of this.groups) group.add(this.mesh(g, material));
    return group;
  }

  mesh(g, material = stuffMaterial()) {
    const mesh = new Mesh(g.geometry, g.clear ? clearMaterial() : material);
    mesh.name = `${this.entry.id}${g.moves ? ` (${g.moves})` : ''}`; mesh.userData.moves = g.moves; mesh.userData.part = this.entry.id;
    mesh.castShadow = !g.clear; mesh.receiveShadow = true; if (g.clear) mesh.renderOrder = 2;
    return mesh;
  }

  whole() {
    return (this.one ??= this.groups.length === 1 ? this.groups[0].geometry : mergeGeometries(this.groups.map((g) => g.geometry)));
  }

  dispose() { for (const g of this.groups) g.geometry.dispose(); this.one?.dispose(); }
}

// ---------------------------------------------------------------------------------------------------------------
// Making and keeping

const kept = new Map(), names = new WeakMap();
const ROOM = { near: 700_000, middle: 2_500_000 };              // triangles kept for later, when nobody shows them any more
let clock = 0;

/** What tells two entries apart: a home-made part may be called what it likes, its dimensions say what it is */
export function nameOf(entry) {
  if (!names.has(entry)) names.set(entry, `${entry.id} ${JSON.stringify(entry.shape)} ${JSON.stringify(entry.spec?.built ?? '')}`);
  return names.get(entry);
}
const keyOf = (entry, { level, colour, mirrored }) => `${level} ${colour ?? ''} ${mirrored ? 'm' : ''} ${nameOf(entry)}`;

export function known(entry, options) { return kept.get(keyOf(entry, options)) ?? null; }

export function dress(entry, { level = 'near', colour = null, mirrored = false } = {}) {
  if (level === 'far' || !entry?.shape) return null;
  const key = keyOf(entry, { level, colour, mirrored }); let display = kept.get(key);
  if (display === undefined) {
    const from = builderOf(entry); display = null;
    if (from) {
      const k = new Kit({ level, colour, mirrored }), s = colour ? { ...entry.shape, [PAINTED[entry.shape.form] ?? 'colour']: colour }
        : entry.shape;
      try { if (from.build(k, s, entry) !== false) display = new Display(entry, level, k.finish()); } catch (error) {
        console.error(`${entry.id}: its display model (${from.file}.js) could not be made.`, error);
      }
    }
    kept.set(key, display); if (display) forget(level);
  }
  if (display) display.seen = ++clock;
  return display;
}

function forget(level) {
  const list = [...kept].filter(([, d]) => d?.level === level); let sum = list.reduce((n, [, d]) => n + d.triangles, 0);
  for (const [key, d] of list.sort((a, b) => a[1].seen - b[1].seen)) {
    if (sum <= ROOM[level]) return; if (d.uses > 0 || d.seen === clock) continue; sum -= d.triangles; d.dispose(); kept.delete(key);
  }
}

// Whoever walks along a shelf would need twenty models in one picture. A few ms of making for each picture, and the rest a picture later
let began = 0, spent = 0;
export function whenThereIsTime(entry, options) {
  const have = kept.get(keyOf(entry, { colour: null, mirrored: false, ...options }));
  if (have !== undefined) { if (have) have.seen = ++clock; return have; }
  const now = performance.now(); if (now - began > 12) { began = now; spent = 0; }
  if (spent > 5) return undefined;
  const made = dress(entry, options); spent += performance.now() - now; return made;
}

export function levelFor(radius, distance, now = null) {
  const near = Math.max(0.4, Math.min(1.1, 0.3 + radius * 7)) * (now === 'near' ? 1.15 : 1),
    middle = Math.max(1.2, 1.2 + radius * 45) * (now === 'middle' || now === 'near' ? 1.12 : 1);
  return distance < near ? 'near' : distance < middle ? 'middle' : 'far';
}

/*
 * A part that changes its level by itself. `far`: an Object3D for further off (the present mesh); without it the middle one stays.
 *   most: 'near' | 'middle'        never finer than this
 */
export class Dressed extends Object3D {
  constructor(entry, { colour = null, mirrored = false, far = null, most = 'near', material } = {}) {
    super(); this.isLOD = true; this.autoUpdate = true;                     // the renderer calls update(camera) for these, but never for a Group
    Object.assign(this, { entry, options: { colour, mirrored }, far, most, material, level: null, display: null, shown: null });
    this.name = entry.id; this.size = Math.hypot(...entry.size) / 2000;
    if (far) this.add(far);
    this.show(dress(entry, { level: 'middle', colour, mirrored }));
  }

  show(display) {
    if (display === this.display) return;
    if (this.display) this.display.uses--; this.shown?.removeFromParent();
    this.display = display; this.shown = display?.object({ material: this.material }) ?? null; this.level = display?.level ?? 'far';
    if (display) { display.uses++; this.add(this.shown); this.shown.updateMatrixWorld(true); }
    if (this.far) this.far.visible = !display;
  }

  update(camera) {
    const e = this.matrixWorld.elements, c = camera.matrixWorld.elements,
      d = Math.hypot(e[12] - c[12], e[13] - c[13], e[14] - c[14]) / (camera.zoom || 1);
    let want = levelFor(this.size, Math.max(0, d - this.size * 0.5), this.level);
    if (want === 'near' && this.most === 'middle') want = 'middle';
    if (want === 'far' && !this.far) want = 'middle';
    if (want === this.level) return;
    if (want === 'far') { this.show(null); return; }
    const display = whenThereIsTime(this.entry, { level: want, ...this.options }); if (display) this.show(display);
  }

  let() { this.show(null); this.removeFromParent(); }
}
