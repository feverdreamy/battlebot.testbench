// A fight worked out before anybody has pressed Start. A second of a mech fight takes this computer longer than it lasts, so whoever sits in front of the dark
// box waits for it. But as soon as two machines stand opposite each other on the Match page, everything their fight will be made of is there, as long as nobody
// drives by hand: so it begins then, quietly, in the thread that has just put them together. Start takes over what is there and the rest as it comes. Another pair,
// another box, another class: then nobody ever hears of it.
//
// Its seed is drawn as always, and it is the fight that is shown, not one of several: nobody has seen how it ends, and nobody chooses.
import { word } from './util.js';

const SOON = 1200;                 // ms: whoever is still turning over the machines is not to set one fight going after the other
const WAITS = 10 * 60e3;           // ms it is kept for somebody who does not press Start

export class Ahead {
  constructor(app, { soon = SOON, waits = WAITS } = {}) { Object.assign(this, { app, soon, waits, on: null, asked: null }); }

  /** What a fight is given, and by what one can tell that it is the same one: the machines as they are, and everything they fight under. */
  told(a, b, limits = this.app.options.limits, seconds = this.app.options.seconds, sides = this.app.ring.sides(a, b)) {
    const two = [a, b].map((id) => this.app.store.robot(id));
    return { designs: two.map((r) => r.design), options: { seconds, limits, sides }, key: JSON.stringify([two.map((r) => [r.id, r.rev, r.made]), limits, seconds, sides]) };
  }

  seed() { const { app } = this; return app.seed ? app.seed + app.store.fights.length : 1 + Math.floor(Math.random() * 1e9); }

  /** The two stand on the page. Not when somebody drives one of them: then it is not known yet what it will do. */
  soonFor(a, b) {
    const { app } = this, key = this.asked = this.told(a, b).key;
    if (this.on?.key === key) return;
    clearTimeout(this.timer);
    const fits = () => this.asked === key && !this.on && !app.ring.busy && !app.ring.queue.length && !app.box.busy && !(app.driven && [a, b].some((id) => app.ring.owner(id)))
      && [a, b].every((id) => app.store.robot(id)) && this.told(a, b).key === key;
    this.timer = setTimeout(async () => {
      if (!fits()) return;
      await app.ring.faceoff.drawn(a, b);                             // what the two builders will see of each other first
      if (fits()) this.begin(a, b);
    }, this.soon);
    this.timer.unref?.();
  }

  begin(a, b) {
    const { app } = this, { designs, options, key } = this.told(a, b), { box } = app, kept = [];
    const job = this.on = { key, box, id: `f${Date.now().toString(36)}${word(3)}`, seed: this.seed(), kept, stands: 0, to: null };
    const line = (text, k) => { if (job.to) job.to.line(text, k); else if (k !== 'pulse') kept.push([text, k]); };
    job.done = box.fight(job.id, ...designs, { ...options, seed: job.seed, quiet: true, ...(app.driven && app.driving) }, line, (n) => { job.stands = n; job.to?.stands(n); });
    job.done.catch(() => { if (this.on === job) this.on = null; });
    job.timer = setTimeout(() => { if (this.on === job) this.drop(); }, this.waits);
    job.timer.unref?.();
  }

  /** Is this the fight that is being worked out? Then it goes on in front of everybody. listen(job, line, stands) is called before anything of it is heard. */
  take(key) {
    clearTimeout(this.timer);
    this.asked = null;
    const job = this.on;
    if (job?.key !== key) return null;
    this.on = null;
    clearTimeout(job.timer);
    return { id: job.id, seed: job.seed, go: (line, stands) => {
      stands(job.stands);
      job.to = { line, stands };
      for (const [text, k] of job.kept.splice(0)) line(text, k);
      job.box.aloud?.();
      return job.done;
    } };
  }

  /** Nobody wants it any more. Resolves when the box is free. key: unless it is this one */
  async drop(key = null) {
    const job = this.on;
    if (job && job.key === key) return;
    this.asked = null;
    clearTimeout(this.timer);
    if (job) { this.on = null; clearTimeout(job.timer); this.dropping = job.box.leaveIt(); }
    await this.dropping;
  }
}
