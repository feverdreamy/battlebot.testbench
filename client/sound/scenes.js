// Short scenes for the lab page and for measuring the mix: what happens at which second. Each is a list of [seconds, what to do with the
// desk].
// They are also the plainest examples of how the sounds are meant to be used together.
import { wallMarks } from './shots/yard.js';

const every = (from, to, step, act) =>
  Array.from({ length: Math.max(0, Math.ceil((to - from) / step)) }, (_, k) => [from + k * step, (d, now) => act(d, k, now)]);
const at = (x, y, z = 1) => ({ x, y, z });

// Eight of them at work, each at a bench of their own, for as long as it takes: one thing after another
const JOBS = [
  ['driver', { material: 'steel' }, 1.6], ['put', { material: 'aluminium', size: 0.1, on: 'wood' }, 1.2],
    ['file', { material: 'aluminium' }, 0.7],
  ['hammer', { material: 'steel', on: 'vise', force: 0.5 }, 0.8], ['drawer', {}, 1.8], ['ratchet', {}, 2.2],
    ['lift', { material: 'steel' }, 1],
  ['voice', { mood: 'think' }, 1.5], ['voice', { mood: 'pleased' }, 2], ['solder', {}, 2.4], ['hexkey', {}, 2],
    ['step', { on: 'concrete' }, 0.5],
];
function busy(seconds) {
  const acts = [], look = ['bunny', 'bear', 'cat', 'frog', 'robot', 'ghost', 'crab', 'dragon'];
  for (let who = 0; who < 8; who++) {
    const bench = at(-6 + 4 * (who % 4), who < 4 ? 1 : 6);
    for (let t = who * 0.3, n = who * 5; t < seconds; n = (n * 7 + 3) % 97) {
      const [name, told, long] = JOBS[n % JOBS.length], many = name === 'file' || name === 'step' || name === 'hammer' ? 5 : 2;
      for (let k = 0; k < many; k++, t += long) {
        acts.push([t, (d) => d.play(name, { ...told, who: `bench ${who}`, look: { body: look[who] }, at: bench })]);
      }
      t += 1;
    }
  }
  return acts;
}

