// What came home from a fight. The audience already has the recording. A page opened later can read it by the same door.
// The server never waits for this. We keep just the evidence for each repair and let the usual stage plan from it.
import { BufferAttribute, BufferGeometry, EdgesGeometry, Group, Line, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { floats, ints } from '../../bytes.js';
import { marksFrom } from '../../house/bench/scars.js';
import { bringBack, damageOf, mended, wreckage } from '../../stage/damage.js';
import { recording, ring } from '../screens/ring.js';
import { h, link, note } from './pieces.js';
import { sound } from './sound.js';
import { repairOf } from '../../sound/repair.js';
import { wrong } from './stage.js';
import { changed, on, state } from './state.js';
import { Cap } from './words.js';

const jobs = new Map();
const here = (app, id) => app.route?.at === 'bench' && app.route.id === id && app.route.tab === 'now';
const mark = (row) => row.kind === 'item' ? row.id : row.host;
const around = (app, a) => app.show(`bench/${a.bench}`, { key: app.keyOf(a), el: 28, fill: 0.76, free: 'live', ms: 750 });
const workOf = (room, id) => !room?.ready ? null : room.large ? room.out?.bay(id) : room.live.resident(id)?.bench;

// A light in the place where a part should be, even when the part itself lies beside the machine. In a closed case
// the edges still show through. Each outline belongs to the link so it moves with the machine when it is tipped.
class Lights {
  constructor(work) {
    this.work = work;
    const colour = getComputedStyle(document.documentElement).getPropertyValue('--red').trim();
    const options = { color: colour, transparent: true, depthTest: false, depthWrite: false };
    this.face = new MeshBasicMaterial({ ...options, opacity: 0.21 });
    this.line = new LineBasicMaterial({ ...options, opacity: 0.9 });
    this.lit = new Map();
  }

  make(row) {
    const { stage, seen } = this.work, { view } = stage;
    const group = new Group();
    if (row.kind === 'item') {
      const item = view.items.get(row.id);
      if (!item) return group;
      const { mesh } = item.of, geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(floats(mesh.v), 3));
      geometry.setIndex(new BufferAttribute(ints(mesh.i), 1));
      group.add(new Mesh(geometry, this.face));
      // Fine threads and teeth already show clearly in colour. Outlining them would bury the silhouette.
      if (geometry.index.count < 12000) group.add(new LineSegments(new EdgesGeometry(geometry, 34), this.line));
      seen.standing.linkNode(item.linkId).add(group);
    } else {
      const path = view[`${row.kind}s`]?.get(row.id)?.of.path;
      if (!path) return group;
      group.add(new Line(new BufferGeometry().setFromPoints(path.map((p) => new Vector3(...p))), this.line));
      seen.standing.root.add(group);
    }
    group.scale.setScalar(0.001);
    for (const mesh of group.children) mesh.renderOrder = 500;
    return group;
  }

  show(rows) {
    const until = performance.now() + 4;
    for (const row of rows) if (!this.lit.has(row)) {
      this.lit.set(row, this.make(row));
      if (performance.now() > until) break;
    }
    for (const [row, group] of this.lit) group.visible = rows.includes(row);
  }
  clear() {
    for (const group of this.lit.values()) {
      group.removeFromParent();
      for (const mesh of group.children) mesh.geometry.dispose();
    }
    this.face.dispose();
    this.line.dispose();
  }
}

async function read(job) {
  const { fightId, side, id } = job;
  try {
    const tape = ring.fight === fightId && ring.arena?.tape;
    const known = tape?.result ? tape : (await recording(fightId)).tape;
    if (jobs.get(id) !== job) return;
    job.rows = damageOf(known, side, fightId);
    if (known.pose) marksFrom(known, side, job.rows);
  } catch (error) {
    job.failed = true;
    console.warn('The damage could not be read.', error);
  }
  changed();
}

function dark(job) {
  job.lights?.clear();
  job.lights = null;
}

