// The pictures agents get with their answers, put together from core/draw.js.
import { clothesOf } from './dressed.js';

const VIEWS = ['iso', 'front', 'back', 'left', 'right', 'top', 'under'];

// 'iso, top' | '35,20' | [35, 20] | ['iso', [35, 20]] → a list of views draw() understands
export function viewsOf(given) {
  if (given === undefined || given === null || given === '') return ['iso'];
  if (Array.isArray(given)) return given.length === 2 && given.every((v) => Number.isFinite(Number(v))) ? [given.map(Number)] : given.flatMap(viewsOf);
  const text = String(given).trim().toLowerCase().replace(/[[\]"]/g, '');
  const angles = /^(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)$/.exec(text);
  if (angles) return [[Number(angles[1]), Number(angles[2])]];
  return text.split(/[\s,+]+/).filter(Boolean).map((word) => {
    const view = { below: 'under', bottom: 'under', above: 'top', side: 'left', rear: 'back', perspective: 'iso', '3d': 'iso' }[word] ?? word;
    if (!VIEWS.includes(view)) throw new Error(`There is no view "${word}". Use ${VIEWS.join(', ')}, or two angles [azimuth, elevation] in degrees. Several at once: "iso, top".`);
    return view;
  });
}

export function robotPicture(core, robot, options) {
  const { view, explode, xray, only, labels, grid, section } = options === true ? {} : options;
  const views = viewsOf(view).slice(0, 6);
  const [w, h] = views.length === 1 ? [1000, 720] : [760, 560];
  const set = {
    explode: Math.min(1, Math.max(0, Number(explode) || 0)), xray: !!xray, labels: labels ?? views.length === 1, grid: grid ?? true, w, h,
    ...clothesOf(robot), ...(only?.length ? { only } : {}), ...(section ? { section: String(section).toLowerCase().replace(/\s/g, '') } : {}),
  };
  const drawn = views.map((v) => core.draw(robot, { ...set, view: v }));
  return drawn.length === 1 ? drawn[0] : core.sheet(drawn, drawn.length === 4 ? 2 : Math.min(3, drawn.length));
}

// A made part as draw() takes it, in its own colour when it has been painted
function pieceOf(core, one) {
  // copper, steel and cells of a component, a piece of another metal, paint through a mask
  return core.piecesByTint(one) ?? [{ mesh: one.mesh, look: one.look ?? core.MATERIALS[one.material ?? one.spec.material]?.look ?? 'aluminium', colour: one.colour ?? null }];
}

// Three views of one new part, or one view each of several
export function partsPicture(core, made) {
  if (made.length === 1) {
    return core.sheet(['iso', 'top', 'front'].map((view) => core.draw(pieceOf(core, made[0]), { view, w: 500, h: 400, grid: true, labels: false, title: made[0].id })), 3);
  }
  const shown = made.slice(0, 9);
  return core.sheet(shown.map((one) => core.draw(pieceOf(core, one), { view: 'iso', w: 420, h: 330, grid: true, labels: false, title: one.id })), Math.min(3, shown.length));
}

// The piece after each step, the last ones if there were many
export function stepsPicture(core, stages) {
  const shown = stages.slice(-6);
  if (shown.length === 1) return partsPicture(core, shown);
  return core.sheet(shown.map((one) => core.draw(pieceOf(core, one), { view: 'iso', w: 460, h: 350, grid: true, labels: false, title: one.say })), Math.min(3, shown.length));
}

// What happened in a test: up to six moments. frames: [{ t, poses, against?: poses of the other robot, fit?: { min, max } }]
export function filmStrip(core, robot, frames, other) {
  if (!frames?.length) return null;
  const most = 6;
  const picked = frames.length <= most ? frames : Array.from({ length: most }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (most - 1))]);
  const drawn = picked.map((frame) => core.draw(robot, {
    view: 'iso', w: 460, h: 350, labels: false, grid: true, poses: frame.poses, t: frame.t, ...clothesOf(robot),
    ...(other && frame.against ? { against: { target: other, poses: frame.against } } : {}), ...(frame.fit ? { fit: frame.fit } : {}),
  }));
  return core.sheet(drawn, Math.min(3, drawn.length));
}
