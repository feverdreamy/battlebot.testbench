// What part code sees, and the sandbox it runs in.
//
// prelude()        the drawing language itself: box(), circle(), .sub() and the rest. It is
//                  never called here. Its source text is loaded into QuickJS in front of the
//                  agent's code. It builds a list of operations; core/cad.js carries them out.
// CAD_REFERENCE    the whole language on one page, for the manual and the brief
// SUGGEST          names people try that are called something else here
// class Sandbox    runs code in a separate thread and gives back the list. A thread, because
//                  QuickJS can only be interrupted between instructions: one long built-in
//                  call would hold up the host. A thread can simply be stopped.
//
// This file is also the program of that thread (see the end).

import {
  Worker, MessageChannel, receiveMessageOnPort, workerData, isMainThread,
} from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

export const LIMIT = {
  ms: 1500,             // time for the agent's code
  memory: 64 << 20,     // bytes
  stack: 512 << 10,     // bytes
  code: 30000,          // characters
  made: 20000,          // operations made, used or not
  nodes: 4000,          // operations that end up in the part
  samples: 80000,       // points a sculpt() may sample
  logs: 100,
};

// ---------------------------------------------------------------------------------------------
// The language. Runs inside QuickJS, so it can use nothing from this file.

function prelude(global, LIMIT) {
  const nodes = [];
  const logs = [];
  const used = new Set();
  const FILE = 'part.js';

  // ---- errors that help

  function lineNow() {
    const m = /part\.js:(\d+)/.exec(new Error().stack || '');
    return m ? +m[1] : 0;
  }

  function fail(say) {
    const e = new Error(say);
    e.kerf = true;
    e.at = lineNow();
    throw e;
  }

  function show(v) {
    if (v === undefined) return 'nothing (undefined)';
    if (v === null) return 'null';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return JSON.stringify(v.length > 30 ? v.slice(0, 30) + '…' : v);
    if (typeof v === 'function') return 'a function';
    if (v instanceof Shape2) return 'a flat shape (Shape2)';
    if (v instanceof Shape3) return 'a solid (Shape3)';
    if (Array.isArray(v)) {
      const inside = v.slice(0, 4).map(show).join(', ');
      return `a list [${inside}${v.length > 4 ? ', …' : ''}]`;
    }
    if (typeof v === 'object') return `an object {${Object.keys(v).slice(0, 5).join(', ')}}`;
    return String(v);
  }

  // A number argument. `rule` may hold min, above, max, whole, or (optional).
  function num(fn, name, v, rule = {}) {
    if (v === undefined && 'or' in rule) return rule.or;
    let n = v;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(+v)) n = +v;
    if (typeof n !== 'number' || !isFinite(n)) {
      const why = typeof n === 'number' && n !== n
        ? 'NaN: a sum in the code uses something that has no value'
        : show(v);
      fail(`${fn}: ${name} must be a number, got ${why}`);
    }
    if (rule.whole && n !== Math.round(n)) fail(`${fn}: ${name} must be a whole number, got ${n}`);
    if ('above' in rule && !(n > rule.above)) fail(`${fn}: ${name} must be more than ${rule.above}, got ${n}`);
    if ('min' in rule && n < rule.min) fail(`${fn}: ${name} must be at least ${rule.min}, got ${n}`);
    if ('max' in rule && n > rule.max) fail(`${fn}: ${name} can be at most ${rule.max}, got ${n}`);
    return n;
  }

  function vec(fn, name, v, size) {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'x' in v) v = [v.x, v.y, v.z].slice(0, size);
    const letters = size === 2 ? '[x, y]' : '[x, y, z]';
    if (!Array.isArray(v)) fail(`${fn}: ${name} must be ${letters}, got ${show(v)}`);
    if (v.length !== size) fail(`${fn}: ${name} must be ${letters}, got ${v.length} values: ${show(v)}`);
    return v.map((n, i) => num(fn, `${name} ${'xyz'[i]}`, n));
  }

  function list(fn, name, v, size, least) {
    if (!Array.isArray(v)) fail(`${fn}: ${name} must be a list of points, got ${show(v)}`);
    if (v.length < least) fail(`${fn}: ${name} needs at least ${least} points, got ${v.length}`);
    if (v.length > 20000) fail(`${fn}: ${name} has ${v.length} points, the most is 20000`);
    return v.map((p, i) => vec(fn, `${name}[${i}]`, p, size));
  }

  // Options: unknown ones are an error, so that a typing mistake doesn't pass silently.
  function options(fn, v, names) {
    if (v === undefined || v === null) return {};
    if (typeof v !== 'object' || Array.isArray(v) || v instanceof Shape2 || v instanceof Shape3) {
      fail(`${fn}: the last argument is an options object such as {${names[0]}: …}, got ${show(v)}`);
    }
    for (const key of Object.keys(v)) {
      if (names.includes(key)) continue;
      const near = nearest(key, names);
      fail(`${fn}: there is no option "${key}"${near ? `, did you mean "${near}"?` : '.'} Options: ${names.join(', ')}`);
    }
    return v;
  }

  function choice(fn, name, v, allowed) {
    if (!allowed.includes(v)) fail(`${fn}: ${name} must be ${allowed.map((a) => `'${a}'`).join(' or ')}, got ${show(v)}`);
    return v;
  }

  function nearest(word, names) {
    let best = null;
    let least = Math.max(2, word.length * 0.45);
    for (const name of names) {
      const d = distance(word.toLowerCase(), name.toLowerCase());
      if (d < least) { least = d; best = name; }
    }
    return best;
  }

  function distance(a, b) {
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      row = next;
    }
    return row[b.length];
  }

  // ---- the two kinds of shape

  const ID = Symbol('id');

  function add(op, args, kids, dim) {
    if (nodes.length >= LIMIT.made) {
      fail(`the code has made ${LIMIT.made} operations, which is the limit. Use .ring() or .grid() for copies`);
    }
    const ids = kids.map((k) => k[ID]);
    ids.forEach((id) => used.add(id));
    nodes.push({ o: op, a: args, k: ids, d: dim, l: lineNow() });
    const shape = Object.create(dim === 2 ? Shape2.prototype : Shape3.prototype);
    Object.defineProperty(shape, ID, { value: nodes.length - 1 });
    return shape;
  }

  const make2 = (op, args, kids = []) => add(op, args, kids, 2);
  const make3 = (op, args, kids = []) => add(op, args, kids, 3);

  // Shapes to combine with: one, several, or lists of them.
  function shapes(fn, args, kind) {
    const flat = args.flat(3);
    if (!flat.length) fail(`${fn}: give it at least one shape`);
    flat.forEach((s, i) => {
      if (s instanceof kind) return;
      const want = kind === Shape2 ? 'a flat shape (Shape2)' : 'a solid (Shape3)';
      const tip = kind === Shape3 && s instanceof Shape2 ? '. Give it a height first with .extrude(h)' : '';
      const other = kind === Shape2 && s instanceof Shape3 ? '. Extrude the flat one first' : '';
      fail(`${fn}: argument ${i + 1} must be ${want}, got ${show(s)}${tip}${other}`);
    });
    return flat;
  }

  const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

  function axisOf(fn, v) {
    if (v === undefined) return [0, 0, 1];
    if (typeof v === 'string' && AXES[v.toLowerCase()]) return AXES[v.toLowerCase()];
    if (Array.isArray(v)) {
      const a = vec(fn, 'axis', v, 3);
      if (Math.hypot(...a) > 1e-9) return a;
    }
    return fail(`${fn}: axis must be 'x', 'y', 'z' or a direction [x, y, z], got ${show(v)}`);
  }

  // move(1, 2, 3) and move([1, 2, 3]) are the same thing
  const spread = (args) => (args.length === 1 && args[0] && typeof args[0] === 'object'
    ? (Array.isArray(args[0]) ? args[0] : [args[0].x, args[0].y, args[0].z]) : args);

  class Shape2 {
    add(...s) { return make2('union', [], [this, ...shapes('add(…)', s, Shape2)]); }
    sub(...s) { return make2('sub', [], [this, ...shapes('sub(…)', s, Shape2)]); }
    and(...s) { return make2('and', [], [this, ...shapes('and(…)', s, Shape2)]); }

    move(...xy) {
      const [x, y, more] = spread(xy);
      if (more !== undefined) fail('move(x, y): a flat shape only moves in x and y. Extrude it first to move it in z');
      return make2('move', [num('move(x, y)', 'x', x), num('move(x, y)', 'y', y, { or: 0 })], [this]);
    }

    turn(deg, ...more) {
      if (more.length) fail('turn(deg): a flat shape turns by one angle. Extrude it first to turn it in 3D');
      return make2('turn', [num('turn(deg)', 'deg', deg)], [this]);
    }

    scale(...s) {
      const [x, y] = spread(s);
      const sx = num('scale(s)', 's', x);
      const sy = num('scale(s)', 'sy', y, { or: sx });
      if (!sx || !sy) fail('scale(s): 0 would leave nothing of the shape');
      return make2('scale', [sx, sy], [this]);
    }

    mirror(axis, opts) {
      const { keep } = options("mirror('x'|'y')", opts, ['keep']);
      const flipped = make2('mirror', [choice("mirror('x'|'y')", 'axis', axis, ['x', 'y'])], [this]);
      return keep ? this.add(flipped) : flipped;
    }

    grow(d, corner = 'round') {
      choice("grow(d, 'round'|'sharp'|'chamfer')", 'corner', corner, ['round', 'sharp', 'chamfer']);
      return make2('grow', [num('grow(d)', 'd', d), corner], [this]);
    }

    round(r) { return make2('round', [num('round(r)', 'r', r, { above: 0 })], [this]); }
    shell(t) { return make2('shell', [num('shell(t)', 't', t, { above: 0 })], [this]); }
    hull() { return make2('hull', [], [this]); }

    ring(n, r = 0, opts) {
      const { from, to } = options('ring(n, r, {from, to})', opts, ['from', 'to']);
      const count = num('ring(n, r)', 'n', n, { whole: true, min: 1, max: 2000 });
      const start = num('ring(n, r)', 'from', from, { or: 0 });
      return make2('ring', [count, num('ring(n, r)', 'r', r), start, num('ring(n, r)', 'to', to, { or: start + 360 })], [this]);
    }

    grid(nx, ny, dx, dy) {
      const fn = 'grid(nx, ny, dx, dy)';
      const whole = { whole: true, min: 1, max: 2000 };
      const a = [num(fn, 'nx', nx, whole), num(fn, 'ny', ny, { ...whole, or: 1 }), num(fn, 'dx', dx)];
      return make2('grid', [...a, num(fn, 'dy', dy, { or: a[2] })], [this]);
    }

    extrude(h, opts) {
      const fn = 'extrude(h, {twist, taper, centre, chamfer})';
      const o = options(fn, opts, ['twist', 'taper', 'centre', 'center', 'chamfer', 'steps']);
      const height = num(fn, 'h', h);
      if (!height) fail(`${fn}: h must not be 0`);
      const taper = Array.isArray(o.taper) ? vec(fn, 'taper', o.taper, 2) : num(fn, 'taper', o.taper, { or: 1, min: 0 });
      const chamfer = num(fn, 'chamfer', o.chamfer, { or: 0, min: 0 });
      if (chamfer * 2 >= Math.abs(height)) fail(`${fn}: a chamfer of ${chamfer} on both ends needs h to be more than ${chamfer * 2}, it is ${height}`);
      return make3('extrude', [height, {
        twist: num(fn, 'twist', o.twist, { or: 0 }), taper, chamfer,
        centre: !!(o.centre ?? o.center), steps: num(fn, 'steps', o.steps, { or: 0, min: 0, max: 500, whole: true }),
      }], [this]);
    }

    revolve(opts) {
      const angle = typeof opts === 'number' ? { deg: opts } : opts;
      const o = options('revolve({deg})', angle, ['deg', 'n']);
      const deg = num('revolve({deg})', 'deg', o.deg, { or: 360, min: -360, max: 360 });
      if (!deg) fail('revolve({deg}): deg must not be 0');
      return make3('revolve', [deg, num('revolve({n})', 'n', o.n, { or: 0, min: 3, max: 360, whole: true })], [this]);
    }
  }

  class Shape3 {
    add(...s) { return make3('union', [], [this, ...shapes('add(…)', s, Shape3)]); }
    sub(...s) { return make3('sub', [], [this, ...shapes('sub(…)', s, Shape3)]); }
    and(...s) { return make3('and', [], [this, ...shapes('and(…)', s, Shape3)]); }

    move(...xyz) {
      const fn = 'move(x, y, z)';
      const [x, y, z] = spread(xyz);
      return make3('move', [num(fn, 'x', x), num(fn, 'y', y, { or: 0 }), num(fn, 'z', z, { or: 0 })], [this]);
    }

    turn(...r) {
      const fn = 'turn(rx, ry, rz)';
      const [x, y, z] = spread(r);
      if (y === undefined && !hints.turn) {
        hints.turn = true;
        note(`line ${lineNow()}: turn(${show(x)}) with one number turns about X. Write turn(0, 0, a) to turn about Z.`);
      }
      return make3('turn', [num(fn, 'rx', x), num(fn, 'ry', y, { or: 0 }), num(fn, 'rz', z, { or: 0 })], [this]);
    }

    scale(...s) {
      const fn = 'scale(s) or scale([sx, sy, sz])';
      const [x, y, z] = spread(s);
      const sx = num(fn, 's', x);
      const v = [sx, num(fn, 'sy', y, { or: sx }), num(fn, 'sz', z, { or: y === undefined ? sx : 1 })];
      if (v.includes(0)) fail(`${fn}: 0 would leave nothing of the solid`);
      return make3('scale', v, [this]);
    }

    mirror(axis, opts) {
      const { keep } = options("mirror('x'|'y'|'z')", opts, ['keep']);
      const flipped = make3('mirror', [choice("mirror('x'|'y'|'z')", 'axis', axis, ['x', 'y', 'z'])], [this]);
      return keep ? this.add(flipped) : flipped;
    }

    hull() { return make3('hull', [], [this]); }

    ring(n, opts) {
      const fn = 'ring(n, {axis, r})';
      const o = options(fn, typeof opts === 'number' ? { r: opts } : opts, ['axis', 'r', 'from', 'to']);
      const start = num(fn, 'from', o.from, { or: 0 });
      return make3('ring', [
        num(fn, 'n', n, { whole: true, min: 1, max: 2000 }), axisOf(fn, o.axis),
        num(fn, 'r', o.r, { or: 0 }), start, num(fn, 'to', o.to, { or: start + 360 }),
      ], [this]);
    }

    grid(nx, ny, nz, dx, dy, dz) {
      const fn = 'grid(nx, ny, nz, dx, dy, dz)';
      const whole = { whole: true, min: 1, max: 2000 };
      const n = [num(fn, 'nx', nx, whole), num(fn, 'ny', ny, whole), num(fn, 'nz', nz, whole)];
      const d0 = num(fn, 'dx', dx, { or: 0 });
      const d = [d0, num(fn, 'dy', dy, { or: d0 }), num(fn, 'dz', dz, { or: d0 })];
      return make3('grid', [n, d], [this]);
    }

    trim(normal, offset) {
      const fn = 'trim([nx, ny, nz], offset)';
      const n = typeof normal === 'string' ? axisOf(fn, normal) : vec(fn, 'normal', normal, 3);
      if (Math.hypot(...n) < 1e-9) fail(`${fn}: the normal [0, 0, 0] has no direction`);
      return make3('trim', [n, num(fn, 'offset', offset, { or: 0 })], [this]);
    }

    shell(t, opts) {
      const { open } = options('shell(t, {open})', opts, ['open']);
      const sides = open === undefined ? [] : [open].flat();
      sides.forEach((s) => choice('shell(t, {open})', 'open', s, ['+x', '-x', '+y', '-y', '+z', '-z']));
      return make3('shell', [num('shell(t)', 't', t, { above: 0 }), sides], [this]);
    }

    round(r) { return make3('round', [num('round(r)', 'r', r, { above: 0 })], [this]); }

    drill(at, dir, d, depth) {
      const fn = 'drill([x, y, z], [dx, dy, dz], d, depth)';
      const way = typeof dir === 'string' ? axisOf(fn, dir) : vec(fn, 'direction', dir, 3);
      if (Math.hypot(...way) < 1e-9) fail(`${fn}: the direction [0, 0, 0] points nowhere`);
      return make3('drill', [
        vec(fn, 'start', at, 3), way, num(fn, 'd', d, { above: 0 }),
        num(fn, 'depth', depth, { or: 0, above: 0 }),
      ], [this]);
    }
  }

  // ---- names that don't exist: say what to use

  const WRONG2 = {
    union: 'add', subtract: 'sub', difference: 'sub', cut: 'sub', intersect: 'and', intersection: 'and',
    translate: 'move', rotate: 'turn', offset: 'grow', inset: 'grow(-d)', linear_extrude: 'extrude',
    rotate_extrude: 'revolve', fillet: 'round', array: 'ring', pattern: 'grid', repeat: 'grid',
  };
  const WRONG3 = {
    ...WRONG2, offset: 'round, shell or scale', extrude: 'nothing: it is solid already', rotateX: 'turn(a, 0, 0)',
    rotateY: 'turn(0, a, 0)', rotateZ: 'turn(0, 0, a)', chamfer: 'the chamfer option of box() or .extrude()',
    trimByPlane: 'trim', hole: 'drill', slice: 'trim', split: 'trim', hollow: 'shell', grow: 'scale or round',
  };
  const LATER = ['bounds', 'size', 'volume', 'area', 'min', 'max', 'width', 'height', 'boundingBox', 'numTri'];

  function explainMissing(kind, name, wrong, real) {
    if (LATER.includes(name)) {
      return `.${name} is not available in the code: the shape is worked out after the code has finished. `
        + 'Keep the sizes in variables, or read the size and mass in the result of fabricate';
    }
    const near = wrong[name] || nearest(name, real);
    return `a ${kind} has no .${name}()${near ? `, use .${near}` : ''}. It has: ${real.join(', ')}`;
  }

  function guard(Class, kind, wrong) {
    const real = Object.getOwnPropertyNames(Class.prototype).filter((n) => n !== 'constructor');
    const quiet = new Set(['toJSON', 'then', 'length', 'splice', 'nodeType', 'valueOf', 'kerf', 'at']);
    const catcher = new Proxy(Object.create(Object.prototype), {
      get(target, name, self) {
        if (typeof name === 'symbol' || name in target || quiet.has(name)) return Reflect.get(target, name, self);
        const say = explainMissing(kind, name, wrong, real);
        if (LATER.includes(name)) return fail(say);
        return () => fail(say);
      },
    });
    Object.setPrototypeOf(Class.prototype, catcher);
    // the names other CAD languages use, where they mean exactly the same
    for (const [alias, name] of [['union', 'add'], ['subtract', 'sub'], ['intersect', 'and'], ['translate', 'move'], ['rotate', 'turn']]) {
      Object.defineProperty(Class.prototype, alias, { value: Class.prototype[name], enumerable: false });
    }
  }
  guard(Shape2, 'flat shape (Shape2)', WRONG2);
  guard(Shape3, 'solid (Shape3)', WRONG3);

  // ---- flat shapes

  const flat = {
    rect(w, h, opts) {
      const fn = 'rect(w, h, {r})';
      const o = options(fn, opts, ['r', 'chamfer']);
      const W = num(fn, 'w', w, { above: 0 });
      const H = num(fn, 'h', h, { or: W, above: 0 });
      const most = Math.min(W, H) / 2;
      return make2('rect', [W, H, num(fn, 'r', o.r, { or: 0, min: 0, max: most }), num(fn, 'chamfer', o.chamfer, { or: 0, min: 0, max: most })]);
    },
    circle(r, opts) {
      const o = options('circle(r)', opts, ['n']);
      return make2('circle', [num('circle(r)', 'r', r, { above: 0 }), num('circle(r)', 'n', o.n, { or: 0, min: 3, max: 360, whole: true })]);
    },
    ellipse(rx, ry) {
      const fn = 'ellipse(rx, ry)';
      return make2('ellipse', [num(fn, 'rx', rx, { above: 0 }), num(fn, 'ry', ry, { above: 0 })]);
    },
    poly(points, ...more) {
      const fn = 'poly([[x, y], …])';
      if (more.length && Array.isArray(points)) points = [points, ...more];
      return make2('poly', [list(fn, 'points', points, 2, 3)]);
    },
    ring(ro, ri) {
      const fn = 'ring(ro, ri)';
      const a = num(fn, 'ro', ro, { above: 0 });
      const b = num(fn, 'ri', ri, { above: 0 });
      if (a === b) fail(`${fn}: both radii are ${a}, so there is nothing between them`);
      return make2('ring0', [Math.max(a, b), Math.min(a, b)]);
    },
    ngon(n, r) {
      return make2('ngon', [num('ngon(n, r)', 'n', n, { whole: true, min: 3, max: 360 }), num('ngon(n, r)', 'r', r, { above: 0 })]);
    },
    star(n, ro, ri) {
      const fn = 'star(n, ro, ri)';
      return make2('star', [num(fn, 'n', n, { whole: true, min: 2, max: 360 }), num(fn, 'ro', ro, { above: 0 }), num(fn, 'ri', ri, { above: 0 })]);
    },
    slot(length, r) {
      const fn = 'slot(length, r)';
      const R = num(fn, 'r', r, { above: 0 });
      const L = num(fn, 'length', length, { above: 0 });
      if (L < 2 * R) fail(`${fn}: length is the whole length, round ends included, so with r ${R} it must be at least ${2 * R}, got ${L}`);
      return make2('slot', [L, R]);
    },
    gear(teeth, module, opts) {
      const fn = 'gear(teeth, module, {bore})';
      const o = options(fn, opts, ['bore', 'pressure', 'inside', 'backlash']);
      const z = num(fn, 'teeth', teeth, { whole: true, min: 5, max: 400 });
      const m = num(fn, 'module', module, { above: 0, max: 50 });
      const bore = num(fn, 'bore', o.bore, { or: 0, min: 0 });
      const inside = !!o.inside;
      if (!inside && bore >= m * (z - 2.5)) fail(`${fn}: a bore of ${bore} mm is wider than the root circle of the teeth, ${(m * (z - 2.5)).toFixed(1)} mm`);
      return make2('gear', [z, m, bore, num(fn, 'pressure', o.pressure, { or: 20, min: 10, max: 35 }), inside, num(fn, 'backlash', o.backlash, { or: 0.04, min: 0, max: 0.5 })]);
    },
    text(words, height, opts) {
      const fn = "text('NO 7', height)";
      const o = options(fn, opts, ['weight', 'spacing', 'align']);
      if (typeof words !== 'string' && typeof words !== 'number') fail(`${fn}: the first argument is the text, got ${show(words)}`);
      const s = String(words);
      if (!s.trim()) fail(`${fn}: the text is empty`);
      if (s.length > 200) fail(`${fn}: ${s.length} letters, the most is 200`);
      // The font has every hundred from 200 to 800; anything between goes to the nearest
      const bold = { thin: 200, light: 300, regular: 400, normal: 400, medium: 500, bold: 700, black: 800 }[o.weight] ?? o.weight;
      const weight = Math.min(8, Math.max(2, Math.round(num(fn, 'weight', bold, { or: 700 }) / 100))) * 100;
      const align = o.align === undefined || o.align === 'center' ? 'centre' : choice(fn, 'align', o.align, ['centre', 'left', 'right']);
      return make2('text', [s, num(fn, 'height', height, { above: 0 }), weight, num(fn, 'spacing', o.spacing, { or: 0 }), align]);
    },
    path(points, opts) {
      const fn = 'path([[x, y], …], {smooth, closed, width})';
      const o = options(fn, opts, ['smooth', 'closed', 'width']);
      const width = num(fn, 'width', o.width, { or: 0, min: 0 });
      const closed = o.closed === undefined ? !width : !!o.closed;
      const pts = list(fn, 'points', points, 2, closed ? 3 : 2);
      if (!closed && !width) fail(`${fn}: an open line has no area. Give it a width, or closed: true to fill it`);
      return make2('path', [pts, o.smooth === undefined ? true : !!o.smooth, closed, width]);
    },
    arc(r, from, to, width) {
      const fn = 'arc(r, from, to, width)';
      const a = num(fn, 'from', from);
      const b = num(fn, 'to', to);
      const R = num(fn, 'r', r, { above: 0 });
      if (a === b) fail(`${fn}: from and to are both ${a}`);
      return make2('arc', [R, a, b, num(fn, 'width', width, { above: 0, max: 2 * R })]);
    },
  };

  // ---- solids

  const solid = {
    box(x, y, z, opts) {
      const fn = 'box(x, y, z, {r, chamfer})';
      const o = options(fn, opts, ['r', 'chamfer']);
      const v = Array.isArray(x) ? vec(fn, 'size', x, 3)
        : [num(fn, 'x', x), num(fn, 'y', y, { or: x }), num(fn, 'z', z, { or: x })];
      v.forEach((n, i) => { if (!(n > 0)) fail(`${fn}: ${'xyz'[i]} must be more than 0, got ${n}`); });
      const most = Math.min(...v) / 2;
      const r = num(fn, 'r', o.r, { or: 0, min: 0, max: most });
      return make3('box', [v, r, num(fn, 'chamfer', o.chamfer, { or: 0, min: 0, max: most })]);
    },
    cyl(r, h, opts) {
      const fn = 'cyl(r, h, {r2, axis})';
      const o = options(fn, opts, ['r2', 'axis', 'n']);
      return make3('cyl', [
        num(fn, 'r', r, { min: 0 }), num(fn, 'h', h, { above: 0 }),
        num(fn, 'r2', o.r2, { or: r, min: 0 }), axisOf(fn, o.axis), num(fn, 'n', o.n, { or: 0, min: 3, max: 360, whole: true }),
      ]);
    },
    sphere(r) { return make3('sphere', [num('sphere(r)', 'r', r, { above: 0 })]); },
    cone(r, h) { return make3('cone', [num('cone(r, h)', 'r', r, { above: 0 }), num('cone(r, h)', 'h', h, { above: 0 })]); },
    torus(R, r) {
      const big = num('torus(R, r)', 'R', R, { above: 0 });
      return make3('torus', [big, num('torus(R, r)', 'r', r, { above: 0, max: big })]);
    },
    loft(layers) {
      const fn = 'loft([[z, shape], …])';
      if (!Array.isArray(layers) || layers.length < 2) fail(`${fn}: needs a list of at least two layers, got ${show(layers)}`);
      const zs = [];
      const kids = layers.map((layer, i) => {
        if (!Array.isArray(layer) || layer.length !== 2) fail(`${fn}: layer ${i + 1} must be [z, shape], got ${show(layer)}`);
        zs.push(num(fn, `z of layer ${i + 1}`, layer[0]));
        if (!(layer[1] instanceof Shape2)) fail(`${fn}: layer ${i + 1} must hold a flat shape, got ${show(layer[1])}`);
        if (i && zs[i] <= zs[i - 1]) fail(`${fn}: the heights must rise from layer to layer, but layer ${i + 1} is at ${zs[i]} after ${zs[i - 1]}`);
        return layer[1];
      });
      return make3('loft', [zs], kids);
    },
    sweep(shape, path, opts) {
      const fn = 'sweep(shape, [[x, y, z], …])';
      const o = options(fn, opts, ['twist', 'scale', 'closed', 'smooth']);
      if (!(shape instanceof Shape2)) fail(`${fn}: the first argument is the flat shape to pull along the path, got ${show(shape)}`);
      return make3('sweep', [list(fn, 'path', path, 3, 2), {
        twist: num(fn, 'twist', o.twist, { or: 0 }), scale: num(fn, 'scale', o.scale, { or: 1, above: 0 }),
        closed: !!o.closed, smooth: !!o.smooth,
      }], [shape]);
    },
    mesh(points, faces) {
      const fn = 'mesh(points, faces)';
      const pts = list(fn, 'points', points, 3, 4);
      if (!Array.isArray(faces) || faces.length < 4) fail(`${fn}: faces must be a list of at least 4 faces, each a list of point numbers, got ${show(faces)}`);
      faces.forEach((f, i) => {
        if (!Array.isArray(f) || f.length < 3) fail(`${fn}: face ${i} must be a list of at least 3 point numbers, got ${show(f)}`);
        f.forEach((n) => {
          if (!Number.isInteger(n) || n < 0 || n >= pts.length) fail(`${fn}: face ${i} uses point ${show(n)}, but the points are numbered 0 to ${pts.length - 1}`);
        });
      });
      return make3('mesh', [pts, faces]);
    },
    sculpt(field, opts) {
      const fn = 'sculpt(fn, {min, max, res})';
      if (typeof field !== 'function') fail(`${fn}: the first argument is a function (x, y, z) => number, above 0 inside, got ${show(field)}`);
      const o = options(fn, opts, ['min', 'max', 'res']);
      const lo = vec(fn, 'min', o.min, 3);
      const hi = vec(fn, 'max', o.max, 3);
      const size = hi.map((v, i) => v - lo[i]);
      size.forEach((v, i) => { if (!(v > 0)) fail(`${fn}: max ${'xyz'[i]} (${hi[i]}) must be more than min ${'xyz'[i]} (${lo[i]})`); });
      const space = size[0] * size[1] * size[2];
      const res = num(fn, 'res', o.res, { or: Math.cbrt(space / (LIMIT.samples * 0.5)), above: 0 });
      const n = size.map((v) => Math.max(2, Math.ceil(v / res - 1e-6) + 1));
      const total = n[0] * n[1] * n[2];
      if (total > LIMIT.samples) {
        const need = res * Math.cbrt(total / LIMIT.samples) * 1.02;
        fail(`${fn}: res ${Number(res.toFixed(3))} means ${total} samples, the most is ${LIMIT.samples}. Use res ${need.toFixed(2)} or more, or sculpt a smaller region and add the rest`);
      }
      return make3('sculpt', [lo, hi, n, sample(fn, field, lo, size, n)]);
    },
  };

  function sample(fn, field, lo, size, n) {
    const out = [];
    let inside = 0;
    for (let k = 0; k < n[2]; k++) {
      const z = lo[2] + (size[2] * k) / (n[2] - 1);
      for (let j = 0; j < n[1]; j++) {
        const y = lo[1] + (size[1] * j) / (n[1] - 1);
        for (let i = 0; i < n[0]; i++) {
          const x = lo[0] + (size[0] * i) / (n[0] - 1);
          let v = field(x, y, z);
          if (v === true || v === false) v = v ? 1 : -1;
          if (typeof v !== 'number' || v !== v) fail(`${fn}: the function gave ${show(v)} at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}). It must return a number, above 0 inside`);
          if (v > 0) inside++;
          out.push(Math.round(Math.max(-1e4, Math.min(1e4, v)) * 1e4) / 1e4);
        }
      }
    }
    if (!inside) fail(`${fn}: the function is nowhere above 0 between min and max, so there is no solid. Above 0 means inside`);
    return out;
  }

  function hull(...args) {
    const all = args.length === 1 && Array.isArray(args[0]) && !isPoint(args[0]) ? args[0] : args;
    const kids = all.filter((a) => a instanceof Shape2 || a instanceof Shape3);
    const points = all.filter((a) => !kids.includes(a));
    if (!all.length) fail('hull(a, b, …): give it shapes or points');
    const isFlat = kids.length ? kids[0] instanceof Shape2 : points[0]?.length === 2;
    const kind = isFlat ? Shape2 : Shape3;
    kids.forEach((k) => { if (!(k instanceof kind)) fail('hull(a, b, …): it cannot mix flat shapes and solids. Extrude the flat ones first'); });
    const pts = points.map((p, i) => vec('hull(a, b, …)', `point ${i + 1}`, p, isFlat ? 2 : 3));
    return isFlat ? make2('hull', [pts], kids) : make3('hull', [pts], kids);
  }
  const isPoint = (a) => a.length >= 2 && a.length <= 3 && a.every((n) => typeof n === 'number');

  function together(name, method) {
    return (...args) => {
      const all = args.flat(3);
      if (!all.length) fail(`${name}(a, b, …): give it at least one shape`);
      const kind = all[0] instanceof Shape2 ? Shape2 : Shape3;
      shapes(`${name}(a, b, …)`, all, kind);
      return all.length === 1 ? all[0] : all[0][method](...all.slice(1));
    };
  }

  // ---- small helpers

  const hints = {};
  function note(line) { if (logs.length < LIMIT.logs) logs.push(line); }

  function print(v) {
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
    if (v instanceof Shape2 || v instanceof Shape3 || typeof v === 'function' || v === undefined) return show(v);
    try { return JSON.stringify(v); } catch { return show(v); }
  }

  function log(...args) {
    if (logs.length === LIMIT.logs) logs.push('(more log lines left out)');
    if (logs.length > LIMIT.logs) return;
    logs.push(args.map(print).join(' ').slice(0, 400));
  }

  function rand(seed = 1) {
    let s = (Math.imul(num('rand(seed)', 'seed', seed), 2654435761) ^ 0x9e3779b9) >>> 0;
    return (lo = 1, hi) => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      return hi === undefined ? u * lo : lo + u * (hi - lo);
    };
  }

  const help = {
    PI: Math.PI,
    rad: (d) => (d * Math.PI) / 180,
    deg: (r) => (r * 180) / Math.PI,
    range: (n, to, step = 1) => {
      const [a, b] = to === undefined ? [0, n] : [n, to];
      const count = Math.max(0, Math.ceil((num('range(n)', 'n', b) - num('range(n)', 'from', a)) / num('range(n)', 'step', step)));
      if (count > 100000) fail(`range(n): ${count} numbers, the most is 100000`);
      return Array.from({ length: count }, (_, i) => a + i * step);
    },
    rand,
    log,
    console: { log, info: log, warn: log, error: log },
    helix(r, pitch, turns, opts) {
      const fn = 'helix(r, pitch, turns)';
      const o = options(fn, opts, ['steps']);
      const steps = num(fn, 'steps', o.steps, { or: 24, min: 6, max: 90, whole: true });
      const n = Math.max(2, Math.ceil(Math.abs(num(fn, 'turns', turns)) * steps));
      const R = num(fn, 'r', r, { above: 0 });
      return Array.from({ length: n + 1 }, (_, i) => {
        const t = (i / n) * turns;
        return [R * Math.cos(t * 2 * Math.PI), R * Math.sin(t * 2 * Math.PI), num(fn, 'pitch', pitch) * t];
      });
    },
  };

  const world = {
    ...flat, ...solid, hull, ...help,
    union: together('union', 'add'),
    intersect: together('intersect', 'and'),
    difference: together('difference', 'sub'),
    Shape2, Shape3,
  };
  for (const [name, value] of Object.entries(world)) {
    Object.defineProperty(global, name, { value, writable: true, configurable: true, enumerable: false });
  }
  // Nothing may be compiled from text in here
  for (const name of ['eval', 'Function', 'Proxy']) delete global[name];

  // ---- handing the result over

  function unused() {
    const loose = [];
    nodes.forEach((n, i) => { if (!used.has(i)) loose.push(i); });
    return loose;
  }

  // Whatever the code ended with, turned into the numbers of the shapes meant.
  function meaning(value) {
    if (typeof value === 'function' && value.length === 0) value = value();
    if (value instanceof Shape2 || value instanceof Shape3) return { ids: [value[ID]] };
    if (Array.isArray(value) && value.length && value.flat(3).every((v) => v instanceof Shape2 || v instanceof Shape3)) {
      return { ids: value.flat(3).map((v) => v[ID]) };
    }
    if (value !== undefined) return { got: show(value) };
    const loose = unused();
    if (loose.length === 1) return { ids: loose, guessed: true };
    return { got: null, loose: loose.slice(0, 6).map((i) => ({ o: nodes[i].o, l: nodes[i].l })) };
  }

  // Only what the result is made of goes to the host, in an order where parts come first.
  function pack(ids) {
    const keep = new Uint8Array(nodes.length);
    const stack = [...ids];
    while (stack.length) {
      const i = stack.pop();
      if (keep[i]) continue;
      keep[i] = 1;
      stack.push(...nodes[i].k);
    }
    const place = new Map();
    const out = [];
    nodes.forEach((n, i) => {
      if (!keep[i]) return;
      place.set(i, out.length);
      out.push({ ...n, k: n.k.map((k) => place.get(k)) });
    });
    return { nodes: out, roots: ids.map((i) => place.get(i)) };
  }

  const stringify = JSON.stringify;
  return {
    finish(value) {
      const m = meaning(value);
      return stringify(m.ids ? { ...pack(m.ids), guessed: !!m.guessed, logs } : { ...m, logs });
    },
    logs: () => stringify(logs),
    // the piece so far, for steps at the bench
    give(name) { global[name] = make3('it', []); },
    // by another name, and with its box: size, min and max
    piece(name, data) {
      global[name] = global.it;
      for (const [key, value] of Object.entries(JSON.parse(data))) Object.defineProperty(global.it, key, { value });
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Names from other CAD languages, for "'cube' is not defined".

export const SUGGEST = {
  cube: 'box(x, y, z)', cuboid: 'box(x, y, z)', block: 'box(x, y, z)', roundedBox: 'box(x, y, z, {r})',
  cylinder: 'cyl(r, h)', tube: 'cyl(ro, h).sub(cyl(ri, h))', pipe: 'cyl(ro, h).sub(cyl(ri, h))',
  square: 'rect(w, h)', rectangle: 'rect(w, h)', roundedRect: 'rect(w, h, {r})', polygon: 'poly(points)',
  polyhedron: 'mesh(points, faces)', hexagon: 'ngon(6, r)', triangle: 'ngon(3, r) or poly(points)',
  subtract: 'a.sub(b)', intersection: 'a.and(b)', translate: 'a.move(x, y, z)', move: 'a.move(x, y, z)',
  rotate: 'a.turn(rx, ry, rz)', turn: 'a.turn(rx, ry, rz)', mirror: "a.mirror('x')", scale: 'a.scale(s)',
  linear_extrude: 'shape.extrude(h)', extrude: 'shape.extrude(h)', extrudeLinear: 'shape.extrude(h)',
  rotate_extrude: 'shape.revolve()', revolve: 'shape.revolve()', offset: 'shape.grow(d)',
  sdf: 'sculpt(fn, {min, max, res})', levelSet: 'sculpt(fn, {min, max, res})', spline: 'path(points)',
  sin: 'Math.sin(rad(d))', cos: 'Math.cos(rad(d))', tan: 'Math.tan(rad(d))', sqrt: 'Math.sqrt(v)', pi: 'PI',
  require: 'nothing: there are no modules here, only the drawing functions',
  Manifold: 'box, cyl, sphere …', CrossSection: 'rect, circle, poly …', print: 'log(…)',
};

export const NAMES = [
  'rect', 'circle', 'ellipse', 'poly', 'ring', 'ngon', 'star', 'slot', 'gear', 'text', 'path', 'arc',
  'box', 'cyl', 'sphere', 'cone', 'torus', 'loft', 'sweep', 'mesh', 'sculpt', 'hull', 'union', 'intersect',
  'difference', 'helix', 'range', 'rand', 'log', 'rad', 'deg', 'PI', 'Math',
];

export const CAD_REFERENCE = `
PART CODE. JavaScript, in millimetres and degrees. End with the shape (or return it).
A flat shape + thickness is cut from plate. A solid is milled from a block, or printed.

FLAT SHAPES, centred on the origin
  rect(w, h, {r | chamfer})      circle(r)            ellipse(rx, ry)      ring(ro, ri)
  ngon(n, r)                     star(n, ro, ri)      slot(length, r)      length includes the round ends
  poly([[x, y], …])              gear(teeth, module, {bore, pressure, inside})   pitch diameter = teeth × module
  text('NO 7', height, {weight: 200…800, align: 'centre'|'left'|'right', spacing})      height of a capital letter
  path([[x, y], …], {smooth, closed, width})          a curve through the points: filled, or drawn with a width
  arc(r, from, to, width)                             a curved bar
  .add(…) .sub(…) .and(…)   .move(x, y) .turn(deg) .scale(s | [sx, sy]) .mirror('x' | 'y', {keep})
  .grow(d, 'round' | 'sharp' | 'chamfer')  negative d shrinks       .round(r) rounds every corner
  .shell(t) only a rim t wide     .hull()     .ring(n, r, {from, to}) n copies round the origin, each moved out by r
  .grid(nx, ny, dx, dy)

FLAT TO SOLID
  .extrude(h, {centre, twist, taper, chamfer})        from z = 0 up; taper = size at the top (0 = a point)
  .revolve({deg})                                     x is the radius, y becomes the height
  loft([[z, shape], …])                               skin over shapes at different heights
  sweep(shape, [[x, y, z], …], {smooth, closed, twist, scale})      helix(r, pitch, turns) gives such a path

SOLIDS, centred on the origin
  box(x, y, z, {r | chamfer})    cyl(r, h, {r2, axis: 'x' | 'y' | 'z' | [x, y, z]})   along z unless told
  sphere(r)    cone(r, h)    torus(R, r)    hull(a, b, [x, y, z], …)    mesh(points, faces)
  sculpt((x, y, z) => number, {min: [x, y, z], max: [x, y, z], res})   solid where the number is above 0
  .add(…) .sub(…) .and(…)   .move(x, y, z) .turn(rx, ry, rz) .scale(s | [sx, sy, sz]) .mirror('x', {keep})
  .hull()   .ring(n, {axis, r, from, to})   .grid(nx, ny, nz, dx, dy, dz)   .round(r) rounds outside edges
  .shell(t, {open: '+z'}) hollow with walls t     .trim([nx, ny, nz], offset) keeps the side the arrow points to
  .drill([x, y, z], [dx, dy, dz], d, depth)       without a depth it goes right through

ALSO   union(…) intersect(…) difference(a, …)   Math   PI   rad(d)   deg(r)   range(n)   rand(seed)() 0…1   log(…)
`.trim();

// ---------------------------------------------------------------------------------------------
// Time limits. On a full computer a thread may get a fiftieth of its time, and good code must not fail
// because of that. So what counts is the time the thread has really worked. The clock on the wall only
// says when to stop waiting for a thread that does nothing at all.
//
// The thread sees its own time and stops itself. Only a single call that never comes back keeps it from looking. Whoever
// waits for it can't see its time, just that of the whole program, and there other threads build, test and fight at the same
// moment. So the thread counts up while the code gets on, and it is given up when it has stood still for a while.

const PATIENCE = 60;
const STILL = 3000;          // ms in one single call, after which it is taken for stuck
const milliseconds = ({ user, system }) => (user + system) / 1000;
/** ms this thread has really worked */
export const worked = () => (process.threadCpuUsage ? milliseconds(process.threadCpuUsage()) : performance.now());

/** A function that says whether this thread has used up `ms` since now */
export function allowance(ms) {
  const [clock, work] = [performance.now(), worked()];
  return () => performance.now() - clock > ms && worked() - work > ms;
}

// ---------------------------------------------------------------------------------------------
// Host side: a thread that can be stopped.

const REST = 60000;   // ms without part code before the thread goes: it takes 30 MB, and a tenth of a second to come back

export class Sandbox {
  constructor() {
    this.start();
  }

  start() {
    const { port1, port2 } = new MessageChannel();
    this.flag = new Int32Array(new SharedArrayBuffer(8));        // [0] 1: there is an answer, [1] counts up while the code gets on
    this.port = port1;
    this.worker = new Worker(fileURLToPath(import.meta.url), {
      workerData: { kerfSandbox: true, port: port2, flag: this.flag },
      transferList: [port2],
      resourceLimits: { stackSizeMb: 8, maxOldGenerationSizeMb: 256 },
      env: {},
      stdin: false,
    });
    this.worker.on('error', () => {});
    this.worker.unref();
    this.up = false;
  }

  // Waits for the thread's answer without giving up the call stack: part code is a plain function call
  // for everyone who uses it.
  wait(ms) {
    if (Atomics.wait(this.flag, 0, 0, ms) === 'timed-out' && Atomics.load(this.flag, 0) === 0) return null;
    Atomics.store(this.flag, 0, 0);
    return receiveMessageOnPort(this.port)?.message ?? null;
  }

  // The same, but goes on waiting while the code gets on, and while it does not because the computer is busy: the time without
  // a sign of life counts only as far as the program has worked in it, and one thread can't work for longer than the clock.
  patiently(ms) {
    const works = () => milliseconds(process.cpuUsage()), from = Date.now();
    let [clock, work, count, still] = [from, works(), Atomics.load(this.flag, 1), 0];
    for (;;) {
      const answer = this.wait(250);
      if (answer) return answer;
      const [now, done, sign] = [Date.now(), works(), Atomics.load(this.flag, 1)];
      still = sign === count ? still + Math.min(now - clock, done - work) : 0;
      if (still > ms || now - from > ms * PATIENCE) return null;
      [clock, work, count] = [now, done, sign];
    }
  }

  ready() {
    // A thread that does not come up on a crowded computer gets a second go before anybody hears of it
    for (let left = 1; !this.up; left--) {
      this.up = !!this.patiently(20000);
      if (this.up) return;
      this.restart();
      if (!left) throw new Error('the sandbox for part code did not start');
    }
  }

  restart() {
    this.close();
    this.start();
  }

  restLater() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.close(), REST);
    this.timer.unref();
  }

  // request: { code, it, piece } → { nodes, roots, … } or { error, line }
  run(request) {
    if (!this.worker) this.start();
    this.ready();
    this.restLater();
    this.port.postMessage({ ...request, limit: LIMIT });
    const answer = this.patiently(STILL);
    if (answer && !answer.broken) return answer;
    this.restart();
    if (answer) return answer;
    return {
      name: 'Timeout', logs: [], line: null,
      error: `the code ran longer than ${LIMIT.ms / 1000} s and was stopped. Look for an endless loop, or do less work`,
    };
  }

  close() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.port.close();
    this.worker = null;
    this.up = false;
  }
}

