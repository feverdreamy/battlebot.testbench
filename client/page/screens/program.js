// The program that drives the robot: in plain words what it looks at and what it orders, then as it was written, in the letters of the page.
// The plain words are found in the program itself (which names of the pilot's list it uses); nothing is guessed about what it is good for.
import '../css/program.css';
import { h, link, note } from '../system/pieces.js';
import { itemOf } from '../system/words.js';

const quoted = (code, fn) => [...new Set([...code.matchAll(new RegExp(`\\b${fn}\\(\\s*['"\`]([\\w.-]+)['"\`]`, 'g'))].map((m) => m[1].split('.')[0]))];
const nice = (id) => id.replace(/_/g, ' ');
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const SEES = [
  [/\bfoe\.(gap|distance)\b/, 'how far away the other one is'], [/\bfoe\.(bearing|x|y)\b/, 'where it is'], [/\bfoe\.(facing|heading|front)\b/, 'which way it points'], [/\bfoe\.(speed|vx|vy)\b/, 'how fast it moves'],
  [/\bfoe\.links\b/, 'how fast its weapon turns'], [/\bfoe\.(up|stuck|count|out|hurt)\b/, 'whether it is in trouble'], [/\bme\.links\b/, 'how fast its own parts turn'], [/\bme\.(battery|volts)\b/, 'its battery'], [/\bme\.motors\b/, 'how hot its motors are'],
  [/\bme\.(up|jammed|stuck|count)\b/, 'whether it lies on its back or is stuck'], [/\bme\.(gas|bar)\b/, 'the pressure in its tank'], [/\bme\.sensors\b/, 'its own sensors'], [/\barena\.(wall|wallBearing|half)\b/, 'how near the wall is'], [/\b(arena\.timeLeft|\bt\s*[<>]|[<>]=?\s*t\b)/, 'the time'],
];
// { sees: ['its battery', …], does: ['drives', 'turns rotor', …] }
export function plainOf(code, model = null) {
  const text = code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' '), name = (id) => { const i = model && itemOf(model, id); return i ? (i.label ?? i.name).toLowerCase() : nice(id); };
  const turns = quoted(text, 'set'), fires = [...new Set([...quoted(text, 'fire'), ...quoted(text, 'retract')])], does = [];
  if (/\bdrive\(/.test(text)) does.push('drives and steers');
  if (/\baim\(/.test(text)) does.push('turns to face something');
  if (/\bchase\(/.test(text)) does.push('goes after the other one');
  if (/\bflee\(/.test(text)) does.push('gets out of the way');
  if (turns.length) does.push(`moves ${list(turns.slice(0, 5).map(name))}`);
  if (fires.length) does.push(`fires ${list(fires.slice(0, 4).map(name))}`);
  if (/\bhouse\(/.test(text)) does.push('lets the built-in pilot drive some of the time');
  return { sees: SEES.filter(([re]) => re.test(text)).map(([, w]) => w), does };
}
// The program with quiet comments and its lines numbered. What is too long for the sheet goes on a little further in, under the same number
export function codeOf(code) {
  const rows = code.replace(/\t/g, '  ').replace(/\s+$/, '').split('\n');
  let inside = false;
  return h('div', { className: 'code', tabIndex: 0, role: 'region', 'aria-label': 'The program as it was written' }, h('ol', {}, rows.map((row) => {
    const at = inside ? 0 : row.search(/\/\/|\/\*/), end = row.indexOf('*/');
    if (inside) { if (end >= 0) inside = false; return h('li', {}, h('i', {}, row || ' ')); }
    if (at >= 0 && row.startsWith('/*', at) && end < 0) inside = true;
    return at < 0 ? h('li', {}, document.createTextNode(row || ' ')) : h('li', {}, document.createTextNode(row.slice(0, at)), h('i', {}, row.slice(at)));
  })));
}
export const HOUSE = 'It has no program of its own. The built-in pilot drives it, the same one for everybody: it turns to face the other robot, spins up its weapon, keeps away from the walls and goes in.';
const HOW = 'The robot calls tick 60 times a second with what its sensors and the referee tell it, much like the loop of an Arduino sketch. Whatever tick orders holds until the next time.';

// What can be said about a program, on the bench and on the page of a robot that is kept
export function about(code, model, lines = null) {
  if (!code) return [note(HOUSE)];
  const { sees, does } = plainOf(code, model);
  return [
    h('p', {}, HOW),
    does.length > 0 && h('p', {}, `It ${list(does)}.`), sees.length > 0 && h('p', {}, `It looks at ${list(sees)}.`),
    note(`${lines ?? code.trim().split('\n').length} lines. If it stops with a mistake during a fight, the built-in pilot takes over.`),
  ].filter(Boolean);
}

export const program = {
  open: (app, c) => (c.more.program ? 0.34 : null),
  foot: (app, c) => (c.more.program ? 'full' : 'words'),
  phone: { open: null },
  key: (app, { more, agent }) => `${agent.robot?.rev}|${more.program?.length}|${more.program?.slice(0, 400)}`,
  show(app, c) { app.show(`bench/${c.seat}`, { key: c.key, owner: true, el: 19, fill: 0.86, free: 'left' }); },
  dress(app, c) { app.robot(c.key); },
  words(app, { more, model, agent }) {
    return [...about(more.program, model), more.program && link('Copy the program', async (e) => { const b = e.currentTarget, ok = await copied(more.program); b.textContent = ok ? 'Copied' : 'The browser does not allow it. Mark the text and copy it.'; }),
      app.L.narrow && more.program && codeOf(more.program)];
  },
  beside(app, { more }) {
    if (!more.program || app.L.narrow) return null;
    const { W, L } = app, x0 = W * 0.34 + L.edge * 1.3;
    return h('div', { className: 'sheet-of-code', style: `left:${x0}px;width:${W - L.col - L.edge * 3.4 - x0}px` }, codeOf(more.program));
  },
};
// Onto the clipboard; false when the browser says no
export async function copied(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* not a secure page, or no permission: the old way */ }
  const t = h('textarea', { value: text, style: 'position:fixed;left:-99px;top:0' });
  document.body.append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  return ok;
}
