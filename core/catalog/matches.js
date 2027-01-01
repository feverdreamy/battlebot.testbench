// What goes with what: the last lines of a data sheet.
import { ENDS, HEAVY_WIRE, WIRE } from './wiring.js';

const { PI } = Math;
const same = (a, b) => Math.abs(a - b) < 0.15;
const byPrice = (a, b) => a.price - b.price;
const ids = (list, most = 6) => list.slice(0, most).map((e) => e.id).join(', ')
  + (list.length > most ? ` and ${list.length - most} more` : '');
const ofKind = (list, ...kinds) => list.filter((e) => kinds.includes(e.kind));

/** Thinnest wire that carries this many ampere all day. */
export function wireFor(amps) {
  const sizes = Object.values(WIRE).filter((w) => w.awg !== 'hose').sort((a, b) => b.awg - a.awg);
  return sizes.find((w) => w.amps >= amps) ?? sizes.at(-1);
}

/** Smallest connector for a cable of so many conductors. */
export function plugFor(amps, pads) {
  const plugs = Object.values(ENDS).filter((e) => e.pads === pads && e.id !== 'servo'
    && e.id !== 'pushfit').sort((a, b) => a.amps - b.amps);
  return plugs.find((e) => e.amps >= amps) ?? null;
}

/** Can this controller run this motor? A controller holds its burst figure for a few seconds, which covers most of a fight. */
export function canDrive(esc, motor) {
  const phases = motor.ports.leads?.pads ?? 2;
  if (esc.spec.phases !== phases) return false;
  return esc.spec.burst >= motor.spec.maxA * 0.75;
}

const cable = (amps, pads) => {
  const wire = wireFor(amps);
  // More than the thickest hobby wire carries: battery cable with pressed lugs
  const thick = amps > wire.amps && Object.values(HEAVY_WIRE).filter((w) => w.amps).find((w) => w.amps >= amps || w.awg === '70mm2');
  if (thick) return `${thick.awg}, ends lug: ${thick.amps} A all day, ${thick.burst} A for seconds`;
  const plug = plugFor(amps, pads);
  return `${wire.awg} AWG for ${Math.round(amps)} A steady${plug ? `, ${plug.id} to unplug it, or solder` : ', soldered or crimped'}`;
};

// Where the flange of a hub comes to lie: on the wheel's own face when it has one, else against its core
const besideOf = (e) => { const face = e.mounts?.find((f) => f.type === 'flange'); return face ? `face ${face.id}, ${Math.abs(face.at[1])}` : `core, ${Math.round(4.3 * e.spec.width) / 10}`; };

