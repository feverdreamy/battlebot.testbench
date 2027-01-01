// The evening on a real recorded fight, exactly as the game shows it, with a script in the place of the server.
// A driven fight (case=driven, &waits=25: s from a bell until the next round may be shown) has a stage of its own between two rounds: show.reach('corner', 2), show.film(['corner:1', …])
//   show.html?case=both[&tape=/tapes/x.ndjson.gz][&run][&from=0][&round=2][&sound][&plain][&pilot][&wide=2560&high=1440]      case: one of show/cases.js. run: plays it. from: opens at that second
//                                                                                              of the tape. plain: figures instead of the crew. pilot: with headsets
//   await show.to(12.4)              plays on, without drawing, to that second of the evening and draws it
//   await show.reach('words', 1.2)   as far as 1.2 s into that phase
//   await show.film([2.1, 'words:1.2', …], { cols, wide })      several of them side by side. ['fight:5', …six metres, fov]: from a place of your own, see peek()
//   await other('long')              another evening on the same page
import { Vector3 } from 'three';
import { Arena } from './arena.js';
import { CASES } from './show/cases.js';
import { standIn } from './show/people.js';

const ask = new URLSearchParams(location.search), host = document.getElementById('host'), FRAME = 1 / 60;
// Nobody writes anything over the picture here except the evening itself, as on the page (client/page/screens/ring.js)
const silent = () => new Proxy({ root: document.createElement('div'), room: () => ({ x0: -0.9, x1: 0.9, y0: -0.86, y1: 0.86 }) }, { get: (own, name) => own[name] ?? (() => {}) });
if (ask.has('wide')) Object.assign(host.style, { width: `${ask.get('wide')}px`, height: `${ask.get('high')}px` });

class Lab {
  constructor(chosen) {
    Object.assign(this, { chosen, t: 0, log: [] });
    const round = Number(ask.get('round') ?? chosen.round ?? 1);
    this.arena = new Arena(host, { quality: ask.get('quality') ?? 'high', hud: silent(), match: chosen.match, round, loop: false });
  }

  // crew, pilot: the classes of the characters; spar: the movements of two mechs that are not there yet (show/sparring.js), for the pilots to make
  async start({ crew = null, pilot = null, spar = null } = {}) {
    const { arena, chosen } = this, from = ask.has('from') ? Number(ask.get('from')) : 0;
    arena.evening = { crew, pilot, void: chosen.void };
    this.spar = spar && chosen.mech ? new spar({ onEvent: (side, e) => this.feels(side, e) }) : null;
    if (!ask.has('sound')) arena.sound.start = () => {};
    if (chosen.mech) this.dresses(chosen.mech);
    await arena.play(ask.get('tape') ?? chosen.tape, { live: true, evening: !ask.has('from'), from });
    if (chosen.ahead) Object.defineProperty(arena.stage, 'ahead', { get: () => chosen.ahead(this.t) });
    while (!arena.tape.ended) await new Promise((r) => setTimeout(r, 50));
    arena.renderer.domElement.style.transition = 'none';
    this.night = arena.night;
    if (arena.tape.head.rounds) this.waits(Number(ask.get('waits') ?? chosen.waits ?? 0));
    if (this.spar) arena.tape.helm = (side) => ({ pose: this.spar[side ? 'b' : 'a'].pose });
    this.night.on('phase', (name) => this.log.push([+this.t.toFixed(2), name]));
    await Promise.all(this.night.people.map((p) => p.ready));
  }

  // There is no mech on a tape yet: a stand-in of its size goes along with the machine of the tape, and a seat in its head
  dresses({ tall }) {
    const { arena } = this, opens = arena.opens.bind(arena);
    arena.opens = () => {
      arena.fighters.forEach((f, side) => {
        const { node, seat } = standIn('mech', { tall, colour: this.chosen.match.sides[side].colour });
        const { linkNodes } = f.built, body = linkNodes[0];                                  // the links move, the group they are in stays where it is
        for (const own of f.group.children) if (linkNodes.includes(own)) for (const part of own.children) part.visible = false; else own.visible = false;
        body.add(node);
        if (this.spar) f.model.mech = { facts: this.spar.facts };
        f.model.cab = { link: f.links[0].id, seat: seat.toArray().map((v) => v * 1000) };
        const [x, y] = [0.16 * tall, 0.34 * tall];
        f.hulls = [{ k: 0, unit: 0, name: f.first, corners: Array.from({ length: 8 }, (_, n) => new Vector3(n & 1 ? x : -x, n & 2 ? y : -y, n & 4 ? tall : 0)) }];
        Object.assign(f, { tall, size: Math.hypot(x, y) });
      });
      opens();
    };
  }

