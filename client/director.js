// The person who decides which camera is on. The tape already knows what is about to happen, so the right camera stands in the right place before it does.
//
//   update(t, real)  once in every picture: puts the camera where it belongs at second t of the tape
//   rate(t)          how fast the tape runs at that moment: 1, and very slow once in a fight of small machines, for its hardest blow
//   show(view)       before the bell and after the end: { name, side, k } of show/camera.js. null: the fight, the director chooses by himself
//   again(moment, n) the camera for a replay (show/replay.js), n: the how manyth look at the same blow. null ends it
//   best()           the blow that decided it
// Whoever watches takes the camera with the mouse, a finger or C (take), and gives it back (give). It stays theirs until then.
//
// Four parts, each to be tried alone without a graphics card (test/camera.mjs): show/track.js knows from the tape where everybody is and what lands when,
// show/shots.js finds the best chain of shots through it, show/operator.js turns and zooms the lens in one shot, and here it is all put together, with the hand
// on the grip and the floor that trembles under the tripod (fight/tremor.js). Where the camera is depends only on the second of the tape: the same fight is
// always filmed in the same way, also after a jump, and in slow motion the lens is slow too.
import { Vector3 } from 'three';
import { aim, place } from './show/camera.js';
import { followed } from './show/operator.js';
import { decisive, lookAt, pace } from './show/replay.js';
import { Close } from './show/close.js';
import { Riding } from './show/riding.js';
import { Film } from './show/shots.js';
import { stageOf } from './show/stage.js';
import { Track } from './show/track.js';

const V = Vector3, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k, tanOf = (fov) => Math.tan((fov * Math.PI) / 360);
const INTRO = 3.6, COUNT = 3, SLOWEST = 0.10, STILL = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false };
const FADE = 0.6;                                           // s over which a path that was worked out anew takes over

export class Director {
  constructor(arena) {
    const { room } = arena, size = (room.size ?? 7) > 10 ? 'large' : 'small', kind = arena.match?.kind ?? arena.head?.kind ?? 'bot';
    Object.assign(this, { arena, camera: arena.camera, room, tape: arena.tape, scale: arena.scale, half: room.half, size, kind, large: size === 'large' });
    this.from = new V(2, -2, 1); this.to = new V(); this.fov = 36; this.focus = 3; this.wobble = 0; this.vel = new V(); this.up = null;
    this.mine = null; this.view = null; this.replayOf = null; this.shot = null; this.path = null; this.old = null; this.held = null; this.cuts = 0; this.finale = null;
    this.track = arena.track ?? new Track(arena.tape, { scale: arena.scale, half: room.half, lid: room.lid }); this.free = this.area();
    this.film = new Film(this.track, { kind, size, aspect: this.camera.aspect, area: this.free, posts: room.frame, scale: arena.scale });
    this.hands();
  }

  get stage() { return this.arena.stage ?? (this.stand ??= stageOf(this.arena)); }

  // the part of the picture that no plate covers
  area() { const a = this.arena.hud?.room?.() ?? { x0: -0.9, x1: 0.9, y0: -0.84, y1: 0.80 }; return { x0: a.x0, x1: a.x1, y0: a.y0, y1: Math.max(a.y1, 0.3) }; }

  // --- the clock of the tape -------------------------------------------------------------------------------------------

  // Slow only once, and only for small machines: large ones look light in it. The blow itself lands at full speed, what it throws is slow
  rate(t) {
    if (this.once) return pace(this.size, this.once.look, t - this.once.t); if (this.mine) return 1; if (this.kind === 'mech') return this.slowly(t); if (this.large) return 1; const m = this.slow(t); if (!m) return 1; const d = t - m.t; if (d < 0.028 || d > 0.50) return 1;
    const k = d < 0.06 ? ease((d - 0.028) / 0.032) : 1 - ease((d - 0.16) / 0.34); return Math.exp(mix(0, Math.log(SLOWEST), k));
  }

  // Between two mechs: a part that tears off, and the hardest blow. At full speed until it has happened, and then one sees where it goes
  slowly(t) { const m = this.arena.phase === 'fight' && this.close?.slows().find((x) => t > x.t + 0.02 && t < x.t + 0.62); if (!m) return 1; const d = t - m.t, k = d < 0.06 ? ease((d - 0.02) / 0.04) : 1 - ease((d - 0.30) / 0.32); return Math.exp(mix(0, Math.log(m.k), k)); }

