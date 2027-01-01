// The answer to a change: what would stop the machine, and of everything else only what is new or different. inspect gives the
// whole of it. core/describe.js writes the tables; here those from before the change are held against those after it.
import { listed } from './util.js';

const MOST = { STOPS: 12, REMARKS: 8, LINKS: 12, DRIVE: 1, ELECTRICS: 12, ITEMS: 20, JOINTS: 8 };       // lines of each
const MOST_ANEW = { ...MOST, ELECTRICS: 5, ITEMS: 12, JOINTS: 4 };                                      // when the whole machine is new
const TITLES = { LINKS: 'LINKS', DRIVE: 'DRIVE', ELECTRICS: 'ELECTRICS', ITEMS: 'ITEMS, boxes in the robot frame at rest, mm', JOINTS: 'JOINTS' };

const flat = (line) => line.replace(/\s+/g, ' ').trim();
const clipped = (text, most) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

// before and after are compiled robots; before may be null. problems: those that count today. → lines
export function whatIsNew(core, before, after, problems = after.problems) {
  if (!after.items.length) return [];
  const old = before?.items.length ? before : null;
  const out = [...remarks(old?.problems ?? [], problems), ...tables(core, old, after), ...bored(old, after), ...notes(old, after)];
  return out.length ? out : ['Nothing else about it has changed.'];
}

// ---- problems and remarks

// The same remark with numbers that have hardly moved is not a new one
const bones = (say) => say.replace(/-?\d+(?:[.,]\d+)*/g, '#');
const figures = (say) => (say.match(/-?\d+(?:[.,]\d+)*/g) ?? []).map((n) => Number(n.replace(/,(?=\d{3})/g, '').replace(',', '.')));
const alike = (a, b, by = 0.1) => a === b || (bones(a) === bones(b) && figures(a).every((n, i) => Math.abs(n - figures(b)[i]) <= by * Math.max(Math.abs(n), 0.5)));

function remarks(before, after) {
  const known = (list, say) => list.some((p) => alike(p.say, say));
  const stops = after.filter((p) => p.level === 'stop'), warns = after.filter((p) => p.level !== 'stop');
  const fresh = warns.filter((p) => !known(before, p.say));
  const gone = before.filter((p) => !after.some((q) => bones(q.say) === bones(p.say)));
  const out = [];
  if (stops.length) {
    const added = stops.filter((p) => !before.some((q) => q.level === 'stop' && q.say === p.say));
    out.push(`HAS TO BE FIXED (${stops.length})`, ...added.slice(0, MOST.STOPS).map((p) => `  ! ${p.say}`));
    const more = stops.length - Math.min(added.length, MOST.STOPS);
    if (more) out.push(`  ${more} more in inspect {}. ${stops.length - added.length} unchanged.`);
  }
  if (fresh.length) {
    const rest = warns.length - fresh.length;
    out.push(`WORTH KNOWING, new with this change (${fresh.length}${rest ? `; ${rest} from before` : ''})`, ...fresh.slice(0, MOST.REMARKS).map((p) => `  ${p.dead ? '*' : '-'} ${p.say}`));
    if (fresh.length > MOST.REMARKS) out.push(`  … ${fresh.length - MOST.REMARKS} more in inspect {}.`);
    if (fresh.slice(0, MOST.REMARKS).some((p) => p.dead)) out.push('  (* = something will not work at all)');
  }
  if (gone.length) out.push(`NO LONGER A PROBLEM (${gone.length})`, ...gone.slice(0, 4).map((p) => `  ${clipped(p.say, 110)}`), ...(gone.length > 4 ? [`  … and ${gone.length - 4} more`] : []));
  return out;
}

// ---- the tables

// The whole read-out, by section: { ITEMS: [title, head, row, …], … }
function sections(core, robot) {
  const found = {};
  for (const block of robot ? core.describe(robot, { full: true }).split('\n\n') : []) {
    const name = /^[A-Z]+/.exec(block)?.[0];
    if (TITLES[name]) found[name] = block.split('\n');
  }
  return found;
}

