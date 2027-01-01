// The shop as text: what an agent reads when it looks around. Tables with only the figures that decide between entries.
import { limitsOf, sayLimits } from '../limits.js';
import * as wiring from './wiring.js';
import { goesWith } from './matches.js';
import { HIDE, SHEETS, SHELVES, WORDS, yardLines } from './yard.js';

export const SECTIONS = [
  { id: 'materials', name: 'Materials', say: 'plate, bar, sheet, block and filament to make parts from',
    kinds: ['material'] },
  { id: 'motors', name: 'Motors', say: 'bare motors for weapons, belts and gears of your own', kinds: ['motor'] },
  { id: 'drive', name: 'Gearmotors, servos, joint drives', say: 'motors with a gearbox, for wheels, arms, legs and lifters; and gears without a motor',
    kinds: ['gearmotor', 'servo', 'gearhead'] },
  { id: 'controllers', name: 'Speed controllers', say: 'between battery and motor: every motor needs one, or a relay',
    kinds: ['esc'] },
  { id: 'batteries', name: 'Batteries and cells', say: 'ready packs, and bare cells for packs of your own',
    kinds: ['battery'] },
  { id: 'radio', name: 'Radio, supplies, switches',
    say: 'receivers, 5 V regulators, removable links, fuses, power boards, lights',
    kinds: ['receiver', 'bec', 'switch', 'fuse', 'pdb', 'light'] },
  { id: 'wire', name: 'Wire and connectors', say: 'cable by gauge, hose, solder joints and plugs', kinds: ['wire', 'end'] },
  { id: 'wheels', name: 'Wheels', say: 'foam, rubber, TPU, omni and mecanum', kinds: ['wheel'] },
  { id: 'shafts', name: 'Shafts, bearings, hubs', say: 'what things turn on and what joins them to a shaft',
    kinds: ['shaft', 'bearing', 'hub', 'collar'] },
  { id: 'transmission', name: 'Belts, chains, gears, clutches', say: 'pulleys, belts, sprockets, chain, gears, worms, clutches and brakes that work on command',
    kinds: ['pulley', 'belt', 'sprocket', 'chain', 'gear', 'clutch', 'brake'] },
  { id: 'gas', name: 'Rams and gas', say: 'pneumatic and electric rams, tanks, regulators, valves',
    kinds: ['ram', 'tank', 'regulator', 'valve'] },
  { id: 'springs', name: 'Springs', say: 'push, pull and hinge springs, bungee, struts', kinds: ['spring'] },
  { id: 'mounts', name: 'Mounts and fixings',
    say: 'motor clamps, bearing blocks, rubber mounts, brackets, trays, hinges, bolts', kinds: ['mount', 'bolt'] },
  { id: 'extras', name: 'Loose parts and odds and ends',
    say: 'relays, MOSFETs, sensors, slip rings, latches, magnets, tungsten, chain', kinds: ['extra'] },
];

const { BOLTS, ENDS, GRADES, WIRE } = wiring;

// ---- numbers as people write them ---------------------------------------------------------------

const num = (x, digits = 3) => {
  if (x === null || x === undefined || Number.isNaN(x)) return '-';
  if (typeof x !== 'number') return String(x);
  if (Math.abs(x) >= 10000) return String(Math.round(x));
  return String(Number(x.toPrecision(digits)));
};
const grams = (kg) => (kg < 1 ? `${num(kg * 1000)} g` : `${num(kg)} kg`);
const mOhm = (ohm) => num(ohm * 1000);
const dims = (size) => size.map((x) => num(x)).join(' x ');

function table(rows, columns) {
  const cells = [columns.map(([head]) => head), ...rows.map((row) =>
    columns.map(([, value]) => { const v = value(row); return typeof v === 'number' ? num(v) : String(v ?? '-'); }))];
  const left = columns.map((_, i) => cells.slice(1).some((r) => /[a-z]{2}/i.test(r[i])) || i === 0);
  const widths = columns.map((_, i) => Math.max(...cells.map((r) => r[i].length)));
  return cells.map((r) => r.map((c, i) => (left[i] ? c.padEnd(widths[i])
    : c.padStart(widths[i]))).join('  ').trimEnd()).join('\n');
}

// ---- columns by kind: [heading with unit, value] ------------------------------------------------

const ID = ['id', (e) => e.id];
const MASS = ['g', (e) => e.mass * 1000];
const PRICE = ['$', (e) => e.price];
const spec = (head, key) => [head, (e) => e.spec[key]];

