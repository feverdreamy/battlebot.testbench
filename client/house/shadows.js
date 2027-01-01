// Shadow maps for a house of rooms. Every room has its own sun and its own lamp at the shelf, so every room has its own two maps.
// The room one is in gets large ones that are drawn for every picture; the others get small ones, one of them a frame, in turn.
// What never moves (walls, bench, machines) is the same in all rooms: drawn once and laid over the rest.
import {
  AlwaysDepth, DepthTexture, FloatType, GLSL3, LessDepth, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry,
  RawShaderMaterial, Scene, WebGLRenderTarget,
} from 'three';

export const SIZES = { fine: { sun: 4096, lamp: 2048 }, far: { sun: 2048, lamp: 1024 } };
const VERTEX = 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COPY = `precision highp float; precision highp sampler2D; uniform sampler2D tFrom; out vec4 o;
  void main() { o = vec4(0.0); gl_FragDepth = texelFetch(tFrom, ivec2(gl_FragCoord.xy), 0).r; }`;

export class Shadows {
  // still: the group with everything that never moves
  constructor(renderer, scene, { sun, spot }, still) {
    Object.assign(this, { renderer, scene, sun, lamp: spot, still, kept: new Map(), rooms: new Map(), flat: new Scene(), eye: new OrthographicCamera(-1, 1, 1, -1, 0, 1) });
    this.nowhere = new OrthographicCamera(-0.001, 0.001, 0.001, -0.001, 0, 0.001); this.nowhere.position.set(0, 0, 50);
    this.small = new WebGLRenderTarget(4, 4);
    this.copy = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: COPY, uniforms: { tFrom: { value: null } }, depthTest: true, depthWrite: true, colorWrite: false,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.copy); quad.frustumCulled = false; this.flat.add(quad);
    for (const light of [sun, spot]) { light.shadow.autoUpdate = false; light.shadow.needsUpdate = false; }
    this.casts = []; still.traverse((o) => { if (o.isMesh && o.castShadow) this.casts.push(o); });
  }

  // To be called while the things of this room are the ones that are visible. how: 'fine' or 'far'. moving: draw it again now.
  // tools: do the set's own loose tools lie on this bench. store: { version, people, lamp } for an aisle of the store; lamp: draw it again too
  use(key, how, moving, { tools = false, store = null } = {}) {
    const id = `${key} ${how}`, size = SIZES[how], kept = `${size.sun} ${tools}`;
    let maps = this.rooms.get(id);
    const fresh = !maps;
    if (fresh) this.rooms.set(id, (maps = { sun: null, lamp: null, matrix: new Matrix4(), stale: true, shelves: null, version: -1 }));
    this.sun.shadow.map = maps.sun; this.lamp.shadow.map = maps.lamp;
    this.sun.shadow.mapSize.set(size.sun, size.sun); this.lamp.shadow.mapSize.set(size.lamp, size.lamp);
    if (fresh || moving || maps.stale || store?.lamp) {
      // The store has no sun. It must never be the one that keeps the shadow of the still things: they are hidden while it is drawn,
      // and every room would get the empty map
      const sunny = this.sun.intensity > 0;
      if (sunny && !this.kept.has(kept)) { this.kept.set(kept, this.keep(size.sun, tools)); this.sun.shadow.map = maps.sun; }
      if (store && (fresh || maps.version !== store.version)) this.keepShelves(maps, store, size.lamp);
      this.draw(sunny || fresh, fresh || maps.stale || store?.lamp);
      Object.assign(maps, { sun: this.sun.shadow.map, lamp: this.lamp.shadow.map, stale: false });
      if (sunny) this.lay(this.kept.get(kept).depthTexture, maps.sun, LessDepth);
      if (store) this.lay(maps.shelves.depthTexture, maps.lamp, LessDepth);
      maps.matrix.copy(this.lamp.shadow.matrix);
    }
    this.lamp.shadow.matrix.copy(maps.matrix);
  }

  // The store and everything on its shelves: more triangles than the rest of the house together. They do not move, so the lamp up there
  // draws them once, and again when something was taken off a shelf. Whoever is there is drawn over that (use)
  addStore(...still) {
    this.shelves = [];
    for (const root of still) root.traverse((o) => { if (o.isMesh && o.castShadow) { this.shelves.push(o); o.castShadow = false; } });
  }

  keepShelves(maps, { version, people }, size) {
    const from = this.renderer.getRenderTarget(), was = this.lamp.shadow.map;
    for (const o of this.shelves) o.castShadow = true;
    for (const o of people) o.visible = false;
    this.lamp.shadow.map = null;
    this.pass(this.lamp);
    for (const o of this.shelves) o.castShadow = false;
    for (const o of people) o.visible = true;
    this.renderer.setRenderTarget(from);
    maps.shelves ??= this.depthOnly(size);
    this.lay(this.lamp.shadow.map.depthTexture, maps.shelves, AlwaysDepth);
    this.lamp.shadow.map.depthTexture.dispose(); this.lamp.shadow.map.dispose(); this.lamp.shadow.map = was;
    maps.version = version;
  }

  depthOnly(size) {
    const map = new WebGLRenderTarget(size, size, { depthTexture: new DepthTexture(size, size, FloatType) });
    map.depthTexture.minFilter = map.depthTexture.magFilter = NearestFilter;
    return map;
  }

  // What stands on the shelf, or how the light falls, has changed there
  stir(key) { for (const [id, maps] of this.rooms) if (id.startsWith(`${key} `)) maps.stale = true; }

  // Maps of the large size are dear: only the room one is in keeps them
  forget(how, except) {
    for (const [id, maps] of this.rooms) {
      if (!id.endsWith(how) || id === `${except} ${how}`) continue;
      for (const map of [maps.sun, maps.lamp, maps.shelves]) { map?.depthTexture?.dispose(); map?.dispose(); }
      this.rooms.delete(id);
    }
  }

  draw(sun, lamp) {
    const { renderer } = this, from = renderer.getRenderTarget();
    if (lamp) {                                              // the lamp knows no kept map: everything is drawn into it, once
      for (const o of this.casts) o.castShadow = true;
      this.pass(this.lamp);
      for (const o of this.casts) o.castShadow = false;
    }
    if (sun) this.pass(this.sun);
    renderer.setRenderTarget(from);
  }

  pass(light) {
    const { renderer } = this; light.shadow.needsUpdate = true;
    renderer.shadowMap.autoUpdate = true; renderer.setRenderTarget(this.small);
    renderer.render(this.scene, this.nowhere); renderer.shadowMap.autoUpdate = false;
  }

  // The shadow of the still things alone, at one size, with or without the loose tools
  keep(size, tools) {
    const others = [], { sun } = this, was = [];
    const mine = new Set(this.casts);
    this.scene.traverse((o) => { if (o.isMesh && o.castShadow && !mine.has(o)) others.push(o); });
    for (const group of this.still.children) { was.push(group.visible); group.visible = tools || group.name !== 'tools'; }
    for (const o of others) o.castShadow = false;
    for (const o of this.casts) o.castShadow = true;
    sun.shadow.map = null; sun.shadow.mapSize.set(size, size);
    const from = this.renderer.getRenderTarget(); this.pass(sun); this.renderer.setRenderTarget(from);
    for (const o of others) o.castShadow = true;
    for (const o of this.casts) o.castShadow = false;
    this.still.children.forEach((group, k) => { group.visible = was[k]; });
    const kept = this.depthOnly(size);
    this.lay(sun.shadow.map.depthTexture, kept, AlwaysDepth);
    sun.shadow.map.depthTexture.dispose(); sun.shadow.map.dispose(); sun.shadow.map = null;
    return kept;
  }

  lay(from, to, how) {
    const { renderer } = this, clear = renderer.autoClear, auto = renderer.shadowMap.autoUpdate, before = renderer.getRenderTarget();
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    this.copy.uniforms.tFrom.value = from; this.copy.depthFunc = how;
    renderer.setRenderTarget(to); renderer.render(this.flat, this.eye);
    renderer.setRenderTarget(before); renderer.autoClear = clear; renderer.shadowMap.autoUpdate = auto;
  }
}
