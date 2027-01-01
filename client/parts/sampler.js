// What the kit has to offer, to look at before starting on a part: parts.html?sampler=stuff · ?sampler=bits · ?sampler=shapes · ?sampler=ends
// Each sample is a few lines with the kit: read them here as examples.
import { Display } from './index.js';
import { circle, dShape, hex, Kit, openings, rect, slot, spread, splines } from './kit.js';
import { boot, can, chip, choke, coil, header, hole, joint, lead, nut, pads, rivet, screw, shrink, smd, trace, vias,
  washer } from './bits.js';
import { endOf } from './ends.js';
import { STUFF } from './stuff.js';

const PLATE = 'aluminium', plate = (k, w = 26, h = 20) => k.block([-w / 2, -h / 2, -3], [w / 2, h / 2, 0], PLATE,
  { bevel: 0.4, corner: 2 });
const board = (k, w, h, colour = '#0d4a2c') => {
  k.block([-w / 2, -h / 2, -1.6], [w / 2, h / 2, -0.03], ['fr4', null], { corner: 1.5, bevel: 0.1 });
  k.block([-w / 2, -h / 2, -0.03], [w / 2, h / 2, 0], ['mask', colour], { corner: 1.5, bevel: 0 });
};

const BITS = {
  'screw, six heads': (k) => {
    plate(k, 40, 14);
    ['cap', 'button', 'flat', 'pan', 'hex',
      'grub'].forEach((head, i) => screw(k, 'M4', { at: [i * 6.2 - 15.5, 0, 0], head, turn: i * 17,
      stuff: i % 2 ? 'zinc' : 'black-oxide' }));
  },
  'washer, nut, rivet': (k) => {
    plate(k, 40, 14);
    screw(k, 'M4', { at: [-14, 0, 0], washer: true, stuff: 'stainless' });
    nut(k, 'M4', { at: [-4, 0, 0], stud: 4 });
    nut(k, 'M4', { at: [5, 0, 0], lock: true });
    rivet(k, 4, { at: [14, 0, 0] });
  },
  'hole: plain, threaded, sunk, set screw': (k) => {
    plate(k, 40, 14);
    hole(k, 4, { at: [-14, 0, 0] });
    hole(k, 4, { at: [-5, 0, 0], thread: true });
    hole(k, 4, { at: [5, 0, 0], sink: 1.2 });
    hole(k, 4, { at: [14, 0, 0], grub: true });
  },
  'lead, shrink, boot': (k) => {
    lead(k, [[-20, 5, 2], [-8, 5, 2], [4, 8, 2], [18, 5, 2]], 4, '#b3161b', { strip: 5, print: '12 AWG' });
    lead(k, [[-20, -1, 2], [18, -1, 2]], 3, '#17181a', { strip: 4 });
    shrink(k, [[4, -1, 2], [15.5, -1, 2]], 1.5, '#101012');
    k.on({ at: [-10, -8, 3], out: [1, 0, 0] }, () => {
      boot(k, 3.4, 1.6, 13); k.rod(1.5, -4, 26, ['silicone', '#b3161b'], { axis: 'z' });
    });
  },
  'coil: round wire on a tooth': (k) => {
    k.on({ at: [0, 0, 0] }, () => {
      k.block([-3, -9, -1], [3, 9, 13], 'lamination', { bevel: 0.2 }); coil(k, { wide: 6, high: 18, from: 1, to: 11, thick: 3, wire: 0.7 });
    });
  },
  'board: chip, smd, traces': (k) => {
    board(k, 40, 26);
    chip(k, -10, 3, 10, 7, { pins: 7, mark: ['MCU', '32 bit'] });
    chip(k, 4, 5, 6, 6, { pins: 'qfn', t: 0.9, mark: 'IMU' });
    smd(k, 14, 9, 3.2, 'resistor', { mark: '103' });
    smd(k, 14, 4, 3.2, 'capacitor');
    smd(k, 14, -1, 3.2, 'diode');
    smd(k, 14, -6, 3.2, 'led');
    trace(k, [[-4, 3], [-2, 5], [1, 5]], 0.4);
    trace(k, [[-4, 1], [4, -4], [12, -4]], 0.4);
    vias(k, [[-2, -6], [0, -6], [2, -6]]);
    pads(k, [[-16, -9], [-12, -9], [-8, -9]], 2.6, 3.4);
    k.text('IN  GND  OUT', 'ink', { x: -12, y: -5.6, size: 1.3 });
  },
  'board: header, cans, choke, joints': (k) => {
    board(k, 40, 26, '#141518');
    header(k, -11, 8, 6, { rows: 3 });
    can(k, 8, 14, { at: [-2, -5, 0], mark: ['470 uF', '35 V'] });
    can(k, 8, 14, { at: [7, -5, 0], mark: ['470 uF', '35 V'] });
    choke(k, 13, 6, 8, 4, { mark: '4R7' });
    pads(k, [[-16, -8], [-10, -8]], 4, 4, { hole: 1.5 }); joint(k, 1.5, { at: [-16, -1, 0] }); joint(k, 1.5, { at: [-10, -1, 0] });
  },
};

