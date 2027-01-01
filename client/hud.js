// What is written over the picture: two title blocks with a drawing of each machine, the clock, facts on leader lines where they happened, and a ruler to move along the fight.
//
// Callouts: whatever breaks on one machine within a third of a second is one callout. The tape already knows all of it, so the callout is
// put together when the first of it happens: the biggest thing is the headline, a number goes under it, the rest is counted.
import { Vector3 } from 'three';
import { Bill, BILL_STYLE } from './box/bill.js';
import { drawing, el, svg } from './box/plan.js';
import { dye, FACE } from './box/type.js';
import { chief, decided, friendly, nameOf, tell } from './look/names.js';
import { blowOf } from '../sim/scale.js';
import { lay, lies } from './why.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const thousands = (x) => Math.round(x).toLocaleString('en-US'), joules = (J) => `${thousands(J >= 1000 ? Math.round(J / 10) * 10 : J)} J`;
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const capital = (s) => s.replace(/^[a-z]/, (c) => c.toUpperCase()), many = (n, one) => `${n} ${one}${n > 1 ? 's' : ''}`;
const TOGETHER = 0.32;                                      // s: what happens within this is one callout
const TRIVIA = 76, BIG = 240;                               // weights of tell(): below the first it is told only when nothing else is, above the second it silences trivia

