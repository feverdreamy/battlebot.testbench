// What a recording says, for a person who watches: who hit whom, what broke, how a robot stands now, and in which words.
//
//   const story = read({ head, events, result, bell })      as much of it as there is: a fight is watched while it is still being worked out
//   story.blows       [{ t, by, on, J }]   every hit of one robot on the other. by: 0 | 1
//   story.moments     [{ t, side, by, head, more, at, weight, broke, items }]   what is worth a sentence, in the order it happened
//                     side: null where it is about both of them: the referee
//                     again: the same words stood there less than AGAIN s before: they are not called a second time
//   story.least       J from which a blow is called and drawn: for mechs the number of the referee, a fist gives 3 to 20 J
//   story.lost(side, t)     { part: 'off' | 'hurt' }       story.share(side, t)   how much of its weight has come off, 0 to 1
//   story.stands(side, t)   ['No power left', 'Three of four wheels']: how it is now, the worst first. Empty: it can do everything
//   story.whole(side, t)    nothing at all has broken on it so far
//   story.count(t)          { side, n, why } while a robot is being counted, or null
//   story.bell · story.end  { t, winner, how, why, loser }
import { entire } from '../../box/loss.js';
import { blowOf } from '../../../sim/scale.js';
import { named, WALKS } from '../../show/moves.js';
import { chief, decided, friendly, nameOf, tell } from '../../look/names.js';

// A drive that is gone, in what the engine says about it. A hub that slipped once still holds, less than before: that one says so in other words
const CUT = { 'belt thrown': 'comes off', 'belt snapped': 'snaps', 'chain broke': 'breaks', 'teeth stripped': 'has no teeth left', 'rod bent': 'is bent', 'hub slipped': 'turns on its shaft and drives nothing' };
const isCut = (e) => e.e === 'drive' && !!CUT[e.why] && !(e.why === 'hub slipped' && /^the hub of /.test(e.say ?? ''));
const linkOf = (e) => /^([\w-]+): /.exec(e.say ?? '')?.[1] ?? e.id;          // a bent or broken shaft: whose
const HURTS = ['fire', 'split', 'dead'];                              // a scratch or a little smoke is not a loss
const much = (n) => Math.round(n).toLocaleString('en-US'), Cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
const AGAIN = 20;                                           // s
const FEW = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
// Why a robot is counted, as one says it after its name
import { lies, lay } from '../../why.js';
export { lies, lay };

