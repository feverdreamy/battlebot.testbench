// What the evening is played on: the agreement between the three who build it, and with page and server.
//
//   PICTURE  client/arena.js effects.js fight/* box/* sound.js sound/* and this file
//   CAMERA   client/director.js show/camera.js show/replay.js
//   EVENT    show/night.js entrance.js faceoff.js finish.js light.js words.js people.js, client/show-lab.js, public/show.html
//   somebody else: show/pilot.js headset.js (S/show-pilot), client/yard/* (S/kerf-xl-place), client/big/* (S/kerf-xl-skin)
//
// const stage = stageOf(arena)      everything EVENT and CAMERA may use. They reach into nothing else of the arena.
//
//   stage.kind 'bot' | 'mech'   .size 'small' | 'large'   .scale      from the head of the tape and the class; scale 1 = the 7 m box
//   stage.scene .renderer .key .into()   for whoever is drawn beside the machines; .eyes.enable(6): a layer the camera is to see (the drawn eyes and mouths of the crew)
//   stage.tape .fighters .camera .root                               as they are in the arena
//   stage.t                       second of the tape
//   stage.free                    { left, top, right, bottom } px that the page has covered
//   stage.carry(side, where)      where a machine is while the tape stands at 0: { ahead: m along its own heading, up: m, rolled: m, turn: rad, seen: bool }
//                                 counted from the place it has at second 0. null: back on the tape. Only before the bell and after the end. With `rolled` the
//                                 wheels turn as far as it still has to go (`ahead`). walk: s: where the recorded way in has it at that second
//                                 fighters[side].at is where one sees it. fighter.outline() gives the tape's own place: put fighter.group.matrix over it
//   stage.walk(side)              Tape of this very mech walking in, or null (the first seconds before the fight, worked out by the engine; its last pose is the first one of the fight)
//   stage.ahead                   { r, have, need, ready, late }     the head start: r seconds of fight worked out per real second, have and need in seconds of
//                                 tape. need = max(3, min(25, 60 (1 - r))) small, seconds x (1 - r) + 3 large. ready: nobody has to wait after the bell.
//                                 late: s that are still missing at this pace
//   stage.seek(t)  .aside() .takeBack()                               for the replay
//   stage.place                   the box or the yard, the same face for both:
//       .size .lid .wall (from here outwards the camera is behind it) .posts [m along the wall] .eye { min, max } (height a camera may stand at)
//       .lamps(k, level)          k 0 over A, 1 over B, 2 between them; 0 … 1. They light the place and are seen burning
//       .spot(side, level, at?)   one lamp over a machine, beside the hatch, never over it; at: follow this point
//       .carried(level, from, to) one lamp on a stand that is carried about, 420 candela at level 1. Spots and this one exist from the start with level 0: a lamp added later
//                                 makes every material compile again, 1 to 3 s
//       .film(level, pair, eye, cut, hand)   the two spots as the key and the back light of a film round the pair, seen from the lens; 0: spots of the evening again
//       .hall(level)              the people outside (room.people.uLight)
//       .scribe(draw, box)        draw(g, X, Y, k) into the drawing on the floor (box) or in white line paint (yard); only `box` { x0, y0, x1, y1 } (m) is sent to the card
//       .way(side, k, m)          hatch or gate open 0 … 1, and the lift m over the floor, seen or not. Yard: one gate
//       .cheer(k)                 the hall gets up
//       .mark(side)               [x, y, floor] beside the box where the pilot of a small mech or the builder stands during the fight
//   stage.sound.play(name, told, late)                                there are arena_door arena_lock start_light count_beat horn end_horn crowd_* engine_*. Needed:
//                                 contactor (a lamp group goes on), hoist (motor of a lift, 'lift' is taken), hoist_lock, and a filter `speaker` for the
//                                 pilot of a large mech. Until they exist the call is silent
//   stage.on(name, fn)            'count' 'bell' 'end' 'hit' (loud ones only, in the moment they are seen) 'dry' (the tape has run out) 'wet' (it goes on)
//
// Who calls whom, in every picture:   arena.advance(real) → night.step(real) → rate = min(night.rate, director.rate(t)) → machines, effects, traces →
// director.update(t, real) (view of the night before and after, own choice in the fight) → light.step → picture. night.step may take 0.3 ms, everybody else what they take.
//
// PAGE    new Arena(host, { hud, match, round, free })
//         arena.night.skip() · arena.night.faceoff(state.match.faceoff) and .last(state.match.last) whenever they change · arena.night.on('phase', fn)
//         The page hides sheets, strip and controls until 'fight' and shows one control: Skip. It sends { t: 'bell' } to the server with it, so that nobody is
//         asked any more. At 'done' arena.night.sheet() gives the drawing over the wreck and where it lies on the screen; the result page takes it from there.
//         An old fight: match.faceoff = { lines: record.words.before, waiting: null }, match.last = record.words.after. #/count and `at` go straight into the tape.
// SERVER  (kerf-agents, server/faceoff.js, since 1e9c463) state.match.faceoff: null or { lines: [{ side, say, t }], waiting: side | null, until: ms | null, first: side }.
//         waiting null: it is over. until null while somebody is waited for: that one is just being given the picture. Only in the first round.
//         state.match.last: null or [{ side, say }], for 45 s after the last round. In the record: words { before, after }, or none when nobody spoke.
//         The fight is worked out from the same moment and waits for nobody.
// VOID    When the engine itself breaks, the round is worked out again, at most twice, then it is 'no contest' (sim/bout.js, kerf-rules; a line `k: 'void'`, then a
//         new tape under a new fight id). The page tells the evening: night.void(why). Before the bell nobody notices: `stare` lasts longer. After the bell
//         (the tape is watched while it is worked out): lamps to `count`, one plain sentence, then the same round with the 6 s before a bell. No loser, no
//         replay, no wreck. result.how === 'no contest': the tape may be a head and an end only; `result.say` is the sentence, both machines stand in light.
// FAILURE The count shows, small, the tape's own sentence about why it went down (`why` or `say` of the last dead, off, drive or seat event of that side), so
//         that one sees whether the build, the program or the opponent did it. None there: nothing is shown.
// PILOT   (S/show-pilot, client/show/pilot.js and headset.js) small mech: new Pilot(worker, { mech, mark, colour }), mark = stage.place.mark(side); every picture
//         pilot.command(pose, t) from the tape (30 times a second or more), pilot.event(e), pilot.mood('stare' | 'fight' | 'break' | 'won' | 'lost'). EVENT makes
//         them and hands them on, CAMERA has them as stage.pilots[side] { eye(out), outline(out) } for pictures with pilot and mech in one.
//         Large mech: levers and pedals of the cab from the same frame of the tape, `cab: { l: [y, x, twist, roll, trigger], r, p, th }` (r3/mechs/controls.md, 6).

