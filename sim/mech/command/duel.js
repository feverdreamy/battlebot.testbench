// Two mechs with somebody at the controls: the face-off with words, then the fight in stretches. After Testbench (server/match.js).
//
//   const duel = new Duel({ robots, Bout, names: ['Ash', 'Bolt'], ask, tell, each });
//   const result = await duel.run();
//
// ask(side, text, { part, seconds, rehearse }) → the program (a string), or null when nothing came. Both are asked at the same time and neither
//   sees the other's program. rehearse(code) → what would come of it, in words: twice for every stretch, against what the other did last
// each(bout) after every simulated half second: the page gets its tape from there. Everything here runs ahead of what is watched.
//
// The face-off is a bout of its own in which nothing can break: they step up to each other, say a line, and answer. Then the bell,
// both back in their squares, whole. The fight itself is one Bout from beginning to end: what is broken stays broken, and when
// the judge says it is over it is over.
import { takeControls, rehearse, watch } from './index.js';
import { howToMove } from './manual.js';
import { tidy } from './actor.js';

const STRETCH = 15, TRIES = 2, WORDS = 160;
const breath = () => new Promise((go) => { setTimeout(go, 0); });

export class Duel {
  constructor({ robots, Bout, ask, tell = () => {}, each = () => {}, names = null, seconds = 120, seed = 1, make = null, options = {} }) {
    Object.assign(this, { robots, Bout, ask, tell, each, seconds, seed, make, options });
    this.names = names ?? robots.map((r) => r.name);
    this.spoken = [];
    this.last = [null, null];                                             // what each did in the stretch before
  }

  async run() {
    await this.faceOff();
    return this.fight();
  }

  /** Simulates; hands the pieces on, and lets the server do something else in between. */
  async play(bout, seconds, done = () => false) {
    for (let t = 0; t < seconds - 1e-6; t += 0.5) {
      const over = bout.simulate(Math.min(0.5, seconds - t), done);
      this.each(bout);
      await breath();
      if (over) return;
    }
  }

  async both(textOf, about) {
    const got = await Promise.all([0, 1].map((side) => Promise.resolve(this.ask(side, textOf(side), about(side))).catch(() => null)));
    return got.map((code) => (typeof code === 'string' && code.trim() ? code : null));
  }

  // ---- nose to nose -------------------------------------------------------------------------------

  async faceOff() {
    const { robots, Bout, names } = this;
    const gap = 1.1 * Math.max(...robots.map((r) => (r.size?.[2] ?? 900) / 1000)) + 0.5, places = [{ x: -gap / 2, y: 0, heading: 0 }, { x: gap / 2, y: 0, heading: Math.PI }];
    const bout = new Bout({ robots, places, brains: [null, null], referee: false, hurtless: true, loose: false, seconds: 60, seed: this.seed, id: 'faceoff', ...this.options });
    const rigs = takeControls(bout, { make: this.make, names, emit: (e) => { if (e.e === 'say') this.spoken.push({ side: e.side, text: e.text }); } });
    try {
      await this.play(bout, 0.6);
      for (const go of [1, 2]) {
        const codes = await this.both((side) => this.wordsFor(side, go, rigs[side], bout), () => ({ part: 'faceoff', go, seconds: 6 }));
        // one after the other, so that they can be heard
        for (const side of [0, 1]) {
          if (!codes[side] || !rigs[side]) continue;
          let still = 0;
          const wrong = rigs[side].run(codes[side]);
          if (wrong) this.tell(side, `Your program did not run: ${wrong}`);
          await this.play(bout, 6, () => { if (!rigs[side].busy) still++; return still > 0.8 * 480; });
          rigs[side].stop();
        }
      }
      return this.spoken;
    } finally {
      bout.free();
    }
  }

