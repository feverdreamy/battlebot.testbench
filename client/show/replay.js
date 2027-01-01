// A blow once more. CAMERA.
//
//   const again = new Replay(stage, director, words)
//   again.pick(tape, { round, last })   → [{ t, J, at, on, by, score, why }], at most 2, the one that decided it last. Empty when nothing was worth it
//   again.due(t)                        → a moment while the fight is on: the fight is quiet now and stays so, and something landed that has to be seen again. Or null
//   again.play(moment, { looks })       puts the machines aside, goes back, lays the sheet round the picture. looks: 1 or 2 places, as many as it is worth by default
//   again.step(real)                    → { rate, done }. Goes from the first place to the second by itself
//   again.stop()                        everything as it was
//
// How one knows it is not now: the live picture always goes to the edge of the screen, a replay never does. It is 84 % as large and lies on a sheet dyed
// blue, with a ruler under it that runs through under a mark. The ruler carries the milliseconds of the tape, and at the contact stands the energy of the tape
// (hit.J). No word is needed; for those who read: 'Again, 20 times slower'. No sound of the crowd in it, only the blow: sound.js takes the recording that was
// made for slow motion (replay_hit) because the director's rate at the contact is under a half.
// Small: down to 1/20. Large: not slower than 1/2, from the ground: slower than that they look like toys.
//
//   moments(track, { from, to, result })   → what was worth it, best first       decisive(track, result)   → the one that decided it, or null
//   lookAt(director, moment, before)       → the shot for it: where the camera stands is looked for, so that nothing is before the contact, live or not
// Both work without a page (test/camera.mjs).
import { FACE, dye } from '../box/type.js';
import { comesDown } from './falling.js';
import { AFTER, clamp } from './track.js';

export const SLOWEST = { small: 0.05, large: 0.5 };
// J at 13.6 kg that a replay needs, that one needs while the fight is on, and from where on it is worth a second place. The weapon of a battle bot
// gives 100 to 2000, the fist of a mech 3 to 40: each kind of fight is measured by its own blows
export const LIMITS = { bot: { least: 90, live: 700, second: 500 }, mech: { least: 3, live: 24, second: 17 } };
const REST = 5.5;                                           // the quiet it needs while the fight is on (s of tape)
const limits = (track) => LIMITS[track.kind] ?? LIMITS.bot;

// [s from the contact, rate]. Between two of them the rate goes evenly in steps of percent. About 4.4 s and 3 s for small ones, 4.2 s and 3 s for large
const PACE = {
  small: [[[-0.50, 0.50], [-0.13, 0.42], [-0.022, 0.05], [0.038, 0.05], [0.20, 0.26], [0.42, 0.5]], [[-0.085, 0.24], [-0.018, 0.05], [0.034, 0.05], [0.20, 0.3], [0.34, 0.45]]],
  large: [[[-1.35, 1], [-0.45, 0.9], [-0.25, 0.5], [0.85, 0.5], [1.05, 0.9], [1.7, 1]], [[-0.45, 0.5], [0.9, 0.5], [1.0, 0.7]]],
};
export function pace(size, look, d) { const p = PACE[size][look]; if (d <= p[0][0]) return p[0][1]; for (let k = 1; k < p.length; k++) if (d < p[k][0]) { const [a, x] = p[k - 1], [b, y] = p[k]; return x * (y / x) ** ((d - a) / (b - a)); } return p.at(-1)[1]; }
export const span = (size, look) => [PACE[size][look][0][0], PACE[size][look].at(-1)[0]];

// --- what is worth it --------------------------------------------------------------------------------------------------