const RULES = {
  motor: motorMatches,
  gearmotor: motorMatches,
  servo: (e, near) => {
    const five = ofKind(near, 'bec').filter((b) => Math.abs(b.spec.out - e.spec.volts) < 1.5
      && b.spec.amps >= e.spec.stallA * 0.6).sort(byPrice);
    const clutches = ofKind(near, 'hub').filter((h) => h.spec.slips && same(h.spec.d, e.spec.shaft) && h.spec.slips > 1.1 * e.spec.Nm
      && h.spec.slips < 0.6 * e.spec.breakNm);
    return [['supply', five.length ? ids(five, 3) : `anything that gives ${e.spec.volts} V and ${e.spec.stallA} A`],
      ['signal', 'one receiver channel through a servo lead (signal - +)'],
      ['a limb', e.spec.tiltNm ? `flat on the end of the flange, on a link that turns about its middle: drive {type: 'servo', from: <this>, to: <link>}. The bolts from the flange into it come along` : ''],
      ['a wheel', e.spec.tiltNm && e.spec.torque ? `its core against the flange (a tyre is often wider than its core: then a round spacer on the same link between the two), with drive: {type: 'direct', from: <this>}: it then runs like a motor, at ${Math.round(e.spec.degPerSec / 6)} rpm and no more` : ''],
      ['to save its teeth', clutches.length ? `${ids(clutches)} between shaft and arm, hub: '${clutches[0].id}' in its drive` : '']];
  },
  esc: (e, near) => {
    const motors = ofKind(near, 'motor', 'gearmotor').filter((m) => canDrive(e, m)
      && (m.spec.volts ?? 0) <= e.spec.maxV).sort((a, b) => b.spec.maxA - a.spec.maxA);
    const packs = ofKind(near, 'battery').filter((b) => !b.spec.bare && b.spec.full <= e.spec.maxV
      && b.spec.full >= e.spec.minV).sort((a, b) => b.spec.full - a.spec.full);
    return [['motors', ids(motors, 7)], ['packs', `up to ${e.spec.maxV} V full: ${ids(packs, 5)}`],
      ['supply cable', cable(e.spec.amps * Math.min(2, e.spec.channels) * 0.7, 2)],
      ['receiver', e.spec.bec ? 'feeds it through the signal lead'
        : 'has to get its 5 V from somewhere else, such as a bec']];
  },
  battery: (e, near) => {
    if (e.spec.bare) return [['pack',
      `parts: {pack: {make: 'battery', cell: '${e.id}', s: 6, p: 1}} makes one of ${Math.round(6 * e.spec.volts)} V`],
      ['joints', 'solder with a hot iron, briefly']];
    const links = ofKind(near, 'switch').filter((s) => s.spec.burst >= e.spec.amps).sort(byPrice);
    const escs = ofKind(near, 'esc').filter((c) => c.spec.maxV >= e.spec.full && c.spec.minV <= e.spec.empty).sort(byPrice);
    return [['link or switch', ids(links, 4)], ['main cable', cable(e.spec.amps, 2)], ['controllers', ids(escs, 6)]];
  },
  receiver: (e, near) => [['supply',
    `the signal lead of a controller that feeds it, or ${ids(ofKind(near, 'bec').filter((b) => b.spec.out <= e.spec.maxV), 3) || 'bec-5v-6a-hv'}`],
    ['leads', '26 AWG with servo plugs']],
  wheel: (e, near) => [['on a motor shaft',
    `drive: {type: 'direct', from: <motor>, hub: <hub>} with ${ids(ofKind(near, 'hub').filter((h) => h.spec.pcd && h.spec.od < e.spec.radius * 1.9), 5)}`],
    ['with a hub as an item', e.spec.type === 'plain' ? `its flange against the ${besideOf(e)} mm beside the middle of the wheel, fix: {type: 'bolts', to: [<hub>]} on the wheel` : ''],
    ['one turn', `${Math.round(2 * PI * e.spec.radius)} mm`]],
  bearing: (e, near) => [['shafts', ids(ofKind(near, 'shaft').filter((s) => same(s.spec.d, e.spec.d)
    && (!e.spec.hardShaft || s.id.endsWith('-hard'))))], ['seat',
    `a hole of ${e.spec.od} mm in your part is bored by itself where it sits`],
    ['block', ids(ofKind(near, 'mount').filter((m) => m.spec.bearing === e.id))]],
  shaft: (e, near) => shaftMatches(e.spec.d, near),
  hub: (e, near) => [['shafts', ids(ofKind(near, 'shaft').filter((s) => same(s.spec.d, e.spec.d2 ?? e.spec.d)))],
    ['motors', ids(ofKind(near, 'gearmotor', 'motor', 'servo').filter((m) => same(m.spec.shaft, e.spec.d)
      && (!e.spec.slips || !m.spec.breakNm || (e.spec.slips < 0.6 * m.spec.breakNm && e.spec.slips > 0.9 * (m.spec.Nm ?? 0)))))]],
  collar: (e, near) => [['shafts', ids(ofKind(near, 'shaft').filter((s) => same(s.spec.d, e.spec.d)))]],
  pulley: (e, near) => toothed(e, near, 'belt', 'pulley'),
  sprocket: (e, near) => toothed(e, near, 'chain', 'sprocket'),
  belt: (e, near) => [['pulleys', ids(ofKind(near, 'pulley').filter((p) => p.spec.pitch === e.spec.pitch && p.spec.w
    + 1 >= e.spec.w), 10)], ['length', '2 x centres + 1.57 x (pd + pd) + (pd - pd)2 / (4 x centres)']],
  chain: (e, near) => [['sprockets', ids(ofKind(near, 'sprocket').filter((p) => p.spec.pitch === e.spec.pitch), 10)]],
  gear: gearMatches,
  clutch: coiled, brake: coiled,
  ram: (e, near) => (e.spec.kind === 'electric'
    ? [['controller', ids(ofKind(near, 'esc').filter((c) => c.spec.phases === 2 && c.spec.burst >= e.spec.maxA
      && c.spec.maxV >= e.spec.volts).sort(byPrice), 4)], ['speed', 'full at its rated voltage, in proportion below']]
    : e.medium === 'oil' ? [['valve bank', ids(ofKind(near, 'valvebank'))], ['hoses', "awg: 'oil-12', from A1 of the bank to A and from B1 to B"]]
    : [['valves', ids(ofKind(near, 'valve').filter((v) => v.spec.maxBar >= e.spec.bar).sort(byPrice))],
      ['regulators', ids(ofKind(near, 'regulator').filter((r) => r.spec.out <= e.spec.bar * 1.05
      && r.spec.out >= e.spec.bar * 0.5))],
      ['tanks', ids(ofKind(near, 'tank').filter((t) => t.spec.bar > e.spec.bar))],
      ['shots', shotsOf(e, ofKind(near, 'tank'))]]),
  tank: (e, near) => [['regulators', ids(ofKind(near, 'regulator').filter((r) => r.spec.maxIn >= e.spec.bar
    && r.spec.out < e.spec.bar))],
    ['hose', "awg: 'hose', ends pushfit, good to 100 bar: keep the regulator right at the bottle"]],
  regulator: (e, near) => [['tanks', ids(ofKind(near, 'tank').filter((t) => t.spec.bar <= e.spec.maxIn
    && t.spec.bar > e.spec.out))], ['valves', ids(ofKind(near, 'valve').filter((v) => v.spec.maxBar >= e.spec.out))]],
  valve: (e, near) => [['rams', ids(ofKind(near, 'ram').filter((r) => r.spec.kind === 'pneumatic'
    && r.spec.bar <= e.spec.maxBar))], ['signal', 'one receiver channel']],
  mount: (e, near) => (e.spec.holds ? [['holds', ids(ofKind(near, 'motor', 'gearmotor',
    'ram').filter((m) => same(m.shape.d, e.spec.holds) || same(m.shape.dm ?? 0, e.spec.holds)))]] : []),
};

