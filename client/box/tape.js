// Reads a tape while it is still being written (SPEC.md section 7) and knows where everything is at any moment in between its frames.
const TAU = Math.PI * 2, R0 = new Float64Array(7), R1 = new Float64Array(7);

function floats(base64) {
  if (!base64) return new Float32Array(0);
  const raw = atob(base64), bytes = new Uint8Array(raw.length);
  for (let k = 0; k < raw.length; k++) bytes[k] = raw.charCodeAt(k);
  return new Float32Array(bytes.buffer);
}

/** s at which the breath after the bell of a round is over. In a fight whose head says `counts` whoever is down is counted on after the bell, and the event 'corner' says it: null until it has come, and when it ended in that count. */
export function overOf({ head, events = [] }, round) { const { rest = 0, counts } = head?.rounds ?? {}; return counts ? events.find((e) => e.e === 'corner' && e.t >= round.to - 1e-3)?.t ?? null : round.to + rest; }

// The slope a smooth curve may have where two steps meet, so that slow motion glides but a blow stays a blow.
const gentle = (a, b) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? Math.min(Math.abs(b), Math.abs(a) * 2) * Math.sign(a) * 0.75 : Math.min(Math.abs(a), Math.abs(b) * 2) * Math.sign(b) * 0.75);

export class Tape {
  constructor() {
    this.head = null; this.chunks = []; this.events = []; this.gauges = []; this.until = 0; this.ended = false; this.result = null; this.length = 0; this.bell = null; this.failed = null;
    this.scene = 0; this.heads = 0; this.last = 0; this.peak = new Map(); this.listeners = []; this.came = [];           // [s on the wall, s of fight known by then], for pace()
    this.minds = [[], []]; this.eyes = new Map(); this.helms = [[], []];       // what they think: rows [frame, state, why, [[name, value], …]]. What their cameras see: 'side:id' -> rows (box/eye.js). What a mech is told: [frame, { pose, cab }], see helm()
    // a mech fight, driven live, comes in rounds: [{ n, from, to }] that may be shown to their end. forgot: how often the tape was cut back, because the engine broke in a round
    this.rounds = []; this.backs = []; this.forgot = 0;
    this.stood = [];                                    // where the referee has put a mech on its feet again (sim/judge.js, standUp): { frame, own }: from that frame on it stands, and between it and the one before there is no way
    this.opened = new Promise((yes, no) => { this.yes = yes; this.no = no; });
    this.opened.catch(() => {});
  }

  // scene: a film of the bench may have several heads, one after the other. Only the lines of that one are taken
  async read(address, { scene = 0 } = {}) {
    this.scene = scene; this.heads = 0;
    this.stopper = new AbortController();
    try {
      const response = await fetch(address, { signal: this.stopper.signal });
      if (!response.ok) throw new Error(`The tape could not be read (${response.status}).`);
      let reader = response.body.getReader(), first = await reader.read();
      if (first.value?.[0] === 0x1f && (first.value.length === 1 || first.value[1] === 0x8b)) {        // packed, and nobody has unpacked it on the way
        const start = first.value, rest = reader;
        const whole = new ReadableStream({ start(c) { c.enqueue(start); }, async pull(c) { const { value, done } = await rest.read(); if (done) c.close(); else c.enqueue(value); } });
        reader = whole.pipeThrough(new DecompressionStream('gzip')).getReader(); first = await reader.read();
      }
      // A single header can be 13 MB. Scan each piece once and join only when the line is complete:
      // rescanning everything received so far for every 64 kB piece costs more than reading the whole fight.
      const decoder = new TextDecoder(), pieces = [];
      const take = (part) => {
        const line = pieces.length ? pieces.join('') + part : part; pieces.length = 0;
        if (line.trim()) this.line(JSON.parse(line));
      };
      for (let step = first; !step.done; step = await reader.read()) {
        const part = decoder.decode(step.value, { stream: true });
        let start = 0;
        for (let end; (end = part.indexOf('\n', start)) !== -1; start = end + 1) take(part.slice(start, end));
        if (start < part.length) pieces.push(part.slice(start));
      }
      take(decoder.decode());
      if (!this.head) throw new Error('The tape is empty.');
      this.ended = true; this.length = Math.max(this.length, this.until);
    } catch (error) {
      if (error.name === 'AbortError') return;
      this.failed = error; this.ended = true; this.length = Math.max(this.length, this.until); this.no(error);
    }
    this.listeners.forEach((f) => f());
  }

