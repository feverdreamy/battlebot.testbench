// Runs inside the sandbox, once per avatar. Everything an agent's code can touch is defined here.
// It hands the host a few functions: tick runs 60 times a second and flush gives back a list of motor orders.
// Agent code can overwrite anything it can see, so what this file relies on is taken before any of it runs.
export const PRELUDE = String.raw`
(() => {
'use strict';
const G = globalThis, { JSON, Math, Object, Array, Promise, String, Symbol, Reflect, Function, Set, RegExp, RangeError, TypeError, Error, isFinite } = G, { parse, stringify } = JSON;
const D = Math.PI / 180, R = 180 / Math.PI, Q = []; let S = null, T = 0, waits = [], reflexes = [], nextId = 1, live = 0, err = null, version = 0, logs = [];
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
class V3 extends Array { get x() { return this[0]; } get y() { return this[1]; } get z() { return this[2]; } }
const V = (a) => V3.from([num(a[0], 0), num(a[1], 0), num(a[2], 0)]);
const vec = { add: (a, b) => V([a[0] + b[0], a[1] + b[1], a[2] + b[2]]), sub: (a, b) => V([a[0] - b[0], a[1] - b[1], a[2] - b[2]]), scale: (a, s) => V([a[0] * s, a[1] * s, a[2] * s]), mix: (a, b, t) => V([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t)), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => V([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]), len: (a) => Math.hypot(a[0], a[1], a[2]), dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return V([a[0] / l, a[1] / l, a[2] / l]); } };
const part = (o, n) => { const g = o && o.p && o.p[n]; if (!g) return undefined; const v = V(g); Object.defineProperty(v, 'vel', { value: V([g[3], g[4], g[5]]) }); Object.defineProperty(v, 'speed', { value: Math.hypot(g[3], g[4], g[5]) }); return v; };
const NAMES = ['head', 'chest', 'hips', 'handL', 'handR', 'elbowL', 'elbowR', 'shoulderL', 'shoulderR', 'kneeL', 'kneeR', 'footL', 'footR', 'hand3', 'hand4', 'hand5', 'hand6', 'foot3', 'foot4', 'foot5', 'foot6'];
const person = (get) => { const o = {}; for (const n of NAMES) Object.defineProperty(o, n, { enumerable: true, get: () => part(get(), n) }); for (const k of ['health', 'energy', 'stagger', 'down', 'facing', 'moving', 'airborne', 'name', 'holdingL', 'holdingR', 'x', 'y', 'saying', 'stance']) Object.defineProperty(o, k, { enumerable: true, get: () => { const g = get(); return g ? g[k] : undefined; } }); Object.defineProperty(o, 'here', { get: () => !!get() }); return o; };
const me = person(() => S && S.me), foe = person(() => S && S.others[0]);
me.reach = function (p, hand) { const s = part(S.me, hand === 'L' ? 'shoulderL' : 'shoulderR'); return vec.dist(s, spot(p)) <= num(S.me.reach && S.me.reach[hand === 'L' ? 'handL' : /^hand\d$/.test(hand) ? hand : 'handR'], 0.62); };
me.distanceTo = (p) => { p = spot(p); return Math.hypot(p[0] - S.me.x, p[1] - S.me.y); };
me.angleTo = (p) => { p = spot(p); let a = Math.atan2(p[1] - S.me.y, p[0] - S.me.x) * R - S.me.facing; while (a > 180) a -= 360; while (a < -180) a += 360; return a; };
const toMe = (p) => { p = spot(p); const f = S.me.facing * D, c = Math.cos(f), s = Math.sin(f), x = p[0] - S.me.x, y = p[1] - S.me.y; return V([c * x + s * y, -s * x + c * y, p[2]]); };
const toWorld = (p) => { const f = S.me.facing * D, c = Math.cos(f), s = Math.sin(f); return V([S.me.x + c * p[0] - s * p[1], S.me.y + s * p[0] + c * p[1], p[2]]); };
// anything that means a place: [x,y,z], 'foe.head', a live part, a thing
const spot = (p) => { if (typeof p === 'function') p = p(); if (typeof p === 'string') { const [w, n] = p.split('.'); if (w === 'foe') return part(S.others[0], n || 'chest') || V([0, 0, 1]); if (w === 'me') return part(S.me, n || 'chest'); if (S.spots && S.spots[p]) return V(S.spots[p]); const t = S.things.find((t) => t.name === p || String(t.id) === p); if (t) return V(t.at); const who = S.others.find((o) => String(o.name || '').toLowerCase() === w.toLowerCase()); if (who) return part(who, n || 'chest'); throw new Error('no such place: ' + p + '. Places: viewer, cursor, me.hips' + (S.others.length ? ', foe.head' : '') + S.things.slice(0, 8).map((t) => ', ' + t.name).join('') + S.others.map((o) => ', ' + o.name).join('')); } if (Array.isArray(p)) return V([p[0], p[1], p[2] == null ? 0 : p[2]]); if (p && p.at) return V(p.at); if (p && typeof p.x === 'number') return V([p.x, p.y, p.z || 0]); throw new Error('expected a place like [forward,left,up] or "foe.head", got ' + stringify(p)); };
const mine = (p) => (Array.isArray(p) && !(p instanceof V3) && !p.vel ? toWorld([num(p[0], 0), num(p[1], 0), num(p[2], 0)]) : p); // numbers an agent writes down are in its own frame; what its senses report is in the world's
let weight = 0, over = false; const send = (o) => { if (Q.length >= 240 || weight > 300000) { over = true; return; } const j = stringify(o); if (typeof j !== 'string') throw new TypeError('that is not something a body can do'); if (j.length > 60000) throw new RangeError('that is too much for one order'); weight += j.length; Q.push(j); }; // written down on the spot, so nothing of theirs runs later
const EASES = ['smooth', 'linear', 'in', 'out', 'strike', 'snap', 'spring'];
// ---- turning a pose into orders
const clean = (o) => { const r = {}; for (const k in o) if (o[k] != null) r[k] = o[k]; return r; };
const live3 = (h, key) => { // hand or foot target; functions and names are re-read every tick
  if (typeof h === 'string' || typeof h === 'function' || Array.isArray(h) || (h && h.at === undefined && typeof h.x === 'number')) h = { at: h }; h = { ...h }; let at = h.at; if (at === undefined && h.to !== undefined) at = h.to; const out = clean({ ...h, at: undefined, to: undefined, offset: undefined }); const off = h.offset;
  if (at === undefined) return out; const fr = h.frame || (typeof at === 'string' || (at && at.vel) ? 'world' : 'me');
  if (typeof at === 'function' || typeof at === 'string') { const id = nextId++; follow[key] = { id, f: () => { let p = spot(at); if (off) p = vec.add(p, off); return p; } }; out.at = follow[key].f(); out.live = id; } else { out.at = spot(at); if (off) out.at = vec.add(out.at, off); delete follow[key]; } out.frame = typeof at === 'string' ? 'world' : fr; return out;
};
const follow = {}; const LIMBS = ['handL', 'handR', 'footL', 'footR', 'hand3', 'hand4', 'hand5', 'hand6', 'foot3', 'foot4', 'foot5', 'foot6'];
const GROUPS = { hips: ['forward', 'left', 'height', 'bend', 'lean', 'turn'], spine: ['bend', 'lean', 'twist'], head: ['nod', 'tilt', 'turn', 'look'] };
const pose = (p, time, ease) => {
  if (!p || typeof p !== 'object') throw new Error('a pose is an object, e.g. { handR: [0.4, -0.1, 1.4], hips: { turn: 20 } }'); const o = { op: 'pose', T: time, ease: EASES.includes(ease) ? ease : 'smooth', set: {} };
  for (const k of Object.keys(p)) { const v = p[k]; if (v == null) continue;
    if (LIMBS.includes(k)) o.set[k] = v === 'auto' ? 'auto' : live3(v, k);
    else if (GROUPS[k]) { if (v === 'auto') { o.set[k] = 'auto'; continue; } const g = {}; for (const f of Object.keys(v)) { if (!GROUPS[k].includes(f)) throw new Error(k + ' has no "' + f + '". It takes: ' + GROUPS[k].join(', ')); if (f === 'look') { if (v.look == null || v.look === 'auto') g.look = null; else { const at = mine(v.look); const id = nextId++; follow.look = { id, f: () => spot(at) }; g.look = spot(at); g.live = id; } } else g[f] = num(v[f], 0); } o.set[k] = g; }
    else if (k === 'joints') o.set.joints = v; else if (k === 'fingersL' || k === 'fingersR') o.set[k] = Array.isArray(v) ? v.map((x) => num(x, 0)) : num(v, 0); else if (k === 'kneeL' || k === 'kneeR') o.set[k] = num(v, 0); else if (k === 'face') { api.face(v); }
    else throw new Error('unknown part "' + k + '". Parts: hips, spine, head, handL, handR, footL, footR, kneeL, kneeR, fingersL, fingersR, joints, face'); }
  send(o); };
const wait = (s) => new Promise((res) => waits.push({ t: T + Math.max(0, num(s, 0)), res }));
const until = (f, max = 10) => new Promise((res) => waits.push({ t: T + num(max, 10), f, res }));
const api = {
  me, foe, vec, spot, toMe, toWorld, wait, until,
  to: (time, p, ease) => { time = Math.max(0.02, num(time, 0.3)); pose(p, time, ease); return wait(time); },
  set: (p) => pose(p, 0), aim: (p) => pose(p, 0),
  relax: (time = 0.4, ...parts) => { send({ op: 'relax', T: num(time, 0.4), parts: parts.flat() }); for (const k of parts.flat().length ? parts.flat() : Object.keys(follow)) delete follow[k]; return wait(time); },
  walk: (p, o = {}) => { if (p === 'viewer') { const q = spot(p), dx = q[0] - S.me.x, dy = q[1] - S.me.y, d = Math.hypot(dx, dy), go = Math.max(0, d - Math.max(2.75, num(o.near, 0))); if (o.face == null) o = { ...o, face: 'viewer' }; o = { ...o, near: 0.12 }; p = V([S.me.x + dx / d * go, S.me.y + dy / d * go, 0]); } // up to where they are now: their eye drifts, and nobody should be chased
    p = mine(p); const id = nextId++; const w = typeof p === 'function' || typeof p === 'string'; const f = mine(o.face); const fl = typeof f === 'function' || typeof f === 'string'; if (w) follow.walk = { id, f: () => spot(p) }; else delete follow.walk; if (fl) follow.face = { id, f: () => { const q = spot(f); return [Math.atan2(q[1] - S.me.y, q[0] - S.me.x) * R, 0, 0]; } }; else delete follow.face; const faceV = fl ? follow.face.f()[0] : Array.isArray(f) ? Math.atan2(f[1] - S.me.y, f[0] - S.me.x) * R : f; send({ op: 'walk', id, to: spot(p), live: w, speed: o.speed, face: faceV, liveFace: fl, near: o.near, hold: !!o.hold, turnRate: o.turnRate }); return until(() => S.me.walkDone === id || S.me.walkId !== id && T > S.me.walkT0 + 0.1, num(o.max, 12)); },
  // step around somebody without taking your eyes off them
  circle: (dir = 'left', o = {}) => { const s = dir === 'right' ? 1 : -1, who = o.around || 'foe', q0 = spot(who), R1 = num(o.distance, Math.hypot(S.me.x - q0[0], S.me.y - q0[1])), sec = num(o.seconds, 0.7), end = T + sec; api.walk(() => { const q = spot(who), a = Math.atan2(S.me.y - q[1], S.me.x - q[0]) + s * 0.6; return [q[0] + Math.cos(a) * R1, q[1] + Math.sin(a) * R1, 0]; }, { face: who, speed: num(o.speed, 1.3), near: 0.05, hold: true }); const mine = nextId - 1; return wait(sec).then(() => { if (S.me.walkId === mine && T >= end - 0.02) api.stop(); }); },
  drive: (f, l, t) => send({ op: 'drive', v: [num(f, 0), num(l, 0), num(t, 0)] }),
  stop: () => send({ op: 'stop' }),
  turn: (deg, o = {}) => { const id = nextId++; send({ op: 'walk', id, to: [S.me.x, S.me.y, 0], face: S.me.facing + num(deg, 0), turnRate: o.turnRate, near: 0.2 }); return until(() => S.me.walkDone === id, 4); },
  face: (m, o) => send({ ...(typeof m === 'string' ? { mood: m } : m), ...(o || {}), op: 'face' }),
  facing: (p) => api.turn(me.angleTo(p)),
  jump: (o = {}) => { send({ ...o, op: 'jump' }); const h = Math.min(1.3, Math.max(0.05, num(o.height, 0.35))), v = Math.sqrt(19.62 * h), d = Math.min(0.32, Math.max(0.12, 0.13 + 0.16 * h)); return wait(num(o.windup, 0.24 + 0.1 * h) + 2 * (d + 0.05) / v + 2 * v / 9.81 + 0.1); },
  posture: (n, o) => { if (typeof n === 'object') { o = n; n = null; } send({ op: 'posture', name: n, over: o }); },
  gait: (o) => send({ ...o, op: 'gait' }),
  tool: (name, share = 1) => send({ op: 'tool', name: String(name).slice(0, 60), share: num(share, 0) }), // what turns by itself on this body: a saw, a drum. share -1 to 1
  grab: (s = 'R') => { send({ op: 'grab', side: s }); return wait(0.05); }, drop: (s = 'R') => send({ op: 'drop', side: s }),
  say: (t) => send({ op: 'say', text: String(t).slice(0, 400) }),
  ink: (p, o = {}) => send({ op: 'ink', part: p, on: o.on !== false, color: o.color, width: o.width }),
  fall: () => send({ op: 'fall' }), stayDown: (b = true) => send({ op: 'stayDown', on: !!b }),
  sound: (o) => send({ ...(typeof o === 'number' || typeof o === 'string' ? { note: o } : o), op: 'sound' }),
  conjure: (o) => send({ ...o, op: 'conjure' }), vanish: (t) => send({ op: 'vanish', what: typeof t === 'object' && t ? t.id : t }), sky: (o) => send({ ...o, op: 'sky' }),
  reflex: (f) => { const r = { f, on: true }; reflexes.push(r); return { stop: () => { r.on = false; } }; },
  every: (s, f) => { const st = { on: true }; (async () => { while (st.on) { await f(); await wait(Math.max(0.016, s)); } })().catch(fail); return { stop: () => { st.on = false; } }; },
  all: (...a) => Promise.all(a.flat()), log: (...a) => { if (logs.length < 40) logs.push(a.map((x) => (typeof x === 'object' ? stringify(plain(x)) : String(x).slice(0, 300))).join(' ').slice(0, 300)); },
  rand: (a = 0, b = 1) => a + (b - a) * rnd(), pick: (a) => a[Math.floor(rnd() * a.length)], clamp: (x, a, b) => Math.max(a, Math.min(b, x)), lerp: (a, b, t) => a + (b - a) * t, deg: R, rad: D,
  // music clock: beat counts from 0, phase 0..1 inside the beat
  onBeat: (n = 1) => { const m = S.music; if (!m) return wait(0.5); n = Math.max(0.125, num(n, 1)); const next = Math.max(0, (Math.floor((m.beat + 0.02) / n + 1e-6) + 1) * n); return until(() => S.music && S.music.beat >= next - 0.012, 30); }, // the margin above is wider than the one below, or a beat would count twice
  atBeat: (n) => { if (!S.music) return wait(0); n = num(n, 0); return until(() => S.music && S.music.beat >= n - 0.012, 60); },
};
Object.defineProperties(api, { time: { enumerable: true, get: () => T }, things: { enumerable: true, get: () => (S ? S.things.map((t) => ({ ...t, at: V(t.at) })) : []) }, others: { enumerable: true, get: () => S.others.map((_, i) => person(() => S.others[i])) }, music: { enumerable: true, get: () => S.music }, light: { enumerable: true, get: () => V(S.light) }, left: { enumerable: true, get: () => S.left } });
const API = {}; for (const k of Object.keys(api)) API[k] = { ...Object.getOwnPropertyDescriptor(api, k), configurable: true }; G.console = { log: api.log }; let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; Math.random = rnd;
const LONG = 'Your code ran too long in one tick. Use await wait(...) inside loops.', ODD = 'Your code threw something that could not be read.';
// what was thrown, in words. It can be anything at all, so nothing here may trust it
const why = (e) => { try { if (typeof e === 'string') return e.slice(0, 400); if (e === null || (typeof e !== 'object' && typeof e !== 'function')) return 'something thrown: ' + String(e).slice(0, 400); const n = e.name, m = e.message, s = e.stack; if (n === 'InternalError' && m === 'interrupted') return LONG; let t = typeof m === 'string' ? (typeof n === 'string' ? n : 'Error') + ': ' + m : 'something thrown: ' + stringify(e); t = String(t).slice(0, 400); if (typeof s === 'string') { const w = s.slice(0, 3000).split('\n').filter((l) => l.includes('move.js')).slice(0, 2).map((l) => l.trim()); if (w.length) t += ' @ ' + w.join(' < '); } return t.slice(0, 700); } catch (x) { return ODD; } };
const fail = (e) => { if (err) return; err = ODD; err = why(e); };
const host = {
  start: (keep) => { // what the last program left behind on the things everybody uses is cleared away. False: it could not be, start with a new sandbox
    for (const [o, own] of CLEAN) for (const k of Reflect.ownKeys(o)) if (!own.includes(k) && !Reflect.deleteProperty(o, k)) return false; for (const k in API) Object.defineProperty(G, k, API[k]); if (stringify([{ a: 1 }]) !== '[{"a":1}]') return false;
    version++; waits = []; if (!keep) reflexes = []; for (const k in follow) delete follow[k]; err = null; live = 1; logs = []; Q.length = 0; weight = 0; over = false; return true; },
  run: (p) => { const mine = version; Promise.resolve(p).then(() => { if (mine === version) live = 0; }, (e) => { if (mine === version) { live = 0; fail(e); } }); },
  sense: (j) => { S = parse(j); T = S.t; },
  tick: () => {
    const due = waits.filter((w) => T >= w.t - 0.004 || (w.f && (() => { try { return w.f(); } catch (e) { fail(e); return true; } })())); if (due.length) { waits = waits.filter((w) => !due.includes(w)); for (const w of due) w.res(T); }
    for (const r of reflexes) if (r.on) { try { r.f(me, foe, T); } catch (e) { fail(e); r.on = false; } } reflexes = reflexes.filter((r) => r.on);
  },
  flush: () => {
    let L = '', q = ''; for (const k in follow) { try { const f = follow[k], p = f.f(); L += (L ? ',' : '') + '"' + k + '":[' + f.id + ',' + num(p[0], 0) + ',' + num(p[1], 0) + ',' + num(p[2], 0) + ']'; } catch (e) { delete follow[k]; } }
    for (let i = 0; i < Q.length; i++) q += (i ? ',' : '') + Q[i]; Q.length = 0; weight = 0; if (over) { over = false; if (logs.length < 40) logs.push('(too many orders in one tick: 240 is the most, the rest were left out)'); }
    let l = ''; for (let i = 0; i < logs.length; i++) l += (i ? ',' : '') + stringify(String(logs[i])); logs.length = 0; return '{"q":[' + q + '],"live":{' + L + '},"busy":' + (!!live || waits.length > 0) + ',"reflexes":' + reflexes.length + ',"err":' + (err ? stringify(String(err)) : 'null') + ',"logs":[' + l + ']}';
  },
  kill: () => { version++; waits = []; reflexes = []; live = 0; for (const k in follow) delete follow[k]; Q.length = 0; weight = 0; },
  why,
};
// Some built-ins count along a length without ever looking up, so the clock can't stop them. They only take lists that could really exist
const isList = Array.isArray, view = ArrayBuffer.isView, apply = Reflect.apply, own = Object.getOwnPropertyDescriptor, MOST = 1e6;
const real = (o) => { if (typeof o === 'string') return true; if (o === null || (typeof o !== 'object' && typeof o !== 'function')) return true; if (isList(o)) return o.length <= MOST; if (view(o)) return true; const d = own(o, 'length'); return d ? typeof d.value === 'number' && d.value <= MOST : !('length' in o); };
// a copy with nothing hidden in it, and an end to it
const plain = (x) => { let n = 0; const go = (v, d) => { if (v !== null && typeof v === 'object' && typeof v.toJSON === 'function') v = v.toJSON(); if (typeof v === 'string') { if ((n += v.length / 40) > 2e4) throw new RangeError('that is far too much to write out'); return v; } if (v === null || typeof v !== 'object') return v; if (d > 40 || ++n > 2e4) throw new RangeError('that is far too much to write out'); if (v instanceof Number || v instanceof String || v instanceof Boolean) return v.valueOf(); if (isList(v)) { const o = []; if (v.length > 2e4) throw new RangeError('that is far too much to write out'); for (let i = 0; i < v.length; i++) o.push(go(v[i], d + 1)); return o; } const o = {}; for (const k of Object.keys(v)) Object.defineProperty(o, k, { value: go(v[k], d + 1), enumerable: true, configurable: true, writable: true }); return o; }; return go(x, 0); };
const guard = (o, k, bad) => { const f = o[k]; if (typeof f !== 'function') return; const g = { [k](...a) { if (bad(this, a)) throw new RangeError(k + ' was given something far too long'); return apply(f, this, a); } }[k]; Object.defineProperty(o, k, { value: g, writable: true, enumerable: false, configurable: true }); };
for (const k of Object.getOwnPropertyNames(Array.prototype)) if (!['constructor', 'length', 'push', 'pop', 'at', 'keys', 'values', 'entries', 'flat', 'flatMap'].includes(k)) guard(Array.prototype, k, k === 'concat' ? (o, a) => { if (!real(o)) return true; for (let i = 0; i < a.length; i++) if (!real(a[i])) return true; return false; } : (o) => !real(o));
Array.prototype.flat = { flat(d = 1) { const out = [], go = (l, n) => { for (let i = 0; i < l.length; i++) if (i in l) { if (n > 0 && isList(l[i])) go(l[i], n - 1); else out.push(l[i]); } }; go(this, +d || 0); return out; } }.flat; Array.prototype.flatMap = { flatMap(f, t) { return this.map(f, t).flat(); } }.flatMap;
for (const k of ['indexOf', 'lastIndexOf', 'includes', 'split', 'replace', 'replaceAll']) { const f = String.prototype[k]; String.prototype[k] = { [k](x, y) { if (this == null) throw new TypeError(k + ' of nothing'); const s = String(this); if (x == null || typeof x !== 'object' || isList(x)) { x = x === undefined && k === 'split' ? x : String(x); if (x && s.length * x.length > 2e7) throw new RangeError(k + ' was given something far too long'); } return arguments.length < 2 ? apply(f, s, [x]) : apply(f, s, [x, y]); } }[k]; }
guard(String, 'raw', (o, a) => !a[0] || !isList(a[0].raw) || !real(a[0].raw)); { const I = Object.getPrototypeOf(Object.getPrototypeOf([].values())); for (const k of Reflect.ownKeys(I)) if (typeof k === 'string') Reflect.deleteProperty(I, k); }
JSON.stringify = { stringify(x, f, n) { if (!real(f)) throw new RangeError('stringify was given something far too long'); return stringify(plain(x), f, n); } }.stringify; // a small thing that holds itself many times over can take hours to write out, or to put in order
{ const S = Array.prototype.sort, order = (l) => { const L = []; let most = 0; for (let i = 0; i < l.length; i++) { const s = l[i] === undefined ? undefined : String(l[i]); if (s && s.length > most) most = s.length; L.push([l[i], s]); } if (most * L.length > 1e6) throw new RangeError('sort was given something far too long'); return apply(S, L, [(a, b) => (a[1] === undefined ? (b[1] === undefined ? 0 : 1) : b[1] === undefined ? -1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)]); };
  Array.prototype.sort = { sort(f) { if (f !== undefined) return apply(S, this, [f]); const L = order(this); for (let i = 0; i < L.length; i++) this[i] = L[i][0]; return this; } }.sort; Array.prototype.toSorted = { toSorted(f) { return this.slice().sort(f); } }.toSorted; } { const src = own(RegExp.prototype, 'source').get; guard(RegExp.prototype, 'exec', (o, a) => { a[0] = String(a[0]); return a[0].length > 2e4 || apply(src, o, []).length > 2e3; }); } // everything that uses a pattern goes through exec
for (const k of ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']) Reflect.deleteProperty(Set.prototype, k);
// writing out one enormous BigInt takes seconds, and code made out of text could hide one. No body needs either (the host looks for 10n in the program itself)
for (const f of [() => {}, async () => {}, function* () {}, async function* () {}]) Reflect.deleteProperty(Object.getPrototypeOf(f), 'constructor'); for (const k of ['eval', 'Function', 'BigInt', 'BigInt64Array', 'BigUint64Array', 'DataView', 'Atomics', 'SharedArrayBuffer']) Reflect.deleteProperty(G, k);
// what is used above stays as it is, whatever an agent does. They can still add to it, until their next program
for (const o of [Object, Array, Array.prototype, Object.getPrototypeOf([].values()), String, String.prototype, Object.getPrototypeOf(''[Symbol.iterator]()), Promise, Promise.prototype, JSON, Math, Reflect, G]) for (const k of Reflect.ownKeys(o)) { const d = own(o, k); if (d.configurable) Object.defineProperty(o, k, 'value' in d ? { value: d.value, writable: false, enumerable: d.enumerable, configurable: false } : { get: d.get, set: d.set, enumerable: d.enumerable, configurable: false }); }
const CLEAN = [Object.prototype, Array.prototype, Function.prototype, V3.prototype].map((o) => [o, Reflect.ownKeys(o)]);
return host;
})()
`;
