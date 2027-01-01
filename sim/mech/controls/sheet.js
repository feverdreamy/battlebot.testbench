// The body as the agent reads it that has to drive it: at the bench, before a fight, and again when something has come off. Forty lines at most.
// Numbers and refusals, nothing else: no praise, no advice which build is better. Everything is out of controls/body.js.

import { and, n2 } from './words.js';

const { round, abs, max, min } = Math, MOST = 40;
const deg = (x) => `${round(x)}`;

export function sheet(body, { most = MOST } = {}) {
  const { ground: g, limbs, joints, words } = body, out = [], all = Object.values(limbs), hands = all.filter((l) => l.kind === 'hand'), feet = all.filter((l) => l.kind === 'foot');
  const js = Object.entries(joints);
  out.push(`${body.name}: ${n2(body.kg)} kg, ${body.size.map(n2).join(' x ')} m (long, wide, high). ${stands(body)}`);
  out.push(`A metre is a metre for this body too. With frame: 'person' a place is meant for a person (hips 0.9 m up, shoulders 1.3 m, arms 0.62 m) and is brought to this body (x ${n2(body.person)}).`);

  out.push('', 'LIMBS (reach from first joint, blow straight from guard, push forwards. Arm limits at shoulder height near 72% reach, before tipping. Peak is brief. Hold uses continuous torque.)');
  const row = (l) => {
    const name = [l.name, ...l.also.slice(0, 2)].join(' = ');
    if (l.lost) return `${name}: gone, ${l.lost} came off.`;
    if (l.shot) return `${name}: at ${at(l.at, body)}, reach ${n2(l.reach)} m, goes only by fire('${l.shot}'). Ends in ${l.end.what}.`;
    if (!l.speed) return `${name}: nothing drives it.`;
    if (l.kind === 'foot') return `${name}: stands ${at(l.at, body)}, reach ${n2(l.reach)} m, ${words.foot?.does ? `${l.blow?.swing ? `swing of ${Math.round(l.blow.swing)} deg` : 'kick'} ${n2(l.blow?.seconds ?? 0)} s ${n2(l.speed)} m/s, ` : ''}${n2(l.push)} N, ${max(...l.sole) < 0.004 ? 'stands on a point' : `sole ${n2(l.sole[0])} x ${n2(l.sole[1])} m`}${l.wheel ? `, on ${and(l.wheel)}` : ''}.`;
    return `${name}: at ${at(l.at, body)}, shoulder ${n2(l.root[2] - body.floor)} m up, reach ${n2(l.reach)} m, ${l.blow?.swing ? `swing of ${Math.round(l.blow.swing)} deg` : 'blow'} ${n2(l.blow?.seconds ?? 0)} s ${n2(l.speed)} m/s, ${n2(l.push)} N, ${l.lift > 0.005 * body.kg ? `peak ${n2(l.lift)} kg, hold ${n2(l.hold ?? 0)} kg${l.tipsAt == null ? '' : `. Base tips near ${n2(l.tipsAt)} kg. Keep below both limits`}` : 'can\'t hold itself out'}. Ends in ${l.end.what}${l.end.material ? `, ${l.end.material}` : ''}${l.end.turns ? ', turns' : ''}${l.closes.some((c) => c.drive) ? ', closes' : ''}.`;
  };
  if (!all.length) out.push('none.');
  for (const [list, word] of [[hands, 'hand'], [feet, 'foot']]) for (const same of alike(list, row)) { void word; out.push(same); }

  if (g.takes && hands.some((l) => l.blow)) out.push(`What a blow gives them its own body gets back. Against ${n2(g.takes.still)} N s from the front it stands${g.takes.step ? `, against ${n2(g.takes.step)} with a step` : ''}.`);
  out.push('', `JOINTS (degrees; 0: the limb hangs straight down or is straight; plus: forwards, outwards, bent)`);
  const loose = js.filter(([, l]) => l.every((j) => !j.by)), held = js.filter(([, l]) => l.some((j) => j.by));
  const jrow = ([, list]) => list.map((j) => `${{ bend: '', out: 'out ', twist: 'twist ' }[j.kind]}${deg(j.lo)} to ${deg(j.hi)}${j.why ? ` (${j.why})` : j.by ? `, ${n2(j.Nm)} N m, ${deg(j.rate)}/s` : ' (loose)'}`).join(' | ');
  for (const line of pairs(held, jrow)) out.push(line);
  if (loose.length) out.push(`${and(loose.map(([n]) => n))}: no drive, no order reaches ${loose.length > 1 ? 'them' : 'it'}.`);

  const own = Object.values(body.motors), tools = own.filter((m) => m.does !== 'joint'), oil = own.filter((m) => m.by === 'oil');
  out.push('', 'MOTORS');
  for (const m of tools) out.push(m.does === 'turns' ? `run('${m.id}', -1..1): ${n2(m.rpm)} rpm${m.edge > 1 ? `, edge ${n2(m.edge)} m/s, ${n2(m.J)} J` : ''}${m.on ? `, on ${m.on}` : ''}${m.why ? ` (${m.why})` : ''}.` : m.does === 'engine' ? `throttle(0..1): ${m.id}, ${n2(m.kW)} kW${!body.oil ? '' : body.ground.on === 'legs' ? ', the least it turns: it gives gas by itself as its pumps need it' : '. Left alone it gives gas as its pumps need it'}.` : `fire('${m.id}'), retract('${m.id}'): ${m.does}${m.N ? `, ${n2(m.N)} N` : ''}, moves ${m.link}.`);
  const jd = own.filter((m) => m.does === 'joint'), stand = new Set(body.ground.on === 'legs' ? Object.values(body.limbs).filter((l) => l.kind === 'foot').flatMap((l) => l.links) : []);
  // the example is what gets tried first: not a joint of a leg it stands on
  if (jd.length) out.push(`run(name, -1..1) also takes any joint by its drive${jd.length <= 4 ? `: ${and(jd.map((m) => m.id))}` : `, ${(jd.find((m) => !stand.has(m.joint)) ?? jd[0]).id} for example`}: ${oil.length === jd.length ? 'how far its valve opens' : 'that share of its strength'}, past the balance${jd.some((m) => stand.has(m.joint)) ? ', so one in a leg it stands on can throw it over' : ''}. relax(0.3, name) gives it back.`);
  if (body.oil) out.push(`${body.oil.pumps} pump${body.oil.pumps === 1 ? '' : 's'}, ${n2(body.oil.flow)} l/min for all, ${body.oil.bar} bar: several joints at once are slower.`);
  if (!own.length) out.push('none besides what moves it.');

  out.push('', 'WORDS');
  const same = new Map();
  for (const w of ['walk', 'circle', 'drive', 'turn', 'hips', 'spine', 'head', 'foot', 'posture', 'grab', 'jump', 'throttle', 'hand', 'fire', 'fall']) {
    const x = words[w];
    if (!x || false || (['fire', 'throttle'].includes(w) && (x.not || tools.length))) continue;
    if (w === 'spine' && x.not && words.hips.not) continue;
    if (w === 'fall' && !body.ground.ask) continue;                         // the manual says what it does; only shut oil does something else
    const say = x.not ? `no: ${x.not}` : `${x.does}.`;
    same.set(say, [...(same.get(say) ?? []), w === 'turn' ? 'turn, facing' : w === 'grab' && x.not ? 'grab' : w === 'hand' ? (x.not ? 'handL, handR' : 'a hand') : w === 'foot' ? 'a foot' : w]);
  }
  for (const [say, w] of same) out.push(`${w.join(', ')}: ${say}`);
  out.push(`Who wins: run over joints, joints over places, places over walk and hips, each only for what it names, until relax() or 'auto'.`);

  out.push(`me.${sensesOf(body)}`);
  for (const l of body.lacks) out.push(`Note: ${l}`);
  return fold(out, most).join('\n');
}

