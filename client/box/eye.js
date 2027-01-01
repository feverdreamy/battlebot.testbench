// What a robot's own camera sees, in a small picture under its name plate: drawn from where the lens sits, with the marks its
// computer has made in it. The picture is what the lens sees now; the marks are from the picture before, 0.09 s earlier, as they
// are for the robot. Without a camera on board there is no picture, and with a tape from before there were cameras none either.
//
//   const eyes = new EyeViews(arena)       after the machines are in the box (arena.set)
//   eyes.draw(t, warm)                     once a frame, after the large picture: both while warming up, then one each second frame
//   eyes.dispose()
//   eyes.shown(side)                       there is such a picture for this side, and room for it
//
// Where it stands: whoever writes the words over the box may have places for it, hud.eyes = [node, node] (client/page/screens/ring.js).
// Then it lies in the flow of the page there, in the page's own look, and is only drawn while that place can be seen. Without them it
// stands under the plates of the box's own display (client/hud.js).
//
// It reads head.robots[k].eyes ([{ id, item, fov, w, h, fps, link, at, dir, up }], m) and tape.eyes ('side:id' → rows of
// [frame, frame of the picture, why, [[kind, number, x0, y0, x1, y1, cm, sure], …]], x and y in thousandths of the picture) and
// tape.minds[k] (rows of [frame, state, why, values]): one line under the picture says what the robot is doing.
import { HalfFloatType, Mesh, NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3, WebGLRenderTarget } from 'three';
import { el, svg } from './plan.js';
import { HIDDEN } from './room.js';
import { FACE } from './type.js';

const WIDE = 320, HIGH = 240, KIND = ['robot', 'rotor', 'piece'];
const NARROW = 900;                // px of the page: below that there is no room for it
const BEHIND = 0.0005;             // m the glass lies behind its rim, as in sim/eyes.js: a plate that touches the rim hides everything here too
const SHUTS = 4;                   // s after the camera died: then only the line stays that says so
const PLAIN = {                    // what sim/power.js says about a sensor that is off, for people who don't know the wiring
  'it came off': 'The camera came off', 'it is broken': 'The camera is broken', 'its signal lead reaches no receiver or microcontroller': 'The lead of the camera is cut',
};
const SHORT = { 'the other one is not in front of it': 'Nobody in front of it', 'it looks above or below the other one': 'Looks too high or too low' };       // the line holds some 30 letters
const STYLE = `
.kh-eye { position: absolute; width: 15.4em; box-sizing: border-box; border: .5em solid #262c80; border-bottom: 0; outline: 1px solid rgb(232 235 238 / .8); box-shadow: 0 .1em .7em rgb(4 5 16 / .5); font: 500 .92em/1.25 ${FACE}; color: #e8ebee; opacity: 0; transition: opacity .5s; }
.kh.on .kh-eye { opacity: 1; } .kh-eye.a { left: 1.3em; } .kh-eye.b { right: 1.3em; }
.kh-eye .pic { position: relative; aspect-ratio: 4 / 3; overflow: hidden; } .kh-eye .pic svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.kh-eye .pic path { fill: none; stroke: #fff; stroke-width: 2; vector-effect: non-scaling-stroke; } .kh-eye .pic path.rotor { stroke: #ff6a4a; } .kh-eye .pic path.piece { stroke: #e8ebee; stroke-opacity: .6; stroke-width: 1; }
.kh-eye .off { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; background: #07080c; font-weight: 600; padding: 0 1em; }
.kh-eye p { margin: 0; padding: .42em .5em .4em; background: #262c80; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .kh-eye .doing { padding-top: 0; font-weight: 600; } .kh-eye [hidden] { display: none; }
.kh-eye.in { position: static; width: 12.5rem; border: 0; outline: 0; box-shadow: none; opacity: 1; font: inherit; color: inherit; text-align: left; } .kh-eye.in .pic { outline: 1.5px solid currentColor; outline-offset: -1px; }
.kh-eye.in p { background: none; padding: .3rem 0 0; white-space: normal; } .kh-eye.in .off { color: #e8ebee; }
@media (max-width: ${NARROW}px) { .kh-eye { display: none; } }
`;

/** The rows of one camera up to a moment: the last one counts. */
export function rowAt(rows, frame) {
  let lo = 0, hi = rows?.length ?? 0;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid][0] <= frame) lo = mid + 1; else hi = mid; }
  return lo ? rows[lo - 1] : null;
}

/** What it is doing: "Going round. Drum is at 40 %" */
export const thought = (row) => (row?.[1] ? [row[1], row[2]].filter(Boolean).map((s) => s.replace(/^./, (c) => c.toUpperCase()).replace(/\.$/, '')).join('. ') : '');