  // The one blow that is slowed: the hardest of the fight. While the tape is still being worked out nobody knows that yet, and it has to be hard enough by itself
  slow(t) {
    if (this.chosen && t < this.chosen.t + 5) return this.chosen; if (this.chosen && this.shown === this.chosen) return null; const { track } = this; track.read(); if (this.tape.ended && this.whole) return this.chosen;
    const top = track.blows.reduce((a, b) => (b.on != null && b.J > (a?.J ?? 0) && this.caused(b) ? b : a), null), least = (this.tape.ended ? 330 : 1000) * track.unit; this.whole = this.tape.ended; if (!top || top.J < least) return null;
    if (t > top.t + 0.02 && this.arena.phase === 'fight') { if (!this.chosen) return null; } else { this.chosen = top; this.shown = top; } return this.chosen;
  }

  // by the other one, or against the wall because the other one pushes or has just thrown it there. Not whoever drives into the wall alone
  caused(b) { const { track } = this; if (b.by != null) return true; if (track.gap(b.t) < 0.35 * this.scale) return true; return track.blows.some((c) => c.on === b.on && c.by != null && c.t < b.t && b.t - c.t < 0.9 && c.J > b.J * 0.2); }

  liveAt(t) { return this.close?.shots.findLast?.((x) => x.t0 <= t && x.from)?.from ?? this.film.shots.findLast?.((x) => x.t0 <= t)?.from ?? null; }

  best() { this.track.read(); return decisive(this.track, this.tape.result); }

  // --- before and after the fight ----------------------------------------------------------------------------------------

  show(view) {
    if (!view) { if (this.view) { this.stays(); this.view = null; } return; } const next = view.name !== this.view?.name || (view.side ?? null) !== (this.view.side ?? null);
    this.view = { side: null, k: 0, ...view, kept: next ? {} : this.view.kept, at: view.at ?? (next ? undefined : this.view.at) }; if (next) this.fresh();
  }

  byView() {
    const { view } = this; if (view.name === 'stare') { if (this.arena.t > 0.5) view.at ??= this.film.best(this.arena.t); else if (!view.at || (view.still && view.at !== this.opening)) { const at = this.open(); if (view.at && at !== view.at) this.fresh(); view.at = at; } }
    const v = place(this.stage, view, this.out ??= {}, this.track); this.from.fromArray(v.from); this.to.fromArray(v.to); this.fov = v.fov; this.up = v.up;
  }

  // The page lays its sheet with the result over a part of the window: what the evening shows then goes to the middle of what is left, and a little
  // further away. The film of a fight knows the free part itself. → the lens to use, in degrees
  beside() {
    const { camera } = this, { x0, x1 } = this.view ? this.area() : { x0: -1, x1: 1 }, at = (x0 + x1) / 2, { aspect } = camera, wide = tanOf(this.fov) / Math.min(1, ((x1 - x0) / 1.6) * Math.max(1, aspect * 0.8)), key = `${at.toFixed(3)} ${aspect}`;
    if (Math.abs(at) < 0.02) { if (camera.view?.enabled) camera.clearViewOffset(); this.moved = null; return this.fov; }
    if (this.moved !== key) { this.moved = key; camera.setViewOffset(aspect, 1, (-at * aspect) / 2, 0, aspect, 1); }
    return (Math.atan(wide) * 360) / Math.PI;
  }

  // the view in which the lamps go on is the first one of the fight, and the fight is thought about from there. It can only be found when enough of the tape is
  // known: while the page loads it is a fraction of a second, and what is found then has one of the two outside the picture. That one is not kept, the evening
  // asks once more when the lamps go out (night.js, `still`)
  open() { this.crew(); if (this.opening) return this.opening; if (this.arena.enough && !this.arena.enough()) return (this.early ??= this.film.early()); return (this.opening = this.film.opening()); }

  // whoever drives from beside the box (stage.people), once they are there
  crew() { if (this.film.crew !== undefined) return; const all = this.stage.people; this.film.crew = false; if (all?.some((p) => p?.place === 'edge')) this.film.beside(this.eyes = [0, 1].map((k) => { const p = all[k]; if (p?.place !== 'edge' || !p.mark) return null; const at = p.mark().toArray(); if (p.pilot?.high) at[2] = p.ground()[2] + p.pilot.high; return at; })); }