const STYLE = () => `
.kh { position: absolute; inset: 0; pointer-events: none; color: #e8ebee; font: 500 clamp(13px, 1.02vw, 24px)/1.25 ${FACE}; overflow: hidden; user-select: none; -webkit-user-select: none; font-variant-numeric: tabular-nums; }
.kh .steel { box-sizing: border-box; background: #262c80 url(${dye()}) 0 0/700px 260px; outline: 1px solid rgb(232 235 238 / .8); outline-offset: -.36em; box-shadow: 0 .1em .7em rgb(4 5 16 / .5); }
.kh-side { position: absolute; top: 1.1em; width: clamp(16em, 26em, 36vw); display: grid; grid-template-columns: 7.4em 1fr; gap: 0 1em; padding: .8em 1.1em .75em .95em; opacity: 0; transition: opacity .5s; }
.kh-side.b { right: 1.2em; grid-template-columns: 1fr 7.4em; padding: .8em .95em .75em 1.1em; } .kh-side.a { left: 1.2em; }
.kh.on .kh-side, .kh.on .kh-clock { opacity: 1; }
.kh-side svg { width: 7.4em; height: 5.6em; overflow: visible; align-self: center; } .kh-side.b svg { order: 2; }
.kh-side svg path { vector-effect: non-scaling-stroke; stroke: #e8ebee; stroke-width: 1; stroke-opacity: .74; fill: #ff4a2a; fill-opacity: 0; stroke-linejoin: round; transition: fill-opacity .35s, stroke-opacity .4s; }
.kh-side svg path.dead { stroke: #ff7a5c; stroke-opacity: 1; } .kh-side svg path.lost { stroke-dasharray: 2 4; stroke-opacity: .42; fill-opacity: 0 !important; } .kh-side svg path.now { fill: #fff; fill-opacity: 1 !important; transition: none; }
.kh h2 { font: 700 1.5em/1.02 ${FACE}; margin: 0; letter-spacing: -.005em; overflow-wrap: anywhere; } .kh-side h2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kh-side.b .words { text-align: right; } .words { min-width: 0; }
.kh-by { opacity: .84; font-size: .92em; margin-top: .1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 1px; } .kh-mark { display: inline-block; width: .72em; height: .72em; margin-right: .42em; background: var(--paint); box-shadow: 0 0 0 1px rgb(232 235 238 / .8); }
.kh-gauge { position: relative; margin-top: .45em; font-size: .86em; line-height: 1.15; height: 1.75em; } .kh-gauge span { position: absolute; left: 0; top: 0; white-space: nowrap; } .kh-gauge span + span { left: auto; right: 0; }
.kh-gauge i { position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: rgb(232 235 238 / .5); } .kh-gauge b { position: absolute; left: 0; bottom: -1px; height: 3px; width: 100%; background: #e8ebee; transform-origin: 0 50%; } .kh-side.b .kh-gauge b { transform-origin: 100% 50%; }
.kh-count { position: absolute; top: calc(100% + .5em); left: 0; display: flex; align-items: center; gap: .7em; padding: .5em .95em .42em; font-weight: 600; white-space: nowrap; } .kh-side.b .kh-count { left: auto; right: 0; }
.kh-count span { display: flex; gap: .24em; } .kh-count i { width: .3em; height: 1em; background: rgb(232 235 238 / .24); } .kh-count i.on { background: #ff6a4a; }
.kh .kh-clock { outline-offset: -.17em; position: absolute; top: .58em; left: 50%; transform: translateX(-50%); padding: .36em .9em .3em; opacity: 0; transition: opacity .5s; font: 700 1.9em/1 ${FACE}; min-width: 4em; text-align: center; }
.kh-says { position: absolute; top: 11em; max-width: 25em; font-size: 1.06em; font-weight: 500; text-shadow: 0 0 .5em #05060c, 0 0 .2em #05060c; opacity: 0; transition: opacity .25s; text-wrap: balance; } .kh-says.a { left: 1.9em; } .kh-says.b { right: 1.9em; text-align: right; } .kh-says.show { opacity: 1; } .kh-says.down { top: 13.6em; }
.kh-lines { position: absolute; inset: 0; width: 100%; height: 100%; } .kh-lines path { fill: none; stroke: #e8ebee; stroke-width: 1.5; } .kh-lines circle { fill: none; stroke: #e8ebee; stroke-width: 1.5; }
.kh-note { position: absolute; left: 0; top: 0; padding: .42em .8em .36em; font-weight: 500; font-size: 1.1em; line-height: 1.24; background: #262c80 url(${dye()}) -40px -60px; border-bottom: 1.5px solid #e8ebee; max-width: 23em; width: max-content; box-sizing: border-box; text-wrap: balance; }
.kh-note strong { font: 700 1.32em/1.08 ${FACE}; display: block; } .kh-note.figure strong { font-size: 1.75em; } .kh-note p { margin: .1em 0 0; } .kh-note em { display: none; font-style: normal; font-weight: 600; font-size: .84em; opacity: .85; } .kh-note.away em { display: block; }
.kh-name { position: absolute; left: 0; top: 0; font-weight: 700; font-size: 1.12em; line-height: 1; white-space: nowrap; text-shadow: 0 0 .5em #05060c, 0 0 .2em #05060c; opacity: 0; transition: opacity .4s; } .kh-name::after { content: ""; display: block; margin: .3em auto 0; width: 0; border: .42em solid transparent; border-top: .56em solid var(--paint); border-bottom: 0; filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 3px #05060c); } .kh-name.show { opacity: 1; } .kh-name.plate span { display: block; background: var(--paint); color: #14172e; text-shadow: none; padding: .24em .5em .16em; }
.kh-big { position: absolute; inset: 0 0 14vh; display: grid; place-content: center; justify-items: center; text-align: center; font: 800 min(26vh, 22vw)/.9 ${FACE}; text-shadow: 0 0 .12em rgb(6 8 26 / .7); } .kh-big small { font: 600 clamp(17px, 1.7vw, 32px)/1.2 ${FACE}; text-shadow: 0 0 .6em #05060c, 0 0 .2em #05060c; margin-top: .4em; } .kh-big.low { bottom: 0; align-content: end; padding-bottom: 5vh; font-size: min(15vh, 16vw); }
.kh-title { position: absolute; bottom: 9vh; padding: 1.3em 1.7em 1.25em; width: 38em; max-width: 92vw; opacity: 0; transition: opacity .35s, bottom .35s; } .kh-title.a { left: 4vw; } .kh-title.b { right: 4vw; } .kh-title.show { opacity: 1; } .kh.near .kh-title { bottom: calc(var(--hand, 5em) + 2em); } .kh-title h2 { font-size: 3.3em; font-weight: 800; }
.kh-title dl { display: grid; grid-template-columns: repeat(5, auto); justify-content: space-between; margin: 1em 0 0; border-top: 1px solid rgb(232 235 238 / .8); padding-top: .55em; } .kh dt { font-size: .86em; opacity: .84; } .kh dd { margin: 0; font-weight: 700; font-size: 1.28em; white-space: nowrap; } .kh dl div { padding-right: .8em; }
[data-place='result'] .kh :is(.kh-card, .kh-tag, .kh-hand, .kh-rule, .kh-note, .kh-lines, .kh-back, .kh-name) { visibility: hidden; } .kh-card { position: absolute; left: 50%; bottom: 8vh; transform: translateX(-50%); width: 46em; max-width: 92vw; padding: 1.5em 1.9em 1.5em; } .kh-card h2 { font-size: 3.1em; font-weight: 800; } .kh-card > p { margin: .35em 0 0; font-size: 1.16em; } .kh-card table { width: 100%; border-collapse: collapse; margin-top: 1em; } .kh-card th, .kh-card td { text-align: right; padding: .3em 0 .26em; border-top: 1px solid rgb(232 235 238 / .55); font-weight: 500; } .kh-card th:first-child, .kh-card td:first-child { text-align: left; } .kh-card thead th { border: 0; font-weight: 700; padding-left: 1em; } .kh-card td { font-weight: 700; } .kh-card td:first-child { font-weight: 500; }
.kh-tag { position: absolute; left: 50%; top: 4.4em; transform: translateX(-50%); font: 700 1.35em/1.2 ${FACE}; padding: .42em 1em .36em; white-space: nowrap; }
.kh-wait { position: absolute; left: 0; right: 0; bottom: 12vh; text-align: center; font-size: 1.25em; font-weight: 600; text-shadow: 0 0 .5em #05060c; }
.kh-hand { position: absolute; left: 1.6em; right: 1.6em; bottom: .9em; opacity: 0; transition: opacity .3s; } .kh.near .kh-hand, .kh-hand:focus-within { opacity: 1; } .kh.near .kh-hand *, .kh-hand:focus-within * { pointer-events: auto; } .kh.near .kh-wait { bottom: calc(12vh + 3em); }
.kh-hand nav { display: flex; gap: .4em 1.7em; justify-content: flex-end; align-items: baseline; flex-wrap: wrap; text-shadow: 0 0 .5em #05060c, 0 0 .18em #05060c; } .kh-hand nav span { display: flex; gap: .85em; } .kh .kh-leave { margin-right: auto; }
.kh button { all: unset; cursor: pointer; font: 600 1.06em/1.5 ${FACE}; padding: .1em 0; border-bottom: 1.5px solid transparent; } .kh button:hover, .kh button[aria-pressed=true] { border-bottom-color: #e8ebee; } .kh button:focus-visible { outline: 2px solid #fff; outline-offset: .3em; }
.kh-rule { position: relative; height: 3.3em; margin-top: .3em; cursor: pointer; touch-action: none; } .kh-rule svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; filter: drop-shadow(0 0 2px #05060c); } .kh-rule path { vector-effect: non-scaling-stroke; fill: none; stroke: #e8ebee; stroke-width: 1; } .kh-rule .hits { stroke-width: 2; } .kh-rule .done { stroke-width: 3; } .kh-rule .late { stroke-opacity: .4; }
.kh-rule b { position: absolute; top: .1em; bottom: .3em; width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 4px #05060c; left: 0; }
.kh-back { position: absolute; left: 50%; bottom: 5.8em; transform: translateX(-50%); padding: .5em 1.2em .42em; } .kh-back button { pointer-events: auto; } .kh [hidden] { display: none !important; }
@media (max-width: 760px) {
  .kh { font-size: 11px; } .kh-side { width: calc(50vw - .9em); grid-template-columns: 1fr !important; top: .6em; } .kh-side.a { left: .6em; } .kh-side.b { right: .6em; } .kh-side svg { width: 100%; height: 4.4em; order: 0 !important; margin-bottom: .4em; } .kh-side h2 { font-size: 1.35em; }
  .kh .kh-clock { top: auto; bottom: 4.6em; font-size: 1.6em; } .kh-says { top: 17em; max-width: 44vw; } .kh-says.down { top: 20em; } .kh-tag { top: 13em; } .kh-count { white-space: normal; } .kh-count i { width: .22em; } .kh-count span { gap: .18em; }
  .kh-big.low { padding-bottom: 130px; } .kh.near .kh-big.low { padding-bottom: 240px; }
  .kh-title { left: 4vw !important; right: 4vw !important; width: auto; bottom: 10.5em; } .kh-title dl { grid-template-columns: repeat(3, auto); gap: .6em; } .kh-title h2, .kh-card h2 { font-size: 2.3em; } .kh-card { bottom: 3em; }
  .kh-hand { left: 1.2em; right: 1.2em; bottom: calc(.6em + env(safe-area-inset-bottom)); } .kh-hand nav { font-size: 1.18em; gap: .2em 1.1em; justify-content: space-between; } .kh.near .kh-clock { bottom: 11em; } .kh-note { max-width: 17em; }
}
@media (max-height: 520px) { .kh { font-size: 11px; } .kh-title h2 { font-size: 2.3em; } .kh-title { bottom: 6.6em; } }
@media (prefers-reduced-motion: reduce) { .kh * { transition: none !important; } }
`;