// Every blow with what came of it: parts that flew off, a machine in the air or on its back. All of it is on the tape
// falls: also what somebody did to itself when it went over, which for something tall is the moment of the evening
export function moments(track, { from = 0, to = Infinity, least = limits(track).least, falls = false } = {}) {
  track.read(); const list = [], { blows, unit } = track, top = Math.max(track.top, 1);
  for (const b of blows) {
    if (b.t < from || b.t > to || b.J < least * unit || b.on == null || (b.by == null && !(falls && track.falls.some((f) => f.side === b.on && b.t > f.t - 0.4 && b.t < f.t1 + 0.6)))) continue; const last = list.at(-1); if (last && b.t - last.t < 0.3) { if (b.J > last.J) list.pop(); else continue; }
    const lost = track.losses.filter((l) => l.t > b.t - 0.05 && l.t < b.t + 0.25).reduce((a, l) => a + (l.items?.length || 1), 0), over = track.flips.some((f) => f.t > b.t && f.t < b.t + 1.6); let up = 0;
    for (let side = 0; side < track.machines.length; side++) for (let t = b.t + 0.1; t < Math.min(b.t + 0.9, track.known); t += 0.1) up = Math.max(up, track.at(side, t).lo[2]);
    const J = (b.J / top) ** 0.7, high = clamp(up / (0.6 * track.scale)), why = [lost ? 'parts' : null, high > 0.35 ? 'air' : null, over ? 'over' : null].filter(Boolean);
    list.push({ t: b.t, J: b.J, at: b.at, on: b.on, by: b.by, hit: b.e, why, worth: J + 0.10 * Math.min(4, lost) + 0.45 * high + 0.15 * (over ? 1 : 0), score: b.J / unit });
  }
  return list.sort((a, b) => b.worth - a.worth);
}

// What put the loser out of the fight before it was counted: a wheel, the pack, a motor, a wire, a fire, over it goes; and only when there is nothing of that
// kind anything else that came off. The blow that did it is shown, and it need not be a loud one: 15 J of a battle bot at 13.6 kg are enough. Who falls lies
// there up to 1.6 s after the blow, everything else goes at once. It can be its own blow, which threw it on the floor
const STOPS = new Set(['off', 'dead', 'drive', 'wire', 'fire', 'track', 'flip']), CARRIES = new Set(['wheel', 'motor', 'battery', 'esc', 'receiver', 'switch', 'gearbox', 'engine', 'track']), LOOK = 12;
function stopped(track, loser) {
  const { events, bell } = track.tape, model = track.tape.head?.robots?.[loser] ?? {}, end = events.findLast((e) => e.e === 'count' && e.side === loser && e.n === 1)?.t ?? bell ?? track.known;
  const wheels = new Set((model.links ?? []).filter((l) => l.wheel).map((l) => l.id)), drives = (model.drives ?? []).filter((d) => wheels.has(d.to)).map((d) => d.id), kind = (id) => model.items?.find((i) => i.id === id)?.kind;
  const moves = (e) => ['wire', 'fire', 'track', 'flip'].includes(e.e) || (e.e === 'drive' ? wheels.has(e.id) || drives.includes(e.id) || wheels.has(e.link) : [e.item, ...(e.items ?? [])].some((id) => CARRIES.has(kind(id))));
  const all = events.filter((e) => STOPS.has(e.e) && (e.side ?? e.on) === loser && e.t <= end + 0.1 && e.t > end - LOOK).reverse();
  for (const e of [...all.filter(moves), ...all.filter((x) => !moves(x))]) {
    const did = moments(track, { from: e.t - (e.e === 'flip' ? 1.6 : 0.3), to: e.t + 0.05, least: limits(track).least / 6, falls: true }).sort((x, y) => y.J * (y.on === loser ? 2 : 1) - x.J * (x.on === loser ? 2 : 1))[0]; if (did) return did;
  }
  return null;
}

// Counted out: the blow that did it. Otherwise the last thing that happened to the loser counts more than the loudest of the evening
export function decisive(track, result = null) {
  const list = moments(track), loser = result?.loser ?? (result?.winner == null ? null : 1 - result.winner); const end = track.count(track.known - 0.2) ? countFrom(track) : track.known;
  const did = loser != null && /knock/.test(result?.how ?? '') ? stopped(track, loser) : null; if (did) return did;
  // two tonnes that went over and never stood again: that was it, however long it then took to count them out
  const last = track.half > 5 && loser != null && /knock/.test(result?.how ?? '') ? track.falls.findLast((f) => f.side === loser) : null, down = last && !last.over ? moments(track, { from: last.t - 0.4, to: last.t1 + 0.6, falls: true }).filter((m) => m.on === loser).sort((a, b) => b.J - a.J)[0] : null; if (down) return down;
  // On points: what the winner did to the other one, however little it was beside what it took. Never the best blow of whoever lost
  const own = loser == null ? [] : list.filter((m) => m.by === 1 - loser && m.on === loser), soft = () => moments(track, { least: limits(track).least / 6, falls: true }), most = own.length ? own : loser == null ? list : list.length || track.falls.length ? soft().filter((m) => m.on === loser) : [];
  if (!most.length) return null;
  return most.map((m) => ({ m, v: m.worth * (loser == null || m.on === loser ? 1 : 0.55) + (m.on === loser ? 0.5 * Math.exp(-Math.max(0, end - m.t) / 6) : 0) })).sort((a, b) => b.v - a.v)[0].m;
}
function countFrom(track) { let t = track.known - 0.2; while (t > 0 && track.count(t)) t -= 0.25; return t; }