  line(l) {
    if (l.k === 'head') { const k = this.heads++; if (!l.same) this.robots = l.robots; if (k !== this.scene) return; l.robots ??= this.robots; this.head = l; this.fps = l.fps ?? 60; this.yes(l); return; }
    if (this.heads !== this.scene + 1) return;
    if (l.k === 'end') { this.result = l.result; this.ended = true; this.length = this.until; return; }
    if (l.k === 'round') { this.rounds.push(l); return; }
    if (l.k === 'back') { this.back(l); return; }
    if (l.k !== 'chunk') return;
    for (const [side, rows] of Object.entries(l.mind ?? {})) this.minds[side]?.push(...rows);
    for (const [key, rows] of Object.entries(l.eyes ?? {})) { if (!this.eyes.has(key)) this.eyes.set(key, []); this.eyes.get(key).push(...rows); }
    for (const [side, rows] of Object.entries(l.helm ?? {})) this.helms[side]?.push(...rows);
    if (l.n > 0) {
      const spins = floats(l.spin), names = l.spins ?? [];
      this.chunks.push({ t0: l.t0, f0: Math.round(l.t0 * this.fps), n: l.n, bodies: new Map(l.bodies.map((b, k) => [b, k])), pose: floats(l.pose), wide: l.bodies.length * 7, spins: new Map(names.map((b, k) => [b, k])), spin: spins, spun: names.length * 2 });
      names.forEach((name, k) => { let top = this.peak.get(name) ?? 0; for (let f = 0; f < l.n; f++) top = Math.max(top, Math.abs(spins[(f * names.length + k) * 2 + 1])); this.peak.set(name, top); });
      (l.gauges ?? []).forEach((g, k) => this.gauges.push({ t: l.t0 + k / 10, g }));
      this.until = l.t0 + l.n / this.fps;
      const now = performance.now() / 1000; if (this.came.at(-1)?.[0] > now - (this.came.length > 1 ? 0.02 : 1)) this.came.at(-1)[1] = this.until; else this.came.push([now, this.until]); if (this.came.length > 60) this.came.shift();
    }
    if (l.events?.length) {
      // The usual chunk already follows what came before it.
      const last = this.events.at(-1)?.t;
      this.events.push(...l.events);
      if (l.events.some((e, k) => e.t < (k ? l.events[k - 1].t : last))) this.events.sort((a, b) => a.t - b.t);
      this.bell ??= l.events.find((e) => e.e === 'bell')?.t;           // what follows is the look at the wreck
      for (const e of l.events) if (e.e === 'ref' && e.stood) this.stood.push({ t: e.t, frame: Math.ceil(e.t * this.fps - 0.01), own: `${e.side}:` });
    }
  }

  // New tapes can resume within a round. The saved worker may still have
  // half a chunk waiting to be written: "first" is the first frame it will
  // send again. Keep exactly the already-written events, even at a seam.
  back(l) {
    const { to } = l, first = l.first ?? Math.round(to * this.fps);
    const before = (e) => e.t < to - 1e-6;
    this.chunks = this.chunks.filter((c) => c.f0 < first);
    this.last = 0;
    this.events = l.keptEvents == null ? this.events.filter(before) : this.events.slice(0, l.keptEvents);
    this.gauges = this.gauges.filter((g) => Math.round(g.t * this.fps) < first);
    if (l.retry !== false) this.rounds = this.rounds.filter((r) => r.n < l.n);
    this.stood = this.events.filter((e) => e.e === 'ref' && e.stood)
      .map((e) => ({ t: e.t, frame: Math.ceil(e.t * this.fps - 0.01), own: `${e.side}:` }));
    for (const rows of [...this.minds, ...this.eyes.values(), ...this.helms]) while (rows.length && rows.at(-1)[0] >= first) rows.pop();
    const c = this.chunks.at(-1); if (c) c.n = Math.min(c.n, first - c.f0); this.until = c ? (c.f0 + c.n) / this.fps : 0;
    this.bell = this.events.find((e) => e.e === 'bell')?.t ?? null;
    this.peak.clear();
    for (const chunk of this.chunks) for (const [name, k] of chunk.spins) {
      let top = this.peak.get(name) ?? 0;
      for (let f = 0; f < chunk.n; f++) top = Math.max(top, Math.abs(chunk.spin[f * chunk.spun + k * 2 + 1]));
      this.peak.set(name, top);
    }
    this.came = []; this.forgot++; this.backs.push(l);
  }