  first() {
    if (this.arena.phase === 'load') {
      this.frameIntro(0.3);
      // A saved fight can start straight at the bell. Choose its opening behind the drawings.
      // A live tape known only by its head must still wait for the first moves.
      if (this.tape.ended && this.tape.until > 0) this.open();
    }
    this.apply(0);
  }

  // Round the front, close, just above the floor and rising: only for a match without an evening
  frameIntro(clock) {
    const { fighters } = this.arena, side = Math.min(fighters.length - 1, Math.floor(clock / INTRO)), k = clock / INTRO - side, f = fighters[side], at = f.at, upright = this.camera.aspect < 1;
    const facing = Math.atan2(-at.y, -at.x), a = facing + (side ? 1 : -1) * mix(1.15, 0.42, ease(k * 0.9 + 0.05)), r = f.size * mix(3.9, 3.4, k) + 0.3 * this.scale, h = f.tall * mix(1.0, 2.1, ease(k)) + 0.10 * this.scale;
    const lim = this.half - 0.12; this.from.set(clamp(at.x + Math.cos(a) * r, -lim, lim), clamp(at.y + Math.sin(a) * r, -lim, lim), h);
    const area = upright ? { x0: -0.9, x1: 0.9, y0: -0.12, y1: 0.8 } : side ? { x0: -0.88, x1: 0.42, y0: -0.6, y1: 0.8 } : { x0: -0.42, x1: 0.88, y0: -0.6, y1: 0.8 };
    aim(this.from, f.outline(this.tape, 0, []), area, 16, 50, this.camera.aspect, this.out ??= {}); this.to.fromArray(this.out.to); this.fov = this.out.fov; return side;
  }

  intro(clock) {
    if (this.mine) return clock < 3 || !this.arena.enough(); const walk = this.arena.fighters.length * INTRO;
    if (clock < walk) { const side = this.frameIntro(clock); if (side !== this.presented) { this.presented = side; this.arena.hud.present(side); } return true; }
    if (this.presented !== 'both') { this.presented = 'both'; this.arena.hud.present(null); } if (this.view?.name !== 'stare') this.show({ name: 'stare' });
    if (!this.arena.enough()) { this.late = clock - walk; return true; }                 // the tape is not far enough yet: stay with them, the count waits
    const left = COUNT - Math.floor(clock - walk - (this.late ?? 0)); if (left !== this.told && left > 0) { this.told = left; this.arena.hud.number(left); this.arena.sound.buzzer('tick'); } return clock < walk + (this.late ?? 0) + COUNT;
  }

  // The lamps have gone on in the view that is the first of the fight: the bell is no cut, the lens only goes over into the hands of whoever films the fight
  stays() {
    if (this.view?.name !== 'stare' || this.view.at !== this.opening || this.arena.t > 0.5) return false;
    const from = this.from.clone(), to = this.to.toArray(), { fov } = this; return (this.held = { from, path: { at(t, out) { out.to[0] = to[0]; out.to[1] = to[1]; out.to[2] = to[2]; out.fov = fov; return out; } } });
  }

  go() { this.open(); this.finale = null; const { held } = this; this.show(null); if (!this.held && !held) this.fresh(); }
  over(result) { this.again(null); this.finale = { side: result?.winner ?? null }; this.show(result?.winner == null ? { name: 'stare' } : { name: 'winner', side: result.winner }); }
  jump() { this.view = this.finale = this.held = null; this.fresh(); }
  event() {}                                                // everything that happens is known already

  // --- the fight ------------------------------------------------------------------------------------------------------------

  fresh() { this.cuts++; this.old = null; this.arena.hud?.cut?.(); }

  // a camera bolted into the cab of a large mech: into it with a cut, and out of it with one (show/riding.js)
  byRide(t) {
    if (!this.large || this.arena.phase !== 'fight') return false; this.riding ??= new Riding(this.track, this.arena.fighters); const ride = this.riding.at(t);
    if (!ride) { if (this.ride) { this.ride = null; this.shot = null; this.path = null; } return false; }
    if (ride !== this.ride) { this.ride = ride; this.held = null; this.fresh(); } const v = this.riding.look(ride, this.out ??= {}); this.from.fromArray(v.from); this.to.fromArray(v.to); this.up = v.up; this.fov = v.fov; this.inCab = v.focus; return true;
  }

