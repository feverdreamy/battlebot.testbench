// What every word of the language does with the body that was built: { word: { does } } or { word: { not } }, one sentence each, worked out from
// controls/body.js. `not` is what an agent reads when it says the word anyway, so it always ends with what to say instead.

const { round, max } = Math;
/** Two digits that count: 0.034, 1.2, 47, 130. */
export const n2 = (x) => { const a = Math.abs(x); return !Number.isFinite(x) || a < 5e-4 ? '0' : String(Number(a >= 100 ? x.toFixed(0) : x.toPrecision(2))); };
export const and = (list, word = 'and') => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}`);

export function wordsFor(body) {
  const { ground: g, joints } = body, out = {}, does = (w, s) => { out[w] = { does: s }; }, not = (w, s) => { out[w] = { not: s }; };
  const limbs = Object.values(body.limbs).filter((l) => !l.lost), hands = limbs.filter((l) => l.kind === 'hand'), feet = limbs.filter((l) => l.kind === 'foot');
  const legs = g.legs > 0, both = / and legs/.test(g.on), carried = g.carried, can = g.driven > 0 && !(g.on === 'legs' && g.legs < 2) && !g.dumb?.length, waist = joints.waist ?? [];
  const twist = waist.some((j) => j.kind === 'twist'), instead = hands.length ? `It can still move ${and(hands.map((h) => h.name))}.` : twist ? 'It can still turn its waist: spine: { twist: … }.' : 'What it can still do is under motors.';
  const stuck = g.dumb?.length ? `its legs are on drives that take no torque (${and(g.dumb.slice(0, 3))}${g.dumb.length > 3 ? ' …' : ''}), so nothing balances it. Step yourself with joints: { ${g.dumb[0]}: 20 }, or build joint drives in.` : g.on === 'legs' ? `one leg can't walk. ${instead}` : g.n ? `nothing drives what it rolls on. ${instead}` : `nothing on it reaches the floor and can push. ${instead}`;
  const top = `${n2(g.steady ?? g.top)} m/s`, more = g.steady < g.top ? `, up to ${n2(g.top)}; above ${n2(g.steady)} it may turn aside and fall` : '';

  // ---- moving about
  if (!can) for (const w of ['walk', 'circle', 'drive']) not(w, stuck);
  else if (legs) {
    const how = both ? 'rolls and steps along' : g.on === 'feet on wheels' ? 'rolls on the wheels at its feet' : 'steps';
    const crawl = g.on === 'legs' && g.legs >= 4 && !g.ask && g.side;
    does('walk', g.not ? `it tries, but by the bench it cannot step. ${g.not}` : crawl ? `${how} up to ${top} forwards and ${n2(g.side)} m/s sideways` : `${how}, ${g.side ? 'forwards and sideways' : 'forwards; it turns to where it goes'}, ${top} at most`);
    does('circle', g.not ? 'the same: it needs steps' : `${how} round them with its front to them`);
    does('drive', g.not ? 'the same: it needs steps' : g.side ? `forward and left in m/s${more}; turning in deg/s` : 'forward in m/s, turning in deg/s; left does nothing');
  } else if (g.on === 'its arms') {
    does('walk', `pulls itself along on its belly with ${and(hands.map((h) => h.name))}, ${top} at most`);
    does('circle', 'crawls round them');
    does('drive', 'forward in m/s, turning in deg/s; left does nothing');
  } else {
    does('walk', `turns, then drives there, backwards when that is nearer; ${top} at most`);
    does('circle', `an arc round them${twist ? ', with its waist turned to them' : g.side ? '' : ': its front points along the arc, not at them'}`);
    does('drive', g.side ? 'forward and left in m/s, turning in deg/s' : 'forward in m/s, turning in deg/s; left does nothing, its wheels only go forwards and back');
  }
  if (out.walk?.does && !g.not) out.walk.does += `. near counts from middle to middle, and its own front is ${n2(body.front)} m before its middle`;
  const spins = can && g.spin > 0;
  if (spins) { does('turn', g.not ? 'the same: it needs steps' : `${legs && !both ? (g.on === 'legs' ? 'steps round' : 'rolls round') : g.on === 'its arms' ? 'pulls itself round' : 'turns on the spot'}, ${n2(g.spin)} deg/s at most`); out.facing = out.turn; }
  else if (twist) { does('turn', legs && can ? 'only its waist turns: its legs have no joint about the upright, so they go on looking the way they stand and walk askew under it' : 'only its waist turns, what stands on the floor stays'); out.facing = out.turn; }
  else { const s = can ? 'it cannot turn on the spot: drive forwards while it turns, drive(1, 0, 60).' : `${stuck}`; not('turn', s); not('facing', s); }
  does('stop', legs && g.on === 'legs' ? 'ends the walk on both feet' : 'stands still');

  // ---- the trunk
  const height = carried && feet.some((l) => l.joints.some((j) => /^knee/.test(j)));
  if (carried) does('hips', height ? 'forward, left, height in m, bend, lean, turn in deg' : 'forward, left in m, bend, lean, turn in deg; height does nothing, its legs have no knee');
  else if (waist.length) does('hips', `only ${and(kinds(waist, { bend: 'bend', out: 'lean', twist: 'turn' }))}, by its waist; forward, left and height do nothing on ${['nothing', 'its arms'].includes(g.on) ? 'a body without legs' : g.on}`);
  else not('hips', `it has no waist and no legs that carry it, so its trunk moves only as a whole. Use drive or turn.`);
  if (waist.length) does('spine', `${and(kinds(waist, { bend: 'bend', out: 'lean', twist: 'twist' }))} by the waist, ${waist.map((j) => `${round(j.lo)} to ${round(j.hi)}`).join(', ')} deg`);
  else if (carried) does('spine', 'it has no waist, so this is added to the hips');
  else not('spine', 'it has no waist. Use turn.');
  if (joints.neck?.length) does('head', and(kinds(joints.neck, { bend: 'nod', out: 'tilt', twist: 'turn, look' })));
  else not('head', 'its head is fixed to its trunk. To look somewhere use facing.');

  // ---- limbs
  // a foot is free only when the others carry the body without it; whoever stands on two would fall over his own kick
  const kicks = g.on === 'legs' && feet.filter((l) => !l.wheel).length > 3 && !body.oil && !g.dumb?.length;
  if (!hands.length) not('hand', `it has no arm. ${feet.length ? `${kicks ? `A leg goes to a place too: ${feet[0].name}: 'foe.hips'.` : 'Walk into them with the whole body.'}` : Object.values(body.motors).some((m) => m.does !== 'joint') ? `Drive it into them, and use ${and(Object.values(body.motors).filter((m) => m.does !== 'joint').map((m) => m.id))}.` : 'Drive it into them.'}`);
  else if (hands.every((h) => h.shot)) not('hand', `${and(hands.map((h) => h.name))} can't be held at a place, only shot: fire('${hands[0].shot}').`);
  else does('hand', `${and(hands.map((h) => h.name))} to a place with at, offset, frame; roll, elbow and wrist are not followed, the joints find their own way`);
  if (!feet.length) not('foot', `it has no legs. ${hands.length ? `Its arms go to a place: ${and(hands.map((h) => h.name))}.` : ''}`.trim());
  else if (feet.length === 1) not('foot', 'it stands on its only leg.');
  else if (kicks) does('foot', `one at a time goes to a place while it stands, the others carry: ${and(feet.map((h) => h.name))}`);
  else not('foot', `its feet go where the balance puts them, ${feet.length === 2 ? 'it needs both to stand' : 'it needs all of them to stand'}: nothing here kicks. ${hands.length ? `Strike with ${and(hands.map((h) => h.name), 'or')}` : 'Walk it into them'}, and use walk and turn to place its feet${feet.some((l) => l.joints?.some((j) => /^knee/.test(j))) && legs && carried ? ', duck with hips: { height }' : ''}.`);
  if (Object.keys(joints).length) does('joints', 'an angle for each joint in the list below'); else not('joints', 'it has no joint with a drive that holds an angle. See motors.');
  const guards = hands.length > 0;
  if (legs || guards) does('posture', `relaxed, guard, southpaw, ready${legs ? '' : ' (arms only)'}${guards ? '' : ' (stance only)'}`); else not('posture', 'it has neither legs nor arms.');
  const closes = hands.filter((h) => h.closes.some((c) => c.drive));
  if (closes.length) { does('grab', `closes ${and(closes.map((h) => h.name))}; drop opens`); does('drop', 'opens what grab closed'); }
  else { const s = hands.length ? `nothing on it closes: ${and(hands.map((h) => `${h.name} ends in ${h.end.what}`))}. To hold them off, put a hand on them.` : 'nothing on it closes. Push with the whole machine.'; not('grab', s); not('drop', s); }
  not('jump', legs ? `no body here leaves the floor by itself. Duck with hips: { height: ${n2(-0.25 * body.hips)} } or go round them with circle.` : 'no body here leaves the floor by itself. Go round them with circle.');
  for (const w of ['fingers']) not(w, closes.length ? 'its hands open and close as a whole: use grab and drop.' : hands.length ? `it has no fingers. Send the hand as it is: ${hands[0].name}: 'foe.head'.` : `it has no fingers. ${feet.length ? 'Use its legs.' : 'Use drive.'}`);
  if (legs) { does('fall', g.ask ? 'shuts every valve, and shut oil holds: it stays as it stands' : 'lets every joint go loose'); does('stayDown', 'does not get up again until stayDown(false)'); }
  else { not('fall', 'it has no legs to give way. Use relax or stop.'); not('stayDown', 'it gets up by itself only when it has legs.'); }
  does('relax', 'gives back what you hold: it goes on by itself');

  // ---- motors
  const motors = Object.values(body.motors), run = motors.filter((m) => ['turns', 'joint'].includes(m.does)), fire = motors.filter((m) => ['shoots', 'lets go', 'engine'].includes(m.does));
  if (run.length) does('run', 'one motor by itself, -1 to 1; relax(0.3, name) gives it back'); else not('run', `no motor of its own besides what moves it${can ? '. Use drive.' : '.'}`);
  if (fire.length) { does('fire', and(fire.map((m) => m.id))); does('retract', and(fire.map((m) => m.id))); } else { const s = `nothing on it shoots. Use ${run.length ? `run with ${and(run.slice(0, 4).map((m) => m.id), 'or')}` : 'drive'}.`; not('fire', s); not('retract', s); }
  if (motors.some((m) => m.does === 'engine')) does('throttle', '0 to 1 of the engine'); else not('throttle', 'it has no engine. Its motors take run(name, power).');
  if (g.dumb?.length) for (const w of ['turn', 'facing', 'hips', 'spine', 'foot', 'posture', 'fall', 'stayDown']) if (out[w]?.does) not(w, stuck);
  return out;
}

const kinds = (list, words) => [...new Set(list.map((j) => words[j.kind]))].filter(Boolean);
/** Seconds a move of so many metres takes a limb that starts and ends at rest. */
export const moveTime = (l, d) => (l.blow ? max(0.05, l.blow.seconds * Math.sqrt(d / l.blow.way)) : l.speed > 0 ? max(0.05, (2 * d) / l.speed) : Infinity);