  // As far as it may be shown: of a fight in rounds that is still being fought, to the end of the last round that is ready
  get open() { const { rounds } = this.head ?? {}; return rounds && !this.ended ? Math.min(this.until, this.rounds.length ? overOf(this, this.rounds.at(-1)) ?? this.until : 0) : this.until; }

  // The round that is on at t, also in the breath after its bell. null in a fight without rounds, and in one that may not be shown yet
  round(t) { return this.rounds.findLast((r) => t >= r.from - 1e-3) ?? (this.rounds[0] && t <= (overOf(this, this.rounds[0]) ?? Infinity) ? this.rounds[0] : null); }

  // Seconds of fight that are worked out in a second on the wall, over the last ten. null as long as nobody can say: what was ready before we came says nothing, and that takes up to a second to get here
  // An engine that brings less than five pieces in ten seconds is the slowest of all: then it is the last five, however long they took
  pace() {
    const { came } = this, now = performance.now() / 1000, young = came.findIndex(([t]) => t > now - 10), k = Math.max(1, Math.min(young < 0 ? came.length : young, came.length - 5)), a = came[k], b = came.at(-1);
    if (!a || (came.length - k < 4 && now - a[0] < 8) || b[0] - a[0] < 1.5) return null;
    const step = (b[0] - a[0]) / (came.length - 1 - k); return (b[1] - a[1]) / (b[0] - a[0] + Math.max(0, now - b[0] - 2 * step));
  }

  stop() { this.stopper?.abort(); }

  chunkAt(frame) {                                          // chunks follow each other, so the last one found is nearly always right
    const { chunks } = this;
    if (!chunks.length) return null;
    let k = Math.min(this.last, chunks.length - 1);
    while (k > 0 && frame < chunks[k].f0) k--;
    while (k < chunks.length - 1 && frame >= chunks[k].f0 + chunks[k].n) k++;
    this.last = k;
    return chunks[k];
  }

  frame(kind, name, frame) {                                // [array, offset] or null
    const c = this.chunkAt(frame);
    if (!c || frame < c.f0) return null;
    const row = Math.min(c.n - 1, frame - c.f0), at = c[kind === 'pose' ? 'bodies' : 'spins'].get(name);
    if (at === undefined) return null;
    return kind === 'pose' ? [c.pose, row * c.wide + at * 7] : [c.spin, row * c.spun + at * 2];
  }

  /** Has the referee put it somewhere else between the frame before and this one? Then there is no way between the two. */
  jumps(name, frame) { return this.stood.length > 0 && this.stood.some((s) => s.frame === frame && name.startsWith(s.own)); }