  // The whole tape is there already. Here a round of a driven fight can only be shown some seconds after the bell before it, and both think meanwhile
  waits(seconds) {
    const { corner } = this.night, { chosen } = this;
    Object.defineProperty(corner, 'ready', { get: () => (corner.spent ?? 0) >= seconds });
    corner.now = () => this.t * 1000;
    this.thinks = () => {
      const from = this.t - (corner.spent ?? 0), until = (side) => from + (chosen.takes?.[side] ?? 8);
      this.night.duel({ sides: [0, 1].map((side) => ({ thinking: corner.on && this.t < until(side) ? { since: (from - 6) * 1000, until: until(side) * 1000 } : null })) });
    };
  }

  // What happens to the two who are not there
  feels(side, e) {
    if (e.e === 'mood') return;                                                               // the evening says that itself
    for (const p of this.night.people) if (p.pilot && (side === 'both' || p.side === (side === 'b' ? 1 : 0))) p.pilot.event(e);
  }

  // The server's side of it: what is said when, by this clock
  serve() {
    this.thinks?.();
    const { night, chosen, t } = this, now = chosen.faceoff?.(t) ?? null, key = JSON.stringify(now);
    if (key !== this.sent) { this.sent = key; night.faceoff(now); }
    const over = this.log.find(([, name]) => name === 'over')?.[0], last = over === undefined ? null : chosen.last?.(t - over) ?? null, word = JSON.stringify(last);
    if (word !== this.word) { this.word = word; night.last(last); }
  }

  tick(real) {
    this.t += real;
    this.serve();
    if (this.night.phase === 'fight') this.spar?.step(real);
    this.arena.advance(real);
    this.watch();
  }

  // Something that is no number anywhere makes everything it touches vanish. The first one is told
  watch() {
    if (this.lost) return;
    const { camera } = this.arena, all = { camera: camera.position, turn: camera.quaternion, ...Object.fromEntries(this.night.people.flatMap((p) => [[`${p.side} at`, p.at], [`${p.side} eyes`, p.worker?.figure.eyesOn ?? p.at], [`${p.side} hand`, p.worker?.lanes[0].pair.R.p ?? p.at]])) };
    const bad = Object.entries(all).filter(([, v]) => !Number.isFinite(v.x + v.y + v.z)).map(([name]) => name);
    if (bad.length) { this.lost = bad; console.warn(`no number at ${this.t.toFixed(2)} s: ${bad.join(', ')}`, JSON.stringify(this.where())); }
  }

  // Without a picture it is much faster. The last ones before it are drawn, so that shadows, mirrors and slow lamps have arrived
  async until(there, most = 240) {
    const { arena } = this, draw = arena.picture;
    arena.renderer.setAnimationLoop(null);
    arena.picture = () => {};
    for (let n = 0; !there() && this.t < most; n++) { this.tick(FRAME); if (n % 90 === 89) await new Promise((r) => setTimeout(r, 0)); }
    arena.picture = draw;
    for (let n = 0; n < 5; n++) this.tick(FRAME / 5);
    return this.where();
  }

  to(t) { return this.until(() => this.t >= t - FRAME); }
  reach(phase, seconds = 0) { const after = () => this.log.findLastIndex(([, name]) => name === phase) >= 0; return this.until(() => after() && (this.night.phase !== phase || this.night.clock >= seconds)); }
  where() { const { phase, clock, view } = this.night; return { t: +this.t.toFixed(2), phase, clock: +clock.toFixed(2), tape: +this.arena.t.toFixed(2), view: view && `${view.name} ${view.side ?? ''}`.trim() }; }

  async film(times, { cols = 3, wide = 1800 } = {}) {
    const { arena } = this, w = Math.round(wide / cols), h = Math.round((w * arena.high) / arena.wide), sheet = Object.assign(document.createElement('div'), { className: 'lab-strip' }), told = [];
    Object.assign(sheet.style, { position: 'fixed', left: 0, top: 0, zIndex: 99, width: `${w * cols}px`, height: `${h * Math.ceil(times.length / cols)}px`, background: '#000' });
    for (const [k, what] of times.entries()) {
      const [when, ...from] = [what].flat();
      told.push(typeof when === 'number' ? await this.to(when) : await this.reach(...String(when).split(':').map((x, n) => (n ? Number(x) : x))));
      if (from.length) this.peek(...from);
      sheet.append(this.still(w, h, (k % cols) * w, Math.floor(k / cols) * h, `${told.at(-1).t} s, ${told.at(-1).phase}`));
    }
    document.querySelectorAll('.lab-strip').forEach((x) => x.remove());
    document.body.append(sheet);
    return told;
  }