/** The other line: what it has found, or why it has not. */
export function sentence([, , why, things]) {
  const robot = things.find(([kind]) => KIND[kind] === 'robot');
  if (robot) return `Sees it, ${(robot[6] / 100).toFixed(1)} m away`;
  return SHORT[why] ?? (why ? why.replace(/^./, (c) => c.toUpperCase()) : 'Sees nobody');
}
export const isOff = ([, , why]) => PLAIN[why] ?? (/has no power$|^it gets /.test(why) ? 'The camera has no power' : null);

// Corners round a robot, a line under a rotor, a thin box round a piece. x and y in thousandths.
export function markOf([kind, , x0, y0, x1, y1]) {
  if (KIND[kind] === 'rotor') return `M${x0} ${y1}H${x1}`;
  if (KIND[kind] === 'piece') return `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  const qx = Math.min(45, (x1 - x0) / 3), qy = Math.min(60, (y1 - y0) / 3);
  return `M${x0} ${y0 + qy}V${y0}H${x0 + qx}M${x1 - qx} ${y0}H${x1}V${y0 + qy}M${x1} ${y1 - qy}V${y1}H${x1 - qx}M${x0 + qx} ${y1}H${x0}V${y1 - qy}`;
}

export class EyeViews {
  constructor(arena) {
    this.arena = arena;
    this.views = arena.fighters.flatMap((f, side) => (f.model.eyes?.length ? [this.view(f, side, f.model.eyes[0])] : []));       // one picture each, however many cameras
    if (!this.views.length) return;
    this.style = el('style'); this.style.textContent = STYLE; arena.hud.root.append(this.style);
    this.screen = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: { tPicture: { value: null }, uTime: { value: 0 }, uWeak: { value: 0 } }, depthTest: false, depthWrite: false, blending: NoBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: CHEAP_LENS,
    }));
    this.flat = new Scene(); this.flat.add(this.screen); this.ortho = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.count = 0;
  }

  shown(side) { return this.arena.wide >= NARROW && this.views.some((v) => v.side === side); }

  view(f, side, eye) {
    const camera = new PerspectiveCamera(2 * Math.atan(Math.tan((eye.fov * Math.PI) / 360) * (eye.h / eye.w)) * (180 / Math.PI), eye.w / eye.h, 0.0003, 40);
    camera.layers.enable(HIDDEN);
    const marks = svg('svg', { viewBox: '0 0 999 999', preserveAspectRatio: 'none' }), off = el('div', 'off'), pic = el('div', 'pic', marks, off), words = el('p'), doing = el('p', 'doing');
    const place = this.arena.hud.eyes?.[side] ?? null, box = el('section', `kh-eye ${place ? 'in' : side ? 'b' : 'a'}`, pic, words, doing);
    box.setAttribute('aria-label', `What the camera of ${f.name} sees`);
    off.hidden = true;
    (place ?? this.arena.hud.root).append(box);
    doing.hidden = true;
    return { f, side, eye, camera, marks, off, pic, words, doing, box, home: place, target: new WebGLRenderTarget(WIDE, HIGH, { type: HalfFloatType, samples: 4 }), row: undefined, link: f.links[eye.link] ?? null };
  }

  draw(t, warm = false) {
    if (!this.views.length || (!warm && this.arena.wide < NARROW)) return;
    // The plate can still be hidden, and the first camera normally sits out the odd pictures.
    // Fill both targets now and exercise the lens once, even when the plate has no size yet.
    if (warm) {
      for (const v of this.views) this.look(v);
      this.lens(this.views[0], t, [0, 0, 1, 1]); return;
    }
    this.count++;
    this.views.forEach((v, k) => {
      const frame = Math.floor(t * 60 + 1e-6), row = rowAt(this.arena.tape.eyes?.get(`${v.side}:${v.eye.id}`), frame);
      if (row !== v.row) this.tell(v, row);
      const shut = v.dark && t - v.row[0] / 60 > SHUTS;
      if (shut !== v.shut) { v.shut = shut; v.pic.hidden = shut; v.words.textContent = shut ? v.off.textContent : v.dark ? 'No picture' : v.words.textContent; }
      const mind = thought(rowAt(this.arena.tape.minds?.[v.side], frame));
      if (mind !== v.mind) { v.mind = mind; v.doing.textContent = mind; v.doing.hidden = !mind; }
      if (!v.dark && (this.count + k) % 2 === 0) this.look(v);
      this.show(v, t);
    });
  }

  // The marks and the line under them
  tell(v, row) {
    v.row = row;
    const off = row && isOff(row);
    v.dark = !!off;
    v.off.hidden = !off;
    if (off) v.off.textContent = off;
    v.marks.replaceChildren(...(row && !off ? row[3] : []).map((thing) => svg('path', { d: markOf(thing), class: KIND[thing[0]] })));
    v.words.textContent = !row ? 'Camera' : off ? 'No picture' : sentence(row);
    v.shut = undefined;
  }

  // The box as it is lit already, from the lens. The floor's reflection belongs to the large picture, so here it has none.
  look(v) {
    const { renderer, scene, room } = this.arena, { eye, camera, f } = v, node = f.built.linkNodes[eye.link] ?? f.built.linkNodes[0];
    const from = eye.link ? v.link?.at ?? [0, 0, 0] : [0, 0, 0], scale = eye.link ? 0.001 : 0;
    node.updateWorldMatrix(true, false);
    camera.position.set(...eye.at.map((x, k) => x - eye.dir[k] * BEHIND - from[k] * scale)).applyMatrix4(node.matrixWorld);
    camera.up.set(...eye.up).transformDirection(node.matrixWorld);
    camera.lookAt(_a.set(...eye.dir).transformDirection(node.matrixWorld).add(camera.position));
    camera.updateMatrixWorld();
    const mirror = room.floorUniforms.uBox.value, was = mirror.z, { autoUpdate } = renderer.shadowMap;
    mirror.z = 0; renderer.shadowMap.autoUpdate = false;
    const panes = f.built.states.filter((s) => s.clear && !s.spec.colour && s.node.visible);                 // it looks through its own clear plates, not at the lamps that shine in them
    for (const s of panes) s.node.visible = false;
    renderer.setRenderTarget(v.target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
    for (const s of panes) s.node.visible = true;
    mirror.z = was; renderer.shadowMap.autoUpdate = autoUpdate;
  }

  // Into the hole of its frame, straight on the large picture: nothing is read back from the graphics card.
  show(v, t) {
    const { hud } = this.arena;
    if (!(v.home ? this.within(v) : this.under(v, hud.sides[v.side])) || v.dark) return;
    this.lens(v, t, v.place);
  }

  lens(v, t, [x, y, w, h]) {
    const { renderer, wide, high } = this.arena, { uniforms } = this.screen.material;
    uniforms.tPicture.value = v.target.texture; uniforms.uTime.value = t % 10; uniforms.uWeak.value = v.row?.[2] ? 1 : 0;
    renderer.setScissorTest(true); renderer.setScissor(x, high - y - h, w, h); renderer.setViewport(x, high - y - h, w, h);
    renderer.render(this.flat, this.ortho);
    renderer.setScissorTest(false); renderer.setScissor(0, 0, wide, high); renderer.setViewport(0, 0, wide, high);
  }

  // In the place the page has for it: wherever that is just now. Not while the page hides it, for the picture lies under the page
  within(v) {
    if (this.count % 4 && v.place) return v.seen;
    const at = v.pic.getBoundingClientRect(), on = this.arena.renderer.domElement.getBoundingClientRect();
    v.seen = at.width > 1 && (v.pic.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true);
    v.place = [at.left - on.left, at.top - on.top, at.width, at.height];
    return v.seen;
  }

  // Under the name plate, and under the count when somebody is being counted out. What its builder says goes below it.
  under(v, plate) {
    const key = `${this.arena.wide}x${this.arena.high} ${plate.count.hidden} ${plate.box.offsetHeight} ${v.doing.hidden} ${v.shut}`;
    if (key === v.key) return true;
    v.key = key;
    const gap = 0.5 * parseFloat(getComputedStyle(hudOf(plate.box)).fontSize), top = plate.box.offsetTop + plate.box.offsetHeight + gap + (plate.count.hidden ? 0 : plate.count.offsetHeight + gap);
    v.box.style.top = `${top}px`;
    plate.says.style.top = `${top + v.box.offsetHeight + gap}px`;
    v.place = [v.box.offsetLeft + v.pic.offsetLeft + v.box.clientLeft, top + v.pic.offsetTop + v.box.clientTop, v.pic.offsetWidth, v.pic.offsetHeight];
    return true;
  }

  dispose() {
    for (const v of this.views) { v.box.remove(); v.target.dispose(); }
    this.style?.remove(); this.screen?.geometry.dispose(); this.screen?.material.dispose();
    this.views = [];
  }
}

const _a = new Vector3();
const hudOf = (box) => box.closest('.kh') ?? box;

// A camera for 48 dollars: few pixels, noise, dark corners, not much colour
const CHEAP_LENS = /* glsl */`
varying vec2 vUv; uniform sampler2D tPicture; uniform float uTime, uWeak;
float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tPicture, vUv).rgb;
  c = 1.0 - exp(-c * 1.5);
  c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.72);
  c = pow(c, vec3(1.0 / 2.2));
  vec2 cell = floor(vUv * vec2(320.0, 240.0)), out2 = vUv - 0.5;
  c += (noise(cell + floor(uTime * 20.0) * 7.0) - 0.5) * (0.07 + 0.05 * uWeak);
  c *= 1.0 - 0.9 * dot(out2, out2);
  gl_FragColor = vec4(c, 1.0);
}`;
