// The language an agent drives a mech with: Testbench's (testbench.js, a copy without a letter changed), and what a machine has
// that a person has not. Every difference stands in this file, so that somebody who knows Testbench finds his way at once.
//   names   further places on a body, for me.hammer, 'foe.hammer': the limbs and tools of both machines
//   limbs   further hands and feet a pose may name: { handM: [0.4, 0, 1.2] }
//   shoulders  which shoulder a hand hangs on: { handR: 'shoulderR', beak: 'shoulderR' }
//   reach   how far a hand gets from its shoulder, in metres. Testbench has 0.62, a person's arm
import { PRELUDE as TESTBENCH } from './testbench.js';

const NEW = `
  run: (name, power = 1) => send({ op: 'run', name: String(name), v: Math.max(-1, Math.min(1, num(power, 1))) }),
  fire: (name) => send({ op: 'fire', name: String(name) }), retract: (name) => send({ op: 'retract', name: String(name) }),
  throttle: (v) => send({ op: 'throttle', v: Math.max(0, Math.min(1, num(v, 0))) }),
  say:`;

// The function of the agent's own that gave the order: the audience reads its name. The other machine never does. A small helper that only passes an order on (pose, valve) is not
// what it is doing: then it is the function that called it
const MAKER = `const maker = () => { try { for (const l of String(new Error().stack).split('\\n')) { if (!l.includes('move.js')) continue; const m = /at (?:async )?([A-Za-z_$][\\w$]*) /.exec(l); if (m && !/^(pose|valves?|set|send|act|post|hold|joints?|to)$/i.test(m[1])) return m[1].slice(0, 40); } } catch (e) { /* without a name then */ } return undefined; };`;

const changes = ({ names, limbs, reach, shoulders }) => [
  ["'footL', 'footR'];\nconst person", `'footL', 'footR', ...${JSON.stringify(names)}];\nconst person`],
  ["'saying', 'stance'])", "'saying', 'stance', 'tools', 'broken', 'heat', 'gas', 'joints', 'load', 'soles', 'lean', 'bar'])"],
  ['<= 0.62; };', `<= ${Number(reach)}; };`],
  // a machine may have one arm only, on either side, or more than two: its shoulder is asked for by any word for the hand, and without one it is the arm there is
  ["const s = part(S.me, hand === 'L' ? 'shoulderL' : 'shoulderR');", `const s = part(S.me, ${JSON.stringify(shoulders)}[hand] ?? (hand === 'L' ? 'shoulderL' : 'shoulderR')) ?? part(S.me, 'shoulderR') ?? part(S.me, 'shoulderL') ?? part(S.me, 'chest');`],
  ["const LIMBS = ['handL', 'handR', 'footL', 'footR'];", `const LIMBS = ['handL', 'handR', 'footL', 'footR', ...${JSON.stringify(limbs)}];`],
  ['let weight = 0, over = false; const send = (o) => {', `${MAKER}\nlet weight = 0, over = false; const send = (o) => { if (o.op !== 'say') o.by = maker();`],
  ['\n  say:', NEW],
];

export function language({ names = [], limbs = [], reach = 0.62, shoulders = {} } = {}) {
  let text = TESTBENCH;
  for (const [old, now] of changes({ names, limbs, reach, shoulders })) {
    if (text.split(old).length !== 2) throw new Error(`The language of Testbench has changed: "${old.trim()}" is not in it once.`);
    text = text.replace(old, () => now);
  }
  return text;
}
