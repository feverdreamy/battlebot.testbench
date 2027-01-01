// What an event on the tape sounds like, blows left out (they are in client/sound.js). Only words here, nothing plays: so the same list
// says what has to be loaded shortly before, and a test can go through all of them.
//
//   heard(e, m)    -> [{ name, told, late }], late in seconds. m: the machine it happens to, { mass, spec(id): the item's line in the model }
//   felt(e, m)     -> what the people make of it: [how much 0..1, 'ooh' | 'groan' | ''], or null
//
// A blow is the loudest thing there is. What it breaks comes a moment after it and stays under it.
import { stuffOf } from './matter.js';
import { engineLike, engineName, engineOf } from './steady.js';

const HEAVY = 150;                                               // kg: from here on it is one of the big ones
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

// what comes off together
const kg0 = (e, spec) => (e.items ?? [e.item]).reduce((a, id) => a + (spec(id)?.mass ?? 0), 0);

const sort = (look) => stuffOf(look ?? 'steel', 'steel');
/** What the breaking of a part sounds like, by what it is made of */
const breaks = (look, big) => (/plastic|clear|rubber|board/.test(sort(look)) ? 'poly_crack' : sort(look) === 'carbon' ? 'carbon_break' : big ? 'big_tear' : 'metal_tear');