export const SCENES = {
  /** Forty quiet seconds at the benches: two at work, one walks to the store shelf and back */
  shop: { seconds: 40, room: 'hall', stage: 'shop', eye: [0, -4, 1.9], acts: [
    ...every(0.5, 5, 0.52, (d, k) => d.play('step', { at: at(-3 + k * 0.4, 2), on: 'concrete' })),
    [1.2, (d) => d.play('voice', { who: 'Wren', look: { body: 'bunny' }, mood: 'greet', at: at(-3, 2) })],
    [5.4, (d) => d.play('drawer', { at: at(1.4, 2.4) })],
    [6.4, (d) => d.play('lift', { material: 'aluminium', size: 0.08, at: at(1.4, 2.2) })],
    [7.4, (d) => d.play('put', { material: 'aluminium', size: 0.08, on: 'crate', at: at(1.2, 2.1) })],
    [8.4, (d) => d.play('drawer', { open: false, at: at(1.4, 2.4) })],
    ...every(10, 17, 1.7, (d, k) => d.play('driver', { material: 'steel', mm: 5, on: 'steel', at: at(-1.1, 0.4) })),
    [10.6, (d) => { const l = d.loop('bandsaw', { at: at(5, 5), material: 'aluminium' }); d.saw = l; }],
    [12, (d) => d.saw.set({ feed: 0.8 })], [17.5, (d) => d.saw.set({ feed: 0 })], [18.4, (d) => d.saw.stop()],
    [18.1, (d) => d.play('offcut', { material: 'aluminium', at: at(5, 5) })],
    [19, (d) => d.play('voice', { who: 'Moss', look: { body: 'bear' }, mood: 'think', at: at(1.2, 0.6) })],
    [20, (d) => { d.torch = d.loop('tig', { at: at(1.2, 0.5), amps: 0.6 }); }], [24.5, (d) => d.torch.stop()],
    ...every(26, 28.6, 0.62, (d) => d.play('file', { material: 'aluminium', at: at(-1.1, 0.4) })),
    ...every(30, 32.4, 0.6, (d) => d.play('hammer', { material: 'steel', on: 'vise', force: 0.7, at: at(1.2, 0.5) })),
    [33.4, (d) => d.play('voice', { who: 'Moss', look: { body: 'bear' }, mood: 'pleased', at: at(1.2, 0.6) })],
    [34.5, (d) => d.play('solder', { at: at(-1.1, 0.4) })], [36.2, (d) => d.play('cup', { at: at(-1.4, 0.4) })],
    [35.6, (d) => d.play('sip', { at: at(-1.2, 0.3) })],
  ] },

  /** One minute with one of them at work: at the bench, over to the grinder and back. The printer runs all the time */
  one: { seconds: 60, room: 'hall', stage: 'shop', eye: [0, -1.5, 1.6], acts: [
    [0, (d) => {
      d.printing = d.loop('printer', { at: at(-4, 3.5) }); d.bore = d.loop('drill', { at: at(0.2, 0.5), on: 0, material: 'aluminium' });
      d.wheel = d.loop('grinder', { at: at(3.4, 2.6), on: 0, material: 'steel' });
    }],
    [1, (d) => d.play('voice', { who: 'Wren', look: { body: 'bunny' }, mood: 'greet', at: at(0, 0.9, 1.3) })],
    [2.2, (d) => d.play('drawer', { at: at(0.6, 0.6) })], [3.3, (d) => d.play('lift', { material: 'aluminium', mass: 0.2, size: 0.1, at: at(0.6, 0.6) })],
    [4.3, (d) => d.play('put', { material: 'aluminium', mass: 0.2, size: 0.1, on: 'wood', at: at(0, 0.5) })],
    ...every(5.6, 11, 1.9, (d) => d.play('driver', { mm: 3, clicks: 3, seconds: 1.1, at: at(0.1, 0.5) })),
    [11.8, (d) => d.play('hexkey', { turns: 2, seconds: 1.4, at: at(-0.1, 0.5) })],
    [14, (d) => d.bore.set({ on: 1 })], [14.6, (d) => d.bore.set({ touch: 0.7 })], [17, (d) => d.bore.set({ touch: 0 })], [17.6, (d) => d.bore.set({ on: 0 })],
    [18.6, (d) => d.play('file', { strokes: 3, material: 'aluminium', at: at(0, 0.5) })], [21, (d) => d.play('file', { strokes: 2, material: 'aluminium', at: at(0, 0.5) })],
    [23, (d) => d.play('snip', { at: at(-0.2, 0.5) })], [24, (d) => d.play('strip', { at: at(-0.2, 0.5) })], [25.2, (d) => d.play('crimp', { at: at(-0.2, 0.5) })],
    [26.4, (d) => d.play('plug', { at: at(-0.1, 0.5) })], [27.6, (d) => d.play('solder', { seconds: 1, at: at(-0.1, 0.5) })],
    [29, (d) => d.play('lift', { material: 'steel', mass: 0.3, size: 0.12, at: at(0, 0.5) })],
    ...every(29.8, 32.6, 0.55, (d, k) => d.play('step', { on: 'concrete', at: at(0.5 + 0.55 * k, 0.7 + 0.35 * k) })),
    [33, (d) => d.wheel.set({ on: 1 })], ...[34.2, 36, 37.8].flatMap((t) => [[t, (d) => d.wheel.set({ touch: 0.6 })], [t + 1.1, (d) => d.wheel.set({ touch: 0 })]]),
    [39.6, (d) => d.wheel.set({ on: 0 })],
    ...every(40.4, 43.2, 0.55, (d, k) => d.play('step', { on: 'concrete', at: at(3.2 - 0.55 * k, 2.4 - 0.35 * k) })),
    [43.8, (d) => d.play('put', { material: 'steel', mass: 0.3, size: 0.12, on: 'wood', at: at(0, 0.5) })],
    [45, (d) => d.play('hammer', { blows: 2, force: 0.5, material: 'steel', on: 'vise', at: at(0.3, 0.5) })],
    [47, (d) => d.play('ratchet', { turns: 1, seconds: 1.2, at: at(0.1, 0.5) })], [49, (d) => d.play('ziptie', { at: at(-0.2, 0.5) })],
    [50.4, (d) => d.play('rattle', { seconds: 1.3, at: at(0.2, 0.6, 1.3) })], [52.4, (d) => d.play('spray', { seconds: 1.4, at: at(0.2, 0.6, 1.2) })],
    [54.6, (d) => d.play('put', { of: 'screws', on: 'wood', at: at(0.5, 0.5) })], [56, (d) => d.play('voice', { who: 'Wren', look: { body: 'bunny' }, mood: 'pleased', at: at(0, 0.9, 1.3) })],
    [58, (d) => { d.printing.stop(); d.bore.stop(); d.wheel.stop(); }],
  ] },

  /** Every sound of the menus, one after the other, over the room as it is behind them */
  menus: { seconds: 16, room: 'hall', stage: 'shop', eye: [0, -4, 1.8],
    acts: ['touch', 'touch', 'press', 'press', 'back', 'back', 'open', 'close', 'draw', 'draw', 'done', 'refused', 'arrives', 'time']
      .map((name, k) => [1 + k, (d) => d.play(`ui_${name}`)]) },

  /** A minute and a half with eight of them at work at once, and two machines: does it stay bearable? */
  busy: {
    seconds: 90, room: 'hall', stage: 'shop', eye: [0, -5, 2.2], acts: [
      ...busy(88), [0.2, (d) => { d.mill = d.loop('mill', { at: at(8, 7), feed: 0.5 }); }], [70, (d) => d.mill.stop()],
      [20, (d) => { d.print = d.loop('printer', { at: at(-7, 4) }); }],
    ],
  },

  /** Fourteen seconds in the box: a spinner comes up to speed, touches the floor, bites twice, throws somebody */
  fight: { seconds: 15, room: 'box', stage: 'fight', eye: [0, -5, 2.6], acts: [
    [0.3, (d) => d.play('horn')],
    [0.4,
      (d) => {
        d.disc = d.loop('rotor', { at: at(-1.6, 0, 0.1), radius: 0.12, teeth: 2, mass: 2.4 });
        d.go = d.loop('drive', { at: at(-1.6, 0, 0.1) });
        d.other = d.loop('drive', { at: at(1.5, 0.3, 0.1) });
      }],
    ...every(0.6, 14, 0.1,
      (d, k) => {
        const s = 0.6 + k * 0.1, bite = s > 5 && s < 6.4 ? 0.62 : s > 9 && s < 10.6 ? 0.4 : 1;
        d.disc.set({ rpm: 9400 * Math.min(1, s / 3.4) * bite, load: s < 3.4 || bite < 1 ? 0.8 : 0.15 });
        d.go.set({ left: 6 + 5 * Math.sin(s), right: 6 + 5 * Math.cos(s * 1.3), load: 0.4 });
        d.other.set({ left: 8 * Math.abs(Math.sin(s * 0.7)), right: 7, load: 0.3 });
      }),
    [3.1, (d) => d.play('hit', { energy: 12, how: 'floor', at: at(-1, 0, 0) })],
    [5, (d) => d.play('hit', { energy: 620, material: 'aluminium', by: 'hard', at: at(0.1, 0.2, 0.1) })],
    [5.18, (d) => d.play('hit', { energy: 60, how: 'floor', at: at(0.8, 0.2, 0) })],
    [5.6, (d) => d.play('hit', { energy: 25, how: 'floor', at: at(1, 0.2, 0) })],
    [9, (d) => d.play('hit', { energy: 2200, material: 'steel', by: 'hard', at: at(0.6, 0.1, 0.1) })],
    [9.02, (d) => d.play('snap', { at: at(0.6, 0.1, 0.1) })],
    [9.7, (d) => d.play('hit', { energy: 180, how: 'floor', at: at(1.9, 0.6, 0) })], [10.2, (d) => d.play('zap', { at: at(1.9, 0.6, 0) })],
    [13.8, (d) => { for (const l of [d.disc, d.go, d.other]) l.stop(); }],
  ] },

  /** The yard: an engine is started, a car-sized machine rolls, two of them meet, a hose goes, something groans */
  yard: { seconds: 26, room: 'yard', stage: 'yard', eye: [0, -14, 4], acts: [
    [0.5, (d) => { d.v8 = d.loop('engine', { at: at(-7, 3), cylinders: 8, litres: 5.7, muffler: 0.3 }); }],
    [4, (d) => d.v8.set({ throttle: 0.6, load: 0.5 })],
    [5.4, (d) => { d.crawl = d.loop('tracks', { at: at(-5, 2), mass: 1800, v: 0 }); d.crawl.set({ v: 2.4 }); }],
    [6, (d) => { d.arm = d.loop('hydraulics', { at: at(-5, 2), flow: 0 }); d.arm.set({ flow: 0.7, push: 0.7 }); }],
    [8.6, (d) => d.v8.set({ throttle: 0.9, load: 0.9 })],
    [10, (d) => d.play('crash', { energy: 32000, whole: 1800, glass: 0.7, at: at(1, 2, 0.6) })],
    [10.05, (d) => { d.v8.set({ throttle: 0.1, load: 0.2 }); d.crawl.set({ v: 0 }); d.arm.set({ flow: 0 }); }],
    [12.4, (d) => d.play('hose', { at: at(1, 2, 0.6) })], [14, (d) => d.play('groan', { at: at(1.5, 2) })],
    [16, (d) => d.play('hit', { energy: 9000, whole: 1800, material: 'steel', by: 'steel', how: 'ram', at: at(1, 2) })],
    [18, (d) => d.v8.set({ stall: 1 })], [20, (d) => d.play('beam', { at: at(5, 6) })],
    [22, (d) => d.play('chain', { links: 30, at: at(5, 6) })], [23, (d) => { d.crawl.stop(); d.arm.stop(); d.v8.stop(); }],
  ] },

  /** The little shop opens: nine seconds of walls, and the room behind them */
  walls: {
    seconds: 15, room: 'hall', stage: 'shop', eye: [0, -3, 1.8],
    acts: [[0.5, (d) => d.play('walls', { seconds: 9, many: 4 })],
      [0.5 + wallMarks(9, 4)[0].land - 1.2, (d) => d.room('yard', { seconds: 3 })]]
  },
};
// looking along +y, z up
export const eyeAt = ([x, y, z]) => ({ matrixWorld: { elements: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, x, y, z, 1] } });