export class Hud {
  constructor(arena) {
    this.arena = arena; this.notes = []; this.due = []; this.told = []; this.root = el('div', 'kh'); this.off = new AbortController();
    this.style = el('style'); this.style.textContent = STYLE() + BILL_STYLE(); this.root.append(this.style); arena.root.append(this.root);
    this.lines = svg('svg', { class: 'kh-lines' }); this.big = el('div', 'kh-big'); this.big.hidden = true; this.waiting = el('div', 'kh-wait'); this.waiting.setAttribute('role', 'status');
    this.clock = el('div', 'kh-clock steel'); this.tag = el('div', 'kh-tag steel', 'Again, slower'); this.tag.hidden = true; this.end = el('div', 'kh-card steel'); this.end.hidden = true;
    this.back = el('div', 'kh-back steel', button('Give the camera back', () => arena.director?.give())); this.back.hidden = true;
    this.root.append(this.lines, this.big, this.clock, this.tag, this.end, this.waiting, this.back); this.controls(); this.poster = new Bill(this.root);
    const signal = this.off.signal; arena.root.addEventListener('pointermove', () => this.near(), { signal }); arena.root.addEventListener('pointerdown', () => this.near(), { signal });
    addEventListener('keydown', (e) => {
      if (!arena.fighters || /input|textarea|select/i.test(e.target?.tagName ?? '')) return; const step = { ArrowLeft: -3, ArrowRight: 3 }[e.key];
      if (e.key === ' ' && e.target?.tagName !== 'BUTTON') { e.preventDefault(); this.toggle(); } else if (step) { e.preventDefault(); arena.seek(arena.t + step); this.near(); } else if (e.key === 'm') this.mute(); else if (e.key === 'c') arena.director?.mine ? arena.director.give() : arena.director?.take();
    }, { signal });
  }

  set(arena) {
    this.sides?.forEach((s) => { for (const e of [s.box, s.says, s.title, s.name]) e.remove(); });
    this.sides = arena.fighters.map((f, k) => this.block(f, k)); this.clear(); this.end.hidden = true; this.tag.hidden = true; this.wait(null); this.root.classList.remove('on'); this.ruled = -1; this.free = null;
  }

  // who meets whom, before there is anything to see. Nothing at all takes it away
  bill(sides, head) { this.poster.show(sides, head); }
  billRead() { return this.poster.read(); }

  // --- the two title blocks ----------------------------------------------------------------------------------------

  block(f, k) {
    const ab = k ? 'b' : 'a', m = f.model, by = f.about?.by, paint = paintOf(f), plan = drawing(m, k), box = el('section', `kh-side steel ${ab}`); box.setAttribute('aria-label', f.name);
    const words = el('div', 'words', el('h2', '', f.name), el('div', 'kh-by', el('span', 'kh-mark'), by ? `built by ${by}` : f.about?.model ?? ''));
    const dial = this.dial(f), battery = gauge('battery'); words.append(...[dial?.row, battery.row].filter(Boolean));
    const ticks = Array.from({ length: 10 }, () => el('i')), why = el('div', '', 'Not moving'), count = el('div', 'kh-count steel', why, el('span', '', ...ticks)); count.hidden = true; box.append(plan.svg, words, count);
    const fact = (name, value) => el('div', '', el('dt', '', name), el('dd', '', value)), says = el('div', `kh-says ${ab}`), name = el('div', `kh-name${this.arena.alike ? ' plate' : ''}`, el('span', '', f.name));
    const title = el('section', `kh-title steel ${ab}`, el('h2', '', f.name), el('div', 'kh-by', el('span', 'kh-mark'), by ? `built by ${by}` : ''),
      el('dl', '', m.mass ? fact('weight', `${m.mass.toFixed(2)} kg`) : null, m.price ? fact('cost', `$${thousands(m.price)}`) : null, fact('parts', String(m.items.length)), m.bolts?.length ? fact('screws', String(m.bolts.length)) : null, m.wires?.length ? fact('wires', String(m.wires.length)) : null));
    for (const e of [box, title, name]) e.style.setProperty('--paint', paint);
    for (const e of [name, box, title, says]) this.root.insertBefore(e, this.waiting);
    return { f, box, says, title, name, plan, dial, battery, packs: f.model.items.filter((i) => i.kind === 'battery').map((i) => i.id), count, why, ticks, quietAt: 0, most: 0 };
  }