  // The same moment from a place no lens of the evening stands in: ['fight:5', x, y, z, to x, y, z, fov] in a film
  peek(x, y, z, tx, ty, tz, fov = 40) {
    const { arena } = this, { camera } = arena;
    camera.position.set(x, y, z);
    camera.up.set(0, 0, 1);
    camera.lookAt(tx, ty, tz);
    Object.assign(camera, { fov, zoom: 1 }).updateProjectionMatrix();
    camera.updateMatrixWorld();
    arena.picture(0);                      // nothing instead of the 0 is no number, and every picture after it stays black
  }

  // One picture of the strip: the canvas as it is, and over it a copy of everything that is written
  still(w, h, x, y, title) {
    const { arena } = this, box = document.createElement('div'), c = document.createElement('canvas'), over = document.createElement('div'), picture = arena.renderer.domElement;
    Object.assign(box.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, overflow: 'hidden' });
    c.width = arena.wide; c.height = arena.high;
    c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height);
    Object.assign(c.style, { position: 'absolute', inset: 0, transform: picture.style.transform, outline: picture.style.outline });
    Object.assign(over.style, { position: 'absolute', left: 0, top: 0, width: `${arena.wide}px`, height: `${arena.high}px`, transform: `scale(${w / arena.wide})`, transformOrigin: '0 0' });
    for (const one of arena.root.children) {
      if (one === picture) { over.append(c); continue; }
      if (one.hidden || !/^(night|show)-/.test(one.className.baseVal ?? one.className)) continue;
      const copy = one.cloneNode(true), rules = one.querySelectorAll('canvas');
      copy.querySelectorAll('*').forEach((e) => { e.style.transition = 'none'; });
      copy.querySelectorAll('canvas').forEach((e, k) => { if (rules[k].width) e.getContext('2d').drawImage(rules[k], 0, 0); });
      over.append(copy);
    }
    box.append(over, Object.assign(document.createElement('small'), { textContent: title, style: 'position:absolute;left:10px;top:6px;font:600 15px sans-serif;color:#fff' }));
    return box;
  }

  run() {
    const { arena } = this;
    let last = performance.now();
    arena.renderer.setAnimationLoop((now) => { const real = Math.min(0.1, (now - last) / 1000); last = now; this.tick(real); });
  }

  // How long a picture takes: n of them one after the other, each waited for. js: until everything is handed to the card. card: what the card itself says it took.
  // On a full computer only `card` and the least of `js` say something about us
  async cost(n = 90) {
    const { arena } = this, gl = arena.renderer.getContext(), clock = gl.getExtension('EXT_disjoint_timer_query_webgl2'), all = [], js = [], own = [], card = [], asked = [], pixel = new Uint8Array(4), step = this.night.step.bind(this.night);
    this.night.step = (real) => { const t = performance.now(); step(real); own.push(performance.now() - t); };
    arena.renderer.setAnimationLoop(null);
    for (let k = 0; k < n; k++) {
      const t = performance.now(), q = clock && gl.createQuery();
      if (q) gl.beginQuery(clock.TIME_ELAPSED_EXT, q);
      this.tick(FRAME);
      if (q) { gl.endQuery(clock.TIME_ELAPSED_EXT); asked.push(q); }
      js.push(performance.now() - t);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      all.push(performance.now() - t);
      if (k % 10 === 9) await new Promise((r) => setTimeout(r, 0));
    }
    this.night.step = step;
    await new Promise((r) => setTimeout(r, 200));
    for (const q of asked) { if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) card.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
    const say = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? { least: +s[0].toFixed(2), half: +s[s.length >> 1].toFixed(2), 'of 95 %': +s[Math.floor(s.length * 0.95)].toFixed(2) } : null; };
    return { phase: this.night.phase, t: +this.t.toFixed(1), card: say(card), js: say(js), both: say(all), evening: say(own), size: [gl.drawingBufferWidth, gl.drawingBufferHeight], calls: arena.renderer.info.render.calls };
  }
}

const some = async (what, load) => { try { return await load(); } catch (error) { console.warn(`${what}: not here, plain figures instead. ${error.message}`); return null; } };
const cast = async () => (ask.has('plain') ? {} : {
  crew: await some('Crew', async () => (await import('./crew/index.js')).Crew),
  ...(ask.has('pilot') ? { pilot: await some('Pilot', async () => (await import('./show/pilot.js')).Pilot), spar: await some('Sparring', async () => (await import('./show/sparring.js')).Sparring) } : {}),
});

// Another evening on the same page: await other('long')
window.other = async (name) => {
  window.show?.arena.dispose();
  window.show = new Lab(CASES[name]);
  await window.show.start(await cast());
};
await other(ask.get('case') ?? 'both');
window.ready = true;
if (ask.has('run')) show.run();