const TABLES = {
  ...SHEETS,
  motor: { title: 'Bare motors. Kv = rpm per volt. A and Nm for a minute from cold; short bursts take more',
    sort: (e) => e.mass, columns: [ID, spec('Kv', 'kv'), ['mOhm', (e) => mOhm(e.spec.R)], spec('A 1min', 'maxA'),
    spec('Nm 1min', 'stallNm'),
    ['Nm per kg', (e) => e.spec.stallNm / e.mass], ['top rpm', (e) => e.spec.maxRpm], ['shaft', (e) => e.spec.shaft],
    ['body mm', (e) => bodyOf(e)], MASS, PRICE] },
  gearmotor: { title: 'Gearmotors. Speeds and torque at the output shaft', sort: (e) => e.mass,
    columns: [ID, spec('rpm/V', 'rpmV'), ['rpm at V', (e) => `${num(e.spec.rpmV * e.spec.volts)} at ${e.spec.volts}`],
    spec('Nm 1min', 'stallNm'), spec('Nm peak', 'peakNm'),
    spec('gears break Nm', 'breakNm'), spec('A 1min', 'maxA'), ['leads', (e) => e.ports.leads.pads],
    ['shaft', (e) => e.spec.shaft], ['body mm', (e) => bodyOf(e)], MASS, PRICE] },
  servo: { title: 'Servos and joint drives: turn a hinge to the angle they are told. A joint drive also takes a torque and a stiffness, has a flange to screw a limb to, and a power lead of its own',
    sort: (e) => (e.spec.torque ? 1e4 : 0) + e.spec.Nm,
    columns: [ID, ['takes', (e) => (e.spec.torque ? 'angle, torque' : 'angle')], spec('Nm', 'Nm'), ['Nm all day', (e) => e.spec.contNm ?? '-'], spec('deg/s', 'degPerSec'), spec('V', 'volts'),
    spec('A stalled', 'stallA'), ['body mm', (e) => dims(e.size)], MASS, PRICE] },
  gearhead: { title: 'Gears without a motor: drive {type: "direct", from: <motor>, use: <gearhead>, to: <link>}. Speeds and torque at the flange', sort: (e) => e.spec.Nm,
    columns: [ID, spec('type', 'type'), ['ratio', (e) => `${e.spec.ratio}:1`], spec('Nm, seconds', 'Nm'), spec('breaks Nm', 'breakNm'), ['passes on', (e) => `${Math.round(e.spec.eff * 100)}%`],
    spec('rpm, most', 'maxRpm'), spec('bore for the motor', 'bore'), ['body mm', (e) => bodyOf(e)], MASS, PRICE] },
  esc: { title: 'Speed controllers. 3-phase ones run brushless motors, 2-phase ones brushed',
    sort: (e) => e.spec.phases * -1e6 + e.spec.maxV * 1000 + e.spec.amps,
    columns: [ID, ['for', (e) => (e.spec.phases === 3 ? 'brushless' : 'brushed')], spec('motors', 'channels'),
    spec('A', 'amps'), spec('A burst', 'burst'),
    ['volts', (e) => `${e.spec.minV}-${e.spec.maxV}`], ['mOhm', (e) => mOhm(e.spec.R)],
    ['feeds receiver', (e) => (e.spec.bec ? `${e.spec.bec} V ${e.spec.becA} A` : 'no')], MASS, PRICE] },
  battery: { title: 'Packs and bare cells. mOhm = whole pack: it loses that many mV per ampere',
    sort: (e) => (e.spec.bare ? 1e6 : 0) + e.spec.cells * 100 + e.spec.Ah,
    columns: [ID, ['V', (e) => e.spec.volts], spec('V full', 'full'), spec('Ah', 'Ah'), spec('A steady', 'amps'),
    ['mOhm', (e) => mOhm(e.spec.R)],
    ['Wh', (e) => e.spec.Wh], ['burns', (e) => (e.spec.burns ? 'yes' : 'no')], ['mm', (e) => dims(e.size)], MASS, PRICE] },
  receiver: { title: 'Receivers', columns: [ID, spec('channels', 'channels'), MASS, PRICE] },
  bec: { title: 'Regulators: steady low voltage from the main battery',
    columns: [ID, spec('V out', 'out'), spec('A', 'amps'), ['V in', (e) => `${e.spec.minV}-${e.spec.maxV}`], MASS, PRICE] },
  switch: { title: 'Links and switches. One has to sit between the battery and everything else',
    columns: [ID, ['kind', (e) => e.spec.type], spec('A', 'amps'), spec('A burst', 'burst'), ['mOhm', (e) => mOhm(e.spec.R)],
    MASS, PRICE] },
  fuse: { title: 'Fuses', columns: [ID, spec('A', 'amps'), ['mOhm', (e) => mOhm(e.spec.R)], MASS, PRICE] },
  pdb: { title: 'Power boards: one supply in, several out',
    columns: [ID, spec('outputs', 'outputs'), spec('A', 'amps'), spec('max V', 'maxV'), MASS, PRICE] },
  light: { title: 'Lights', columns: [ID, spec('W', 'watts'), MASS, PRICE] },
  wheel: { title: 'Wheels. grip = push per weight on the steel floor', sort: (e) => e.spec.type.length * 1000 + e.spec.radius,
    columns: [ID, ['diameter', (e) => e.spec.radius * 2], spec('width', 'width'), spec('grip', 'grip'),
    ['takes J', (e) => e.tough], spec('hub Nm', 'hubNm'), spec('bore', 'bore'), MASS, PRICE] },
  shaft: { title: 'Shafts, sold by the length and cut to size (cut: mm)', sort: (e) => e.spec.d * 10 + e.price / 1000,
    columns: [ID, spec('d mm', 'd'), ['material', (e) => e.material], spec('yields at Nm', 'yieldNm'),
    ['g per 100 mm', (e) => e.spec.kgPerM * 100], ['$ per 100 mm', (e) => e.spec.pricePerM / 10],
    spec('longest', 'maxCut')] },
  bearing: { title: 'Bearings and bushes. C0 = load at rest that starts to dent it',
    sort: (e) => e.spec.d * 1000 + e.spec.C0 / 100, columns: [ID, ['type', (e) => (e.spec.thrust ? 'thrust' : e.spec.type)],
    spec('bore', 'd'), spec('outside', 'od'), spec('wide', 'w'), spec('C0 N', 'C0'), ['tilt Nm', (e) => e.spec.tiltNm ?? '-'], spec('top rpm', 'maxRpm'), MASS,
    PRICE] },
  hub: { title: 'Hubs: hold a wheel, disc or arm on a shaft. A clutch slips at what it holds and saves the gears; a coupling joins two shafts',
    sort: (e) => (e.spec.slips ? 1e3 : e.spec.bores ? 2e3 : 0) + e.spec.d,
    columns: [ID, spec('shaft', 'd'), spec('holds Nm', 'holdNm'), spec('outside', 'od'), spec('long', 'w'),
    ['bolt circle', (e) => (e.spec.pcd ? `${e.spec.holes} x ${e.spec.bolt} on ${e.spec.pcd}` : '-')], MASS, PRICE] },
  collar: { title: 'Collars and circlips: keep things from sliding along a shaft',
    columns: [ID, spec('shaft', 'd'), spec('outside', 'od'), spec('wide', 'w'), spec('holds N', 'holdN'), MASS, PRICE] },
  pulley: { title: 'Pulleys. pd = pitch diameter. The bore can be opened up to 60% of the outside',
    sort: (e) => ['htd3', 'htd5', 'htd8', 'pj'].indexOf(e.spec.pitch) * 1e4 + e.spec.pd,
    columns: [ID, spec('pitch', 'pitch'), spec('teeth', 'teeth'), spec('pd mm', 'pd'), spec('belt width', 'w'),
    spec('bore', 'bore'), spec('teeth shear Nm', 'maxNm'), MASS, PRICE] },
  belt: { title: 'Belts. You name the type; the length follows from the pulleys and their distance',
    columns: [ID, spec('pitch', 'pitch'), spec('wide', 'w'), spec('breaks N', 'maxN'),
    ['slips', (e) => (e.spec.slick ? 'yes' : 'no')], ['lengths mm', lengthsOf], ['g per m', (e) => e.spec.kgPerM * 1000],
    PRICE] },
  sprocket: { title: 'Sprockets', sort: (e) => Number(e.spec.pitch === '219' ? 30 : e.spec.pitch) * 1e4 + e.spec.pd,
    columns: [ID, spec('pitch', 'pitch'), spec('teeth', 'teeth'), spec('pd mm', 'pd'), spec('bore', 'bore'), MASS, PRICE] },
  chain: { title: 'Chain, any even number of links', columns: [ID, spec('pitch', 'pitch'), ['link mm', (e) => e.spec.linkMm],
    spec('breaks N', 'maxN'), ['g per m', (e) => e.spec.kgPerM * 1000], ['$ per m', (e) => e.price]] },
  gear: { title: 'Gears. Two of one module mesh at (teeth + teeth) x module / 2 between centres',
    sort: (e) => (e.spec.type === 'worm' ? 1e6 : 0) + e.spec.module * 1000 + e.spec.teeth,
    columns: [ID, spec('module', 'module'), spec('teeth', 'teeth'), spec('pd mm', 'pd'), spec('wide', 'w'),
    spec('bore', 'bore'), spec('breaks Nm', 'maxNm'), MASS, PRICE] },
  clutch: { title: 'Clutches that join two shafts on command. Topic gearbox', sort: (e) => e.mass,
    columns: [ID, spec('bore', 'd'), spec('holds Nm', 'Nm'), spec('W', 'watts'), spec('closes in ms', 'ms'), ['outside x long', (e) => `${num(e.spec.od ?? e.shape.d)} x ${num(e.shape.w)}`], MASS, PRICE] },
  brake: { title: 'Brakes that work on command. Topic gearbox', sort: (e) => (e.spec.brake.shut ? 1e3 : 0) + e.mass,
    columns: [ID, spec('bore', 'd'), spec('holds Nm', 'Nm'), ['without current', (e) => (e.spec.brake.shut ? 'shut' : 'open')], spec('W', 'watts'), spec('acts in ms', 'ms'),
      ['outside x long', (e) => `${num(e.spec.od)} x ${num(e.shape.w)}`], MASS, PRICE] },
  ram: { title: 'Rams, pinned at both ends. J = force x stroke',
    sort: (e) => (e.spec.kind === 'electric' ? 1e6 : 0) + e.spec.N,
    columns: [ID, ['runs on', (e) => (e.spec.kind === 'electric' ? `${e.spec.volts} V, ${e.spec.maxA} A`
    : `${e.spec.bar} bar`)], spec('N', 'N'), spec('stroke', 'stroke'), ['pins apart shut', (e) => e.spec.closed],
    ['speed', (e) => (e.spec.speed ? `${e.spec.speed} mm/s` : 'fast')], ['J', (e) => e.spec.J],
    ['litres of gas a shot', (e) => e.spec.freeLitres], MASS, PRICE] },
  tank: { title: 'Tanks. free litres = gas inside once it is let out', sort: (e) => e.mass,
    columns: [ID, spec('gas', 'gas'), spec('litres', 'litres'), spec('bar', 'bar'), spec('free litres', 'freeLitres'),
    ['mm', (e) => dims(e.size)], MASS, PRICE] },
  regulator: { title: 'Regulators', columns: [ID, spec('bar in, most', 'maxIn'), spec('bar out', 'out'), spec('l/min', 'lpm'),
    MASS, PRICE] },
  valve: { title: 'Valves: a receiver channel opens them, letting go vents the ram',
    columns: [ID, spec('opening mm', 'orifice'), spec('l/min', 'lpm'), spec('bar, most', 'maxBar'), spec('opens in ms', 'ms'),
    MASS, PRICE] },
  spring: { title: 'Springs. rate in N per mm (hinge springs: Nm per radian)',
    sort: (e) => ['compression', 'extension', 'torsion'].indexOf(e.spec.type) * 1e6 + e.mass,
    columns: [ID, spec('type', 'type'), ['long mm', (e) => e.spec.length ?? '-'], spec('rate', 'rate'),
    ['most', (e) => (e.spec.maxN ? `${num(e.spec.maxN)} N` : `${num(e.spec.maxNm)} Nm`)],
    ['travel', (e) => (e.spec.travel ? `${num(e.spec.travel)} mm` : `${num(e.spec.travelDeg)} deg`)],
    ['stores J', (e) => e.spec.J], MASS, PRICE] },
  mount: { title: 'Mounts', columns: [ID, ['what', (e) => e.name], ['bolt', (e) => e.spec.bolt ?? '-'],
    ['holds N', (e) => e.spec.holdN ?? e.spec.staticN], MASS, PRICE] },
  extra: { title: 'Loose parts', columns: [ID, ['what', (e) => e.name], ['key figure', keyFigure], MASS, PRICE] },
};