  // Two mechs are filmed from near, by show/close.js. Before its first shot, and when the tape is not far enough for it, the tripods of show/shots.js have the picture
  near(t, real) {
    if (this.kind !== 'mech' || !this.track.pair) return false; const { track, film } = this; this.crew(); this.close ??= new Close(track, film, { size: this.size, fighters: this.arena.fighters, eyes: this.eyes, there: (side) => this.stage.people?.[side]?.sewn ?? true });
    this.close.work(t, this.pace(real)); const shot = this.close.at(t); if (!shot) { if (this.shot?.near) { this.shot = null; this.path = null; } return false; }
    if (shot !== this.shot) { this.shot = shot; this.held = this.old = this.path = null; this.fresh(); } let v;
    if (shot.ride) { this.riding ??= new Riding(track, this.arena.fighters); v = this.riding.look(shot.ride, this.out ??= {}); this.inCab = v.focus; } else v = shot.path.at(t, _v);
    this.from.fromArray(v.from); this.to.fromArray(v.to); this.fov = v.fov; this.up = shot.ride ? v.up : null; return true;
  }

  // Milliseconds for planning in this picture: as many in a second of the fight on a slow computer, that draws ten pictures, as on a quick one that draws sixty
  pace(real) { return Math.min(14, Math.max(0.9, (this.arena.phase === 'fight' ? (this.kind === 'mech' ? 78 : 54) : 300) * Math.min(real, 0.25))); }

  byFilm(t, real) {
    this.inCab = 0; this.look(t); if (this.near(t, real)) return; const { film, track } = this, ms = this.pace(real); if (this.kind !== 'mech' && this.byRide(t)) { film.work(ms, t); return; } film.work(ms, t); const shot = film.at(t);
    if (!this.shot || shot.p !== this.shot.p || shot.who !== this.shot.who || Math.abs(shot.t0 - this.shot.t0) > 0.01) { const { held } = this; this.held = null; this.shot = shot; this.path = null; if (held && t < 0.6) this.old = { path: held.path, left: 1.2, of: 1.2 }; else this.fresh(); } else this.shot = shot;
    // the way of the lens, as far as the tape is known. When more is known it is worked out again, and the new one takes over softly
    // The first provisional shot ends at Infinity. Planning the lens to the last bell of
    // a recording here costs hundreds of ms, and the next cut throws most of it away.
    const until = Math.min(shot.t1, track.known - 0.06, shot.open ? t + 6 : Infinity), late = !this.path || (this.path.until < until - 0.1 && this.path.until < t + 1.6) || this.path.area !== this.free;
    if (late) { const next = followed(track, shot, { aspect: this.camera.aspect, area: this.free, style: film.style, until: Math.max(until, shot.t0 + 0.3) }); next.area = this.free; if (this.path) this.old = { path: this.path, left: FADE, of: FADE }; this.path = next; }
    const v = this.path.at(t, _v); this.from.fromArray(v.from); this.to.fromArray(v.to); this.fov = v.fov; this.up = null;
    if (this.old) { this.old.left -= real; if (this.old.left <= 0) this.old = null; else { const k = ease(this.old.left / this.old.of), o = this.old.path.at(t, _o); this.to.lerp(_w.fromArray(o.to), k); this.fov = mix(this.fov, o.fov, k); } }
  }

  // another window, or plates that take more or less of it
  look() {
    const a = this.area(), b = this.free, { aspect } = this.camera; if (Math.abs(aspect - this.film.aspect) > 0.02) { this.free = a; this.film.frame(aspect, a, this.arena.t); this.close?.cut(this.arena.t); this.path = null; }
    else if (['x0', 'x1', 'y0', 'y1'].some((k) => Math.abs(a[k] - b[k]) > 0.04)) { this.free = a; this.film.area = a; }
  }

  // --- once more --------------------------------------------------------------------------------------------------------------

  // shot: { from, who, t0, t1 } of show/replay.js, with a lens that fills the whole sheet
  again(shot) { this.replayOf = shot?.moment ?? null; this.once = shot ?? null; this.path = null; this.fresh(); if (!shot) this.shot = null; }
  // the way the arena of today asks for it
  replay(m, second = false) { const shot = this.twice = lookAt(this, m, second ? this.twice : null); this.replayEnd = Math.min(shot.t1, this.tape.until - 0.05); this.show(null); this.again(shot); this.replayOf = m; }