// ---------------------------------------------------------------------------------------------
// Thread side.

async function serve({ port, flag }) {
  const { newQuickJSWASMModule } = await import('quickjs-emscripten');
  const quick = await newQuickJSWASMModule();
  const source = `(${prelude.toString()})`;
  const answer = (message) => {
    port.postMessage(message);
    Atomics.store(flag, 0, 1);
    Atomics.notify(flag, 0);
  };
  const getsOn = () => Atomics.add(flag, 1, 1);
  port.on('message', (request) => {
    let result;
    getsOn();
    try {
      result = runOnce(quick, source, request, getsOn);
    } catch (e) {
      // QuickJS itself gave up (its own stack or memory ran out). This copy is no longer safe to use.
      const deep = e instanceof RangeError || /stack/i.test(String(e));
      result = {
        broken: true, logs: [], line: null, name: 'Crash',
        error: deep ? 'the code calls itself too deeply. Look for a function that never stops calling itself'
          : 'the code brought the sandbox down, most likely by using too much memory',
      };
    }
    answer(result);
  });
  answer({ up: true });
}

function runOnce(quick, source, { code, it, piece, limit }, getsOn) {
  const runtime = quick.newRuntime();
  runtime.setMemoryLimit(limit.memory);
  runtime.setMaxStackSize(limit.stack);
  let spent = () => false;
  runtime.setInterruptHandler(() => { getsOn(); return spent(); });
  const vm = runtime.newContext();
  let crashed = false;
  try {
    const kit = vm.unwrapResult(vm.evalCode(`${source}(globalThis, ${JSON.stringify(limit)})`, 'cad.js'));
    const call = (name, ...args) => {
      const f = vm.getProp(kit, name);
      const result = vm.callFunction(f, vm.undefined, ...args);
      f.dispose();
      return result;
    };
    const textOf = (result) => {
      const s = vm.getString(result.value);
      result.value.dispose();
      return s;
    };
    if (it) give(vm, call, piece);
    spent = allowance(limit.ms);
    const outcome = evaluate(vm, call, code);
    spent = allowance(500);
    if (outcome.error) {
      const logs = call('logs');
      outcome.logs = logs.error ? [] : JSON.parse(textOf(logs));
      logs.error?.dispose();
    }
    kit.dispose();
    return outcome;
  } catch (e) {
    crashed = true;
    throw e;
  } finally {
    if (!crashed) {
      vm.dispose();
      runtime.dispose();
    }
  }
}