function bodyOf(e) {
  const { d, l, lg, lm, dm } = e.shape;
  return lg ? `${num(Math.max(d, dm))} x ${num(lg + lm)}` : `${num(d)} x ${num(l)}`;
}

function lengthsOf(e) {
  const { lengths } = e.spec;
  return `${lengths[0]}-${lengths.at(-1)} by ${lengths[1] - lengths[0]}`;
}

function keyFigure({ spec: s }) {
  if (s.pullN) return `pulls ${s.pullN} N`;
  if (s.holdN) return `holds ${s.holdN} N`;
  if (s.type === 'rope') return `breaks at ${s.maxN} N`;
  if (s.uF) return `${s.uF} uF, ${s.maxV} V`;
  if (s.farad) return `${s.farad} F, ${s.maxV} V`;
  if (s.ohm) return `${s.ohm} ohm, ${s.watts} W`;
  if (s.reads) return `reads ${s.reads}`;
  if (s.type === 'rack') return `module ${s.module}`;
  if (s.amps && !s.channels) return `${s.amps} A`;
  return '-';
}

const MATERIAL_COLUMNS = [ID, ['g/cm3', (m) => m.density], ['yield MPa', (m) => m.yield], ['breaks MPa', (m) => m.uts],
  ['hardness', (m) => m.hardness], ['J/mm3 to cut', (m) => m.cut], ['J/cm3 to break', (m) => m.tough],
  ['brittle', (m) => m.brittle],
  ['ms contact', (m) => m.contact], ['grip', (m) => m.grip], ['made by', (m) => m.process.join(' ') || 'bought'],
  ['least wall', (m) => m.minWall], ['$ per kg', (m) => m.price]];