  byReplay(t) { this.path ??= this.once.path ?? followed(this.track, this.once, { aspect: this.camera.aspect, area: this.once.area, style: { ...this.film.style, wide: this.once.wide }, until: this.once.t1 + 0.1, push: 0.05, room: 1.04, least: 14 }); const v = this.path.at(t, _v); this.from.fromArray(v.from); this.to.fromArray(v.to); this.fov = v.fov; this.up = null; }

  // --- every picture ------------------------------------------------------------------------------------------------------------

  update(t, real) {
    if (this.mine) return this.byHand(real);
    if (this.once) this.byReplay(t); else if (this.view) this.byView(); else if (this.arena.phase === 'intro') { /* frameIntro has put it there */ } else this.byFilm(t, real);
    if (this.view || this.arena.phase === 'intro') { this.crew(); this.film.work(6, 0); }      // the entrances are the time to think about the fight
    this.apply(real);
  }

  apply(real) {
    const { camera } = this; this.wobble += real; camera.up.fromArray(this.up ?? UP); camera.position.copy(this.from); camera.lookAt(this.to);
    if (!STILL.matches && !this.view?.still && this.arena.phase !== 'intro' && this.arena.phase !== 'load' && !this.mine) {
      const s = this.arena.tremor?.shake(this.from, this.arena.t, _w) ?? _w.set(0, 0, 0), lens = tanOf(this.fov), most = lens * 0.075, soft = (x) => most * Math.tanh((x * 0.75) / most);       // the tripod jumps; a long lens shows more of it, but never so much that one loses the picture
      camera.rotateX(soft(s.x)); camera.rotateY(soft(s.y)); camera.position.z = Math.max(0.03, camera.position.z + s.z);
      const w = this.wobble, k = lens * 0.006; camera.rotateX((Math.sin(w * 1.9) + 0.5 * Math.sin(w * 4.3 + 1)) * k * 0.6); camera.rotateY((Math.sin(w * 1.4 + 2) + 0.5 * Math.sin(w * 3.7)) * k);       // a hand on the grip
    }
    const fov = this.beside(); if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); this.focus = (this.inCab && !this.view && !this.once && !this.mine) ? this.inCab : this.from.distanceTo(this.to);
  }

  // --- the viewer's own hand ----------------------------------------------------------------------------------------------------

  // Drag: round what one looks at. Wheel or two fingers: nearer, further. Right button or shift: along. Double click on a machine: stay with it, beside it: with both
  hands() {
    const el = this.arena.renderer.domElement, held = new Map(); let wide = 0; this.off = new AbortController(); const on = (name, f, more = {}) => el.addEventListener(name, f, { signal: this.off.signal, ...more }), zoom = (k) => { this.take(); this.mine.far = clamp(this.mine.far * k, 0.35 * this.scale, this.half * 2.4); };
    el.style.touchAction = 'none';
    on('contextmenu', (e) => e.preventDefault());
    on('pointerdown', (e) => { held.set(e.pointerId, [e.clientX, e.clientY]); wide = 0; try { el.setPointerCapture(e.pointerId); } catch { /* already gone */ } });
    on('pointermove', (e) => {
      const was = held.get(e.pointerId); if (!was) return; const dx = e.clientX - was[0], dy = e.clientY - was[1];
      if (held.size > 1) { held.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...held.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (wide) zoom(wide / Math.max(d, 1)); wide = d; return; }        // two fingers
      if (!this.mine && Math.hypot(dx, dy) < 5) return;
      this.take(); held.set(e.pointerId, [e.clientX, e.clientY]); if (e.buttons & 2 || e.shiftKey) { this.along(dx, dy); return; } this.mine.turn -= dx * 0.0052; this.mine.lift = clamp(this.mine.lift + dy * 0.004, -0.2, 1.45);
    });
    for (const name of ['pointerup', 'pointercancel']) on(name, (e) => { held.delete(e.pointerId); wide = 0; });
    on('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
    on('dblclick', (e) => { const r = el.getBoundingClientRect(); this.stay(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); });
  }

  // the picture stays the same in the moment somebody takes the camera
  take() {
    if (this.mine) return; const d = _w.subVectors(this.from, this.to), lens = clamp(this.fov, 38, 50), lim = this.half - 0.16; let far = d.length(), k = tanOf(this.fov) / tanOf(lens);
    for (const c of ['x', 'y']) { const past = Math.abs(this.from[c]) - lim, way = Math.sign(this.from[c]) * d[c]; if (past > 0 && way > past) k = Math.min(k, 1 - past / way); }      // from behind the wall straight on through it, not to one side
    this.mine = { turn: Math.atan2(d.y, d.x), lift: Math.asin(clamp(d.z / far, -0.2, 0.99)), far: clamp(far * k, Math.min(far, 0.5 * this.scale), this.half * 2), lens, on: null, off: this.to.clone().sub(this.subject(null)) }; this.vel.set(0, 0, 0); this.arena.hud?.camera?.(true);
  }
  give() { if (!this.mine) return; this.mine = null; this.up = null; this.arena.hud?.camera?.(false); this.fresh(); }

  along(dx, dy) { const m = this.mine, k = (m.far * tanOf(m.lens) * 2) / (this.arena.high || 900), c = Math.cos(m.turn), s = Math.sin(m.turn); m.off.x += (s * dx - c * dy * -1 * Math.sin(m.lift)) * k * 1; m.off.y += (-c * dx - s * dy * -1 * Math.sin(m.lift)) * k; m.off.z = clamp(m.off.z + dy * k * Math.cos(m.lift), -0.3, this.room.lid); const lim = this.half; m.off.x = clamp(m.off.x, -lim, lim); m.off.y = clamp(m.off.y, -lim, lim); }

  stay(x, y) {
    this.take(); let best = null, least = 0.45; this.arena.fighters.forEach((f, k) => { const p = _w.copy(f.at).project(this.camera), d = Math.hypot((p.x - x) * this.camera.aspect, p.y - y); if (p.z < 1 && d < least) { least = d; best = k; } });
    this.mine.on = best; this.mine.off.set(0, 0, 0); if (best != null) { const near = this.arena.fighters[best].size; this.mine.far = clamp(this.mine.far, near * 3.2 + 0.3 * this.scale, near * 4.5 + 0.3 * this.scale); }
  }

  subject(on, out = _s) { const { fighters } = this.arena; if (on != null && fighters[on]) out.copy(fighters[on].at); else { out.copy(fighters[0].at); if (fighters[1]) out.add(fighters[1].at).multiplyScalar(0.5); } out.z = Math.max(0.08, out.z * 0.6); return out; }

  byHand(real) {
    const m = this.mine, goal = this.subject(m.on).add(m.off); goal.z = Math.max(0.03, goal.z); if (real > 0) spring(this.to, this.vel, goal, m.on == null ? 6 : 12, real);      // whoever stays with one of them wants to see it, also when it is quick
    const c = Math.cos(m.lift); this.from.set(this.to.x + Math.cos(m.turn) * c * m.far, this.to.y + Math.sin(m.turn) * c * m.far, this.to.z + Math.sin(m.lift) * m.far); this.keep(this.from); this.fov += (m.lens - this.fov) * (1 - Math.exp(-Math.max(real, 0.016) * 5)); this.up = null; this.apply(real);
  }

  keep(p, gap = 0.16) {                                     // inside the box, above the floor, and never inside a machine
    const lim = this.half - gap; p.x = clamp(p.x, -lim, lim); p.y = clamp(p.y, -lim, lim); p.z = clamp(p.z, 0.05 * this.scale, this.room.lid - 0.15);
    for (const f of this.arena.fighters) for (const u of f.units) { const r = u.size * 1.05 + 0.22 * this.scale, d = p.distanceTo(u.at); if (d < r && d > 1e-4) { p.sub(u.at).multiplyScalar(r / d).add(u.at); p.z = Math.max(p.z, 0.08 * this.scale); p.x = clamp(p.x, -lim, lim); p.y = clamp(p.y, -lim, lim); } }
    return p;
  }

  dispose() { this.off.abort(); }
}

function spring(x, v, goal, w, dt) {                        // critically damped, exact for any step
  const e = Math.exp(-w * dt); for (const k of ['x', 'y', 'z']) { const d = x[k] - goal[k], q = (v[k] + w * d) * dt; v[k] = (v[k] - w * q) * e; x[k] = goal[k] + (d + q) * e; }
}
const UP = [0, 0, 1], _w = new V(), _s = new V(), path = () => ({ from: [0, 0, 0], to: [0, 0, 0], fov: 36, focus: 3 }), _v = path(), _o = path();