const free = { left: 0, top: 0, right: 0, bottom: 0 };

export function stageOf(arena, options) { return new Stage(arena, options); }

class Stage {
  constructor(arena, { match = null } = {}) {
    Object.assign(this, { arena, match, pilots: [null, null], people: null });
    this.heard = new Map();
    this.place = placeOf(arena);
    this.sound = { play: (name, told, late) => arena.sound?.cue?.(name, told, late) ?? null };
  }

  get kind() { const { head } = this.arena; return this.match?.kind ?? head?.arena?.kind ?? head?.kind ?? (head?.robots?.some((r) => r.mech) ? 'mech' : 'bot'); }
  get size() { return this.arena.room.size > 10 ? 'large' : 'small'; }
  get scale() { return this.arena.scale; }
  get tape() { return this.arena.tape; }
  get fighters() { return this.arena.fighters; }
  get camera() { return this.arena.camera; }
  get scene() { return this.arena.scene; }
  get renderer() { return this.arena.renderer; }
  get key() { return this.arena.light.key; }
  // the target the picture is drawn into: shaders are made for it, and whoever is given it leaves the shadows to the arena
  get into() { return () => this.arena.lens.scene; }
  get eyes() { return this.arena.camera.layers; }
  get root() { return this.arena.root; }
  get t() { return this.arena.t; }
  get free() { return this.arena.free ?? free; }
  get ahead() { return this.arena.ahead(); }

  carry(side, where) { this.arena.fighters[side]?.carry(where, where?.walk === undefined ? null : this.walk(side)); }
  walk(side) { return this.arena.walks?.[side] ?? null; }
  seek(t) { this.arena.seek(t, true); }
  aside() { this.arena.aside(); }
  takeBack() { this.arena.takeBack(); }

  on(name, fn) { if (!this.heard.has(name)) this.heard.set(name, []); this.heard.get(name).push(fn); return this; }
  say(name, what) { for (const fn of this.heard.get(name) ?? []) fn(what); }
}

// The box and the yard have the same face. What a place does not have (no lift in the yard, no gate in the box) does nothing
function placeOf(arena) {
  return {
    get size() { return arena.room.size; }, get lid() { return arena.room.lid; }, get wall() { return arena.room.half; },
    get posts() { const { half, size, frame: { posts } } = arena.room; return Array.from({ length: posts + 1 }, (_, k) => -half + (k / posts) * size); },
    get eye() { return { min: 0.05, max: arena.room.lid - 0.15 }; },
    lamps(k, level) { arena.rig.lamps(k, level); if (arena.room.edge) arena.room.edge.on(Math.max(...arena.rig.level)); },
    spot(side, level, at) { arena.rig.spot(side, level, at); },
    carried(level, from, to) { arena.rig.carried(level, from, to); },
    film(level, pair, eye, cut, hand) { arena.rig.film?.(level, pair, eye, cut, hand); },
    hall(level) { arena.rig.hall(level); },
    scribe(draw, box) { arena.room.scribe(draw, box); },
    way(side, k, m) { arena.room.way(side, k, m); },
    cheer(k) { arena.room.cheer(k); },
    mark(side) { return arena.room.mark(side); },
  };
}