function arrive(work, job) {
  const { stage, pieces } = work;
  if (work.resting || work.waking || work.held || stage.blocked() || !stage.settled || !stage.view.items.size) return;
  // For a large wreck build the damaged surfaces a few at a time. Sets of parts on a bench share a cache
  // with their replacements, so the hands need not remake any that came through untouched.
  if (job.warm !== stage.view) {
    job.warm = stage.view;
    job.wreck = wreckage(stage.view, job.rows, !!work.stands);
    pieces.queue.push(...job.wreck.pieces, ...job.wreck.fragments);
    return;
  }
  if (pieces.queue.length || work.seen.left) return;
  bringBack(stage, job.rows, { wreck: job.wreck });
  job.warm = job.wreck = null;
  job.work = work;
  job.view = stage.view;
  stage.changedAt = stage.pace.now;
  stage.came = stage.pace.now;
  job.until = null;
}

function listen(job, work, visible) {
  if (!visible && job.listening) {
    job.listening.repairSound = null; sound.repairs(job.id, null); job.listening = null;
  } else if (visible && !job.listening) {
    const size = work.stands ? 'big' : 'small';
    if (!sound.repairs(job.id, size)) return;
    job.listening = work.stage.pace;
    job.listening.repairSound = (act, effects, task) => {
      const name = repairOf(job.rows, act, effects, task);
      if (name && !document.hidden) sound.mend(name, size);
    };
  }
}

function tend(app, job) {
  const { id, rows } = job, on = here(app, id), work = workOf(app.room, id);
  listen(job, work, on && work && work === job.work && !job.cleaned && !work.resting && !app.room.asleep && !app.away && !app.detached);
  if (!on || !job.open || work !== job.work) dark(job);
  if (!rows?.length || !work || work.resting || app.room.asleep || app.away) return;
  if (!job.work && !job.submitted) arrive(work, job);
  if (work !== job.work) return;
  const { stage } = work;
  if (stage.repairWait && on && !app.detached && !document.hidden) {
    // Give the eye a moment to find the wreck before the first hand goes to it.
    job.until ??= stage.pace.now + 4;
    if (stage.pace.now >= job.until) stage.dirty = true;
  }
  if (job.submitted && !job.rushed && !stage.settled) {
    job.rushed = true;
    if (stage.repairWait || stage.dirty) stage.replan();
    if (!stage.pace.active.some((j) => j.do === 'flurry')) stage.pace.flurry(true);
  }
  const { version } = stage.shown;
  if (version !== job.version || job.view !== stage.view) {
    job.version = version;
    job.view = stage.view;
    for (const r of rows) r.done ||= mended(stage, r);
    job.count = rows.filter((r) => r.done).length;
    if (job.lights && job.lights.view !== stage.view) dark(job);
  }
  if (!job.cleaned && stage.settled && job.count === rows.length && !work.seen.left) {
    work.pieces.expect(work.model);
    for (const r of rows) r.form = r.mesh = r.fragment = r.marks = null;
    job.cleaned = true;
  }
  if (!on) return;
  const panel = app.leaf.querySelector('.repairs');
  if (panel?.dataset.fight !== job.fightId) return;
  const meter = panel.querySelector('output');
  if (meter && meter.dataset.done !== String(job.count)) {
    meter.dataset.done = String(job.count);
    meter.textContent = count(job);
    panel.style.setProperty('--done', String(job.count / rows.length));
    panel.querySelectorAll('li').forEach((li, i) => {
      li.classList.toggle('mended', !!rows[i].done);
      li.querySelector('button').setAttribute('aria-label', description(rows[i]));
    });
  }
  if (job.open) {
    if (!job.lights) { job.lights = new Lights(work); job.lights.view = stage.view; }
    const which = job.focus ? [job.focus] : rows.filter((r) => !r.done);
    job.lights.show(which);
  }
}