export function read(tape) {
  const models = tape.head.robots, names = models.map((m, k) => tape.head.sides?.[k]?.robot ?? m.name ?? `Robot ${k + 1}`), events = tape.events.map((e) => entire(e, models));
  // Blows and parts are measured against the machine: 450 J is nothing to somebody of 600 kg. 1 up to 13.6 kg, as the referee counts too
  const big = Math.max(1, Math.min(...models.map((m) => m.mass ?? 0)) / 13.6), grams = (it) => (it?.mass ?? 0) / Math.max(1, big ** 0.75);
  const item = (side, id) => models[side].items.find((i) => i.id === id), called = (side, id) => nameOf(id, models[side]).toLowerCase().replace(/^main (?=battery)/, '');
  const kinds = (side, kind) => models[side].items.filter((i) => i.kind === kind).map((i) => i.id);
  const wheels = [0, 1].map((s) => (models[s].links ?? []).filter((l) => l.wheel).map((l) => l.id));
  const eye = (side, id) => !!models[side].eyes?.some((x) => x.id === id);          // weighs nothing, but the robot is blind without it
  const its = (side, id) => `its ${called(side, id)}`;
  const driveOf = (side, id) => (models[side].drives ?? []).find((d) => d.id === id), isWheel = (side, link) => wheels[side].includes(link);
  // What stands for a link when somebody points at it: the heaviest thing on it
  const onLink = (side, id) => { const n = (models[side].links ?? []).findIndex((l) => l.id === id), list = n > 0 ? models[side].items.filter((i) => i.link === n).map((i) => i.id) : []; return item(side, id) || !list.length ? id : chief(list, models[side]); };
  // Whether anything still drives a link: two motors can sit on one shaft
  const cutBy = (side, t) => new Set(events.filter((e) => e.side === side && e.t <= t + 1e-6 && isCut(e)).map((e) => e.id));
  const driven = (side, link, t) => { const cut = cutBy(side, t), all = (models[side].drives ?? []).filter((d) => d.to === link); return !all.length || all.some((d) => !cut.has(d.id)); };

  // What no longer does its work though nothing has come off, one event at a time: → { head, more, weight, items, broke } or null. big: worth a sentence of its own, whatever else the same blow did
  const dulled = new Set();
  const fails = (e, side, all) => {
    const me = names[side], off = new Set(all.filter((x) => x.e === 'off').flatMap((x) => x.items ?? []));
    if (isCut(e)) {
      const drive = driveOf(side, e.id), to = drive?.to, name = called(side, e.id), kind = /^(belt|chain)/.exec(e.why)?.[1], bent = all.find((x) => x.why === 'shaft bent' && linkOf(x) === to)?.bent;
      return { head: `${me}’s ${!kind || /belt|chain|rope|track/.test(name) ? name : `${name} ${kind}`} ${CUT[e.why]}`, big: true, weight: to && !isWheel(side, to) ? 650 : 560, items: [drive?.driven ?? onLink(side, to ?? e.id)], broke: true,
        more: [bent > 0.95 && `The shaft is bent by ${mm(bent)}.`, to && !driven(side, to, e.t) && !(e.why === 'hub slipped') && `Nothing drives its ${called(side, to)} any more.`].filter(Boolean).join(' ') };
    }
    const part = e.item ? called(side, e.item) : '';
    switch (e.e) {
      case 'drive': {
        const link = linkOf(e), on = [onLink(side, link)], name = called(side, e.why === 'hub slipped' ? e.id : link), from = Number(/ (\d+) N from the side/.exec(e.say ?? '')?.[1]);
        if (off.has(link) || off.has(on[0])) return null;                    // it has come off, and that is told
        if (e.why === 'shaft sheared') return { head: `${me}’s ${name} breaks its shaft`, more: from ? `It got ${kilos(from)} from the side.` : '', big: true, weight: 640, items: on, broke: true };
        if (all.some((x) => x !== e && (isCut(x) ? driveOf(side, x.id)?.to === link : x.why === 'shaft sheared' && linkOf(x) === link))) return null;
        if (e.why === 'shaft bent') return { head: `${me}: ${name} shaft bent${e.bent > 0.05 ? ` by ${mm(e.bent)}` : ''}`, more: from ? `It got ${kilos(from)} from the side.` : '', weight: Math.min(330, 120 + 40 * (e.bent ?? 2)), items: on, broke: true };
        if (e.why === 'bearing seized') return { head: `${me}: ${name} bearing seized`, more: 'It drags from now on.', weight: 340, items: on, broke: true };
        return { head: `${me}: ${name} ${e.why === 'hub slipped' ? 'slips on its shaft' : e.why ?? ''}`, more: '', weight: 150, items: on, broke: e.why === 'hub slipped' };
      }
      case 'track': return off.has(e.item) || !e.off ? null : { head: `${me} ${e.why === 'thrown' ? 'throws' : 'loses'} ${its(side, e.item)}`, thing: Cap(part), more: '', big: true, weight: 700, items: [e.item], broke: true };
      case 'tyre': return { head: `${me}’s ${part} ${e.off ? 'loses its tyre' : 'has a flat tyre'}`, more: e.off ? 'It runs on the bare rim.' : '', big: true, weight: e.off ? 540 : 430, items: [e.item], broke: true };
      case 'burst': return item(side, e.item) ? { head: `${me}’s ${part} ${item(side, e.item).kind === 'wheel' ? 'bursts its tyre' : 'bursts'}`, more: '', big: true, weight: 600, items: [e.item], broke: true } : null;
      case 'clutch': return { head: `${me}: ${called(side, e.id)} ${e.why === 'slips' ? 'slips and smokes' : e.why === 'burnt' ? 'burnt out' : 'broken'}`, more: { burnt: driveOf(side, e.id)?.type === 'brake' ? 'It hardly holds any more.' : 'Next to nothing gets through.', broken: 'Nothing joins its two sides any more.' }[e.why] ?? '', big: e.why !== 'slips', weight: e.why === 'slips' ? 220 : 640, items: [item(side, e.id) ? e.id : driveOf(side, e.id)?.clutch ?? e.id], broke: e.why !== 'slips' };
      case 'brownout': return e.gone ? { head: `${me} hears no orders any more`, more: `Its ${part} has no power.`, big: true, weight: 650, items: [e.item], broke: true } : { head: `${me} stops for a moment`, more: `Its voltage fell to ${Number(e.volts).toFixed(1)}\u00a0V, and its ${part} starts again.`, weight: 300, items: [e.item], broke: false };
      case 'cutout': return { head: `${me}: ${part} cuts out`, more: sentenceOf(friendly(after(e.say ?? ''), models[side])), weight: 210, items: [e.item], broke: false };
      case 'hurt': {
        if (e.part === 'tyre') return { head: `${me}’s ${part} loses its tyre`, more: 'It runs on its bare core.', big: true, weight: 540, items: [e.item], broke: true };
        const told = off.has(e.item) ? null : tell(e, models[side]);
        return told && { head: `${me}’s ${told.head.replace(/^./, (c) => c.toLowerCase())}`, more: told.fact ? `${Cap(told.fact)}.` : '', weight: 280, items: [e.item], broke: true };
      }
      case 'wire': { const told = tell(e, models[side]); return told && { head: `${me}: ${told.head.replace(/^./, (c) => c.toLowerCase())}`, more: '', weight: 260, items: [], broke: true }; }
      // An edge is told once, when it has become a hammer. Until then the plate it hits shows it
      case 'edge': {
        if (dulled.has(`${side} ${e.item}`) || !item(side, e.item) || e.radius < 0.8 * Math.cbrt(models[side].mass / 13.6)) return null;
        dulled.add(`${side} ${e.item}`);
        return { head: `${me}’s ${part} is blunt`, more: { chipped: 'Its edge broke out.', crushed: 'Its edge was crushed flat.', rolled: 'Its edge rolled over.', worn: 'Its edge is worn away.' }[e.how] ?? '', weight: 270, items: [e.item], broke: false };
      }
      default: return null;
    }
  };
  // the one plug through which everything gets its current: 28 g, and with it out nothing moves
  const plug = (side, id) => { const all = kinds(side, 'switch'); return all.length === 1 && all[0] === id; };

  const mech = (tape.head.arena?.kind ?? tape.head.kind) === 'mech' || models.some((m) => m.mech), felt = mech ? blowOf(Math.min(...models.map((m) => m.mass || 13.6))) : 0, moves = mech ? [0, 1].map((side) => named(tape, side, events).filter((m) => m.name)) : [[], []];
  // The name its pilot gave the blow: 'Heavy', 'Hook', 'Slam', or the one everybody has for it. null: neither
  const thrown = (by, t) => { const m = moves[by]?.findLast((x) => x.t <= t + 0.03 && !(x.blow && x.hit < t - 0.5)); return m && t - m.t < 3 && !WALKS.test(m.name) ? m.name : null; };
  const story = { names, models, blows: [], moments: [], tape, least: mech ? felt * 0.9 : 25, mech };
  for (const e of events) if (e.e === 'hit' && e.by !== null && e.by !== undefined && e.by !== e.on) story.blows.push({ t: e.t, by: e.by, on: e.on, J: e.J, broke: false });

  // One hit does several things in the same moment. They are told as one, by the worst of them
  const groups = [];
  for (const e of events) {
    const side = e.e === 'hit' ? e.on : e.side;
    if (side === undefined || side === null || e.t > (tape.bell ?? 1e9)) continue;
    const g = groups.findLast((x) => x.side === side && e.t - x.t < 0.09);
    if (g) g.all.push(e); else groups.push({ side, t: e.t, all: [e] });
  }
  for (const g of groups) {
    const { side, all } = g, hit = all.filter((e) => e.e === 'hit').sort((a, b) => b.J - a.J)[0], by = hit?.by ?? null;
    // A hub and its wheel tell one story. Two wheels can come off in the same impact.
    const offs = all.filter((e) => e.e === 'off' && e.items?.length), off = offs.length ? { items: [...new Set(offs.flatMap((e) => e.items))], say: (offs.find((e) => / got .* holds /.test(e.say ?? '')) ?? offs[0]).say } : null;
    const limb = all.find((e) => e.e === 'limb'), split = all.find((e) => e.e === 'split'), fire = all.find((e) => e.e === 'fire'), dead = all.filter((e) => e.e === 'dead' && e.item).sort((a, b) => (item(side, b.item)?.mass ?? 0) - (item(side, a.item)?.mass ?? 0))[0];
    const with_ = hit && by !== null ? `${names[by]}’s ${called(by, hit.with)}` : null, me = names[side];
    const start = story.moments.length;
    const add = (head, more, weight, items, broke = true, thing = null, t = g.t) => story.moments.push({ t, side, by, head, thing, more, weight, items, broke, at: hit?.at ?? all.find((e) => e.at?.some?.((x) => Math.abs(x) > 20) === false)?.at ?? null });
    // a mech that loses a limb: whatever it was that broke, that is what one has seen
    if (limb) add((by ?? limb.by ?? null) === null ? `${me} loses its ${limb.name}` : `${names[by ?? limb.by]} takes ${me}’s ${limb.name}`, with_ ? `${with_} hit with ${much(hit.J)} J.` : limb.with ? `${names[limb.by]}’s ${called(limb.by, limb.with)} hit with ${much(limb.J)} J.` : '', 950, [limb.item, off?.items[0]].filter(Boolean).slice(0, 1));
    else if (off) {
      const wheels = off.items.filter((id) => item(side, id)?.kind === 'wheel');
      const main = chief(off.items, models[side]);
      for (const id of new Set([main, ...wheels])) {
        const source = offs.find((e) => e.items.includes(id)) ?? offs[0];
        const items = wheels.length > 1 ? source.items.filter((x) => x === id || !wheels.includes(x)) : off.items;
        const n = numbersOf(all.find((e) => e.e === 'dead' && e.item === id)?.say, id), it = item(side, id), last = it?.kind === 'battery' && kinds(side, 'battery').length === 1;
        const gave = givenWay(wheels.length > 1 ? source.say : off.say), why = with_ && n ? `The hit had ${much(n[0])} J. ${it?.kind === 'wheel' ? 'This wheel' : 'It'} breaks at ${much(n[1])} J.` : gave || (with_ ? `${with_} hit with ${much(hit.J)} J.` : '');
        const kg_ = items.reduce((a, x) => a + (item(side, x)?.mass ?? 0), 0), share = kg_ / (models[side].mass || 1), more = items.length - 1, much_ = more > 0 && share > 0.05 ? `${more} more ${more > 1 ? 'parts' : 'part'} went with it, ${Math.round(share * 100)}\u00a0% of ${me} in all. ` : '';
        if (it && (grams(it) > 0.05 || it.kind === 'wheel' || eye(side, id))) add(by === null ? `${me} loses ${its(side, id)}` : `${names[by]} tears ${it.kind === 'battery' ? 'out' : 'off'} ${me}’s ${called(side, id)}`, last ? `${much_}${why} Nothing on it has power now.` : much_ + why, it.kind === 'battery' ? 900 : share > 0.15 ? 850 : it.kind === 'wheel' ? 700 : Math.min(690, 420 + grams(it) * 200), items, true, Cap(called(side, id)), source.t);
      }
    } else if (split && grams(item(side, split.item)) > 0.05) add(`${me}: ${called(side, split.item)} breaks in two`, with_ ? `${with_} hit with ${much(hit.J)} J.` : '', 520, [split.item]);
    else if (fire) add(`${me}’s ${called(side, fire.item)} is on fire`, 'It was holed before.', 600, [fire.item]);
    else if (all.some((e) => e.e === 'stall' && e.item)) {
      const e = all.find((x) => x.e === 'stall' && x.item);
      add(`${me}’s ${called(side, e.item)} stops`, e.say ? sentenceOf(friendly(after(e.say), models[side])) : '', 610, [e.item]);
    } else if (dead && plug(side, dead.item)) {
      // a blow as light as that has no line of its own on the tape: what did it stands in the words of the event
      const [, J, tool] = /by the ([\d.]+) J of (\w+)/.exec(dead.say ?? '') ?? [], theirs = by !== null || Boolean(tool && item(1 - side, tool)), what = with_ ?? (theirs ? `${names[1 - side]}’s ${called(1 - side, tool)}` : null);
      add(theirs ? `${names[by ?? 1 - side]} knocks out ${me}’s power plug` : `${me}’s power plug is out`, `${what ? `${what} hit with ${much(hit?.J ?? Number(J))} J. ` : ''}Without the plug nothing gets current.`, 930, [dead.item]);
    } else if (dead && (grams(item(side, dead.item)) > 0.04 || eye(side, dead.item))) {
      const told = tell(dead, models[side]), n = numbersOf(dead.say, dead.item);
      add(`${me}: ${told.head.replace(/^./, (c) => c.toLowerCase())}`, with_ && n ? `The hit had ${much(n[0])} J. It breaks at ${much(n[1])} J.` : told.fact ? `${Cap(told.fact)}.` : '', 480, [dead.item]);
    } else if (mech && hit && by !== null && by !== side && hit.J >= felt * (big > 20 ? 2 : 1)) {
      // several hits in half a second are one blow, as hard as the hardest of them
      const was = story.moments.findLast((x) => x.blow && x.by === by && g.t - x.t < 0.5); if (was && was.blow >= hit.J) continue; if (was) story.moments.splice(story.moments.indexOf(was), 1);
      const name = thrown(by, hit.t), on = `${me}’s ${called(side, hit.item)}`; add(`${name ?? Cap(called(by, hit.with))}, ${much(Math.max(1, hit.J))}\u00a0J`, name ? `${with_} on ${on}` : `On ${on}`, Math.min(480, 250 + 42 * (hit.J / felt) ** 0.8), [hit.item], false); story.moments.at(-1).blow = hit.J;
    } else if (hit && by !== null && hit.J > 450 * big) add(`${with_} hits ${me}’s ${called(side, hit.item)}`, `${much(hit.J)} J. It held.`, Math.min(400, hit.J / big / 5), [hit.item], false);
    // Next to that: what stands still from now on. Of the small things only the worst, and only when nothing else is told of this moment
    const list = all.map((e) => fails(e, side, all)).filter(Boolean).filter((x, k, l) => l.findIndex((y) => y.head === x.head) === k), large = list.filter((x) => x.big && !(dead && x.items.includes(dead.item)));
    const small = story.moments.length > start && story.moments.at(-1).broke ? [] : list.filter((x) => !x.big);
    for (const x of large.length ? large : small.sort((a, b) => b.weight - a.weight).slice(0, 1)) add(x.head, x.more, x.weight, x.items, x.broke, x.thing ?? null);
    if (limb || off || split || dead || large.length) for (const b of story.blows) if (b.on === side && Math.abs(b.t - g.t) < 0.09) b.broke = true;
  }
  // One lead is cut and the whole machine is dark: what has happened is the second. It is told with the lead, in the moment one sees it
  for (const e of events) {
    if (e.e !== 'dark' || e.t > (tape.bell ?? 1e9)) continue;
    const me = names[e.side], from = events.findLast((x) => ['wire', 'dead', 'cutout'].includes(x.e) && x.side === e.side && (x.id ?? x.item) === e.from && x.t <= e.t), own = from && story.moments.find((m) => m.side === e.side && Math.abs(m.t - from.t) < 0.09 && m.broke), told = from && tell(from, models[e.side]);
    const all = { 'no power': 'nothing in it has power any more', 'no signal': 'it hears no orders any more' }[e.why] ?? 'nothing in it can be driven any more', more = `${e.short ? 'The ends are welded together and short the supply: ' : ''}${e.short ? all : Cap(all)}.`;
    const what = told ? told.head.replace(/^./, (c) => c.toLowerCase()) : null;
    if (own && own.weight >= 900) own.dark = true;
    else if (own) Object.assign(own, { head: `${me} goes dark: ${what}`, more, weight: 930, dark: true });
    else story.moments.push({ t: e.t, side: e.side, by: null, head: `${me} goes dark${what ? `: ${what}` : ''}`, thing: null, more, weight: 930, items: from?.item ? [from.item] : [], broke: true, at: null, dark: true });
    (story.darks ??= []).push({ t: e.t, side: e.side, what, more: `${e.short ? 'its ends welded together and shorted the supply, and ' : ''}${{ 'no power': 'nothing in it had power any more', 'no signal': 'it heard no orders any more' }[e.why] ?? 'nothing in it could be driven any more'}` });
  }
  // The referee belongs to neither. He pulls them apart, or says how long nothing has happened
  for (const e of events) {
    if (e.e !== 'ref' || !e.say || e.t > (tape.bell ?? 1e9)) continue;
    const says = e.say.match(/[^.!?]+[.!?]+/g)?.map((x) => x.trim()) ?? [e.say], head = says.find((x) => /referee/i.test(x)) ?? says[0];
    story.moments.push({ t: e.t, side: null, by: null, head: head.replace(/\.$/, ''), thing: null, more: says.filter((x) => x !== head).join(' '), weight: 520, items: [], broke: false, at: null });
  }
  story.moments.sort((a, b) => a.t - b.t);
  // an engine that is held fast stops and starts and stops: one hears it, and it is said once
  const said = new Map(); for (const m of story.moments) { if (m.blow) continue; const last = said.get(m.head); if (last !== undefined && m.t - last < AGAIN) m.again = true; said.set(m.head, m.t); }

  story.lost = (side, t) => {
    const lost = {};
    for (const e of events) {
      if (e.t > t) break;
      if (e.side !== side) continue;
      if (e.e === 'off') { for (const id of e.items ?? []) if (e.entire || grams(item(side, id)) > 0.03 || eye(side, id) || plug(side, id)) lost[id] = 'off'; }
      else if (e.item && HURTS.includes(e.e) && (grams(item(side, e.item)) > 0.03 || eye(side, e.item) || plug(side, e.item))) lost[e.item] ??= 'hurt';
    }
    return lost;
  };

  // how much of a robot is no longer on it, 0 to 1
  story.share = (side, t) => { const gone = new Set(events.filter((e) => e.e === 'off' && e.side === side && e.t <= t).flatMap((e) => e.items ?? [])); return models[side].items.reduce((a, i) => a + (gone.has(i.id) ? i.mass ?? 0 : 0), 0) / (models[side].mass || 1); };

  const flipped = (side, t) => { let over = false; for (const e of events) { if (e.t > t) break; if (e.side === side && e.e === 'flip') over = true; if (e.side === side && e.e === 'right') over = false; } return over; };
  // over: whether it lies on its back right now, if one can see it; otherwise as the recording said last
  story.stands = (side, t, over = flipped(side, t)) => {
    const dead = new Set(), gone = new Set(), stalled = new Set(), flat = new Map(), told = new Set(), says = [], limbs = [];          // told: what went with a limb is said with it
    let burns = null, clutch = null;
    for (const e of events) {
      if (e.t > t) break;
      if (e.side !== side) continue;
      if (e.e === 'off') for (const id of e.items ?? []) { gone.add(id); dead.add(id); if (e.entire && id !== chief(e.items, models[side])) told.add(id); }          // a whole weapon is gone, not each of its plates
      if (e.e === 'dead' && e.item) dead.add(e.item);
      if (e.e === 'drive' && e.why === 'shaft sheared') dead.add(linkOf(e));
      if (e.e === 'track' && e.off) { gone.add(e.item); dead.add(e.item); }
      if (e.e === 'tyre' || (e.e === 'hurt' && e.part === 'tyre') || (e.e === 'burst' && item(side, e.item)?.kind === 'wheel')) flat.set(e.item, flat.get(e.item) || !!e.off || e.e === 'hurt');
      if (e.e === 'clutch' && e.why !== 'slips') clutch = e;
      if (e.e === 'fire') burns = e.item;
      if (e.e === 'limb') { limbs.push(`${Cap(e.name)} lost`); for (const x of events) if (x.e === 'off' && x.side === side && Math.abs(x.t - e.t) < 0.25) for (const id of x.items ?? []) told.add(id); }
      if (e.e === 'stall') stalled.add(e.item);
      if (e.e === 'start') stalled.delete(e.item);
    }
    const cells = kinds(side, 'battery'), engines = kinds(side, 'engine');
    if ((cells.length + engines.length && [...cells, ...engines].every((id) => dead.has(id))) || (!engines.length && [...dead].some((id) => plug(side, id)))) says.push('No power left');
    for (const id of engines) if (stalled.has(id) && !dead.has(id)) says.push(`${Cap(called(side, id))} stands still`);
    says.push(...limbs);
    const left = wheels[side].filter((id) => !dead.has(id)).length;
    if (left < wheels[side].length) says.push(!left ? 'No wheels left' : `${FEW[left]} of ${(FEW[wheels[side].length] ?? wheels[side].length).toLowerCase()} wheels left`);
    // A belt that is off, a shaft that broke: the thing is still there and nothing turns it
    if (clutch) says.push(`${Cap(called(side, clutch.id))} ${clutch.why === 'burnt' ? 'burnt out' : 'broken'}`);
    for (const link of new Set((models[side].drives ?? []).map((d) => d.to))) if (link && !gone.has(onLink(side, link)) && (dead.has(link) ? !isWheel(side, link) : !driven(side, link, t)) && says.length < 3) says.push(`${Cap(called(side, link))} without drive`);
    for (const id of [...gone].sort((a, b) => (item(side, b)?.mass ?? 0) - (item(side, a)?.mass ?? 0))) if (!told.has(id) && item(side, id)?.kind !== 'wheel' && item(side, id)?.kind !== 'battery' && grams(item(side, id)) > 0.15 && says.length < 3) says.push(`${Cap(called(side, id))} gone`);
    for (const { id } of models[side].eyes ?? []) if (dead.has(id) && says.length < 3) says.push(`${Cap(called(side, id))} ${gone.has(id) ? 'gone' : 'dead'}`);
    for (const id of kinds(side, 'motor')) if (dead.has(id) && !gone.has(id) && says.length < 3) says.push(`${Cap(called(side, id))} dead`);
    for (const [id, off] of flat) if (!gone.has(id) && !dead.has(id) && says.length < 3) says.push(`${Cap(called(side, id))} ${off ? 'without tyre' : 'flat'}`);
    if (burns && !gone.has(burns)) says.push('On fire');
    if (over) {
      const pose = events.findLast((e) => e.side === side && e.e === 'flip' && e.t <= t)?.pose;
      says.push(pose ? Cap(pose) : mech ? 'Down' : 'Upside down');
    }
    return says.slice(0, 3);
  };

  story.whole = (side, t) => !story.moments.some((m) => m.t <= t && m.side === side && m.broke);

  const counts = events.filter((e) => e.e === 'count');
  // Older recordings say who is counted, but not why
  const whyOf = (e) => e.why ?? (story.stands(e.side, e.t).includes('No power left') ? 'no power' : flipped(e.side, e.t) ? 'upside down' : 'stuck');
  story.count = (t) => { const e = counts.findLast((c) => c.t <= t); return e && t - e.t < 1.25 && t < story.bell + 0.05 ? { side: e.side, n: e.n, why: whyOf(e), t: e.t } : null; };

  const r = tape.result, last = counts.at(-1);
  story.bell = tape.bell ?? r?.t ?? (last?.n === 10 ? last.t : 1e9);
  if (r) {
    const bell = events.find((e) => e.e === 'bell'), loser = r.winner === null || r.winner === undefined ? null : 1 - r.winner;
    const gaveUp = loser !== null && events.some((e) => e.e === 'ref' && e.say === `${names[loser]} gives up.` && e.t <= r.t + 0.01);
    const why = r.how === 'knockout' && loser !== null ? gaveUp ? 'gave up' : bell?.why ?? r.why ?? (last?.side === loser ? whyOf(last) : null) : null;
    story.end = { t: r.t, winner: r.winner ?? null, loser, how: r.how, why, score: r.score, stats: r.stats };
    story.end.say = endSays(story, r);
  }
  return story;
}