function give(vm, call, piece) {
  const it = vm.newString('it');
  const name = vm.newString('piece');
  const data = vm.newString(JSON.stringify(piece ?? {}));
  call('give', it).value?.dispose();
  call('piece', name, data).value?.dispose();
  [it, name, data].forEach((h) => h.dispose());
}

function evaluate(vm, call, code) {
  let result = vm.evalCode(code, 'part.js');
  if (result.error) {
    let problem = takeError(vm, result.error);
    // "return" at the top is fine: run it as a function body, on the same lines
    if (problem.name === 'SyntaxError' && /return not in a function/.test(problem.message)) {
      result = vm.evalCode(`(function(){${code}\n})()`, 'part.js');
      if (result.error) problem = takeError(vm, result.error);
    }
    if (result.error) return problem;
  }
  const done = call('finish', result.value);
  result.value.dispose();
  if (done.error) return takeError(vm, done.error);
  const text = vm.getString(done.value);
  done.value.dispose();
  return { json: text };
}

function takeError(vm, handle) {
  const e = vm.dump(handle);
  handle.dispose();
  if (!e || typeof e !== 'object') return { name: 'Error', message: String(e), error: String(e), line: null };
  const where = /part\.js:(\d+)(?::(\d+))?/.exec(e.stack ?? '');
  return {
    name: String(e.name), message: String(e.message), error: String(e.message), kerf: !!e.kerf,
    line: e.at || (where ? +where[1] : e.lineNumber ?? null), column: where?.[2] ? +where[2] : null,
  };
}

if (!isMainThread && workerData?.kerfSandbox) serve(workerData);