export function repairs(app) {
  let timer = null;
  function look() {
    for (const [id, job] of jobs) {
      const a = app.agent(id);
      if (!a?.robotId || a.status === 'gone' || a.status === 'fighting' || (a.damage && a.damage.fightId !== job.fightId)) {
        if (job.work && a?.status === 'fighting' && !job.cleaned) job.work.stage.now();
        listen(job, null, false); dark(job);
        jobs.delete(id);
      } else if (!a.damage) {
        // The same design handed in again can have exactly the same revision and robot id.
        job.submitted = true;
        if (!job.work) jobs.delete(id);
      }
    }
    for (const a of state.agents) {
      if (!a.damage || a.status === 'gone' || jobs.has(a.id)) continue;
      const job = { id: a.id, ...a.damage, count: 0, open: false };
      jobs.set(a.id, job);
      read(job);
    }
    if (jobs.size && !timer) timer = setInterval(update, 125);
    if (!jobs.size) { clearInterval(timer); timer = null; }
    update();
  }
  function update() {
    for (const job of jobs.values()) tend(app, job);
  }
  on(look);
}

const count = (job) => `${job.count} of ${job.rows.length} mended`;
const fact = (row) => {
  const { t, why, hit } = row;
  const when = `${(hit?.t ?? t).toFixed(2)} s`;
  if (!hit) return `${why} · ${when}`;
  return `${why} · ${hit.with ? hit.with + ', ' : ''}${Math.round(hit.J).toLocaleString('en-US')} J at ${when}`;
};
const description = (r) => `${r.label}, ${fact(r)}${r.done ? ', mended' : ''}`;
export const repairKey = (id) => {
  const job = jobs.get(id);
  return job && [job.fightId, job.failed, job.rows?.length, job.open, job.submitted].join('/');
};

export function report(app, a) {
  const job = jobs.get(a.id);
  if (!job) return null;
  if (job.failed) return note('The recording is missing. The damage could not be shown.');
  const { rows } = job;
  if (!rows) return note('Reading the damage from the fight.');
  if (!rows.length) return note('Nothing broke in the last fight.');
  const toggle = link(job.open ? 'Hide the damage' : 'Show the damage', () => {
    job.open = !job.open;
    job.focus = null;
    if (!job.open) dark(job);
    around(app, a);
    changed();
  });
  toggle.setAttribute('aria-expanded', String(job.open));
  const select = (r) => {
    job.focus = job.focus === r ? null : r;
    const id = job.focus && mark(job.focus);
    if (!id || !job.work?.stage.view.items.has(id)) around(app, a);
    else app.show(`bench/${a.bench}`, { key: app.keyOf(a), ids: [id], least: app.room.out ? 1.7 : 0.18, el: 29, fill: 0.55, ms: 820 });
    app.leaf.querySelectorAll('.repairs li button').forEach((b, i) => b.setAttribute('aria-pressed', String(job.focus === rows[i])));
    app.redraw();
  };
  const list = job.open && h('ol', {}, rows.map((r, i) => h('li', { className: r.done ? 'mended' : '' },
    h('button', { type: 'button', onclick: () => select(r), 'aria-label': description(r), 'aria-pressed': String(job.focus === r) },
      h('span', {}, String(i + 1)), h('b', {}, Cap(r.label)), h('small', {}, fact(r))))));
  return h('section', { className: 'repairs', 'data-fight': job.fightId, style: `--done: ${job.count / rows.length}` },
    h('div', {}, h('output', { 'aria-live': 'polite' }, count(job)), toggle), h('i', {}), list);
}

export function pointToDamage(app, ink, a, key, k) {
  const job = jobs.get(a.id);
  if (!job?.open || !job.focus) return;
  const id = mark(job.focus);
  if (id && job.work?.stage.view.items.has(id)) wrong(app, ink, key, [id], job.rows.indexOf(job.focus) + 1, k, { missing: !job.focus.done && job.focus.lost });
}