const at = (p, body) => { const o = body.names?.parts.hips.at ?? [0, 0, 0]; return `[${n2(p[0] - o[0])}, ${n2(p[1] - o[1])}, ${n2(max(0, p[2] - body.floor))}]`; };

function stands(body) {
  const { ground: g } = body, lost = Object.values(body.limbs).filter((l) => l.lost).length + body.gone.filter((id) => g.ids?.includes(id)).length;
  void lost;
  if (g.on === 'legs') return `Stands on ${g.legs} leg${g.legs > 1 ? 's' : ''}, hips ${n2(body.hips)} m up, ${g.dumb?.length ? 'no word walks it' : g.not ? 'cannot step by the bench (see walk)' : `steps ${n2(g.step)} m at most, ${n2(g.steady ?? g.top)} m/s`}.`;
  if (g.on === 'feet on wheels') return `Stands on ${g.legs} legs with wheels at the feet, hips ${n2(body.hips)} m up, rolls ${n2(g.top)} m/s.`;
  if (g.on === 'nothing') return 'Nothing on it reaches the floor and can push: it stays where it is.';
  if (/ and legs/.test(g.on)) return `Stands on ${g.n} ${g.on.replace(' and legs', '')}, ${g.driven} driven, and ${g.legs} legs, ${n2(g.top)} m/s${g.spin ? `, turns ${n2(g.spin)} deg/s at speed` : ''}.`;
  if (g.on === 'its arms') return `Lies on its belly and pulls itself along with its arms, ${n2(g.top)} m/s.`;
  if (g.on === 'its own gait') return `Moves on ${g.ids.length} driven link${g.ids.length > 1 ? 's' : ''} of its own.`;
  return g.driven ? `Stands on ${g.n} ${g.on}, ${g.driven} driven, ${n2(g.top)} m/s, ${g.spin ? `turns ${n2(g.spin)} deg/s once up to speed` : 'turns only while it rolls'}${g.side ? ', goes sideways too' : ''}.` : `Stands on ${g.n} ${g.on}, none of them driven.`;
}

