// node robots/mech/look.mjs <design …> [--all] [--links]: compiles designs into the cache and says what the inspector says
import { robotOf } from './store.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/** args: as on the command line. print: where the lines go. */
export async function run(args, print = console.log) {
for (const name of args.filter((a) => !a.startsWith('--'))) {
  try {
    const t = performance.now(), { robot: r, fresh } = await robotOf(name), all = args.includes('--all'), seen = {};
    print('\n##', r.name, 'ok', r.ok, 'mass', r.mass.toFixed(2), 'price', r.price.toFixed(0), 'com', r.com.map(Math.round).join(' '), 'links', r.links.length, 'items', r.items.length, `${Math.round(performance.now() - t)} ms`, fresh ? 'compiled' : 'from the cache', process.cpuUsage().user / 1e6, 's cpu');
    for (const p of r.problems) { const k = p.level + p.say.replace(/[\d.]+/g, '#').slice(0, 60); seen[k] = (seen[k] ?? 0) + 1; if (seen[k] <= 2 && (p.level === 'stop' || all)) print(`[${p.level}] ${p.where}: ${p.say}`.slice(0, 420)); }
    print(r.problems.length, 'remarks', r.problems.filter((p) => p.level === 'stop').length, 'stops');
    if (args.includes('--links')) for (const l of r.links) print(l.index, l.id, 'on', l.parent, 'kg', l.mass?.toFixed(3), 'at', l.at.map((x) => x.toFixed(3)).join(' '), 'ax', l.axis.join(' '), 'lim', JSON.stringify(l.limits));
  } catch (e) { print(name, 'failed', e.stack.slice(0, 900)); }
}
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { await run(process.argv.slice(2)); process.exit(0); }