  // The one thing besides the battery that says how dangerous this machine is right now: how fast its weapon turns, how much gas it has,
  // whether its spring is cocked. A machine with nothing of the kind has no dial.
  dial(f) {
    const { model: m } = f, drives = m.drives ?? [], linkOf = (k) => (typeof k === 'number' ? m.links[k] : m.links.find((l) => l.id === k)), driven = (l) => !drives.length || drives.some((d) => linkOf(d.to) === l && d.type !== 'spring' && d.type !== 'latch');
    const rotor = f.spins.filter((s) => !s.wheel && !s.walks && driven(s.link)).sort((a, b) => b.radius - a.radius)[0];
    if (rotor) {
      const g = gauge(nameOf(rotor.link.id, m)); let slow = null;
      return Object.assign(g, { update: (tape, t, state, always) => { const top = Math.max(tape.peak.get(rotor.name) ?? 1, 60), w = f.loose.has(rotor.k) || f.gone.has(rotor.name) ? 0 : Math.abs(f.turns(rotor.name).speed); slow = slow == null ? w : slow + (w - slow) * Math.min(1, always * 14); g.set(`${thousands(Math.round((slow * 9.5493) / 50) * 50)} rpm`, slow / top); } });
    }
    if (m.items.some((i) => i.kind === 'tank')) { const g = gauge('gas left'); return Object.assign(g, { update: (tape, t, state) => { if (state?.gas != null) g.set(state.gas < 0.02 ? 'empty' : state.bar ? `${Math.round(state.bar)} bar` : `${Math.round(state.gas * 100)}%`, state.gas); } }); }
    const latch = drives.find((d) => d.type === 'latch'), sprung = latch ? linkOf(latch.to) : m.items.some((i) => i.kind === 'spring') && m.items.some((i) => i.kind === 'latch' || /latch/.test(i.use ?? '')) ? m.links.find((l) => l.type === 'hinge' && l.limits) : null;
    if (sprung) {
      const g = gauge('spring'), body = f.bodies.find((b) => b.link === sprung), wide = Math.max(20, Math.abs((sprung.limits?.[1] ?? 90) - (sprung.limits?.[0] ?? 0)));
      return Object.assign(g, { update: (tape, t) => { const a = body && !f.loose.has(body.k) ? tape.turning(body.name, body.parent, sprung.axis ?? [0, 1, 0], t) : null; if (!a) return g.set('gone', 0); const open = Math.abs(wrapped(a[0]) * 57.2958); g.set(open < 6 ? 'cocked' : a[1] * Math.sign(wrapped(a[0])) < -0.05 ? 'being wound' : 'let go', 1 - open / wide); } });
    }
    return null;
  }

  hurt(side, id, much, { lost = false, dead = false } = {}, quiet) {
    const d = this.sides?.[side]?.plan.paths.get(id); if (!d) return;
    d.hurt = clamp(d.hurt + much); d.p.style.fillOpacity = (d.hurt * 0.88).toFixed(2); if (lost) d.p.classList.add('lost'); if (dead) d.p.classList.add('dead');
    if (!quiet) { d.p.classList.add('now'); setTimeout(() => d.p.classList.remove('now'), 90); }
  }

  // --- the course of the show ------------------------------------------------------------------------------------------

  wait(text) { this.waiting.textContent = text ?? ''; }
  busy(on) { if (on !== this.isBusy) { this.isBusy = on; this.wait(on ? 'The rest of the fight is still being worked out' : null); } }
  fail(text) { this.wait(text); }
  intro() { this.root.style.setProperty('--hand', `${this.hand.offsetHeight}px`); this.near(7000); }      // long enough to find out what can be pressed here; the name plates keep above it
  present(side) { this.sides.forEach((s, k) => s.title.classList.toggle('show', k === side)); this.root.classList.toggle('on', side == null); this.free = null; }
  number(n) { this.show(String(n), '', 0.92); }
  go() { this.present(null); this.show(null); }
  again() { this.end.hidden = true; this.tag.hidden = true; this.root.classList.add('on'); }
  replay(on, best) { this.tag.hidden = !on; if (on) this.end.hidden = true; this.clearNotes(); if (on) this.tag.textContent = best.J > 0 ? `Again, slower: ${joules(best.J)}` : 'Again, slower'; }
  camera(mine) { this.back.hidden = !mine; }
  paused(on) { this.play.textContent = on ? 'Play' : 'Pause'; this.near(); }
  cut() { for (const n of this.notes) n.x = null; }         // another camera: every label finds itself a new place

  show(text, small = '', seconds = 1, low = false) { this.big.replaceChildren(); this.big.hidden = !text; this.bigLow = low; if (!text) return; this.big.classList.toggle('low', low); this.big.append(el('div', '', text)); if (small) this.big.append(el('small', '', small)); this.bigLeft = seconds; }

  bell({ how, why }, name) { if (how === 'judges') this.show('Time', '', 1.4, true); else this.show('Knockout', name ? `${name} ${lay(why, 'was counted out')}` : 'Both are out', 2.4, true); }

  over(result) { const name = this.sides[result?.winner]?.f.name; this.show(null); this.wait(null); if (result) { this.end.replaceChildren(el('h2', '', name ? `${name} wins` : 'A draw'), el('p', '', this.reason(result))); this.end.hidden = false; } }
  reason(result) { return decided(this.sides.reduce((text, s) => friendly(text, s.f.model), result.say ?? ''), this.sides[result.winner]?.f.name); }