export function heard(e, m = {}) {
  const out = [], why = e.why ?? '', big = (m.mass ?? 13) > HEAVY, whole = m.mass ?? 13,
    say = (name, told = {}, late = 0) => { out.push({ name, told, late }); },
    spec = (id) => m.spec?.(id), first = spec(e.items?.[0] ?? e.item), look = first?.look, kg = first?.mass ?? 0.1;
  switch (e.e) {
    case 'off': case 'split': {
      const n = why === 'bolts' ? clamp(Number(/(\d+) ×/.exec(e.say ?? '')?.[1]) || 4, 2, 9) : 2;
      say('snap', { mm: big ? 14 : 6, weld: /weld/.test(why), louder: why === 'bolts' ? 0 : -3 });
      if (big && kg > 20 && /weld|broke/.test(why)) say('beam_snap', {}, 0.02);
      else if (why !== 'bolts' && why !== 'burnt') say(breaks(look, big), { louder: why === 'glue' ? -6 : 0 }, 0.02);
      say('screws', { many: n, tray: 'steel', louder: 7, torn: true }, 0.24);
      // a limb of a big one is a fall of its own: a hundred kilos from a metre and a half
      if (big && kg0(e, spec) > 40) say('topple', { mass: kg0(e, spec), v: 3.5, louder: -5 }, 0.5);
      else if (kg > 0.12) say('drop', { mass: kg, material: look, size: m.size?.(e.items?.[0]), on: big ? 'concrete' : 'steel', louder: 6, torn: true }, 0.36);
      break;
    }
    // a part that is still there and no longer whole. It comes with a blow and stands behind it
    case 'hurt': {
      const how = e.how ?? '';
      if (/dent|crush/.test(how)) say(big ? 'crumple' : 'dent', { whole, size: m.size?.(e.item), louder: how === 'dented' ? -4 : 0 }, 0.03);
      else if (/bent/.test(how)) say('groan', { louder: big ? 0 : -8 }, 0.05);
      else if (/crack/.test(how)) say(breaks(look, false), { louder: -7 }, 0.03);
      else if (/broken|torn/.test(how)) say(breaks(look, big), { louder: -3 }, 0.03);
      else if (/holed/.test(how)) say(/tank/.test(first?.kind ?? '') ? 'tank_burst' : big ? 'big_tear' : 'dent', { louder: -3 }, 0.02);
      else if (/leak/.test(how) && big) say('hose', { louder: -4 }, 0.03);
      break;
    }
    case 'bolt':
      say('snap', { mm: Number(e.size) || (big ? 14 : 4), louder: -7 }, 0.02);
      if ((e.gone ?? 1) >= 3) say('screws', { many: Math.min(6, e.gone), tray: 'steel', louder: 2, torn: true }, 0.25);
      break;
    case 'chip': if ((e.mm3 ?? 0) > 400 && /plastic|clear|carbon/.test(sort(look))) say('debris_shards', { louder: -4 }, 0.1);
      else say('snap', { mm: clamp(Math.cbrt(e.mm3 ?? 8), 2, 6), louder: -10 }, 0.02);       // a flake off a hard tooth
      break;
    case 'cut': say('scrape', { seconds: 0.2, louder: -5 }); break;
    case 'drive':
      if (/belt/.test(why)) say('whip');
      else if (/chain/.test(why)) {
        say('whip', { louder: big ? 0 : -7, chain: true, whole });
        say('chain', { links: big ? 26 : 16, link: big ? 0.05 : 0.012, on: 'steel', louder: 4 }, big ? 0.3 : 0);
      } else if (/teeth/.test(why)) say('gears');
      else if (/seized/.test(why)) say('squeal');
      else if (/slipped/.test(why)) say('squeal', { louder: -7 });
      else if (/bent/.test(why)) say('groan', { louder: -5 }, 0.03);
      else { say('snap', { mm: 12 }); say('gears', { louder: -6 }); }
      break;
    case 'dead':
      if (big && /engine/i.test(`${first?.kind} ${first?.name}`)) say('engine_dies');
      else if (/gear|strip|teeth/.test(why)) say('gears');
      else if (/battery/.test(first?.kind ?? '') || /knocked out|flat/.test(why)) say('power_dies', { louder: /flat/.test(why) ? -6 : 0 }, 0.05);
      else if (/tank/.test(first?.kind ?? '')) say('tank_burst');
      else if (/burnt|phase/.test(why)) say('motor_burnout', { louder: /phase/.test(why) ? -6 : 0 }, 0.05);
      else say('zap', { louder: -7 });
      break;
    case 'cutout': say('zap', { louder: -9 }); break;
    case 'spark': say('zap', { big: e.big, louder: e.big ? 2 : -7 }); break;
    case 'wire':
      if (why === 'cut' || why === 'melted') { say('zap', { louder: -2 }); say('zap', { louder: -7 }, 0.12); } else say('plug', { louder: 4 });
      break;
    // a tank of a big one, or more than 30 bar behind the valve, throws a machine
    case 'gas': say('gas', { strong: big || (Number(/(\d+) bar/.exec(e.say ?? '')?.[1]) || 0) >= 30 }); break;
    case 'smoke': say('vent', { louder: -7 }); break;
    case 'fire':
      if (big && /tank|engine|fuel/.test(`${first?.kind} ${first?.name}`)) say('fuel_fire', { is: 'start' }); else say('vent', { fire: true });
      break;
    // a spring arm that is let go by its latch
    case 'note': if (/let go of|latch/i.test(e.say ?? '')) say('latch'); break;
    // the big ones: a tyre, a hydraulic hose, a window, a panel, the floor, a frame
    case 'burst': case 'hose': case 'glass': case 'crumple': case 'concrete': case 'groan':
      say(e.e, { size: e.size, force: e.force, whole, louder: 4 }); break;
    // a frame that folds. The blow is heard already (it is a wreck of its own from 2500 J on): this is what goes on after it, for as long as the metal really took
    case 'form': {
      const kJ = (e.spent ?? 0) / 1000; if (kJ < 0.4) break;
      say('crumple', { whole, seconds: clamp((e.ms ?? 100) / 1000 * 3, 0.25, 1.2), louder: clamp(4 * Math.log2(kJ / 12), -12, 3) }, 0.04);
      if (e.torn?.length) say('big_tear', { louder: clamp(-6 + 2 * e.torn.length, -4, 2) }, clamp((e.ms ?? 100) / 1000, 0.03, 0.4));
      else if (kJ > 20) say('groan', { louder: -3, seconds: 1.1 }, clamp((e.ms ?? 100) / 1000, 0.1, 0.5));
      break;
    }
    // the slab: broken by a load, or a piece knocked out of it
    case 'crack': say('concrete', { force: clamp((e.kN ?? 100) / 400), whole, louder: clamp(4 * Math.log2((e.kN ?? 100) / 200), -7, 3) }, 0.015); break;
    case 'crater': if ((e.mm3 ?? 0) > 2e4) say('concrete', { force: clamp(Math.cbrt(e.mm3 / 1e6) / 1.6), whole, louder: clamp(3 * Math.log2(e.mm3 / 1e6), -9, 3) }, 0.02); break;
    // the air is out: with a hole it hisses, and a rim that has lost its tyre throws the ring away. The bang is the event burst
    case 'tyre': if (e.off) { say('drop', { mass: 9, material: 'rubber', size: 0.6, on: 'concrete', louder: 8 }, 0.1); say('groan', { louder: -6 }); } else say('valve', { seconds: 1.4, louder: 13 }); break;
    case 'track': say('whip', { chain: true, whole }); say('chain', { links: 34, link: 0.07, on: 'concrete', louder: 6 }, 0.22); break;
    // an engine: heard here, and not a second time from its gauge (client/sound.js, engine())
    case 'start': { const t = engineOf(first); say(engineName(t), { is: 'start', speed: engineLike(t) ? 1 : 1.18, louder: -2 }); break; }
    case 'stall': { const t = engineOf(first); if (why === 'off') say(engineName(t), { is: 'stop', speed: engineLike(t) ? 1 : 1.18, louder: -3 }); else say('engine_dies', { speed: engineLike(t) ? 1 : 1.2, louder: why === 'too slow' ? -5 : -1 }); break; }
    case 'clutch':
      if (/broken/.test(why)) { say('snap', { mm: 14 }); say('gears', { louder: -4 }, 0.03); } else say('squeal', { whole, louder: /burnt/.test(why) ? 0 : -6 });
      break;
    // where boiling water begins to come out, or oil under pressure. What goes on after that is a machine of its own, see watch.js
    case 'steam': if (e.on) say('valve', { seconds: 0.9, louder: 9 }); break;
    case 'spray': if (e.on && /oil/.test(e.of ?? '') && e.wire) say('hose', { seconds: 0.9, louder: -2 }); break;
    // a mech whose ram or joint gave up
    case 'fell': case 'fall': break;                              // the body that comes down is heard by watch.js, when it does
    case 'count': if (e.n > 0) say('beat', { louder: -8 + 0.6 * e.n }); break;
    default:
  }
  return out;
}

