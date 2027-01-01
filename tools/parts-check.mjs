// Makes display models (client/parts) without a browser and says what is wrong with them.
//   node tools/parts-check.mjs                    all there are, and how many are missing
//   node tools/parts-check.mjs outrunner          a kind, a form, a file of client/parts (drive, power …) or the beginning of an id
//   node tools/parts-check.mjs ram-25 --cost      where its triangles go: count, times, the line that drew them
//   node tools/parts-check.mjs ram-25 --time      best of 25, ms (the first one is always slower: nothing is warm yet)
//   node tools/parts-check.mjs drive --missing    what is still to be made for that file
// over: mm it sticks out of the catalogue's box. short: mm it stays inside. Both have to be small. ! marks what README.md does not allow.
import os from 'node:os';
import { COMPONENTS } from '../core/catalog.js';
import { canDress, dress, FAMILIES } from '../client/parts/index.js';
import { Kit } from '../client/parts/kit.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
// Triangles: the first for what fits into a hand, the second for what is bigger. mm
const MOST = { near: [16_000, 22_000], middle: [3500, 5000] }, LOOSE = 1;

/** Which file of client/parts makes what, by the form the catalogue draws it with. 'board' and 'shaft' are told apart by kind */
export const HOME = {
  drive: ['outrunner', 'inrunner', 'brushedcan', 'spurbox', 'gearmotor', 'servo', 'jointdrive', 'gearhead', 'crossroller', 'blockservo'],
  power: ['softpack', 'roundpack', 'pouch', 'shrinkesc', 'board', 'receiver', 'linkplug', 'screwswitch', 'keyswitch', 'stripfuse',
    'lightbar', 'leaded', 'contactor', 'microswitch', 'slipring'],
  rolling: ['wheel', 'rollerwheel', 'shaft', 'ballbearing', 'needlebearing', 'bush', 'hub', 'coupling', 'drum', 'collar', 'circlip',
    'clampmount', 'pillow', 'standoff', 'bracket', 'tray', 'hinge', 'rodend', 'caster'],
  moving: ['beltloop', 'pulley', 'ribpulley', 'chainpiece', 'sprocket', 'gear', 'worm', 'rack', 'spring', 'cord', 'strut', 'emclutch'],
  gas: ['ram', 'tank', 'gasblock', 'latch', 'cupmagnet', 'slug', 'linkchain', 'googly', 'flag'],
};
export const homeOf = (entry) => Object.keys(HOME).find((file) => HOME[file].includes(entry.shape?.form)) ?? null;

/** What a display model measures against its catalogue entry */
export function measured(entry, level) {
  const display = dress(entry, { level }); if (!display) return null;
  const lo = [Infinity, Infinity, Infinity], hi = lo.map((x) => -x); let bad = 0;
  for (const { geometry } of display.groups) {
    const p = geometry.attributes.position.array, n = geometry.attributes.normal.array;
    for (let k = 0; k < p.length; k++) {
      if (!Number.isFinite(p[k])) bad++; const x = p[k] * 1000; lo[k % 3] = Math.min(lo[k % 3], x); hi[k % 3] = Math.max(hi[k % 3], x);
    }
    for (let k = 0; k < n.length; k++) if (!Number.isFinite(n[k])) bad++;
  }
  const [from, to] = entry.box, sides = [0, 1, 2], over = Math.max(...sides.flatMap((c) => [from[c] - lo[c], hi[c] - to[c]])),
    short = Math.max(...sides.flatMap((c) => [lo[c] - from[c], to[c] - hi[c]]));
  return { triangles: display.triangles, over, short, bad };
}

