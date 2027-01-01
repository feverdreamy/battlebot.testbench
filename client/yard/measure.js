// Looks over the shoulder of a bay while something is built in it, and keeps the numbers that have to be right (test/yard.mjs, and lab.report() on
// yard.html): how far a closed hand is from its hold, how quick the hands are, whether anything is suddenly somewhere else, how long the acts take.
import { Vector3 } from 'three';

const SIDES = ['R', 'L'], FAR = 0.12;                         // FAR: m from one picture to the next. The forklift does 5 m/s, which is 0.09
const LOOSE = 0.15;                                             // m: a part that is this far from its place and on the way there with nobody's help
const IDLE = /idle|trip|load|collect/;

export class Measure {
  constructor(bay) {
    Object.assign(this, { bay, slip: 0, where: '', quick: 0, at: new Map(), last: {}, jumps: [], alone: new Map(), heard: [] });
    this.acts = watch(bay);
  }

  // after every update of the bay
  step(dt) {
    if (dt < 1e-3) return;
    const { bay } = this, { carry, stage } = bay, now = stage.pace.now.toFixed(1);
    for (const s of carry.slips()) if (s > this.slip) { this.slip = s; this.where = `${carry.load.rec.thing.key}, ${carry.load.name}, at ${now} s`; }
    for (const s of SIDES) {
      const at = bay.hands[s].hand.position;                  // the palm
      const v = this.last[s] ? at.distanceTo(this.last[s]) / dt : 0;
      if (carry.load && !carry.load.down && carry.load.node.parent !== bay.group) this.jumps.push(`${carry.load.rec.thing.key} is not in the hand any more at ${now} s`);
      if (v > this.quick) { this.quick = v; this.when = `${s} at ${now} s, ${stage.pace.you.act?.act ?? 'nothing to do'}`; }
      this.last[s] = at.clone();
    }
    // behind the dark of a cut things may be put where they belong
    if (bay.dip > 0) { this.at.clear(); return; }
    this.byThemselves(now, dt);
    const p = new Vector3();
    for (const rec of bay.seen.recs.values()) {
      if (!rec.node?.parent || !rec.node.visible) { this.at.delete(rec); continue; }
      rec.node.updateWorldMatrix(true, false); p.setFromMatrixPosition(rec.node.matrixWorld);
      const old = this.at.get(rec), far = old ? old.distanceTo(p) : 0;
      if (far > FAR) this.jumps.push(`${rec.thing.key} ${far.toFixed(2)} m at ${now} s, ${rec.thing.at}`);
      this.at.set(rec, (old ?? new Vector3()).copy(p));
    }
  }

  // Parts that float to their place by themselves: → seconds of each
  byThemselves(now, dt) {
    const { bay, alone } = this;
    for (const rec of bay.seen.recs.values()) {
      const { node, piece, thing } = rec;
      if (rec.still || thing?.kind !== 'item' || thing.at !== 'robot' || !node?.parent || node.parent !== bay.stands.linkNode(thing.link) || node.position.distanceTo(piece.mid) < LOOSE) continue;
      if (!alone.has(thing.key)) alone.set(thing.key, { at: now, seconds: 0 });
      alone.get(thing.key).seconds += dt;
    }
  }

  // the acts of the steel hands and of the crew member that are over
  get played() { return this.acts.filter((l) => l.played && l.took && !IDLE.test(l.act)); }

  report() {
    const { bay, played } = this, { stats } = bay.stage.pace, on = new Set((bay.seen.onRobot ?? []).map((r) => r.of.id)), all = [...bay.stage.view.items.keys()], long = played.reduce((m, l) => (l.took > (m?.took ?? 0) ? l : m), null);
    return {
      t: +bay.stage.pace.now.toFixed(1), slip: +(this.slip * 1000).toFixed(1), where: this.where, quick: +this.quick.toFixed(2), when: this.when, jumps: this.jumps.length, first: this.jumps.slice(0, 5), alone: [...this.alone].map(([key, l]) => `${key} at ${l.at} s for ${l.seconds.toFixed(1)} s`),
      longest: long && `${long.act} ${long.what} ${long.took.toFixed(1)}`, over: played.filter((l) => l.took > 18.05).length, acts: played.length, cuts: stats.flurries, slow: stats.slow, missing: all.filter((id) => !on.has(id)),
    };
  }
}

// What is played in a bay, with the time it was meant to take and the time it took: → a list that grows
export function watch(bay) {
  const list = [], { play, stage, carry } = bay, perform = play.perform.bind(play);
  play.perform = (who, act, control) => {
    if (!act) { list.push({ t: stage.pace.now, who, act: 'stopped' }); return perform(who, act, control); }
    const line = { t: stage.pace.now, who, act: `${control.job.do}/${act.act}`, what: String(act.keys?.join() ?? act.key ?? act.to ?? act.size ?? '').slice(0, 60), planned: act.seconds, hits: 0, marks: act.marks.length };
    list.push(line);
    const told = { ...control, hit() { line.hits++; control.hit(); }, done() { line.took = stage.pace.now - line.t; line.grip = carry.load?.name; control.done(); } };
    line.played = perform(who, act, told);
    return line.played;
  };
  return list;
}