export function goesWith(entry, near) {
  const rule = RULES[entry.kind];
  return (rule ? rule(entry, near) : []).filter(([, text]) => text);
}

function motorMatches(e, near) {
  const { maxA, shaft, rpmV } = e.spec;
  const escs = ofKind(near, 'esc').filter((c) => canDrive(c, e)).sort(byPrice);
  const onShaft = (kind) => ids(ofKind(near, kind).filter((p) => p.spec.bore <= shaft + 0.1 && shaft < 0.62 * p.spec.pd
    && p.spec.teeth <= 28 && p.spec.holdNm && !p.spec.starts).sort((a, b) =>
    Math.abs(a.spec.bore - shaft) - Math.abs(b.spec.bore - shaft)), 6);
  // As many cells as it turns with, in steps that packs come in. A motor of your own goes into any class.
  const most = Math.floor((e.spec.maxRpm * 1.1) / (rpmV * 3.9));
  const usual = { beetle: [3, 4, 6], feather: [6, 8, 12], heavy: [12, 18, 24] };
  const fit = (list) => list.filter((s) => s <= most);
  const cells = e.classes.length === 1 && fit(usual[e.classes[0]] ?? []).length ? fit(usual[e.classes[0]])
    : fit([1, 2, 3, 4, 6, 8, 12, 18, 24]).slice(-3);
  const speeds = cells.map((s) => ({ s, rpm: rpmV * s * 3.9 }));
  const wheel = e.kind === 'gearmotor' ? { beetle: 57, feather: 100, heavy: 250 }[e.classes.at(-1)] : 0;
  const out = [
    ['controllers', escs.length ? ids(escs, 6)
      : 'two controllers cannot share it: needs a bigger one than the shop has in this class'],
    ['speed without load', speeds.map(({ s, rpm }) =>
      `${s} cells ${Math.round(rpm / 10) * 10} rpm${wheel ? ` = ${((rpm / 60) * PI * wheel / 1000).toFixed(1)} m/s on ${wheel} mm wheels` : ''}`).join(' · ')
      || `too fast for a single cell: ${Math.round((rpmV * 3.9) / 10) * 10} rpm, and it stands ${e.spec.maxRpm}`],
    ['leads', `${e.ports.leads.pads} x ${cable(maxA * 0.6, e.ports.leads.pads)}`],
    [`on its ${shaft} mm shaft`, ids(ofKind(near, 'hub').filter((h) => same(h.spec.d, shaft)))],
    ['pulleys', onShaft('pulley')], ['sprockets', onShaft('sprocket')], ['gears', onShaft('gear')],
    ['clamps', ids(ofKind(near, 'mount').filter((m) => m.spec.holds
      && (same(m.spec.holds, e.shape.d) || same(m.spec.holds, e.shape.dm ?? 0)) && e.mount?.side !== 'back'))],
  ];
  return out;
}

