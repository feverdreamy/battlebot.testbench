// One room of the house, empty, with its light on and its camera at the bench: what bench.js needs around it.
// The page of the real house has all of this already; here it is as short as it can be.
import { Group, NoToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { AGENTS } from '../house/agents.js';
import { Eye } from '../house/eye.js';
import { cutEdges, pits } from '../house/frame.js';
import { studio } from '../house/ground.js';
import { House } from '../house/house.js';
import { readPacked } from '../house/packed.js';
import { Shade } from '../house/shade.js';
import { Shadows } from '../house/shadows.js';
import { Picture } from '../look-lab/picture.js';
import { RoomLight } from '../look-lab/room-light.js';
import { makeSet } from '../look-lab/set.js';
import { makeShelf } from '../look-lab/shelf.js';

const ONE = { cols: 1, rows: 1 };
// Where the lens stands open and where it is nearly shut: [metres to what is sharp, f]
const STOPS = [[0.25, 13], [0.6, 11], [1.4, 7.5], [2.6, 11], [4.8, 20], [9, 60]];

export async function json(url) {
  const { body, ok } = await fetch(url);
  if (!ok) throw new Error(`${url} is not there`);
  return new Response(url.endsWith('.gz') ? body.pipeThrough(new DecompressionStream('gzip')) : body).json();
}

export async function openRoom({ canvas, name = 'Wick', sharpest = 1.5 }) {
  const parts = json('/look/parts.json.gz'), shelves = json('/look/rooms.json');
  const [shapes, lights, shine] = await Promise.all(['set', 'light', 'shine'].map((n) => readPacked(`/look/room.${n}.bin`)));
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = NoToneMapping;
  const scene = new Scene(), camera = new PerspectiveCamera(36, innerWidth / innerHeight, 0.03, 60), eye = new Eye(camera, ONE);
  const light = new RoomLight(renderer, scene, lights, shapes), set = makeSet(shapes, light.map, camera), picture = new Picture(renderer, scene, camera, light);
  scene.add(light.adopt(set.root));
  picture.hidden.push(...set.ink);
  light.mirror(shine);
  const shadows = new Shadows(renderer, scene, light, set.root), house = new House({ renderer, scene, camera, picture, light, set, shadows });
  house.grow(1, 1);
  house.addOutside(studio(house), cutEdges(house), pits(house), cutEdges(house, 'store'));
  const room = house.room(0);
  house.welcome(room, AGENTS.find((a) => a.name === name));
  house.focus = room;
  room.wanted = 1;
  house.lifts.forEach((lift) => { lift.z = lift.to = 0; });

  const lab = { renderer, scene, camera, eye, picture, light, set, shadows, house, room, shade: new Shade(renderer, shapes), sharp: new Vector3(0, 0, 0.75), parts, compile };
  const resize = () => {
    eye.resize(innerWidth, innerHeight, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    picture.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, sharpest));
    picture.fresh = true;
  };
  addEventListener('resize', resize);
  resize();

  // Shaders made beforehand only fit when they are made for the picture they are drawn into
  function compile(object) {
    renderer.setRenderTarget(picture.targets.main);
    const done = renderer.compileAsync(object, camera, scene);
    renderer.setRenderTarget(null);
    return done;
  }

  lab.furnish = async (work, { spare = true } = {}) => {
    const [meshes, own] = await Promise.all([parts, shelves]), shelf = await makeShelf(own[name].shelf, meshes);
    const mine = spare ? await makeShelf(own[name].bench, meshes) : null;
    if (mine) { mine.force(true); work.add(mine); }
    light.adopt(work);
    light.adopt(shelf);
    await compile(shelf);
    const body = new Group();                                // whoever works here goes into it, and into room.person
    house.scene.add(body);
    house.furnish(room, { maker: { group: work, crew: { group: body, get fx() { return room.person?.fx; } }, present: true }, shelf });
  };
  lab.lens = () => {
    picture.on = lab.sharp;
    picture.aperture = apertureAt(lab.sharp.distanceTo(camera.position)) * (1 + 40 * eye.passing);
    Object.assign(picture, { corners: 0.9, exposure: 0.63, air: 0.0024, airAt: [0, 0] });
  };
  return lab;
}

function apertureAt(d) {
  const k = STOPS.findIndex(([m]) => m >= d);
  if (k === 0) return STOPS[0][1];
  if (k < 0) return STOPS.at(-1)[1];
  const [near, f0] = STOPS[k - 1], [far, f1] = STOPS[k];
  return f0 * (f1 / f0) ** (Math.log(d / near) / Math.log(far / near));
}
