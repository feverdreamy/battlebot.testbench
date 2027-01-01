// A store full of parts in one draw call: every kind at every level in one BatchedMesh, each piece at the level its distance asks for.
//
//   const shelves = new Many({ present });             present(id) → { v, i, tints }: the simulation's mesh, for far away (loadPresent of present.js)
//   scene.add(shelves.mesh);
//   const piece = shelves.add(entry, matrix, { colour }) → a number          matrix: from the component's frame (metres) to the world of shelves.mesh
//   shelves.place(piece, matrix) · shelves.hide(piece, true) · shelves.remove(piece)
//   shelves.update(camera)                              once a picture. Makes a few models at a time and forgets none
//   shelves.at(piece) → { entry, matrix }               what lies there (raycasting a BatchedMesh gives batchId, which is the piece)
import { BatchedMesh, Matrix4, Vector3 } from 'three';
import { levelFor, nameOf, whenThereIsTime } from './index.js';
import { presentOf, speckOf } from './present.js';
import { stuffMaterial } from './stuff.js';

const _v = new Vector3(), _p = new Vector3();
// Radius against distance: less than about 26 pixels on a screen 1440 high. Then a third of the triangles is enough
const SPECK = 0.0078;
// Near models are big and only a handful are near at once: they share this many places
const NEAR = { places: 24, corners: 16000, sides: 49500 };

export class Many {
  constructor({ present = null, pieces = 512, corners = 200_000, material = stuffMaterial(), near = true } = {}) {
    this.present = present; this.pieces = []; this.shapes = new Map(); this.near = near ? [] : null; this.turn = 0;
    this.mesh = new BatchedMesh(pieces, corners, corners * 3, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.name = 'parts';
    this.mesh.sortObjects = false;
    this.room = { corners, sides: corners * 3, usedCorners: 0, usedSides: 0, pieces, count: 0 };
  }

  // The number under which the mesh knows this kind at this level, or null when it is not made yet
  shape(entry, level, colour) {
    const key = `${level} ${colour ?? ''} ${nameOf(entry)}`; if (this.shapes.has(key)) return this.shapes.get(key);
    let display = null;
    if (level === 'far' || level === 'speck') { const raw = this.present?.(entry.id); if (raw) display = (level === 'far' ? presentOf : speckOf)(entry, raw); } else {
      display = whenThereIsTime(entry, { level, colour }); if (display === undefined) return undefined;
    }
    const id = display ? this.keep(display.whole()) : null; this.shapes.set(key, id); return id;
  }

  keep(geometry) {
    const { room } = this, corners = geometry.attributes.position.count, sides = geometry.index.count; let grow = false;
    while (room.usedCorners + corners > room.corners) { room.corners *= 2; grow = true; } while (room.usedSides
      + sides > room.sides) { room.sides *= 2; grow = true; }
    if (grow) this.mesh.setGeometrySize(room.corners, room.sides);
    room.usedCorners += corners; room.usedSides += sides; return this.mesh.addGeometry(geometry);
  }

  add(entry, matrix, { colour = null } = {}) {
    if (this.room.count >= this.room.pieces) { this.room.pieces *= 2; this.mesh.setInstanceCount(this.room.pieces); }
    const first = this.shape(entry, 'far', colour) ?? this.shape(entry, 'middle', colour); if (first == null) return -1;
    const id = this.mesh.addInstance(first), e = matrix.elements; this.room.count++;
    this.mesh.setMatrixAt(id, matrix);
    this.pieces[id] = { entry, colour, matrix: matrix.clone(), at: new Vector3(e[12], e[13], e[14]), size: Math.hypot(...entry.size) / 2000,
      level: 'far', shape: first, id, shown: true };
    return id;
  }

  place(id, matrix) {
    const p = this.pieces[id]; p.matrix.copy(matrix); p.at.setFromMatrixPosition(matrix); this.mesh.setMatrixAt(id, matrix);
  }
  hide(id, yes = true) { this.pieces[id].shown = !yes; this.mesh.setVisibleAt(id, !yes); }
  remove(id) { this.mesh.deleteInstance(id); this.pieces[id] = null; this.room.count--; }
  at(id) { return this.pieces[id] ?? null; }

  // Near models lie in places of a fixed size that are used again
  nearShape(piece) {
    const key = `${piece.colour ?? ''} ${nameOf(piece.entry)}`; let place = this.near.find((n) => n.key === key);
    if (!place) {
      const display = whenThereIsTime(piece.entry, { level: 'near', colour: piece.colour }); if (!display) return display;
      const whole = display.whole(); if (whole.attributes.position.count > NEAR.corners || whole.index.count > NEAR.sides) return null;
      if (this.near.length < NEAR.places) {
        place = { id: null, users: 0 }; this.near.push(place);
      } else place = this.near.filter((n) => !n.users).sort((a, b) => a.seen - b.seen)[0];
      if (!place) return undefined;
      if (place.id === null) {
        const { room } = this;
        let grow = false;
        while (room.usedCorners + NEAR.corners > room.corners) { room.corners *= 2; grow = true; } while (room.usedSides
          + NEAR.sides > room.sides) { room.sides *= 2; grow = true; } if (grow) this.mesh.setGeometrySize(room.corners, room.sides);
        room.usedCorners += NEAR.corners; room.usedSides += NEAR.sides; place.id = this.mesh.addGeometry(whole, NEAR.corners, NEAR.sides);
      } else this.mesh.setGeometryAt(place.id, whole);
      place.key = key;
    }
    place.seen = this.turn; return place;
  }

  update(camera) {
    this.turn++;
    const eye = _v.setFromMatrixPosition(camera.matrixWorld), local = this.inverse ??= new Matrix4();
    eye.applyMatrix4(local.copy(this.mesh.matrixWorld).invert());
    for (const p of this.pieces) {
      if (!p || !p.shown) continue;
      const away = _p.copy(p.at).distanceTo(eye) / (camera.zoom || 1); let want = levelFor(p.size, away, p.level);
      if (want === 'near' && !this.near) want = 'middle';
      if (want === 'far' && p.size < away * SPECK * (p.level === 'speck' ? 1.1 : 1)) want = 'speck';
      if (want === p.level && !(want === 'near')) continue;
      if (want === 'near') {
        if (p.place) { p.place.seen = this.turn; continue; } const place = this.nearShape(p);
        if (place) {
          place.users++; p.place = place; this.use(p, 'near', place.id); continue;
        } if (place === undefined) { if (p.level !== 'far') continue; want = 'middle'; } else want = 'middle';
        if (p.level === want) continue;
      }
      const id = this.shape(p.entry, want, p.colour); if (id === undefined) continue;
      this.use(p, want, id ?? p.first ?? p.shape);
    }
  }

  use(p, level, id) {
    if (p.place && level !== 'near') { p.place.users--; p.place = null; } p.level = level;
    if (p.shape === id) return;
    p.shape = id;
    this.mesh.setGeometryIdAt(p.id, id);
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); }
}