  wordsFor(side, go, rig, bout) {
    const other = this.names[1 - side], heard = this.spoken.findLast((w) => w.side === 1 - side), foe = bout.machines[1 - side].frame.com, me = bout.machines[side].frame.com;
    const apart = Math.hypot(foe[0] - me[0], foe[1] - me[1]), near = Math.max(0.35, 0.55 * apart);
    if (go === 1) {
      return `THE FACE-OFF, before the bell. ${other} stands ${apart.toFixed(1)} m in front of you. Step up to it (walk('foe', { near: ${near.toFixed(2)} })), look at it and say one line with say('...'), ${WORDS} letters at most, in the voice of the machine you built. Nothing counts and nothing can break here.\nOne program of up to 6 seconds. ${other} writes at the same time. You will hear each other, and then each gets one answer.\n\n${rig ? howToMove(rig.actor) : ''}`;
    }
    return `${heard ? `${other} said to you: "${tidy(heard.text, WORDS).replace(/["“”]/g, "'")}"` : `${other} said nothing.`}\nYour answer: one more line with say('...') and whatever your body does with it, up to 6 seconds. Then the bell.`;
  }

  // ---- the fight ------------------------------------------------------------------------------------

  async fight() {
    const { robots, Bout, names, seconds } = this;
    const bout = this.bout = new Bout({ robots, brains: [null, null], seconds, seed: this.seed, ...this.options }), rigs = takeControls(bout, { make: this.make, names });
    const over = () => !!bout.judge.over;
    let told = ['', ''];
    try {
      await this.play(bout, 0.5);
      while (!over() && bout.time < seconds - 0.5) {
        const left = seconds - bout.time, length = left < STRETCH + 5 ? left : STRETCH, tries = [0, 0];
        const codes = await this.both(
          (side) => `${told[side]}${told[side] ? '\n\n' : ''}${this.situation(side, bout, rigs, length)}`,
          (side) => ({ part: 'stretch', seconds: length, rehearse: (code) => this.tryOut(side, bout, code, length, tries) }),
        );
        const seen = [0, 1].map((side) => (rigs[side] ? watch(bout, rigs, side) : null)), wrong = rigs.map((rig, side) => {
          if (!rig) return null;
          rig.until = bout.time + length;
          if (!codes[side]) { rig.stop(); rig.actor.motor.releaseAll(0.3); return null; }
          return rig.run(codes[side]);
        });
        await this.play(bout, length, () => { for (const s of seen) s?.look(); return over(); });
        told = [0, 1].map((side) => (seen[side] ? `${codes[side] ? '' : 'Nothing came from you, so you only stood there.\n'}${seen[side].report(wrong[side])}` : ''));
        this.last = codes;
      }
      const verdict = bout.run();
      [0, 1].forEach((side) => this.tell(side, told[side]));
      return verdict;
    } finally {
      bout.free();
    }
  }

  tryOut(side, bout, code, seconds, tries) {
    if (tries[side] >= TRIES) return `You have used both rehearsals of this stretch. Hand in your program.`;
    tries[side] += 1;
    const text = rehearse(bout, side, code, { seconds, foe: this.last[1 - side], Bout: this.Bout, make: this.make });
    return `REHEARSAL ${tries[side]} of ${TRIES} (${this.last[1 - side] ? 'they do again what they did last time' : 'they just stand there'}; both of you as you were built, damage is not copied)\n${text}`;
  }

  situation(side, bout, rigs, length) {
    const me = rigs[side]?.actor, foe = rigs[1 - side]?.actor, end = Math.round(bout.time + length);
    if (!me) return '';
    const a = me.body(), b = foe?.body(), spot = bout.machines[1 - side].frame.com, x = b?.x ?? spot[0], y = b?.y ?? spot[1];
    const d = Math.hypot(x - a.x, y - a.y), to = Math.round(((((Math.atan2(y - a.y, x - a.x) * 180) / Math.PI - a.facing + 540) % 360) + 360) % 360 - 180);
    const lost = (r) => { const gone = r.mech.said.filter((s) => /gone/.test(s.text)).map((s) => s.text); return gone.length ? ` ${gone.join('; ')}.` : ''; };
    const state = (s) => `${100 - s.health} % damaged, battery ${s.energy} %${s.down ? ', on the floor' : ''}`;
    return `Seconds ${Math.round(bout.time)} to ${end} of ${Math.round(this.seconds)}.${end >= this.seconds - 1 ? ' The last stretch.' : ''}\nYou: ${state(a)}.${lost(rigs[side])}\nThem: ${b ? `${state(b)}, ` : ''}${two(d)} m away${Math.abs(to) > 15 ? `, ${Math.abs(to)} degrees to your ${to > 0 ? 'left' : 'right'}` : ', straight ahead'}.\nHand in the program for these ${Math.round(length)} seconds. You may rehearse it first, twice.`;
  }
}

const two = (x) => (Math.round(x * 100) / 100).toString();