  // Writes x y z and a quaternion into `out` (7 numbers). False when there is no such body at that moment.
  pose(name, t, out) {
    const f = Math.max(0, Math.min(t * this.fps, this.until * this.fps - 1)), k = Math.floor(f), u = f - k, now = this.frame('pose', name, k);
    if (!now) return false;
    const moved = this.jumps(name, k + 1);
    const next = (!moved && this.frame('pose', name, k + 1)) || now, before = (!this.jumps(name, k) && this.frame('pose', name, k - 1)) || now, after = (!moved && !this.jumps(name, k + 2) && this.frame('pose', name, k + 2)) || next;
    const [A, a] = now, [B, b] = next, [Z, z] = before, [C, c] = after;
    for (let n = 0; n < 3; n++) {
      const p = A[a + n], q = B[b + n], d = q - p, m0 = gentle(p - Z[z + n], d), m1 = gentle(d, C[c + n] - q), u2 = u * u, u3 = u2 * u;
      out[n] = (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * q + (u3 - u2) * m1;
    }
    const side = A[a + 3] * B[b + 3] + A[a + 4] * B[b + 4] + A[a + 5] * B[b + 5] + A[a + 6] * B[b + 6] < 0 ? -1 : 1; let size = 0;
    for (let n = 3; n < 7; n++) { out[n] = A[a + n] + (B[b + n] * side - A[a + n]) * u; size += out[n] * out[n]; }
    size = Math.sqrt(size) || 1; for (let n = 3; n < 7; n++) out[n] /= size;
    return true;
  }

  // [angle, speed] or null
  turn(name, t) {
    const f = Math.max(0, Math.min(t * this.fps, this.until * this.fps - 1)), k = Math.floor(f), u = f - k, now = this.frame('spin', name, k);
    if (!now) return null;
    const next = this.frame('spin', name, k + 1) ?? now, [A, a] = now, [B, b] = next, w0 = A[a + 1], w1 = B[b + 1];
    let d = B[b] - A[a]; if (next !== now) d += Math.round((((w0 + w1) / 2) / this.fps - d) / TAU) * TAU;
    return [A[a] + d * u, w0 + (w1 - w0) * u];
  }

  // How one body stands within another at time t: writes the pose into p and q (three.js). False when either is missing
  within(name, parent, t, p, q) {
    const f = Math.max(0, Math.min(t * this.fps, this.until * this.fps - 1)), k = Math.floor(f), u = f - k;
    if (!this.relative(name, parent, k, R0)) return false; if (this.jumps(name, k + 1) || !this.relative(name, parent, k + 1, R1)) R1.set(R0);
    p.set(R0[0] + (R1[0] - R0[0]) * u, R0[1] + (R1[1] - R0[1]) * u, R0[2] + (R1[2] - R0[2]) * u);
    const side = R0[3] * R1[3] + R0[4] * R1[4] + R0[5] * R1[5] + R0[6] * R1[6] < 0 ? -1 : 1, m = (n) => R0[n] + (R1[n] * side - R0[n]) * u; q.set(m(3), m(4), m(5), m(6)).normalize();
    return true;
  }

  // [angle, speed] of a body that turns on another about an axis. was: its speed a moment ago, which tells a fast turn one way from a slow one the other way
  turning(name, parent, axis, t, was = 0) {
    const f = Math.max(0, Math.min(t * this.fps, this.until * this.fps - 1)), k = Math.floor(f); if (!this.relative(name, parent, k, R0)) return null;
    const angle = (r) => 2 * Math.atan2(r[3] * axis[0] + r[4] * axis[1] + r[5] * axis[2], r[6]), a = angle(R0); if (this.jumps(name, k + 1) || !this.relative(name, parent, k + 1, R1)) return [a, was];
    let d = angle(R1) - a; d -= Math.round((d - was / this.fps) / TAU) * TAU; return [a + d * (f - k), d * this.fps];
  }

  relative(name, parent, frame, out) {
    const c = this.frame('pose', name, frame), b = c && this.frame('pose', parent, frame); if (!b) return false;
    const [C, i] = c, [P, j] = b, x = -P[j + 3], y = -P[j + 4], z = -P[j + 5], w = P[j + 6], [X, Y, Z] = [C[i] - P[j], C[i + 1] - P[j + 1], C[i + 2] - P[j + 2]];
    const tx = 2 * (y * Z - z * Y), ty = 2 * (z * X - x * Z), tz = 2 * (x * Y - y * X), [a, e, g, h] = [C[i + 3], C[i + 4], C[i + 5], C[i + 6]];
    out[0] = X + w * tx + y * tz - z * ty; out[1] = Y + w * ty + z * tx - x * tz; out[2] = Z + w * tz + x * ty - y * tx;
    out[3] = w * a + x * h + y * g - z * e; out[4] = w * e - x * g + y * h + z * a; out[5] = w * g + x * e - y * a + z * h; out[6] = w * h - x * a - y * e - z * g;
    return true;
  }

  // What the one in the headset or in the cab is telling their mech at this second: { pose, cab }, between the two rows round it. null without a pilot
  helm(side, t) {
    const rows = this.helms[side]; if (!rows?.length) return null; const f = t * this.fps; let a = 0, b = rows.length - 1;
    if (f <= rows[0][0]) return rows[0][1]; while (a < b) { const m = (a + b + 1) >> 1; if (rows[m][0] <= f) a = m; else b = m - 1; }
    const next = rows[a + 1]; return next ? between(rows[a][1], next[1], (f - rows[a][0]) / Math.max(1, next[0] - rows[a][0])) : rows[a][1];
  }

  has(kind, name, t) { return !!this.frame(kind, name, Math.floor(t * this.fps)); }

  gauge(t) { const { gauges } = this; if (!gauges.length) return null; return gauges[Math.max(0, Math.min(gauges.length - 1, Math.floor(t * 10 + 1e-6)))].g; }
}

// Numbers run from one to the other, whatever is no number in both stays as it was
function between(a, b, k) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k;
  if (Array.isArray(a)) return a.map((x, i) => between(x, b?.[i], k)); if (!a || typeof a !== 'object') return a;
  const out = {}; for (const key in a) out[key] = between(a[key], b?.[key], k); return out;
}