/** Left and right that say the same but for the side are one line. */
function alike(list, row) {
  const done = new Set(), out = [];
  for (const l of list) {
    if (done.has(l)) continue;
    const twin = l.name.endsWith('L') ? list.find((x) => x.name === `${l.name.slice(0, -1)}R`) : null, text = row(l);
    if (twin && !l.lost && !twin.lost && mirrored(l, twin)) { done.add(twin); out.push(`${[l.name, ...l.also.slice(0, 1)].join(' = ')}, ${[twin.name, ...twin.also.slice(0, 1)].join(' = ')} (other side):${text.slice(text.indexOf(':') + 1)}`); } else out.push(text);
  }
  return out;
}
const close = (a, b) => abs(a - b) <= 0.04 * max(abs(a), abs(b), 1e-3);
const mirrored = (a, b) => close(a.reach, b.reach) && close(a.speed, b.speed) && close(a.push, b.push) && close(a.lift, b.lift) && close(a.hold ?? 0, b.hold ?? 0) && close(a.tipsAt ?? -1, b.tipsAt ?? -1) && close(a.at[0], b.at[0]) && close(a.at[2], b.at[2]) && a.end.what.replace(/_?[lr]$/i, '') === b.end.what.replace(/_?[lr]$/i, '') && !a.end.turns === !b.end.turns;

function pairs(list, row) {
  const rows = new Map();
  for (const e of list) { const text = row(e); rows.set(text, [...(rows.get(text) ?? []), e[0]]); }
  return [...rows].map(([text, names]) => `${names.join(', ')}: ${text}`);
}

function sensesOf(body) {
  const has = (w) => body.senses.find((s) => s.what === w), bits = [], feet = Object.values(body.limbs).filter((l) => l.kind === 'foot' && !l.lost);
  if (has('joints')) bits.push('joints (deg)');
  if (has('load')) bits.push(`load (0..1, ${has('load').by})`);
  if (has('soles') && feet.length) bits.push('soles (N)');
  if (has('lean')) bits.push(`lean (deg, ${has('lean').by})`);
  if (has('heat')) bits.push('heat (0..1)');
  if (has('bar')) bits.push('bar');
  for (const s of body.senses.filter((x) => x.id)) bits.push(`tools.${s.id}`);
  const no = [!has('lean') && 'no gyro, so no lean'].filter(Boolean);
  return `${bits.length ? bits.join(', me.') : 'tools, me.broken'}: besides the usual me and foe.${no.length ? ` It has ${no.join(', ')}.` : ''}`;
}

/** Never more than `most` lines: first blank lines go, then joints share lines, two and three to a line. */
function fold(lines, most) {
  let out = lines;
  if (out.length > most) out = out.filter((l) => l);
  for (let per = 2; out.length > most && per < 12; per++) {
    const from = out.findIndex((l) => l.startsWith('JOINTS')) + 1, to = out.findIndex((l) => l === 'MOTORS'), js = lines.slice(lines.findIndex((l) => l.startsWith('JOINTS')) + 1, lines.indexOf('MOTORS')).filter((l) => l), packed = [];
    for (let k = 0; k < js.length; k += per) packed.push(js.slice(k, k + per).map((l) => l.replace(/\.$/, '')).join('; '));
    out = [...out.slice(0, from), ...packed, ...out.slice(to)];
  }
  if (out.length > most) { const from = out.indexOf('MOTORS') + 1, to = out.indexOf('WORDS'), ms = out.slice(from, to), keep = max(1, ms.length - (out.length - most)); out = [...out.slice(0, from), ...ms.slice(0, keep - 1), ms.slice(keep - 1).join(' '), ...out.slice(to)]; }
  void min;
  return out.slice(0, most);
}