const SHAPES = {
  'block: bevel, corner': (k) => k.block([-12, -8, 0], [12, 8, 10], ['anodised', '#1e4fa0'], { bevel: 1, corner: 3 }),
  'lathe: rounded corners': (k) => k.lathe([[4, 0], [11, 0, 1.5], [11, 6, 2], [6.5, 6, 2], [6.5, 14, 1], [4, 14, 0.6]], 'steel',
    { axis: 'z', bevel: 0.3 }),
  'prism: openings, spread': (k) => k.prism([circle(13, 64), circle(3, 32), ...openings(5, 9.5, 4.6, 1.8, 8),
    ...spread(5, 11.3).map(([x, y]) => circle(0.8, 12, x, y))], 0, 4, 'aluminium', { axis: 'z', bevel: 0.5, corner: 0.8 }),
  'prism: splines, D, slot, hex': (k) => {
    k.prism(splines(8, 5, 4), 0, 14, 'steel', { axis: 'z', u: -10, bevel: 0.3 });
    k.prism(dShape(4, 0.8, 32), 0, 14, 'steel', { axis: 'z', u: 2, bevel: 0.4 });
    k.prism([rect(16, 7, 2, -11), slot(8, 3, 2, -11)], 0, 4, 'brass', { axis: 'z', bevel: 0.4 });
    k.prism(hex(8, 12, 0), 0, 8, 'zinc', { axis: 'z', bevel: 0.5 });
  },
  'knurl, thread, set of rings': (k) => {
    k.lathe([[0, 0], [8, 0, 0.8], [8, 9, 0.8], [4, 9]], { stuff: 'steel', pattern: 'knurl', pitch: 1.1 }, { axis: 'z', bevel: 0 });
    k.on({ at: [0, 0, 0], out: [0, -1, 0], up: [0, 0, 1] }, () => k.thread(6, 1, 9, 22, 'steel'));
  },
  'helix, sweep, pipe': (k) => {
    k.helix(7, 1, 1, 21, 6, 'spring-steel', { axis: 'z', closedEnds: true });
    k.pipe([[-16, -8, 2], [-16, 0, 8], [-14, 8, 2], [16, 8, 2]], 1.6, ['silicone', '#1c5bb8']);
  },
  'text: ink, engraved, raised, signs': (k) => {
    k.block([-22, -13, -3], [22, 13, 0], ['nylon-glass', null], { bevel: 0.6, corner: 2 });
    k.text('Printed 12.6 V', ['ink', '#e8e6de'], { y: 8, size: 4, bold: true });
    k.text('MOULDED 24', ['nylon-glass', '#26272b'], { y: 1.5, size: 4, how: 'raised' });
    k.text('engraved 6004', ['nylon-glass', '#0d0d0f'], { y: -4.5, size: 3.4, how: 'engraved' });
    ['warning', 'fire', 'bin', 'arrow', 'dot'].forEach((name, i) => k.sign(name, ['ink', '#e0a21a'], { x: -16 + i * 8, y: -9.8, size: 4 }));
  },
  'arcText, ring, bars, panel': (k) => {
    k.rod(14, -3, 0, 'steel', { axis: 'z', bevel: 0.6 });
    k.ring(9.5, 13, ['ink', '#22252b'], { layer: 1 });
    k.arcText('6004 2RS   20 x 42 x 12', ['ink', '#e8e6de'], { r: 11.2, size: 1.9, layer: 2 });
    k.panel(0, 0, 12, 6, 'paper', { layer: 1, round: 0.6 });
    k.bars(0, 0, 10, 3.6, ['ink', '#111'], { seed: 5 });
  },
};

