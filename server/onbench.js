// What the page has to know to show somebody building the machine, on top of what it draws (core.model): how every piece is
// held, how every part of its own is made, and what the inspector would say. See client/stage/README.md.
import { handwork } from './handwork.js';

const REMARKS = 12;
const round = (p, d = 1) => p?.map((v) => Math.round(v * 10 ** d) / 10 ** d) ?? null;

export function onBench(robot, design) {
  return { joints: jointsOf(robot), made: madeOf(robot, design), remarks: remarksOf(robot) };
}

// Every joint once, bolts by their place in model.bolts (which goes through robot.joints in the same order)
function jointsOf(robot) {
  let bolt = 0;
  return robot.joints.map((j) => {
    const first = bolt;
    bolt += j.bolts.length;
    return {
      a: robot.items[j.a].id, b: robot.items[j.b].id, type: j.type, n: j.n, size: j.size ?? null, grade: j.grade ?? null,
      at: round(j.at), dir: round(j.normal ?? j.dir ?? null, 3), bolts: j.bolts.length ? [first, j.bolts.length] : null,
      ...(j.path ? { path: j.path.map((p) => round(p)) } : {}),
    };
  });
}

// The agent's own parts and components: what is started from, on which machine, and what was done to it by hand
function madeOf(robot, design) {
  const out = {}, items = new Map();
  for (const item of robot.items) if (!items.has(item.use)) items.set(item.use, item);
  for (const [id, spec] of Object.entries(design.parts ?? {})) {
    const item = items.get(id);
    out[id] = {
      process: spec.steps?.length ? 'hand' : item?.process ?? guessed(spec), make: spec.make ?? null, material: spec.material ?? null, thickness: spec.thickness ?? null,
      round: /\.revolve\s*\(/.test(spec.code ?? '') || spec.steps?.some((s) => /^(turn|lathe)$/i.test(s?.do ?? '')) || false,
      colour: spec.colour ?? null, steps: spec.steps?.length ? spec.steps.slice(0, 60).map(handwork).filter(Boolean) : null,
    };
  }
  return out;
}

const guessed = (spec) => (spec.make ? 'component' : spec.material === 'vinyl' ? 'sticker' : spec.thickness ? 'cut' : null);

// `where` is an id most of the time; `ids` are the pieces it is about
function remarksOf(robot) {
  const known = new Set([...robot.items.map((i) => i.id), ...robot.circuit.wires.map((w) => w.id)]);
  return robot.problems.slice(0, REMARKS).map(({ level, where, say }) => {
    const ids = [...new Set(String(`${where} ${say}`).match(/[A-Za-z_]\w*/g) ?? [])].filter((word) => known.has(word)).slice(0, 4);
    return { level, where: where ?? null, ids, say: String(say).slice(0, 220) };
  });
}