const shaftMatches = (d, near) => [
  ['bearings', ids(ofKind(near, 'bearing').filter((b) => same(b.spec.d, d)))],
  ['hubs', ids(ofKind(near, 'hub').filter((h) => same(h.spec.d, d)))],
  ['collars', ids(ofKind(near, 'collar').filter((c) => same(c.spec.d, d)))],
  ['blocks', ids(ofKind(near, 'mount').filter((m) => m.id === `mount-bearing-${d}`))],
  ['clutches and brakes', ids(ofKind(near, 'clutch', 'brake').filter((c) => c.spec.watts && same(c.spec.d, d)))],
];

// A clutch or brake with a coil: the shafts that end in it, and its two leads
function coiled(e, near) {
  return e.spec.watts ? [['shafts', ids(ofKind(near, 'shaft').filter((s) => same(s.spec.d, e.spec.d)))], ['power', cable(e.spec.watts / 20, 2)], ['signal', 'one receiver channel, 26 AWG with servo plugs']] : [];
}

function toothed(e, near, loop, kind) {
  const partners = ofKind(near, kind).filter((p) => p.spec.pitch === e.spec.pitch && p.spec.teeth !== e.spec.teeth);
  return [[`${loop}s`, ids(ofKind(near, loop).filter((b) => b.spec.pitch === e.spec.pitch
    && (kind === 'sprocket' || b.spec.w <= e.spec.w + 1)))], [kind === 'pulley' ? 'pulleys' : 'sprockets', ids(partners, 9)],
    ['bore', `${e.spec.bore} mm, can be opened to ${Math.floor(0.6 * (e.spec.od ?? e.spec.pd))}`]];
}

function gearMatches(e, near) {
  const mates = ofKind(near, 'gear').filter((g) => g.spec.module === e.spec.module && g.id !== e.id
    && !(g.spec.type === 'worm' && e.spec.type === 'worm'));
  const between = (g) => (g.spec.pd + e.spec.pd) / 2;
  return [['meshes with', mates.map((g) => `${g.id} at ${between(g)} mm`).join(', ')],
    ['racks', ids(near.filter((r) => r.spec.type === 'rack' && r.spec.module === e.spec.module))]];
}

function shotsOf(ram, tanks) {
  return tanks.filter((t) => t.spec.bar > ram.spec.bar && !/buffer/.test(t.id)).slice(0, 5)
    .map((t) => `${t.id} ${Math.floor((t.spec.freeLitres - t.spec.litres * ram.spec.bar) / ram.spec.freeLitres)}`).join(' · ');
}