// ---- answers ------------------------------------------------------------------------------------

// Words people use for a thing that its name does not have.
const ALSO = { outrunner: 'brushless motor', inrunner: 'brushless motor', brushed: 'dc motor', compression: 'push spring',
  extension: 'pull spring', torsion: 'hinge spring' };
// Other names for a thing, by what its data has
const also = ({ spec = {}, does }) => [does, ALSO[spec.type], spec.slips && 'slip clutch torque limiter shear pin', spec.groove && 'retaining ring snap ring seeger',
  spec.bores && 'shaft joiner live axle'].filter(Boolean).join(' ');

// A number has to match as a whole: 10 finds "10 mm" and not "6810". Words match from their start, in one or several.
const finder = (word) => {
  const bare = word.replace(/[^a-z0-9.]/g, '').replace(/(?<=[a-z]{3})s$/, '') || word.replace(/[^a-z0-9.]/g, '') || '.';
  const safe = bare.replace('.', '\\.');
  return /^[\d.]+$/.test(bare) ? new RegExp(`(^|[^\\d.])${safe}(?![\\d.]*\\d)`) : new RegExp(safe);
};
const words = (text) => String(text).toLowerCase().split(/[\s,]+/).filter(Boolean);
// words of a sentence that say nothing about a part
const FILLS = /^(a|an|the|of|for|with|and|or|to|in|on|that|it|my|some|one|what|which|small|large|big|little|robot|robots|mech|machine)$/;

const OUT = 'From cars, diggers and other large machines, some of it worn. Nothing stops a small one from using it: it has to carry the weight.';

