// Is there still life in a machine? Read off its wires, drives and gas as they are at this moment, not off what its
// driver happens to ask for: a machine that stands still on purpose is alive, one whose battery is gone is not.
//
//   pulseOf(machine, power) → { goes, acts, why }
//     goes   links it gets about with (wheels, legs) that something can still turn. null: it was built without any
//     acts   other driven links that still can do something: a weapon, an arm, a hopping foot
//     why    what it has lost when neither, or no way to drive, is left: 'no power' | 'no signal' | 'no drive'. null: it can go
//   → null when the electrics are not the real ones (tests with made-up motors): then nobody can tell
//
//   linkState(machine, power, link) → what is wrong with one link, the way its driver reads it in me.links[id].why:
//     null | 'it came off' | 'its wheel is gone' | 'its drive is broken' | 'no current' | 'no signal' | 'no gas'
//
// Whatever else may move a link one day (a pump, a second kind of spring) has to be named in here, or the referee takes a
// machine that lives on it for dead.

const GAS_LEFT = 0.03;            // share of the tank below which a ram does nothing worth the name

/** Links the machine gets about with: driven wheels, and what its builder says moves it (driver.moves). */
export function moversOf(machine) {
  if (machine.movers) return machine.movers;
  const moves = Object.values(machine.robot.design?.driver?.moves ?? {});
  machine.movers = machine.links.filter((l) => machine.wheels.some((w) => w.link === l) || moves.some((m) => l.id in (m ?? {})));
  return machine.movers;
}

/** Does its driver ask anything of what it gets about with? Turning on the spot counts. set: orders by name. */
export function asksToMove(machine, set = {}) {
  const movers = moversOf(machine), on = (x) => Math.abs(x ?? 0) > 0.05;
  machine.reins ??= (machine.robot.drives ?? []).filter((d) => [d.to, ...(d.both ?? [])].flat().some((to) => movers.some((l) => l.index === to || l.id === to))).map((d) => d.id);
  return movers.some((l) => on(machine.wheelOrders[l.index]) || on(machine.commands[l.index])) || machine.reins.some((id) => on(set[id]));
}

export function pulseOf(machine, power) {
  if (!power?.whyDead || !power.train) return null;
  const movers = new Set(moversOf(machine).map((l) => l.index));
  const gone = new Set(power.train.couplings.filter((c) => c.gone).map((c) => c.drive));
  const live = new Set(), reasons = [];
  for (const m of [...power.motors, ...power.servos]) {
    const reason = m.driver === undefined ? power.whyNot(m) : power.whyDead(m);
    if (reason) { reasons.push(reason); continue; }
    for (const o of m.orders ?? []) if (reaches(machine, o, gone)) live.add(o.link);
  }
  for (const link of [...gasLinks(power), ...hookedLinks(power), ...(power.aliveLinks?.() ?? [])]) if (!machine.links[link]?.loose) live.add(link);
  const goes = movers.size ? [...live].filter((l) => movers.has(l)).length : null;
  const acts = [...live].filter((l) => !movers.has(l)).length;
  return { goes, acts, why: (goes ?? acts) ? null : whatIsGone(reasons, acts) };
}

/** What is wrong with one link. A thing that nothing drives is well as long as it is there. */
export function linkState(machine, power, link) {
  if (link.loose) return 'it came off';
  if (!hasItsWheel(machine, link)) return 'its wheel is gone';
  if (!power?.whyDead || !power.train) return null;
  if (power.broken.includes(link.index)) return 'its drive is broken';
  let why = null;
  for (const drive of machine.robot.drives) {
    if (drive.to !== link.index) continue;
    if (drive.type === 'spring') continue;               // it pulls a ram back or waits for a latch, and is no motor
    const state = wayState(machine, power, drive);
    if (!state) return null;                             // with two motors on it one is enough
    why ??= state;
  }
  return why;
}

// Back along the chain, from the link to whatever pushes at the other end.
function wayState(machine, power, drive) {
  const { drives } = machine.robot;
  for (let n = 0; drive && n < 9; n++) {
    if (power.train.couplings.some((c) => c.gone && c.drive === drive.index)) return 'its drive is broken';
    if (typeof drive.from === 'number') return sourceState(power, drive);
    drive = drives.find((d) => d.to === drive.fromLink);
  }
  return null;
}

function sourceState(power, drive) {
  const m = power.motors.find((x) => x.item === drive.from) ?? power.servos.find((x) => x.item === drive.from);
  if (m) return inShort(m.driver === undefined ? power.whyNot(m) : power.whyDead(m));
  if (power.off[drive.from] || power.dead[drive.from]) return 'its drive is broken';
  const gas = power.gas?.rams.some((r) => r.item === drive.from);
  return gas && !(power.tankLeft() > GAS_LEFT) ? 'no gas' : null;
}

function inShort(reason) {
  if (!reason) return null;
  if (/receiver/.test(reason)) return 'no signal';
  return /gets \S+ V|no battery|\blead\b/.test(reason) ? 'no current' : 'its drive is broken';
}

/** Does what this motor gives still arrive at the link? Every drive on the way there has to be whole, and the wheel on it. */
function reaches(machine, order, gone) {
  const { drives } = machine.robot;
  const link = machine.links[order.link];
  if (!link || link.loose || !hasItsWheel(machine, link)) return false;
  let drive = drives.find((d) => d.to === order.link && d.id === order.drive);
  for (let n = 0; drive && n < 9; n++) {
    if (gone.has(drive.index)) return false;
    if (typeof drive.from === 'number') return true;
    drive = drives.find((d) => d.to === drive.fromLink);
  }
  return true;
}

// The hub stays on its shaft when a blow takes the wheel off it, but a hub reaches no floor.
export function hasItsWheel(machine, link) {
  if (link.def.track) return !machine.byIndex.get(link.def.track.item)?.off;
  const tyres = link.items.filter((i) => i.def.kind === 'wheel');
  return !tyres.length || !machine.wheels.some((w) => w.link === link) || tyres.some((i) => !i.off);
}

function gasLinks(power) {
  if (!power.gas || !power.tanks?.length || !(power.tankLeft() > GAS_LEFT)) return [];
  const links = [];
  for (const valve of power.valves ?? []) {
    if (valve.blown || !valve.radio?.alive || power.dead[valve.item] || power.off[valve.item]) continue;
    for (const ram of power.gas.rams) {
      if (!ram.burst && !power.off[ram.item] && valve.orders.some((o) => o.link === ram.link)) links.push(ram.link);
    }
  }
  return links;
}

// A spring that is still wound up behind a hook which still can be pulled.
function hookedLinks(power) {
  return (power.releases ?? []).filter((r) => !power.dead[r.item] && !power.off[r.item] && (!r.needsPower || r.radio?.alive) && power.train.isShut(r.id)).map((r) => r.link);
}

// In the words of the referee. A receiver lives on the same power, so it is only to blame when the controllers have theirs.
function whatIsGone(reasons, acts) {
  if (!acts && reasons.some((r) => /gets \S+ V|no battery/.test(r))) return 'no power';
  return !acts && reasons.length && reasons.every((r) => /receiver/.test(r)) ? 'no signal' : 'no drive';
}
