// Numbers that go somewhere: from where they are now, in a given time.  glide.to(object, { key: value }, ms, { ease, wait, done })
import { out, soft } from './eye.js';
export { out, soft };

export class Glide {
  constructor() { this.on = []; this.calm = false; }
  to(what, goal, ms = 700, { ease = soft, wait = 0, done } = {}) {
    for (const key of Object.keys(goal)) this.on = this.on.filter((g) => g.what !== what || g.key !== key);
    const t0 = performance.now() + (this.calm ? 0 : wait);
    let first = true;
    for (const [key, to] of Object.entries(goal)) {
      this.on.push({ what, key, from: what[key], to, t0, ms: this.calm ? 1 : Math.max(1, ms), ease, done: first ? done : null });
      first = false;
    }
  }
  // Where a number will be when it has arrived
  end(what, key) { return this.on.find((g) => g.what === what && g.key === key)?.to ?? what[key]; }
  pass(old, now) { for (const g of this.on) if (g.what === old) g.what = now; }                  // something else goes on in its place
  stop(what, ...keys) { this.on = this.on.filter((g) => g.what !== what || (keys.length && !keys.includes(g.key))); }
  tick(now) {
    const busy = this.on.length > 0, over = [];
    this.on = this.on.filter((g) => {
      const k = Math.min(1, (now - g.t0) / g.ms);
      if (k < 0) return true;
      g.what[g.key] = k >= 1 ? g.to : g.from + (g.to - g.from) * g.ease(k);
      if (k >= 1 && g.done) over.push(g.done);
      return k < 1;
    });
    for (const f of over) f();
    return busy;
  }
}
