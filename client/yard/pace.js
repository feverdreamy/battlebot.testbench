// The clock of a bay (client/stage/pace.js), with the time that heavy things take. There are two at work: the crew member with the steel hands,
// and one who drives the forklift and minds burner and saw. More than 40 s behind the agent they work half as fast again; and what cannot be done
// in 90 s is done while the lamp over the bay is down, once a minute at most.
export const BEHIND = 40, APART = 60;                          // seconds
const ERRANDS = new Set(['trip', 'load', 'collect']), WEAPONS = /(^|[^a-z])(drum|blade|saw|hammer|ram|flail|weapon|disc)/i;     // not the ram in frame

export function steady(pace, bay) {
  pace.stays = true; pace.lastCut = -APART;
  pace.forGloves = (job) => ERRANDS.has(job.do);
  Object.defineProperty(pace, 'hands', { get() { return this.jobs.some((j) => this.forGloves(j)) || this.workers[1].job ? 2 : 1; } });
  // the one on the forklift does nothing on the machine
  const choose = pace.choose.bind(pace);
  pace.choose = (w) => {
    if (w.who === 'you') return choose(w);
    const all = pace.jobs, some = pace.jobs = all.filter((j) => ERRANDS.has(j.do)), one = some.length ? choose(w) : null;
    pace.jobs = one ? all.filter((j) => j !== one) : all; pace.opened = null;
    return one;
  };
  pace.speedOf = () => 1;                                       // what is quicker here is the steel itself (bay.hurry)

  const flurry = pace.flurry.bind(pace), { source } = pace;
  pace.flurry = (handedIn = false) => {
    // A repair can end early. The hands have already done the first build, so nothing has to be held back.
    if (handedIn) return flurry();
    if (pace.now - pace.lastCut < APART) { pace.flurryAt = pace.lastCut + APART; return; }
    // not in the middle of a great moment, and not when nothing else is left: then there is nothing to be gained, and the hands would only be stopped
    const great = greatMoments(bay), { job } = pace.you;
    if ((job && touches(job, great)) || !without(source.plan(0), great).length) { pace.flurryAt = pace.now + 1; return; }
    pace.lastCut = pace.now;
    // the great moments are never left out: they are played afterwards, with whatever needs them
    const plan = source.plan.bind(source);
    source.plan = (detail) => without(plan(detail), greatMoments(bay));
    flurry(); source.plan = plan; source.dirty = true;
  };
}

// The first axle, wheel, engine and weapon, as long as it is not on the machine yet, and the first seam
export function greatMoments(bay) {
  // what is being fitted just now is not there yet, even if it hangs in its place already
  const { shown, view, pace } = bay.stage, now = new Set([pace.you.job?.item, ...(pace.you.job?.keys ?? []).filter((key) => key.startsWith('item:')).map((key) => key.slice(5))]), first = new Set();
  const there = (test) => [...shown.things.values()].some((t) => t.kind === 'item' && t.at === 'robot' && !now.has(t.id) && test(view.items.get(t.id) ?? {}));
  const weapon = (i) => WEAPONS.test(`${i.id} ${i.linkId}`), kinds = [(i) => i.kind === 'shaft', (i) => i.wheel, (i) => i.kind === 'motor' && i.mass > 60, weapon];
  const list = [...view.items.values()], mine = list.filter((i) => now.has(i.id));
  for (const test of kinds) if (!there(test)) { const one = mine.find(test) ?? list.find(test); if (one) first.add(`item:${one.id}`); }
  const seams = [...view.fixings.values()].filter((f) => f.type === 'weld');
  if (seams.length && !seams.some((f) => shown.things.has(`fix:${f.id}`))) for (const id of [seams[0].a, seams[0].b]) if (id && shown.item(id)?.at !== 'robot') first.add(`item:${id}`);
  return first;
}

const touches = (job, keys) => (job.item ? keys.has(`item:${job.item}`) : job.keys?.some((k) => keys.has(k))) && !ERRANDS.has(job.do);

// The list without the jobs about these things, and without those that wait for them
function without(jobs, keys) {
  const out = new Set(jobs.filter((j) => touches(j, keys)).map((j) => j.id));
  for (let more = true; more;) { more = false; for (const j of jobs) if (!out.has(j.id) && j.needs.some((id) => out.has(id))) { out.add(j.id); more = true; } }
  return jobs.filter((j) => !out.has(j.id));
}