const numbersOf = (say, id) => { const n = ((say ?? '').replace(id ?? '', '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number); return n.length > 1 && n[0] > n[1] ? n : null; };
const mm = (x) => `${x < 9.5 ? x.toFixed(1) : Math.round(x)}\u00a0mm`;
const kilos = (N) => { const n = N / 9.81; return `${much(n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100)}\u00a0kg`; };
// 'pack off: glue got 2.3 kN, holds 0.5 kN' → 'The glue held 50 kg. The hit pulled with 230 kg.'
function givenWay(say) {
  const m = /off: (.+?) got ([\d.]+) kN, holds ([\d.]+) kN/.exec(say ?? ''), kilos = (kN) => { const n = (Number(kN) * 1000) / 9.81; return `${much(n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100)}\u00a0kg`; }, bolts = /^(\d+) × (M[\d.]+)/.exec(m?.[1] ?? '');
  if (!m) return '';
  // The tape only kept the rounded forces.
  if (kilos(m[2]) === kilos(m[3])) {
    const mount = bolts ? `The mounting with ${bolts[1]} ${bolts[2]} bolts` : 'The mounting';
    return Number(m[2]) === Number(m[3]) ? `${mount} gave way near its ${m[3]} kN limit.`
      : `${mount} gave way at ${m[2]} kN. Its limit was ${m[3]} kN.`;
  }
  if (/^the clamp slid\b/.test(m[1])) return `Its clamp held ${kilos(m[3])} and slid. The hit pulled with ${kilos(m[2])}.`;
  return `${bolts ? `Its ${bolts[1]} ${bolts[2]} bolts` : /^(the|its)\b/.test(m[1]) ? Cap(m[1]) : `The ${m[1]}`} held ${kilos(m[3])}. The hit pulled with ${kilos(m[2])}.`;
}
// Who won and why, in one sentence
function endSays({ names, end, moments, darks }, r) {
  if (end.how !== 'knockout') return [decided(r.say ?? '', names[end.winner]) || (end.winner === null ? 'Nobody was better.' : `${names[end.winner]} did more.`), judged(names, end)].filter(Boolean).join(' ');      // as the judges put it
  if (end.why === 'gave up') return `${names[end.loser]} gave up.`;
  const worst = moments.filter((m) => m.side === end.loser && m.broke && m.t <= end.t).sort((a, b) => b.weight - a.weight)[0];
  const cause = end.why === 'no power' && worst?.head.includes('battery') ? worst : null;
  if (end.why === 'no power' && worst?.head.includes('power plug')) return `${worst.head.includes('knocks out') ? `It knocked out ${names[end.loser]}’s power plug` : `${names[end.loser]}’s power plug came out`} after ${Math.round(worst.t)}\u00a0seconds, and without it nothing moves.`;
  if (cause && !/tears|loses/.test(cause.head)) return `${names[end.loser]}’s battery ${/fire/.test(cause.head) ? 'caught fire' : 'gave out'} after ${Math.round(cause.t)}\u00a0seconds, and without it nothing moves.`;      // it is still on board
  if (cause) return cause.by !== null ? `It hit ${names[end.loser]}’s battery out after ${Math.round(cause.t)}\u00a0seconds, and without it nothing moves.` : `${names[end.loser]}’s battery fell out after ${Math.round(cause.t)}\u00a0seconds, and without it nothing moves.`;
  if (r.ours) return `${names[end.loser]} ${lay(end.why)}. Nobody struck it: our balance let it fall, and there was no room to stand it up again.`;
  const dark = ['no power', 'no signal', 'no drive'].includes(end.why) && darks?.findLast((d) => d.side === end.loser && d.t <= end.t);
  if (dark?.what) return `${names[end.loser]} went dark after ${Math.round(dark.t)}\u00a0seconds. ${Cap(dark.what)}: ${dark.more}.`;
  return lay(end.why, null) ? `${names[end.loser]} ${lay(end.why)}.` : decided(r.say ?? '', names[end.winner]);
}
// The judges give up to 5 points for damage, 3 for attacking and 3 for control, between mechs 7, 2 and 2. Whoever hit harder can lose all the same, so it is said what for
const FOR = { damage: 'did more damage', aggression: 'attacked more', control: 'had more control' };
function judged(names, { winner, score }) {
  if (winner === null || !score?.[0] || score[0].damage === undefined) return '';
  const better = (k) => { const list = Object.keys(FOR).filter((x) => score[k][x] - score[1 - k][x] > 0.25).sort((a, b) => score[k][b] - score[1 - k][b] - score[k][a] + score[1 - k][a]).map((x) => FOR[x]); return list.length ? `${names[k]} ${list.length > 2 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list.join(' and ')}` : ''; };
  const [won, lost] = [better(winner), better(1 - winner)];
  return won ? `${won}${lost ? `, ${lost}` : ''}.` : '';
}
const after = (say) => { const k = say.indexOf(': '); return k < 0 ? say : say.slice(k + 2); }, sentenceOf = (text) => (text ? `${Cap(text).replace(/\.$/, '')}.` : '');
export const why = (story) => `${story.names[story.end.loser]} ${story.end.why === 'gave up' ? 'gave up' : lay(story.end.why)}`;