  card(result) {
    this.tag.hidden = true; if (!result) { this.end.hidden = true; return; } const names = this.sides.map((s) => s.f.name), table = el('table'), head = el('thead', '', el('tr', '', el('th', '', ''), ...names.map((n) => el('th', '', n)))), body = el('tbody'), row = (name, f) => { const v = [0, 1].map(f); if (v.every((x) => x == null)) return; body.append(el('tr', '', el('td', '', name), ...v.map((x) => el('td', '', x ?? '')))); }, s = result.stats ?? [], p = result.score ?? [];
    if (names.length > 1) { row('Energy put into the other machine', (k) => (s[k]?.dealtJ != null ? joules(s[k].dealtJ) : null)); row('Biggest hit', (k) => (s[k]?.biggest?.J ? joules(s[k].biggest.J) : null)); row('Pieces lost', (k) => (s[k]?.lost ? String(s[k].lost.length) : null)); row('Judges', (k) => (p[k]?.total != null ? String(Math.round(p[k].total * 10) / 10) : null)); }
    table.append(head, body); this.end.replaceChildren(el('h2', '', names[result.winner] ? `${names[result.winner]} wins` : 'A draw'), el('p', '', this.reason(result)), body.children.length ? table : null); this.end.hidden = false;
  }

  clear() { this.clearNotes(); this.sides?.forEach((s) => { for (const d of s.plan.paths.values()) { d.hurt = 0; d.p.style.fillOpacity = 0; d.p.classList.remove('lost', 'dead'); } s.says.classList.remove('show'); s.most = 0; }); this.show(null); }
  clearNotes() { this.notes.forEach((n) => n.drop()); this.notes = []; this.due = []; this.told = [-1, -1]; this.lately = new Map(); this.bigAt = -9; this.lastAt = -9; }

  // The part of the picture that no plate covers, −1..1 across and up. The camera keeps the machines in it
  room() {
    if (this.free && this.freeFor === `${this.arena.wide}x${this.arena.high}`) return this.free; this.freeFor = `${this.arena.wide}x${this.arena.high}`;
    const H = this.arena.high || 1, foot = Math.max(...(this.sides ?? []).map((s) => s.box.offsetTop + s.box.offsetHeight), 0), narrow = this.arena.wide < this.arena.high;
    return (this.free = { x0: -0.9, x1: 0.9, y0: narrow ? -0.72 : -0.84, y1: clamp(1 - (2 * foot) / H - 0.05, 0.25, 0.86) });
  }

  // --- facts ------------------------------------------------------------------------------------------------------------

  event(e, quiet) {
    const side = e.side ?? e.on, s = this.sides?.[side];
    if (e.e === 'hit' && s && e.item) this.hurt(side, e.item, clamp((e.J / 1300) * (e.how === 'bite' || e.how === 'pierce' ? 1 : 0.5)), {}, quiet || e.J < 40);
    if (e.e === 'cut') this.hurt(side, e.item, clamp((e.lost ?? 0.5) * 0.05, 0.04, 0.5), {}, true);
    if (e.e === 'off') for (const id of e.items) this.hurt(side, id, 0, { lost: true }, quiet);
    if (e.e === 'dead' || e.e === 'fire') this.hurt(side, e.item, 0.4, { dead: true }, quiet);
    if (e.e === 'hurt' && s) this.hurt(side, e.item, 0.3, {}, quiet);
    if (e.e === 'hit' && s) s.most = Math.max(s.most, e.J);
    if (quiet) return;
    if (e.e === 'count') { if (this.arena.phase !== 'replay' && e.n > 4) this.show(String(e.n), `${s?.f.name ?? ''} ${lies(e.why)}`, 1.0, true); }
    else if (e.e === 'bell') { if (this.arena.phase !== 'replay') this.bell(e, s?.f.name); }
    else if (e.e === 'ref') { this.wait(e.say); this.waitLeft = 3; }
    else if (e.e === 'say') { if (s) { s.says.textContent = `“${e.text}”`; s.says.classList.add('show'); s.quietAt = Math.max(2.8, e.text.split(' ').length * 0.34); } }
    else if (s && e.t > this.told[side]) this.gather(side, e.t);
  }

  // Everything that happens to this machine from t on for a third of a second, as one callout
  gather(side, t) {
    const { f } = this.sides[side], list = [], hits = [], until = t + TOGETHER;
    for (const e of this.arena.tape.events) {
      if (e.t < t - 1e-6) continue; if (e.t > until) break; if ((e.side ?? e.on) !== side) continue;
      if (e.e === 'hit') { if (this.worth(side, e)) hits.push(e); continue; }
      const told = tell(e, f.model); if (told) list.push({ ...told, e });
    }
    const hit = hits.reduce((a, e) => (!a || e.J > a.J ? e : a), null), lines = this.merge(list, t); if (!lines.length && !hit) return;
    this.told[side] = until; const top = lines[0], when = top?.e.t ?? hit.t, weight = Math.max(top?.weight ?? 0, hit ? 150 + hit.J * 0.3 : 0);
    for (const l of lines) this.lately.set(`${side}:${l.key}`, { t, weight: l.weight }); if (weight > BIG) this.bigAt = until; this.lastAt = until;
    const made = top ? { head: top.head, rows: this.under(lines, hit, side), anchor: this.anchor(top.e, f) } : { head: joules(hit.J), figure: true, rows: [{ t: hit.t, text: this.blow(side, hit) }], anchor: this.anchor(hit, f) };
    this.due.push({ ...made, side, t: when, weight });
  }

  worth(side, e) { const mech = this.arena.director?.kind === 'mech', least = mech ? blowOf(Math.min(...this.arena.fighters.map((f) => f.model.mass || 13.6))) : 130 * this.arena.scale ** 2; if (mech) return e.J >= least && e.by != null; return e.J >= Math.max(least, this.sides[side].most * 0.16) && (e.by != null || e.J >= least * 2.5); }