const { argv } = process, own = argv[1]?.endsWith('parts-check.mjs');
if (own) {
  const word = argv.slice(2).find((a) => !a.startsWith('--')), all = Object.values(COMPONENTS),
    chosen = all.filter((e) => !word || e.kind === word || e.shape?.form === word || e.id.startsWith(word) || homeOf(e) === word);
  if (argv.includes('--missing')) for (const e of chosen.filter((x) => !dress(x,
    { level: 'middle' }))) console.log(`${homeOf(e)}.js  ${e.shape.form.padEnd(14)} ${e.id}`);
  else if (argv.includes('--cost')) for (const e of chosen.slice(0, 3)) for (const level of ['near', 'middle']) cost(e, level);
  else if (argv.includes('--time')) for (const e of chosen.filter(canDress)) time(e);
  else {
    let missing = 0, wrong = 0;
    for (const e of chosen) {
      if (!canDress(e)) { missing++; continue; }
      const row = ['near', 'middle'].map((level) => {
        const began = performance.now(), m = measured(e, level), ms = performance.now() - began; if (!m) return null;
        const loose = Math.max(LOOSE, Math.max(...e.size) * 0.01),
          faults = [m.triangles > MOST[level][Math.max(...e.size) > 90 ? 1 : 0] && 'too many triangles', m.over > loose && 'too big',
          m.short > loose && 'too small', m.bad && `${m.bad} broken numbers`].filter(Boolean);
        if (faults.length) wrong++;
        return `${level} ${String(m.triangles).padStart(5)} tri ${ms.toFixed(1).padStart(6)} ms  over ${m.over.toFixed(2)} short ${m.short.toFixed(2)}${faults.length ? `  ! ${faults.join(', ')}` : ''}`;
      });
      if (row.some((r) => !r)) { missing++; continue; }
      console.log(`${e.id.padEnd(22)} ${row.join('  |  ')}`);
    }
    console.log(`${chosen.length - missing} display models, ${missing} missing, ${wrong} with something wrong`);
  }
}

function cost(entry, level) {
  const sums = {}, plain = {}; let deep = 0;
  for (const name of ['lathe', 'prism', 'sweep', 'thread', 'patch', 'flat', 'line', 'stamp']) {
    const f = (plain[name] = Kit.prototype[name]);
    Kit.prototype[name] = function counted(...args) {
      const count = () => [...this.piles.values()].reduce((s, p) => s + p.t / 3, 0), before = count(); deep++;
      try { return f.apply(this, args); } finally {
        if (!--deep) {
          const at = new Error().stack.split('\n').filter((l) => /parts.(drive|power|rolling|moving|gas|bits)\.js/.test(l)).map((l) => /(\w+\.js:\d+)/.exec(l)[1]), s = (sums[`${name} ${at.slice(0, 2).join(' < ')}`] ??= [0, 0]);
          s[0] += count() - before;
          s[1]++;
        }
      }
    };
  }
  // a colour of its own, so that it is not taken from what is kept
  const d = dress(entry, { level, colour: '#808080' }); Object.assign(Kit.prototype, plain);
  console.log(`${entry.id} ${level}: ${d ? d.triangles : 'no model'}`);
  for (const [key, [n, times]] of Object.entries(sums).sort((a, b) => b[1][0] - a[1][0]).slice(0,
    14)) console.log(`  ${String(n).padStart(6)} in ${times} × ${key}`);
}

function time(entry) {
  const build = Object.values(FAMILIES).map((f) => f.ids[entry.id] ?? f.forms[entry.shape.form] ?? f.kinds[entry.kind]).find(Boolean),
    row = [];
  for (const level of ['near', 'middle']) {
    let draw = Infinity, finish = Infinity;
    for (let i = 0; i < 25; i++) {
      const t = performance.now(), k = new Kit({ level });
      if (build(k, entry.shape, entry) === false) return;
      const t1 = performance.now();
      k.finish();
      draw = Math.min(draw, t1 - t);
      finish = Math.min(finish, performance.now() - t1);
    }
    row.push(`${level} ${(draw + finish).toFixed(1)} ms (drawing ${draw.toFixed(1)}, putting together ${finish.toFixed(1)})`);
  }
  console.log(`${entry.id.padEnd(22)} ${row.join('  |  ')}`);
}