export function felt(e, m = {}) {
  switch (e.e) {
    case 'hit': return e.J * (13 / Math.max(13, m.mass ?? 13)) > 260 ? [clamp((e.J * (13 / Math.max(13, m.mass ?? 13)) - 150) / 1500, 0.2, 1), 'ooh'] : null;
    case 'off': case 'split': return (e.items?.length ?? 1) > 1 || (m.spec?.(e.items?.[0])?.mass ?? 0) > 0.15 ? [0.45, 'ooh'] : null;
    case 'drive': return [0.3, 'groan'];
    case 'dead': return /knocked out|flat|burnt/.test(e.why ?? '') ? [0.4, 'groan'] : null;
    case 'fire': return [0.7, 'ooh'];
    case 'flip': return [0.5, 'ooh'];
    case 'right': return [0.65, ''];                              // it stands again: they like that
    case 'count': return e.n === 1 ? [0.3, 'groan'] : e.n >= 7 ? [0.5, ''] : null;
    case 'ref': return [0.3, 'groan'];
    case 'burst': case 'hose': case 'glass': case 'crumple': case 'concrete': case 'groan': return [0.4, ''];
    case 'form': return (e.spent ?? 0) > 8000 ? [clamp(0.3 + e.spent / 60000, 0.3, 0.9), 'ooh'] : null;
    case 'track': return [0.55, 'groan'];
    case 'tyre': return e.off ? [0.4, 'ooh'] : null;
    case 'stall': return e.why === 'off' ? null : [0.45, 'groan'];
    case 'steam': return e.on ? [0.3, ''] : null;
    default: return null;
  }
}