export function makeShop({ MATERIALS, COMPONENTS }) {
  const stock = Object.values(MATERIALS).filter((m) => m.stock !== false);
  // A row with `closed: 'why'` is not for sale: what does nothing has no business on a shelf. Machines that have one keep it.
  const open = Object.values(COMPONENTS).filter((e) => !e.closed);
  let components = open.filter((e) => !e.yard), shelves = SECTIONS, best = 0;          // of this question, see shop() below; best: how well its words were met
  // mass: kg the robot may weigh, null for everything there is
  const inClass = (mass) => (e) => mass === null || (e.suits[0] <= mass && mass <= e.suits[1]);

  function overview(mass, limits) {
    const rows = shelves.map((s) => {
      const all = components.filter((e) => s.kinds.includes(e.kind));
      const count = { materials: stock.length, wire: Object.keys(WIRE).length
        + Object.keys(ENDS).length }[s.id] ?? all.filter(inClass(mass)).length;
      return { ...s, count };
    }).filter((r) => r.count || !r.yard);
    const width = Math.max(...rows.map((r) => r.id.length));
    return [
      `THE STORE${mass === null ? '' : `, for ${sayLimits(limits, 'line')}`}`,
      ...rows.map((r) => `  ${r.id.padEnd(width)}  ${String(r.count).padStart(3)}  ${r.say}`),
      '',
      'catalogue {section: "motors"} prints a table, {id: "motor-5055-580"} everything on one entry: size, shaft, ports, and what fits it.',
      '{search: "10 mm bearing"} looks through all sections. {class: "all"} shows what is meant for other weights as well; nothing stops you using it.',
      ...(shelves === SECTIONS ? ['Parts of cars and other large machines are not on these shelves, but {search: "coil spring"} and their id find them, and they fit on a small machine like any other part.'] : []),
      'What is not here you can make: motors, joint drives, packs, springs, rams, tanks, gears, pulleys, sprockets, laminates, heat-treated steel.',
      'Whole robots, sets of parts and what is inside a bought part: {whole: "all"}, {whole: "humanoid"}, {whole: "joint-25"}. Drawing every piece yourself, building from bought parts and changing a whole robot are three ways to the same thing: a design of parts, all of them yours to change.',
    ].join('\n');
  }

  function kindTable(kind, list, notes = false) {
    const t = TABLES[kind];
    const rows = t.sort ? [...list].sort((a, b) => t.sort(a) - t.sort(b)) : list;
    const lines = [`${t.title}`, table(rows, t.columns)];
    if (notes) lines.push(...rows.map((e) => `  ${e.id}: ${e.say}`));
    return lines.join('\n');
  }

  function section(s, mass) {
    if (s.id === 'materials') return materialsText(stock);
    if (s.id === 'wire') return wireText(shelves !== SECTIONS);
    const all = components.filter((e) => s.kinds.includes(e.kind));
    const shown = all.filter(inClass(mass));
    const blocks = s.kinds.map((kind) => shown.filter((e) => e.kind === kind)).filter((list) =>
      list.length).map((list) => kindTable(list[0].kind, list));
    if (s.id === 'mounts') blocks.push(boltText());
    const hidden = all.length - shown.length;
    if (hidden) blocks.push(`${hidden} more for lighter or heavier robots: class: "all".`);
    blocks.push(`Masses in ${s.yard ? 'kg' : 'grams'}, lengths in mm. {id: …} prints the data sheet of one entry.`);
    return `${s.name.toUpperCase()}\n\n${blocks.join('\n\n')}`;
  }

  function search(text, mass, metal = true) {
    const wanted = words(text).map(finder);
    const score = (e) => {
      const kind = e.kind ?? e.family;
      const strong = `${e.id} ${e.name} ${kind} ${also(e)}`.toLowerCase();
      const weak = `${strong} ${e.say ?? ''} ${e.spec?.type ?? ''} ${e.spec?.reads ?? ''} ${e.material ?? ''}`.toLowerCase();
      if (!wanted.every((w) => w.test(weak))) return 0;
      const named = wanted.filter((w) => w.test(strong)).length;
      return 1 + named + (wanted.some((w) => w.test(kind)) ? wanted.length : 0);
    };
    const rank = (list) => list.map((e) => ({ e, s: score(e) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    let hits = rank(components.filter(inClass(mass)));
    let wider = '';
    if (!hits.length) {
      hits = rank(components);
      if (hits.length) wider = 'Nothing for a robot of this weight, but these exist for others:\n\n';
    }
    // When some match by name, leave out those that only mention the words in passing.
    best = hits[0]?.s ?? 0;
    const found = hits.filter((x) => x.s > best / 2).slice(0, 40).map((x) => x.e);
    const mats = metal ? rank(stock).filter((x) => x.s > 1 && x.s > best / 2).map((x) => x.e) : [];
    if (mats.length) best = Math.max(best, rank(mats)[0].s);
    if (!found.length && !mats.length) return closest(text, mass) ?? `Nothing here matches "${text}". Sections: ${shelves.map((s) => s.id).join(', ')}.`;
    const kinds = [...new Set(found.map((e) => e.kind))];
    const blocks = kinds.map((kind) => kindTable(kind, found.filter((e) => e.kind === kind), found.length <= 6));
    if (mats.length) blocks.push(materialsText(mats));
    const all = `${found[0]?.id} ${found[0]?.name} ${found[0]?.kind} ${found[0] ? also(found[0]) : ''}`.toLowerCase(), things = words(text).filter((w) => !/^[\d.]|^(mm|cm|kg|g|nm|rpm|v|a|w)$/.test(w) && !FILLS.test(w));
    const nearer = !mats.length && things.some((w) => !finder(w).test(all)) ? closest(things.join(' '), mass, 1) : null;                 // a damper "for a wheel" is no wheel
    return `${wider}${blocks.join('\n\n')}${nearer ? `\n\n${nearer.replace(/^[^\n]* What is closest/, 'That only mentions it. What is closest')}` : ''}`;
  }

  // Nothing has all the words, as when somebody asks in a sentence: then what has the most of them in its name, kind or uses.
  function closest(text, mass, least = 2) {
    const asked = words(text).filter((w) => !FILLS.test(w)).map((w) => ({ w, is: /^[a-z]{1,3}$/.test(w) ? new RegExp(`\\b${w}\\b`) : finder(w) }));          // a car is no carbon
    if (asked.length < least) return null;
    const met = components.filter(inClass(mass)).map((e) => { const strong = `${e.id} ${e.name} ${e.kind} ${also(e)}`.toLowerCase(); return { e, by: asked.filter(({ is }) => is.test(strong)).map(({ w }) => w) }; });
    const most = Math.max(...met.map((x) => x.by.length)), found = met.filter((x, k) => x.by.length === most && met.slice(0, k).filter((y) => y.by.join() === x.by.join()).length < 7).slice(0, 20), by = [...new Set(found.flatMap((x) => x.by))];
    if (!most) return null;
    best ||= 0.01 * most;                                                                 // less than any real hit, more than nothing: a bonnet asked for in a sentence
    const kinds = [...new Set(found.map((x) => x.e.kind))], tables = kinds.map((kind) => kindTable(kind, found.map((x) => x.e).filter((e) => e.kind === kind)));
    return `Nothing here matches all of "${text}". What is closest, by ${by.map((w) => `"${w}"`).join(', ')}:\n\n${tables.join('\n\n')}`;
  }

  function one(id, mass) {
    if (MATERIALS[id]) return materialSheet(MATERIALS[id]);
    if (WIRE[id] || /^(\d+) ?awg$/i.test(id)) return wireText(shelves !== SECTIONS);
    if (ENDS[id]) return `${ENDS[id].name}: ${ENDS[id].say}\n\n${wireText(shelves !== SECTIONS)}`;
    const entry = COMPONENTS[id];
    if (!entry || (entry.yard && shelves === SECTIONS)) return missing(id);
    if (entry.closed) return `${id} is not for sale. ${entry.closed}`;
    return dataSheet(entry, goesWith(entry, components.filter(inClass(mass)), components));
  }

  function missing(id) {
    const parts = words(String(id).replace(/[-_.]/g, ' '));
    const near = [...components, ...stock].map((e) => ({ id: e.id,
      s: parts.filter((p) => e.id.includes(p)).length })).filter((x) => x.s).sort((a, b) => b.s - a.s).slice(0, 8);
    return `There is nothing called "${id}".${near.length ? ` Close: ${near.map((x) => x.id).join(', ')}.` : ` Sections: ${shelves.map((s) => s.id).join(', ')}.`}`;
  }

  // limits: those of the match. A class does as well, and class: 'all' shows what is meant for other weights too
  return function shop({ class: cls = null, limits = null, section: wanted, search: text, id } = {}) {
    const rules = limits ?? limitsOf({ class: cls });
    const mass = cls === 'all' ? null : rules.mass, yard = rules.arena?.place === 'yard';
    const large = () => { shelves = [...SECTIONS, ...SHELVES]; components = open; };
    shelves = SECTIONS; components = open.filter((e) => !e.yard);
    if (yard) large();
    // a part of a car is a part like any other: a small machine that can carry it may have it, and finds it by asking for it
    if (id) {
      const part = COMPONENTS[String(id).trim()], out = part?.yard && !yard;
      if (out) large();
      return (out && !part.closed ? `${OUT}\n\n` : '') + one(String(id).trim(), mass);
    }
    if (text) {
      const here = search(text, mass), named = best;
      if (yard) return here;
      large();
      components = components.filter((e) => e.yard);
      const there = search(text, null, false);
      return best > named ? `${named ? `${here}\n\n` : ''}${OUT}\n\n${there}` : here;           // only what fits the words better than anything here
    }
    if (!wanted) return overview(mass, rules);
    const key = String(wanted).toLowerCase().trim();
    const s = shelves.find((x) => x.id === key || x.name.toLowerCase() === key) ?? shelves.find((x) =>
      x.kinds.includes(key.replace(/s$/, '')) || x.id.startsWith(key.replace(/s$/, '')));
    return s ? section(s, mass) : `There is no section "${wanted}". Sections: ${shelves.map((x) => x.id).join(', ')}.`;
  };
}

// ---- materials, wire, bolts ---------------------------------------------------------------------

function materialsText(list) {
  const families = [...new Set(list.map((m) => m.family))];
  const blocks = families.map((f) => `${f}\n${table(list.filter((m) => m.family === f), MATERIAL_COLUMNS)}`);
  return `MATERIALS\nhardness: the harder of two bites into the other. brittle: 0 folds, 1 shatters. ms contact: how long a blow lasts; long is kind to bolts and motors.\n\n${blocks.join('\n\n')}`;
}

function materialSheet(m) {
  const lines = [
    `${m.id}: ${m.name} (${m.family})`, m.say, '',
    `density ${m.density} g/cm3 · 1 mm of plate weighs ${num(m.density * 10)} kg per square metre · $${m.price} per kg`,
    `yields at ${m.yield} MPa, breaks at ${m.uts} MPa${m.modulus ? ` · stiffness ${num(m.modulus / 1000)} GPa` : ''}`,
    `hardness ${m.hardness}${m.hrc ? ` (${m.hrc} HRC)` : ''} · ${m.cut} J per mm3 to cut · ${m.tough} J per cm3 to break · brittle ${m.brittle}`,
    `bounce ${m.bounce} · contact ${m.contact} ms · grip on the floor ${m.grip}${m.sparks ? ' · sparks when struck' : ''}`,
    `made by ${m.process.join(', ') || 'nobody here: bought as it is'} · thinnest wall ${m.minWall} mm${m.colourable ? ' · takes colour' : ''}`,
  ];
  if (m.bend) lines.push(`folds down to an inside radius of ${m.bend} x its thickness`);
  else if (m.family === 'steel' || m.family === 'aluminium') lines.push('cracks when it is folded cold');
  if (m.heat) lines.push(`heat treatment from ${m.heat[0]} to ${m.heat[1]} HRC: materials {my_steel: {from: '${m.id}', heat: {hrc: ${Math.round((m.heat[0] + m.heat[1]) / 2)}}}}`);
  return lines.join('\n');
}

function wireText(yard = false) {
  const gauges = Object.values(WIRE).filter((w) => w.awg !== 'hose').sort((a, b) => a.awg - b.awg);
  const wires = table(gauges, [['AWG', (w) => w.awg], ['mm2', (w) => w.area], ['A steady', (w) => w.amps],
    ['A for 5 s', (w) => w.burst], ['mOhm/m', (w) => mOhm(w.ohmPerM)], ['outside mm', (w) => w.od],
    ['g/m', (w) => w.kgPerM * 1000], ['$ per m', (w) => w.pricePerM]]);
  const ends = table(Object.values(ENDS), [ID, ['contacts', (e) => e.pads], ['A', (e) => e.amps || '-'],
    ['A burst', (e) => e.burst || '-'], ['mOhm', (e) => mOhm(e.ohm)], ['pulls off at N', (e) => e.holdN],
    ['takes AWG', (e) => `${e.awg[0]}-${e.awg[1]}`], ['g', (e) => e.mass * 1000], ['$', (e) => e.price],
    ['', (e) => e.say]]);
  const h = WIRE.hose;
  const heavy = Object.values(yard ? { ...wiring.HEAVY_WIRE, ...wiring.HEAVY_ENDS } : {}).map((w) => `  ${w.awg && !Array.isArray(w.awg) ? w.awg : w.id}: ${w.say}`);
  return `WIRE\nFine copper in silicone. Figures per conductor.\n${wires}${heavy.length ? `\n\nFOR BIG MACHINES (awg by this name)\n${heavy.join('\n')}` : ''}\n\nhose (awg: "hose"): ${h.id} mm inside, ${h.od} mm outside, good to ${h.bar} bar, ${num(h.kgPerM * 1000)} g/m, $${h.pricePerM} per m, needs ${h.bend} mm to bend\n\nENDS, per joint\n${ends}`;
}

function boltText() {
  const kN = (b, g) => num((0.6 * b.area * g.uts) / 1000, 2);
  const grades = Object.entries(GRADES);
  const rows = Object.values(BOLTS);
  return `Bolts (fix: {type: "bolts", size, grade, n}). kN that shears one bolt, by grade\n${table(rows, [ID, ['hole mm', (b) => b.clearance], ['head mm', (b) => b.head], ['g per 10 mm', (b) => b.kgPerM * 10], ...grades.map(([id, g]) => [id, (b) => kN(b, g)])])}`;
}

// ---- one entry ----------------------------------------------------------------------------------

const NAMES = {
  kv: ['Kv', 'rpm per volt'], R: ['resistance', 'ohm'], I0: ['current without load', 'A'],
  maxA: ['current for a minute', 'A'], contA: ['current all day', 'A'], poles: ['poles', ''], ratio: ['gear ratio', ': 1'],
  rpmV: ['output', 'rpm per volt'],
  stallNm: ['torque at that current', 'Nm'], peakNm: ['torque stalled at rated voltage', 'Nm'],
  breakNm: ['gears break at', 'Nm'], heatJ: ['soaks up', 'J before it burns'], coolW: ['sheds', 'W when hot'],
  maxRpm: ['flies apart above', 'rpm'], sideN: ['side load on the shaft', 'N'],
  contNm: ['torque all day', 'Nm'], gear: ['gear inside', ': 1'], tiltNm: ['holds against tilting', 'Nm'], inRpm: ['motor side, most', 'rpm'],
  Nm: ['torque', 'Nm'], degPerSec: ['speed', 'degrees per second'], volts: ['volts', 'V'], stallA: ['stalled', 'A'],
  amps: ['current', 'A'], burst: ['for seconds', 'A'], minV: ['from', 'V'], maxV: ['up to', 'V'], channels: ['channels', ''],
  bec: ['feeds the receiver with', 'V'], becA: ['up to', 'A'],
  cells: ['cells in series', ''], parallel: ['in parallel', ''], full: ['full', 'V'], empty: ['empty', 'V'],
  Ah: ['capacity', 'Ah'], C: ['honest C rating', ''], Wh: ['energy', 'Wh'], chemistry: ['chemistry', ''],
  radius: ['radius', 'mm'], width: ['width', 'mm'], grip: ['grip', ''], hubNm: ['hub holds', 'Nm'], bore: ['bore', 'mm'],
  d: ['shaft', 'mm'], d2: ['the other shaft', 'mm'], contact: ['balls lean at', 'degrees'], slips: ['slips at', 'Nm'], od: ['outside', 'mm'], w: ['width', 'mm'], C0: ['static load', 'N'], holdNm: ['holds', 'Nm'],
  holdN: ['holds', 'N'], pcd: ['bolt circle', 'mm'], pitch: ['pitch', ''], teeth: ['teeth', ''], pd: ['pitch diameter', 'mm'],
  maxN: ['breaks at', 'N'], maxNm: ['breaks at', 'Nm'], module: ['module', ''],
  kgPerM: ['weight', 'kg per m'], pricePerM: ['price', '$ per m'], yieldNm: ['twists for good at', 'Nm'],
  stroke: ['stroke', 'mm'], bar: ['pressure', 'bar'], N: ['force', 'N'], speed: ['speed', 'mm/s'],
  closed: ['between pins when shut', 'mm'], J: ['energy', 'J'], freeLitres: ['gas', 'litres, let out'],
  breakN: ['rod bends at', 'N'],
  litres: ['volume', 'l'], gas: ['gas', ''], grams: ['filling', 'g'], maxIn: ['inlet up to', 'bar'], out: ['outlet', ''],
  lpm: ['flow', 'litres per minute'], orifice: ['opening', 'mm'], maxBar: ['up to', 'bar'], ms: ['acts in', 'ms'],
  rate: ['rate', 'N per mm'], travel: ['travel', 'mm'], travelDeg: ['travel', 'degrees'],
  free: ['free length', 'mm'], solid: ['fully squeezed', 'mm'], pullN: ['pulls', 'N'], gapMm: ['at a gap of', 'mm'],
  farad: ['capacity', 'F'], uF: ['capacity', 'uF'], esr: ['inner resistance', 'ohm'], ohm: ['resistance', 'ohm'],
  watts: ['power', 'W'], drop: ['drops', 'V'], coilV: ['coil', 'V'], coilOhm: ['coil', 'ohm'], reads: ['reads', ''],
  eff: ['efficiency', ''], starts: ['starts', ''], module_: ['module', ''], normally: ['at rest', ''], linkMm: ['link', 'mm'],
  maxCut: ['longest piece', 'mm'], seconds: ['holds twice its rating for', 's'],
  inertia: ['rotor inertia at the output', 'kg m2'], seat: ['bearing seat', 'mm'], foot: ['axis above the plate', 'mm'],
  index: ['coil / wire', ''], roller: ['rollers at', 'degrees'],
  thread: ['thread', ''], bolt: ['bolts', ''], holes: ['holes', ''], type: ['type', ''], outputs: ['outputs', ''],
  staticN: ['static load', 'N'], damping: ['damping', 'N s/m'], ribs: ['ribs', ''],
  ...WORDS,
};
const SKIP = new Set(['built', 'bare', 'stock', 'passes', 'lengths', 'phases', 'reversible', 'cellR', 'shaft', 'burns',
  'removable', 'hardShaft', 'slick', 'length', 'colour', 'friction', 'pinD', 'fits', 'bearing', 'holds', 'balance', 'kind',
  'rod', 'limit', 'wireM', 'thrust', 'sensored', 'groove', 'bores', ...HIDE]);

function dataSheet(e, matches) {
  const s = e.spec;
  const idle = (k, v) => ((k === 'ratio' || k === 'eff' || k === 'parallel') && v === 1) || (k === 'holdNm' && s.slips) || (k === 'holdNm' && s.groove);
  const facts = Object.entries(s).filter(([k, v]) => !SKIP.has(k) && !idle(k, v) && v !== null && v !== undefined
    && typeof v !== 'object').map(([k, v]) => {
    const [name, unit] = NAMES[k] ?? [k, ''];
    const value = k === 'R' && v < 1 ? `${mOhm(v)} mOhm` : e.kind === 'spring' && s.type === 'torsion' && k === 'rate'
      ? `${num(v)} Nm per radian` : `${num(v)} ${unit}`.trim();
    return `${name} ${value}`;
  });
  const lines = [`${e.id}: ${e.name}`, e.say, '',
    `${grams(e.mass)} · $${e.price} · ${e.kind} · ${forWhom(e.suits)}`,
    wrap(facts)];
  lines.push(`takes ${num(e.tough)} J before it stops working, and knocks up to ${num(e.shock)} g. Made of ${e.material}`, '',
    ...placement(e), ...(e.yard ? yardLines(e) : []));
  if (matches.length) lines.push('', 'GOES WITH', ...matches.map(([what, list]) => `  ${what}: ${list}`));
  return lines.join('\n');
}

function forWhom([from, to]) {
  if (!from && to === Infinity) return 'for robots of any weight';
  return !from ? `for robots up to ${to} kg` : to === Infinity ? `for robots from ${from} kg up` : `for robots of ${from} to ${to} kg`;
}

function wrap(facts, width = 130) {
  const lines = [''];
  for (const fact of facts) {
    if (lines.at(-1).length + fact.length > width) lines.push('');
    lines[lines.length - 1] += `${lines.at(-1) ? ' · ' : ''}${fact}`;
  }
  return lines.join('\n');
}

const at = (p) => `[${p.map((x) => num(x, 4)).join(', ')}]`;
const PAD_ORDER = { battery: '+ -', dc: '+ -', phase: 'a b c', signal: '- + signal', gas: '' };

/** Nine channels and more that lie in a row take one line, not one each. */
function rowOf(ports) {
  const names = Object.keys(ports).filter((n) => /^ch\d+$/.test(n)), like = (p) => `${p.type} ${p.pads} ${p.dir} ${p.max}`;
  return names.length > 8 && names.every((n) => like(ports[n]) === like(ports[names[0]])) ? { names } : null;
}

// Where its shaft, wires and holes are, in its own frame.
function placement(e) {
  const lines = [`IN ITS OWN FRAME (mm, before rot and at): from ${at(e.box[0])} to ${at(e.box[1])}`];
  const { axis, mount, pins } = e;
  if (axis) {
    const sort = ['motor', 'gearmotor', 'servo'].includes(e.kind) ? 'output shaft' : e.kind === 'shaft' || e.spec.stock
      ? 'bar' : 'bore';
    const [x, , z] = axis.at;
    const where = x || z ? ` beside the origin at x ${num(x)}, z ${num(z)}` : '';
    if (e.spec.d2 && e.spec.d2 !== axis.d) lines.push(`  bore along Y, ${axis.d} mm across from y ${num(axis.from, 4)} to 0 and ${e.spec.d2} mm across from 0 to ${num(axis.to, 4)}`);
    else lines.push(`  ${sort} along Y, ${axis.d} mm across, from y ${num(axis.from, 4)} to ${num(axis.to, 4)}${where}`);
  }
  if (mount) lines.push(`  bolts on at y ${num(mount.face, 4)} (${mount.side}): ${mount.holes} x ${mount.thread}${mount.pcd ? ` on a circle of ${mount.pcd}` : ' through its ears'}${e.spec.tiltNm && mount.pcd ? `, or flat with its back, y ${num(e.box[0][1], 4)}` : ''}`);
  if (pins) lines.push(`  pinned at ${at(pins.base)} and ${at(pins.tip)}`);
  const row = rowOf(e.ports);
  for (const [name, port] of Object.entries(e.ports)) {
    if (row && row.names.includes(name) && name !== row.names[0]) continue;
    const pads = port.pads > 1
      ? `, ${port.pads} conductors (${PAD_ORDER[port.type]?.split(' ').slice(0, port.pads).join(' ')})` : '';
    lines.push(`  ${row?.names[0] === name ? `ports ${name} to ${row.names.at(-1)}` : `port ${name}`}: ${port.type}${pads} at ${at(port.at)}${row?.names[0] === name ? ` to ${at(e.ports[row.names.at(-1)].at)}, in a row` : ''}, leaves towards ${at(port.dir)}${port.max ? `, up to ${num(port.max)} A` : ''}${port.turns ? ', turns with the shaft' : ''}`);
  }
  if (e.spec.lengths) lines.push(`  lengths in mm: ${lengthsOf(e)}`);
  return lines;
}