// --- from where ------------------------------------------------------------------------------------------------------------

// Round the contact, near and low: where both the blow and what it throws are free to be seen, from another side than live, A on the left as it was
export function lookAt(director, m, before = null) {
  const { track, film, size, scale, half } = director, big = size === 'large', second = Boolean(before), look = second ? 1 : 0, [d0, d1] = span(size, look), t0 = Math.max(0, m.t + d0), t1 = Math.min(track.known - 0.03, m.t + d1); let best = null, top = -1e9;
  // two tonnes that go over are seen from where they come down, live and again: the second time from the other side of it
  const over = big && director.close && track.falls.find((f) => f.side === m.on && m.t > f.t - 0.5 && m.t < f.t1 + 0.6); if (over) { const all = comesDown(director.close, over, t0, t1, { avoid: before?.from ?? director.liveAt?.(m.t) }); let x; do x = all.next(); while (!x.done); const s = x.value; if (s) return { from: s.from, path: s.path, who: over.side, t0, t1, t: m.t, J: m.J, moment: m, look, wide: 62, area: FULL }; }
  const A = track.at(0, m.t), B = track.pair ? track.at(1, m.t) : null, far = big ? [3.6, 4.6, 5.8, 7.2] : [0.62, 0.85, 1.15, 1.5].map((r) => r * scale + Math.max(0, (A.r + (B?.r ?? A.r)) / 2 - 0.36) * 1.2), high = big ? [0.35, 1.0, 1.7] : second ? [0.3 * scale, 0.75 * scale] : [0.07 * scale, 0.16 * scale, 0.3 * scale], live = director.liveAt?.(m.t), lim = half - (big ? 0.6 : 0.10 * scale);
  const nearest = []; for (let t = Math.max(t0, 0); t <= t1 + 1e-6; t += 0.1) nearest.push(track.at(0, t), ...(B ? [track.at(1, t)] : []));
  const thrown = track.losses.filter((l) => l.body && l.t > m.t - 0.05 && l.t < m.t + 0.2).flatMap((l) => l.items.slice(0, 1).map((id) => track.where(l.side, id, Math.min(t1, l.t + 0.2), [0, 0, 0])));
  for (let k = 0; k < 40; k++) for (const r of far) for (const z of high) {
    const a = (k / 40) * Math.PI * 2, x = m.at[0] + Math.cos(a) * r, y = m.at[1] + Math.sin(a) * r; if (Math.abs(x) > lim || Math.abs(y) > lim) continue; const from = [x, y, z]; let clear = 9;
    for (const s of nearest) clear = Math.min(clear, Math.hypot(s.mid[0] - x, s.mid[1] - y, s.mid[2] - z) - s.r); if (clear < (big ? 0.35 : 0.05 * scale) || (big && director.close && !director.close.free(from, t0, t1, 0.75))) continue;
    let v = 0; for (const [d, w] of big ? [[-0.05, 1], [0.1, 1], [0.5, 0.8]] : [[-0.012, 1.2], [0.004, 1.2], [0.05, 0.8], [0.15, 0.5]]) v += w * track.seen(from, m.at, clamp(m.t + d, 0, track.known - 0.02));
    if (B) { const w = film.view(from, A, B), fov = Math.atan(w.tan) * 114.6; v -= w.behind ? 3 : 1.6 * clamp((fov - 36) / 16) + 0.4 * clamp((22 - fov) / 15); const cross = (B.mid[0] - A.mid[0]) * (y - A.mid[1]) - (B.mid[1] - A.mid[1]) * (x - A.mid[0]); if (cross < 0) v += 0.25; const depth = Math.abs(((B.mid[0] - A.mid[0]) * (x - m.at[0]) + (B.mid[1] - A.mid[1]) * (y - m.at[1])) / r / (Math.hypot(B.mid[0] - A.mid[0], B.mid[1] - A.mid[1]) || 1)); v -= 0.5 * depth; }
    for (const p of thrown) { const d = Math.hypot(p[0] - x, p[1] - y), toward = ((p[0] - m.at[0]) * (x - m.at[0]) + (p[1] - m.at[1]) * (y - m.at[1])) / r; if (d < 0.35 * scale) v -= 1; else v += 0.25 * clamp(toward / (0.5 * scale)); }      // what flies comes a little towards the lens, and past it
    v -= (big ? 0.6 : 0.25) * (r - far[0]) / (far.at(-1) - far[0]); for (const o of [before?.from, live].filter(Boolean)) { const turn = Math.abs(wrap(a - Math.atan2(o[1] - m.at[1], o[0] - m.at[0]))); v -= (o === live ? 0.4 : 1.5) * clamp(1 - turn / 0.9); }
    if (big && B) for (const s of [0, 1]) if (v > top && (m.on < 2 || s === m.by)) v -= 2.3 * clamp((track.covered(from, s, Math.max(0, m.t - 0.06)) - 0.1) / 0.5);      // one tonne behind the other is no blow at all
    if (v > top) { top = v; best = from; }
  }
  best ??= [clamp(m.at[0], -lim, lim), clamp(m.at[1] - (big ? 6 : 1.3 * scale), -lim, lim), big ? 1.7 : 0.4 * scale];
  return { from: best, who: 'both', t0, t1, t: m.t, J: m.J, moment: m, look, wide: big ? 58 : 46, area: FULL };
}
const FULL = { x0: -0.9, x1: 0.9, y0: -0.86, y1: 0.86 };                // the lens of a replay has the whole sheet
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// --- the sheet -----------------------------------------------------------------------------------------------------------