const HEADS = { LINKS: 1, ITEMS: 1, JOINTS: 1, ELECTRICS: 1 };         // lines of column names under the title
const WIRES = /^ {2}wires$|^ {4}id +from /;                            // and those over the wires
// A part that something else is fixed to now is not itself different
const rowKey = (name, line) => (name === 'ITEMS' ? flat(line).replace(/ carries .*$/, '') : flat(line));

// A plate more, and every wire takes a way that is a few millimetres different: that is no news. Where a thing is, is.
const SETTLED = new Set(['LINKS', 'DRIVE', 'ELECTRICS']);

function tables(core, before, after) {
  const was = sections(core, before), now = sections(core, after), out = [];
  for (const name of Object.keys(TITLES)) {
    if (!now[name]) continue;
    const old = (was[name] ?? []).map((line) => rowKey(name, line)), [title, ...rows] = now[name];
    const known = (line) => old.includes(line) || (SETTLED.has(name) && old.some((o) => alike(o, line, 0.04)));
    const heads = rows.slice(0, HEADS[name] ?? 0), body = rows.slice(heads.length), most = (before ? MOST : MOST_ANEW)[name];
    const fresh = body.filter((line) => !WIRES.test(line) && !known(rowKey(name, line)));
    const titled = !known(rowKey(name, title)) && ['DRIVE', 'ELECTRICS'].includes(name);  // there the first line has the numbers
    if (!fresh.length && !titled) continue;
    const shown = fresh.slice(0, most), wire = body.findIndex((line) => WIRES.test(line));
    const at = wire < 0 ? -1 : shown.findIndex((line) => body.indexOf(line) > wire);
    out.push(['DRIVE', 'ELECTRICS'].includes(name) ? title : `${TITLES[name]}: ${before ? `new or changed (${fresh.length} of ${body.length})` : `all ${body.length}`}`);
    if (shown.length) out.push(...heads, ...shown);
    if (at >= 0) out.splice(out.length - shown.length + at, 0, ...body.filter((line) => WIRES.test(line)));
    if (fresh.length > shown.length) out.push(`  … ${fresh.length - shown.length} more in inspect {}.`);
  }
  return out;
}

// The circuit after wiring: what feeds what is always worth reading, the wires only when they are new or different
export function circuitNews(core, before, after) {
  const now = core.describeCircuit(after, true), old = new Set((before ? core.describeCircuit(before, true) : []).map(flat));
  const at = now.findIndex((line) => WIRES.test(line));
  if (!before) return now;
  const motor = now.slice(0, at < 0 ? now.length : at);
  const header = /^\s*item\s+fed by\s+channel/.test(motor[1] ?? '') ? 2 : 1;
  const changed = motor.slice(header).filter((line) => !old.has(flat(line)));
  const summary = [...motor.slice(0, changed.length ? header : 1), ...changed];
  if (at < 0) return summary;
  const heads = now.slice(at).filter((line) => WIRES.test(line)), rows = now.slice(at).filter((line) => !WIRES.test(line));
  const fresh = rows.filter((line) => !old.has(flat(line)));
  if (fresh.length) heads[0] = `  wires: new or changed (${fresh.length} of ${rows.length})`;
  return [...summary, ...(fresh.length ? [...heads, ...fresh] : [`  the ${rows.length} wires are as they were`])];
}

// ---- holes that were bored, and notes

function bored(before, after) {
  const say = (b) => `${b.part} for ${b.for} (${Math.round(b.d * 10) / 10} mm ${b.fit})`;
  const old = new Set((before?.bores ?? []).map(say)), fresh = (after.bores ?? []).map(say).filter((b) => !old.has(b));
  return fresh.length ? [`Bored for you: ${listed(fresh, 8)}.`] : [];
}

function notes(before, after) {
  const old = new Set((before?.notes ?? []).map((n) => n.say));
  return (after.notes ?? []).map((n) => n.say).filter((say) => !old.has(say)).slice(0, 5);
}