  // One line for one thing: what is told twice (its shaft broke, so the wheel is off) keeps the bigger news and takes the reason from the other.
  // Leads torn out of something that came off are counted with it, several wires as one
  merge(list, t) {
    const kept = new Map(), wires = [];
    for (const l of list.sort((a, b) => b.weight - a.weight)) {
      if (l.e.e === 'wire') { wires.push(l); continue; } const same = kept.get(l.key); if (!same) { kept.set(l.key, l); continue; }
      if (!same.why && l.e.e !== same.e.e) same.why = l;
    }
    const lines = [...kept.values()], off = lines.find((l) => l.e.e === 'off' || l.e.e === 'split'), torn = off ? wires.filter((w) => w.e.why === 'pulled') : [], other = wires.filter((w) => !torn.includes(w));
    if (torn.length) off.torn = torn.length;
    if (other.length) { const [first, ...rest] = other; lines.push(rest.length ? { ...first, head: `${first.head}, ${many(rest.length, 'wire')} more`, weight: first.weight + rest.length * 25 } : first); }
    const big = Math.abs(t - this.bigAt) < 1.6 || lines.some((l) => l.weight > BIG), calm = t - this.lastAt > 3;
    return lines.filter((l) => { const before = this.lately.get(`${this.sideOf(l.e)}:${l.key}`); if (l.weight < TRIVIA && (big || !calm)) return false; return !(before && t - before.t < 7 && l.weight < before.weight * 1.5 && l.e.e !== 'off' && l.e.e !== 'fire'); }).sort((a, b) => b.weight - a.weight);
  }
  sideOf(e) { return e.side ?? e.on; }

  under([top, ...rest], hit, side) {                        // what goes below the headline: a number first
    const rows = [], put = (t, text) => { if (text) rows.push({ t, text: capital(text) }); }, more = rest.length > 2 ? rest.slice(1) : [];
    if (top.why) { const same = top.why.head.toLowerCase().split(' '), own = top.head.toLowerCase().split(' '); let k = 0; while (same[k] && same[k] === own[k]) k++; put(top.why.e.t, [same.slice(k).join(' '), top.why.fact].filter(Boolean).join(': ')); }
    else if (top.fact) put(top.e.t, top.fact); else if (hit) put(hit.t, `${joules(hit.J)}${hit.with && hit.by != null && hit.by !== side ? ` from the ${nameOf(hit.with, this.sides[hit.by]?.f.model)}` : ''}`);
    if (top.torn) put(top.e.t, `${many(top.torn, 'wire')} torn out with it`);
    for (const l of more.length ? rest.slice(0, 1) : rest) put(l.e.t, l.head);
    if (more.length) put(more.at(-1).e.t, `and ${more.length} more things`);
    return rows;
  }

  blow(side, e) {
    const m = this.sides[side].f.model, item = nameOf(e.item, m) || 'it'; if (e.how === 'floor') return capital(`${item} hits the floor`); if (e.how === 'wall') return capital(`${item} hits the wall`);
    return capital(e.with && e.by != null ? `${nameOf(e.with, this.sides[e.by]?.f.model)} into ${item}` : item);
  }

  // Where the leader line starts: { own: item it moves with, local: m in that item's frame }
  anchor(e, f) {
    const id = e.e === 'off' ? chief(e.items, f.model) ?? f.model.items.find((i) => `${f.side}:${f.links[i.link]?.id}` === e.body)?.id : e.item, own = f.built.byId.has(id) ? id : null;
    if (e.e === 'hit') { const local = f.struckAt(own, e.at, this.arena.tape, e.t); return local ? { own, local } : { own, world: e.at }; } if (e.at) return { own, local: new Vector3().fromArray(e.at).multiplyScalar(0.001) };
    return { own, local: own ? f.built.byId.get(own).centre.clone() : new Vector3().copy(f.com) };
  }

  // Shows a callout whose moment has come. In slow motion the lines below follow one by one, when it is their turn
  raise({ side, head, rows, figure, anchor, weight }) {
    const { f } = this.sides[side], mine = this.notes.filter((n) => n.side === side);
    if (mine.length > 1) { const old = mine.reduce((a, b) => (b.weight - b.age * 160 < a.weight - a.age * 160 ? b : a)); if (old.weight > weight * 1.4 && old.age < 1.4) return; old.drop(); this.notes.splice(this.notes.indexOf(old), 1); }
    const local = anchor.local ?? new Vector3().fromArray(anchor.world).applyMatrix4(inverseOf(f, anchor.own)), box = el('div', `kh-note${figure ? ' figure' : ''}`, el('em', '', f.name), el('strong', '', head)), path = svg('path'), ring = svg('circle', { r: 4.5 });
    this.lines.append(path, ring); this.root.insertBefore(box, this.big); const words = [head, ...rows.map((r) => r.text)].join(' ').split(' ').length;
    this.notes.push({ side, item: anchor.own, f, local, box, path, ring, weight, rows: [...rows], age: 0, left: clamp(1.5 + words * 0.24, 2.4, 5), x: null, w: 0, drop() { box.remove(); path.remove(); ring.remove(); } });
  }