export class Replay {
  constructor(stage, director, words = null) { Object.assign(this, { stage, director, words, on: null, shown: new Set(), live: 0 }); }

  get small() { return this.stage.size !== 'large'; }

  // After the bell. The one that decided it comes last; before it another one only when it is nearly as good and something quite different
  pick(tape, { last = null, dry = false, to = Infinity } = {}) {
    if (dry) return moments(this.director.track, { to, least: Number.EPSILON }).sort((a, b) => b.J - a.J);
    const { track } = this.director, best = decisive(track, tape?.result ?? last); if (!best) return [];
    const other = moments(track).find((m) => Math.abs(m.t - best.t) > 3 && !this.shown.has(Math.round(m.t * 100)) && m.worth > best.worth * 0.75 && m.score > limits(track).second * 0.7); return other ? [other, best] : [best];
  }

  // Once in a fight at most, never when somebody has the camera in his own hand, never while one of them is counted
  due(t) {
    if (this.live || this.on || this.director.mine) return null; const { track } = this.director, end = track.known; if (t + REST > end && !track.tape.ended) return null; if (track.tape.ended && end - t < REST + 4) return null;
    if (track.heat(t) > 0.12 || track.count(t) || track.count(t + 2.5) || track.gap(t) < this.director.film.apart * 0.4) return null; if (track.work(t - AFTER - 0.4, t + REST) > 0.5) return null;
    const m = moments(track, { from: t - 14, to: t - AFTER - 0.4, least: limits(track).live })[0]; return m && !this.shown.has(Math.round(m.t * 100)) && m.J > track.top * 0.6 ? m : null;
  }

  play(moment, { looks = null } = {}) {
    if (this.stage.t < (this.stage.tape.length ?? Infinity) - 0.2 && !this.stage.tape.result?.shown) this.live++; this.shown.add(Math.round(moment.t * 100)); this.back = this.stage.t; this.moment = moment; this.looks = looks ?? (moment.score > limits(this.director.track).second ? 2 : 1); this.stage.aside(); this.lay(true); this.look(0);
  }

  look(n) {
    if (n) { this.stage.takeBack(); this.stage.aside(); } this.n = n; this.on = lookAt(this.director, this.moment, n ? this.on : null); this.stage.seek(this.on.t0); this.director.again(this.on); this.t = this.on.t0; this.draw();
  }