const stuffSample = (name) => (k) => {
  const more = name === 'clear' ? { shade: 0.35 } : {},
    stuff = { stuff: name, colour: { anodised: '#a3201d', 'anodised-matt': '#1e4fa0' }[name] ?? null, ...more };
  k.block([-9, -9, 0], [9, 9, 3.4], stuff, { bevel: 0.5, corner: 1.6 });
  k.lathe([[0, 3.4], [6, 3.4], [6, 9, 1.4], [2.2, 9, 0.5], [2.2, 7.6], [0, 7.6]], stuff, { axis: 'z', bevel: 0.3 });
};

// The ends of wires, lying on the table with a piece of the wire each: colour, thickness and number as robots have them
const RED = '#c8281e', BLACK = '#1b1b1d', PAIR = [RED, BLACK], THREE = [BLACK, RED, '#e2b21b'], SERVO = ['#4a2f1d', RED, '#e58a1f'];
const ENDS = { 'joint to a motor lead': [{ kind: 'phase', od: 4.5, colours: THREE, pitch: 4.8, on: { back: 7.6, bare: 5, r: 1.95 } }], 'joint on a pad': [{ kind: 'power', od: 2.4, colours: PAIR }],
  'two wires on one tab': [{ kind: 'power', od: 4.5, colours: PAIR, pitch: 7, on: 'shared' }], xt30: [{ type: 'xt30', od: 2.4, colours: PAIR }], xt60: [{ type: 'xt60', od: 4.5, colours: PAIR }],
  'xt60, pulled out': [{ type: 'xt60', od: 4.5, colours: PAIR }, true], xt90: [{ type: 'xt90', od: 5.5, colours: PAIR }], xt150: [{ type: 'xt150', od: 6.6, colours: PAIR }], bullet4: [{ type: 'bullet4', kind: 'phase', od: 3.6, colours: THREE }],
  servo: [{ type: 'servo', kind: 'signal', od: 1.4, colours: SERVO }], jst: [{ type: 'jst', kind: 'signal', od: 1.4, colours: SERVO }], crimp: [{ type: 'crimp', od: 4.5, colours: PAIR }], screw: [{ type: 'screw', od: 5.5, colours: PAIR }],
  pushfit: [{ type: 'pushfit', kind: 'hose', od: 7, colours: ['#1f5fae'] }] };
const endSample = ([facts, loose]) => (k) => {
  const end = endOf({ kind: 'power', conductors: facts.colours.length, ...facts }), n = facts.colours.length, r = facts.od / 2;
  k.on({ at: [0, 0, 0], out: [0, -1, 0], up: [0, 0, 1] }, () => {
    end.draw(k, loose); facts.colours.forEach((colour, i) => { const x = (i - (n - 1) / 2) * end.gap; k.pipe([[x, 0, end.bare || end.start], [x, 0, end.reach + 14]], r, ['silicone', colour], { smooth: false }); });
  });
};

const LISTS = { ends: () => Object.entries(ENDS).map(([name, what]) => [name, endSample(what)]), bits: () => Object.entries(BITS), shapes: () => Object.entries(SHAPES),
  stuff: () => Object.keys(STUFF).map((name) => [name, stuffSample(name)]) };

/** Things like catalogue entries, that the lab can put on its contact sheet */
export function samples(which) {
  return (LISTS[which] ?? LISTS.bits)().map(([id, draw]) => {
    const entry = { id, name: id, kind: 'sample', size: [40, 26, 14], shape: { form: 'sample' } };
    entry.display = (level) => { const k = new Kit({ level }); draw(k); return new Display(entry, level, k.finish()); }; return entry;
  });
}