  // where a machine is on the screen (px)
  covers(f) {
    const { arena } = this, W = arena.wide, H = arena.high; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const list = []; f.units.forEach((_, k) => f.outline(arena.tape, arena.t, list, k));
    for (const c of list) { _p.copy(c).project(arena.camera); if (_p.z > 1) continue; const x = (_p.x * 0.5 + 0.5) * W, y = (0.5 - _p.y * 0.5) * H; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }

  placeNotes(t, real) {
    const { arena } = this, W = arena.wide, H = arena.high, em = parseFloat(getComputedStyle(this.root).fontSize), top = ((1 - this.room().y1) / 2) * H - em * 0.4, low = H - (this.root.classList.contains('near') ? 7 : 2) * em, taken = [];
    while (this.due.length && this.due[0].t <= t + 1e-6) this.raise(this.due.shift());
    this.notes = this.notes.filter((n) => { n.age += real; n.left -= real; if (n.left <= 0) n.drop(); return n.left > 0; }); if (!this.notes.length && !this.sides.some((s) => s.named)) return;
    const solid = arena.fighters.map((f) => this.covers(f)); this.nameTags(solid, W, top);       // the machines themselves stay in the clear
    const over = (a, b, gap = 0) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y, hides = (r) => solid.reduce((sum, s) => sum + (s ? Math.max(0, Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x)) * Math.max(0, Math.min(r.y + r.h, s.y + s.h) - Math.max(r.y, s.y)) : 0), 0);
    for (const n of this.notes) {
      while (n.rows.length && n.rows[0].t <= t + 1e-6) { n.box.append(el('p', '', n.rows.shift().text)); n.w = 0; n.left = Math.max(n.left, 1.9); }
      const node = n.item ? n.f.built.byId.get(n.item).node : n.f.built.linkNodes[0]; node.updateWorldMatrix(true, false); _p.copy(n.local).applyMatrix4(node.matrixWorld).project(arena.camera); const ax = (_p.x * 0.5 + 0.5) * W, ay = (0.5 - _p.y * 0.5) * H, seen = _p.z < 1 && ax > 0 && ax < W && ay > 0 && ay < H;
      const led = seen && !n.far; if (n.away !== !led) { n.away = !led; n.box.classList.toggle('away', n.away); n.w = 0; }                       // out of the picture, or flown off across it: say to whom instead of pointing
      if (!n.w) { n.w = n.box.offsetWidth; n.h = n.box.offsetHeight; }
      // Beside the machine it belongs to, near the place, covering as little of either as can be. A label that has a place keeps it until it is really in the way
      const cost = (x, y) => { const r = { x, y, w: n.w, h: n.h }; if (x < em || y < top || x + n.w > W - em || y + n.h > low || taken.some((o) => over(r, o, 10))) return 1e9; const cx = clamp(ax, x, x + n.w), cy = clamp(ay, y, y + n.h); return Math.hypot(cx - ax, cy - ay) / em + (hides(r) / (n.w * n.h)) * 60 + (n.x == null ? 0 : (Math.hypot(x - n.x, y - n.y) / em) * 0.6); };
      if (n.x == null || (n.stay = (n.stay ?? 0) - real) <= 0) {
        let best = n.x == null ? 1e8 : cost(n.x, n.y) - 14, at = null; n.stay = 0.25;
        for (const dx of [5, 9, 14, 20, 28, 38]) for (const way of [1, -1]) for (const dy of [-22, -16, -11, -6, -1, 4, 9, 15]) { const x = way > 0 ? ax + dx * em : ax - dx * em - n.w, y = ay + dy * em - n.h / 2, c = cost(x, y); if (c < best) { best = c; at = [x, y]; } }
        if (!at && n.x == null) at = this.shelf(ax < W / 2, n, em, top, low, W, taken, over) ?? [clamp(ax + 5 * em, em, W - n.w - em), clamp(ay - 10 * em, top, Math.max(top, low - n.h))];
        if (at) { n.to = at; if (n.x == null) [n.x, n.y] = at; }
      }
      if (n.to) { const k = Math.min(1, real * 7); n.x += (n.to[0] - n.x) * k; n.y += (n.to[1] - n.y) * k; }
      taken.push(n); const fade = clamp(n.left * 4) * clamp(n.age * 12), right = n.x > ax, foot = n.y + n.h, x0 = right ? n.x : n.x + n.w, bend = right ? x0 - 16 : x0 + 16, len = Math.hypot(bend - ax, foot - ay) || 1; n.far = len > H * (n.far ? 0.24 : 0.32); const sx = ax + ((bend - ax) / len) * 4.5, sy = ay + ((foot - ay) / len) * 4.5;
      n.box.style.transform = `translate(${n.x.toFixed(1)}px, ${n.y.toFixed(1)}px)`; n.box.style.opacity = fade; n.path.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)}L${bend.toFixed(1)} ${(foot - 0.75).toFixed(1)}L${x0.toFixed(1)} ${(foot - 0.75).toFixed(1)}`); n.ring.setAttribute('cx', ax.toFixed(1)); n.ring.setAttribute('cy', ay.toFixed(1)); n.path.style.opacity = n.ring.style.opacity = led ? fade : 0;        // a ring without its line says nothing
    }
  }

  // the edge of the screen, one under the other
  shelf(left, n, em, top, low, W, taken, over) { for (const l of [left, !left]) for (let y = top + 2; y + n.h < low; y += 12) { const x = l ? em * 2 : W - n.w - em * 2; if (!taken.some((o) => over({ x, y, w: n.w, h: n.h }, o, 10))) return [x, y]; } return null; }

  // Names over the machines: while everybody finds out who is who, and all the time when both wear the same paint
  nameTags(solid, W, top) {
    this.sides.forEach((s, k) => {
      const r = solid[k], show = s.named && r && r.x + r.w > 0 && r.x < W && r.y > 0; s.name.classList.toggle('show', !!show); if (!show) return;
      const w = (s.nameWide ??= s.name.offsetWidth), h = (s.nameHigh ??= s.name.offsetHeight); let x = clamp(r.x + r.w / 2 - w / 2, 4, W - w - 4), y = Math.max(top, r.y - h - 6); const o = solid[1 - k];
      if (o && k && y + h > o.y && y < o.y + o.h && x + w > o.x && x < o.x + o.w) y = Math.max(top, Math.min(r.y, o.y) - h * 2.2 - 6);
      s.name.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }

  // --- the viewer's hand -------------------------------------------------------------------------------------------------

  controls() {
    const { arena } = this, speeds = [[0.5, '½ speed'], [1, 'Full speed'], [2, 'Double']]; this.play = button('Pause', () => this.toggle()); this.quiet = button('Sound off', () => this.mute());
    this.rates = speeds.map(([x, name]) => { const b = button(name, () => { arena.speed = x; this.rates.forEach((r, k) => r.setAttribute('aria-pressed', speeds[k][0] === x)); }); b.setAttribute('aria-pressed', x === 1); return b; });
    this.rule = el('div', 'kh-rule'); this.rule.setAttribute('role', 'slider'); this.rule.tabIndex = 0; this.rule.setAttribute('aria-label', 'Time'); this.head = el('b'); const s = (this.scale = svg('svg', { viewBox: '0 0 1000 40', preserveAspectRatio: 'none' })); this.marks = { base: svg('path'), hits: svg('path', { class: 'hits' }), done: svg('path', { class: 'done' }), late: svg('path', { class: 'late' }) }; s.append(...Object.values(this.marks)); this.rule.append(s, this.head);
    let held = false; const to = (e) => { const r = this.rule.getBoundingClientRect(); arena.seek(clamp((e.clientX - r.left) / r.width) * this.long()); }; this.rule.addEventListener('pointerdown', (e) => { held = true; this.rule.setPointerCapture(e.pointerId); to(e); }); this.rule.addEventListener('pointermove', (e) => { if (held) to(e); }); this.rule.addEventListener('pointerup', () => { held = false; });
    this.hand = el('div', 'kh-hand', el('nav', '', arena.onLeave && Object.assign(button(arena.back, () => arena.onLeave()), { className: 'kh-leave' }), this.play, el('span', '', ...this.rates), this.quiet, button('Skip to the result', () => arena.skip())), this.rule); this.root.append(this.hand);
  }

  toggle() { this.arena.pause(); }
  mute() { const on = this.arena.sound.mute(); this.quiet.textContent = on ? 'Sound on' : 'Sound off'; }
  near(ms = 2600) { const until = performance.now() + ms; this.root.classList.add('near'); if (until < this.nearTo) return; this.nearTo = until; clearTimeout(this.nearly); this.nearly = setTimeout(() => { this.nearTo = 0; if (!this.arena.paused) this.root.classList.remove('near'); }, ms); }
  long() { const t = this.arena.tape; return t.ended ? Math.max(t.length, 0.1) : Math.max(t.until, this.arena.head?.seconds ?? 60); }

  measure() {                                               // a steel rule: a tick a second, a longer one every five, and a spike where it hurt
    const { tape } = this.arena, long = this.long(), key = Math.round(long * 10) + tape.events.length * 1e5 + Math.floor(tape.until * 2) * 7; if (this.ruled === key) return; this.ruled = key;
    let base = 'M0 34H1000', hits = '', late = ''; for (let k = 0; k <= long; k++) { const x = ((k / long) * 1000).toFixed(1), d = `M${x} 34V${k % 10 ? (k % 5 ? 30 : 27) : 23}`; if (k <= tape.until + 1) base += d; else late += d; }
    const most = Math.max(200, ...tape.events.filter((e) => e.e === 'hit').map((e) => e.J)); for (const e of tape.events) if (e.e === 'hit' && e.on != null && e.J > most * 0.05) hits += `M${((e.t / long) * 1000).toFixed(1)} 34V${(34 - 31 * Math.sqrt(e.J / most)).toFixed(1)}`;
    this.marks.base.setAttribute('d', base); this.marks.hits.setAttribute('d', hits); this.marks.late.setAttribute('d', late || 'M0 0');
  }

  update(t, real, always) {
    const { arena } = this, { tape } = arena; if (!this.sides) return;
    if (this.bigLeft > 0) { this.bigLeft -= real; if (this.bigLeft <= 0) this.big.hidden = true; } if (this.waitLeft > 0) { this.waitLeft -= real; if (this.waitLeft <= 0) this.wait(null); }
    const text = clock(Math.max(0, (arena.head.seconds ?? 0) - Math.min(t, tape.bell ?? t))); if (this.clock.textContent !== text) this.clock.textContent = text;
    const now = tape.gauge(t), both = this.sides.length > 1, fighting = arena.phase === 'fight' || (arena.phase === 'intro' && this.root.classList.contains('on'));
    this.sides.forEach((s, k) => {
      if (s.quietAt > 0) { s.quietAt -= real; if (s.quietAt <= 0) s.says.classList.remove('show'); }
      s.named = both && fighting && (arena.alike || t < 3.5); if (!s.named) s.name.classList.remove('show');
      s.dial?.update(tape, t, now?.[k], always);
      const c = now?.[k]?.charge, lost = s.packs.length && s.packs.every((id) => { const pack = s.f.built.byId.get(id); return !pack || pack.gone || !s.f.built.linkNodes.includes(pack.node.parent); }); if (c != null) s.battery.set(lost ? 'torn out' : `${Math.round(clamp(c) * 100)}%`, lost ? 0 : c);
      this.counting(s, arena.phase === 'fight' ? now?.[k]?.count ?? 0 : 0);
    });
    if (this.root.classList.contains('near')) { this.measure(); const k = clamp(t / this.long()); this.head.style.left = `${k * 100}%`; this.marks.done.setAttribute('d', `M0 34H${(k * 1000).toFixed(1)}`); this.rule.setAttribute('aria-valuetext', `${Math.round(t)} seconds`); }
    this.placeNotes(t, real);
  }

  // The count is on the plate of whoever is counted out. It moves again: the count is gone, also the big number
  counting(s, n) {
    if (n === s.counted) return; if (n) s.why.textContent = capital(lies(this.arena.tape.events.findLast((e) => e.e === 'count' && this.sides[e.side] === s && e.t <= this.arena.t + 0.1)?.why)); if (!n && s.counted > 4 && this.bigLow) this.show(null); s.counted = n; s.count.hidden = !n; s.says.classList.toggle('down', !!n); s.ticks.forEach((i, k) => i.classList.toggle('on', k < n));
  }

  dispose() { this.off.abort(); clearTimeout(this.nearly); this.root.remove(); }
}
const _p = new Vector3();
const wrapped = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
function inverseOf(f, item) { const node = item ? f.built.byId.get(item).node : f.built.linkNodes[0]; node.updateWorldMatrix(true, false); return node.matrixWorld.clone().invert(); }
function button(text, act) { const b = el('button', '', text); b.type = 'button'; b.addEventListener('click', act); return b; }
function gauge(name) { const label = el('span', '', name), value = el('span'), bar = el('b'); return { row: el('div', 'kh-gauge', label, value, el('i'), bar), set(text, part) { if (value.textContent !== text) value.textContent = text; bar.style.transform = `scaleX(${clamp(part).toFixed(3)})`; } }; }
const paintOf = (f) => (/^(#|rgb|hsl|[a-z]+$)/i.test(f.mark ?? '') ? f.mark : '#8e959d');