  step(real) {
    if (!this.on) return { rate: 1, done: true }; const { on, stage } = this, t = stage.t; this.t = t; this.draw(real);
    if (t >= on.t1 - 1e-3 || t >= stage.tape.until - 0.11) { if (this.n + 1 < this.looks) { this.look(this.n + 1); return { rate: 0, done: false }; } return { rate: 0, done: true }; }
    return { rate: pace(stage.size, on.look, t - on.t), done: false };
  }

  stop() { if (!this.on) return; this.on = null; this.lay(false); this.stage.takeBack(); this.stage.seek(this.back); this.director.again(null); }

  // The sheet lies behind the picture, the ruler on it. Both are there once and only shown and hidden
  lay(on) {
    const picture = this.director.arena.renderer.domElement, host = picture.parentElement; if (!host) return;
    if (!this.sheet) {
      const sheet = this.sheet = document.createElement('div'), rule = this.rule = document.createElement('canvas'); sheet.className = 'show-again'; Object.assign(sheet.style, { position: 'absolute', inset: '0', backgroundImage: `url(${dye(1400, 788)})`, backgroundSize: 'cover', pointerEvents: 'none' });
      Object.assign(rule.style, { position: 'absolute', left: '8%', width: '84%', bottom: '0', height: '11.5%', pointerEvents: 'none' }); host.insertBefore(sheet, picture); sheet.append(rule);
    }
    this.sheet.hidden = !on; Object.assign(picture.style, on ? { transform: 'translateY(-3.5%) scale(0.84)', outline: '0.12vw solid #eef1ff', position: picture.style.position || 'relative' } : { transform: '', outline: '' });
    if (on) { const r = this.rule.getBoundingClientRect(), k = Math.min(2, globalThis.devicePixelRatio ?? 1); this.rule.width = Math.max(300, Math.round((r.width || host.clientWidth * 0.84) * k)); this.rule.height = Math.max(40, Math.round((r.height || host.clientHeight * 0.115) * k)); }
  }

  // The mark stands still in the middle, the milliseconds run through under it: slow is slow to see
  draw() {
    const g = this.rule?.getContext?.('2d'); if (!g || !this.on) return; const { width: w, height: h } = this.rule, u = h / 100, small = this.small, wide = small ? 0.12 : 1.6, px = w / wide, step = small ? 0.001 : 0.01, long = small ? 0.01 : 0.1, zero = w / 2 + (this.on.t - this.t) * px, first = Math.ceil((this.t - wide / 2 - this.on.t) / step), n = Math.round(wide / step);
    g.clearRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#eef1ff'; g.lineWidth = Math.max(1, 1.6 * u); g.beginPath(); const y = 13 * u; g.moveTo(0, y); g.lineTo(w, y); for (let k = first; k <= first + n; k++) { const x = zero + k * step * px; g.moveTo(x, y); g.lineTo(x, y + (k % 10 ? (k % 5 ? 7 : 11) : 18) * u); } g.stroke();
    g.font = `600 ${17 * u}px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let k = Math.ceil(first / 10); k <= (first + n) / 10; k++) { const x = zero + k * long * px; if (x > 26 * u && x < w - 30 * u) g.fillText(k ? String(Math.round(k * long * 1000)) : '0 ms', x, y + 38 * u); }
    g.beginPath(); g.moveTo(w / 2 - 6 * u, 0); g.lineTo(w / 2 + 6 * u, 0); g.lineTo(w / 2, 10 * u); g.fill();
    if (zero > 40 * u && zero < w - 40 * u) { g.fillRect(zero - 1.6 * u, y - 5 * u, 3.2 * u, 27 * u); g.font = `800 ${30 * u}px ${FACE}`; g.fillText(joules(this.on.J), zero, y + 72 * u); }
    g.font = `700 ${24 * u}px ${FACE}`; g.textAlign = 'left'; const told = this.words?.again?.(this.moment, 1 / SLOWEST[this.stage.size]) ?? (small ? 'Again, 20 times slower' : 'Again, at half speed'); if (zero > w * 0.36 || zero < 40 * u) g.fillText(told, 0, y + 72 * u); else { g.textAlign = 'right'; g.fillText(told, w, y + 72 * u); }
  }
}
export const joules = (J) => (J >= 1e6 ? `${(J / 1e6).toFixed(2)} MJ` : J >= 1e4 ? `${(J / 1000).toFixed(J < 1e5 ? 1 : 0)} kJ` : `${Math.round(J).toLocaleString('en-US')} J`);
