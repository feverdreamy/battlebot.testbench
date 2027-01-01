// Puts the finished game into a folder of its own, ready to be opened by a double click: built, with everything it needs, and nothing of ours.
//   node tools/setup.mjs <folder>                        a new or empty folder, one with only other things in it, or one this has filled before
//     --data <folder>     the data of an older game (its robots, fights, options). It is copied, the older game is only read. Taken once: a game
//                         that has data of its own keeps it
//     --sounds <folder>   newer recordings than those in public/sounds: what tools/sounds.mjs makes, or the recordings themselves (then ffmpeg is needed)
//
// What it puts there stands in setup.json in that folder, with a mark for each file. Only those files are ever written over or taken away again.
// Anything else that lies there stays as it is. Somebody has changed one of ours: it goes to replaced/<time>/ first. Nothing is fetched from the web.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HOUSE, codeMark } from '../server/ready.js';
import { houseMachines } from './ready.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LIST = 'setup.json', DATA = 'data';
const TAKEN = ['core', 'sim', 'server', 'robots', 'public', 'README.md', 'Open battlebot.testbench.cmd'];      // of what git knows
// In public/ for the builders' own pages only. What the page itself names is taken in any case
const OURS = [/^public\/(?!index\.html$)[^/]+\.html$/, /^public\/fun\//, /^public\/parts\.json$/, /^public\/parts-robot\.json$/, /^public\/parts-robots\//, /^public\/look\/robots\//,
  /^public\/js\//, /^public\/sounds\/(report\.txt|made\.json)$/, /\/(README|NOTES?|SPEC)[^/]*\.md$/i];
// Never, whatever the page names: films of old benches (it says /film/ for the tests of today, which the server sends) and models only client/parts-lab.js reads
const NEVER = [/^public\/film\//, /^public\/parts-present\.bin$/];
const NOT_DATA = /^(page|open)\.json$|\.(part|tmp)$|^ready\//;     // the secret of a page, who is running, what was only half written, and finished machines, which are made again
const slashes = (p) => p.replace(/\\/g, '/');
const markOf = (bytes) => createHash('sha1').update(bytes).digest('base64url');
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const inside = (one, other) => { const r = path.relative(other, one); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
const filesIn = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => slashes(path.relative(folder, path.join(e.parentPath, e.name))));
class Stop extends Error {}

// ---- what belongs to the game: a Map of its name there → the file here, or the text

// What the server takes out of client/, and which packages all of it needs
async function followed(root) {
  const esbuild = await import('esbuild');
  const entryPoints = ['core', 'sim', 'server'].flatMap((folder) => filesIn(path.join(root, folder)).filter((f) => f.endsWith('.js')).map((f) => path.join(root, folder, f)));
  const { metafile } = await esbuild.build({ entryPoints, absWorkingDir: root, bundle: true, write: false, metafile: true, packages: 'external', platform: 'node', format: 'esm', outdir: 'x', logLevel: 'error' });
  const client = Object.keys(metafile.inputs).filter((f) => f.startsWith('client/')), names = new Set();
  for (const { imports } of Object.values(metafile.inputs)) for (const { path: name, external } of imports) if (external && !name.startsWith('node:') && !/^[./]/.test(name)) names.add(name);
  // A package may also be looked up by its name, for a file in it: the letters somebody cuts out of a sheet come from the typeface's folder
  const text = Object.keys(metafile.inputs).map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  for (const name of Object.keys(readJson(path.join(root, 'package.json')).dependencies ?? {})) if (new RegExp(`['"\`/]${name}['"\`/]`).test(text)) names.add(name);
  return { client, text, names: [...names].filter((name) => fs.existsSync(path.join(root, 'node_modules', packageOf(name)))) };
}
const packageOf = (name) => name.split('/').slice(0, name[0] === '@' ? 2 : 1).join('/');

// A package with all that it needs itself. Examples and maps are for people who write programs
function packages(root, names) {
  const files = new Map(), versions = {}, rest = [...new Set(names.map(packageOf))], done = new Set();
  while (rest.length) {
    const name = rest.pop(), folder = path.join(root, 'node_modules', name);
    if (done.has(name) || !fs.existsSync(folder)) continue;
    done.add(name);
    const about = readJson(path.join(folder, 'package.json'));
    if (names.some((n) => packageOf(n) === name)) versions[name] = about.version;
    rest.push(...Object.keys(about.dependencies ?? {}));
    const examples = names.some((n) => n.startsWith(`${name}/examples`) || n.startsWith(`${name}/addons`));
    for (const f of filesIn(folder)) if (!/\.map$/.test(f) && (examples || !/^examples\//.test(f))) files.set(`node_modules/${name}/${f}`, path.join(folder, f));
  }
  return { files, versions };
}

// The machines of the house as tools/ready.mjs has put them together, so that nobody waits for that before the first fight
const finishedMachines = () => houseMachines().flatMap((m) => m.files).map((f) => [`robots/ready/${f}`, path.join(HOUSE, f)]);

async function gameFiles(root, built) {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', ...TAKEN], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }).split('\0').filter(Boolean);
  const files = new Map(), page = filesIn(path.join(built, 'js')).filter((f) => /\.(js|css)$/.test(f)).map((f) => fs.readFileSync(path.join(built, 'js', f), 'utf8')).join('\n') + fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const named = (file) => { const [top, second] = file.slice('public/'.length).split('/'); return ['"', "'", '`', '('].some((mark) => page.includes(mark + (second === undefined ? `/${top}` : top === 'look' ? `/look/${second}/` : `/${top}/`))); };
  for (const file of tracked) {
    if (NEVER.some((o) => o.test(file))) continue;
    if (OURS.some((o) => o.test(file)) && !(file.startsWith('public/') && !/\.(html|md|txt)$/.test(file) && !/made\.json$/.test(file) && named(file))) continue;
    if (fs.existsSync(path.join(root, file))) files.set(file, path.join(root, file));
  }
  for (const f of filesIn(built)) files.set(`public/${f}`, path.join(built, f));
  const { client, names, text } = await followed(root), { files: modules, versions } = packages(root, names);
  // Of the machines in robots/ those the server asks for. The others are for tests and for whoever designs them
  for (const file of files.keys()) { const [top, group, more] = file.split('/'); if (top === 'robots' && (/\.mjs$/.test(file) || (more && !new RegExp(`robots(/|', ')${group}\\b`).test(text)))) files.delete(file); }
  for (const [name, from] of finishedMachines()) files.set(name, from);
  for (const f of client) files.set(f, path.join(root, f));
  for (const [name, from] of modules) files.set(name, from);
  const about = readJson(path.join(root, 'package.json'));
  files.set('package.json', { text: `${JSON.stringify({ name: about.name, version: about.version, private: true, type: about.type, description: about.description, scripts: { start: 'node server/open.js' }, dependencies: versions }, null, 2)}\n` });
  // Threads are asked for by name, so nobody would notice before the first fight that one is missing
  const sources = filesIn(path.join(root, 'client')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(root, 'client', f), 'utf8')).join('\n');
  const lost = [...new Set([...sources.matchAll(/threadAt\('([^']+)'/g)].map((m) => m[1]))].filter((f) => !files.has(`public/js/${f}`));
  if (lost.length) throw new Stop(`The page asks for threads that were not built: ${lost.join(', ')}. They belong into THREADS in tools/build.js.`);
  return files;
}

const bytesOf = (from) => (typeof from === 'string' ? fs.readFileSync(from) : Buffer.from(from.text));

// A path of our own computer or of the folder all this was made in
function pointsHere(files) {
  const own = [slashes(ROOT).replace(/\/$/, ''), 'scratchpad', 'AppData/Local/Temp/claude'].flatMap((p) => [p, p.replace(/\//g, '\\\\'), p.replace(/\//g, '\\')]), found = [];
  for (const [name, from] of files) {
    if (name.startsWith('node_modules/') || !/\.(js|mjs|json|css|html|md|cmd|txt)$/.test(name)) continue;
    const text = bytesOf(from).toString('utf8');
    if (own.some((p) => text.includes(p))) found.push(name);
  }
  return found;
}

// ---- into the folder

/** Whether a game runs out of this folder right now */
async function running(folder) {
  const open = readJson(path.join(folder, DATA, 'open.json'));
  if (!open) return null;
  try { process.kill(open.pid, 0); } catch { return null; }
  try { return (await fetch(`http://127.0.0.1:${open.port}/knock`, { signal: AbortSignal.timeout(5000) })) && open.port; } catch (e) { return e.name === 'TimeoutError' ? open.port : null; }
}

/** files: Map of name → file or { text }. Leaves alone whatever the list of the last time does not name → what was done */
export function put(folder, files, about = {}) {
  const { files: old = {}, before = old } = readJson(path.join(folder, LIST)) ?? {}, at = (name) => path.join(folder, name), done = { new: 0, changed: 0, same: 0, gone: 0, aside: [] };
  if (path.resolve(folder) === path.parse(path.resolve(folder)).root) throw new Stop('That is a whole drive and no folder.');
  // First a look at everything, and only then the first change
  const foreign = fs.existsSync(at(LIST)) && !Object.keys(old).length ? [LIST] : [], marks = {}, work = [], has = (name) => fs.statSync(at(name), { throwIfNoEntry: false });
  for (const [name, from] of files) {
    const bytes = bytesOf(from), mark = marks[name] = markOf(bytes), there = has(name), now = there?.isFile() ? markOf(fs.readFileSync(at(name))) : null;
    if (now === mark) { done.same++; continue; }
    if (there && !(name in old)) foreign.push(name);
    work.push({ name, bytes, there: !!there, theirs: there && ![old[name], before[name]].includes(now) });
  }
  if (foreign.length) throw new Stop(`In this folder lies something with the name of a file of the game, and it is not from the game: ${foreign.slice(0, 5).join(', ')}${foreign.length > 5 ? ` and ${foreign.length - 5} more` : ''}. Nothing was changed. Take another folder, or move them away.`);
  const leave = Object.keys(old).filter((name) => !(name in marks) && has(name)?.isFile());
  const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.');
  const aside = (name) => { const to = path.join(folder, 'replaced', stamp, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(at(name), to); done.aside.push(name); };
  const list = (unfinished) => fs.writeFileSync(at(LIST), JSON.stringify({ what: 'Which files here belong to the game. tools/setup.mjs writes over these and no others.', ...about, ...(unfinished ? { unfinished: true, before, files: { ...old, ...marks } } : { files: marks }) }, null, 1));
  fs.mkdirSync(folder, { recursive: true });
  list(true);                                                       // should this stop half way, the next time knows what is ours
  for (const { name, bytes, there, theirs } of work) {
    if (theirs) aside(name);
    fs.mkdirSync(path.dirname(at(name)), { recursive: true });
    fs.writeFileSync(at(name), bytes);
    done[there ? 'changed' : 'new']++;
  }
  for (const name of leave) {
    if (![old[name], before[name]].includes(markOf(fs.readFileSync(at(name))))) aside(name);
    fs.rmSync(at(name));
    done.gone++;
    for (let up = path.dirname(name); up !== '.'; up = path.dirname(up)) try { fs.rmdirSync(at(up)); } catch { break; }       // only when it is empty
  }
  list(false);
  return done;
}

const isData = (from) => {
  if (!fs.statSync(from, { throwIfNoEntry: false })?.isDirectory()) throw new Stop(`There is no folder ${from}. Nothing was changed.`);
  if (!['robots', 'fights', 'fights.json', 'options.json'].some((n) => fs.existsSync(path.join(from, n)))) throw new Stop(`${from} does not look like the data of a game: no robots and no fights in it. Nothing was changed.`);
};

/** Copies the data of another game, once. Compares every file afterwards → { files, bytes } or null when there is data already */
export function bring(from, folder) {
  const to = path.join(folder, DATA), half = path.join(folder, `${DATA}.half`);
  isData(from);
  if (fs.existsSync(to) && fs.readdirSync(to).length) return null;
  fs.rmSync(half, { recursive: true, force: true });                // of ours, from a time that was broken off
  const names = filesIn(from).filter((n) => !NOT_DATA.test(n)); let bytes = 0;
  for (const name of names) {
    fs.mkdirSync(path.dirname(path.join(half, name)), { recursive: true });
    for (let k = 0; ; k++) {                                        // the other game may be writing just now
      const was = fs.readFileSync(path.join(from, name));
      fs.writeFileSync(path.join(half, name), was);
      if (markOf(fs.readFileSync(path.join(half, name))) === markOf(fs.readFileSync(path.join(from, name)))) { bytes += was.length; break; }
      if (k > 4) throw new Stop(`${name} changes all the time in the other game. Close that game and try again.`);
    }
  }
  fs.mkdirSync(half, { recursive: true });
  if (fs.existsSync(to)) fs.rmdirSync(to);
  fs.renameSync(half, to);
  return { files: names.length, bytes };
}

// Newer sounds: made ones are taken as they are, of recordings only what is new is made
function newSounds(from, built) {
  const to = path.join(built, 'sounds'), names = filesIn(from);
  if (!names.includes('sounds.json')) throw new Stop(`${from} is no folder of sounds: it has no sounds.json.`);
  if (names.some((n) => n.endsWith('.ogg'))) { fs.cpSync(from, to, { recursive: true }); }
  else {
    fs.cpSync(path.join(ROOT, 'public/sounds'), to, { recursive: true });
    const made = spawnSync(process.execPath, [path.join(ROOT, 'tools/sounds.mjs'), from, '--out', to, '--quiet'], { stdio: 'inherit' });
    if (made.status !== 0) throw new Stop('The sounds could not be made, see above. Nothing was changed.');
  }
  for (const paper of ['report.txt', 'made.json']) fs.rmSync(path.join(to, paper), { force: true });
}

async function main() {
  const args = process.argv.slice(2), opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1] ?? ''; };
  const [where] = args.filter((a, i) => !a.startsWith('--') && !['--data', '--sounds'].includes(args[i - 1]));
  if (!where || opt('data') === '' || opt('sounds') === '') { console.log('node tools/setup.mjs <folder> [--data <folder of an older game’s data>] [--sounds <folder>]'); process.exit(2); }
  const folder = path.resolve(where), data = opt('data') && path.resolve(opt('data')), sounds = opt('sounds') && path.resolve(opt('sounds'));
  if (inside(folder, ROOT) || inside(ROOT, folder)) throw new Stop('The game has to go into another folder than the one it is made in.');
  if (data && (inside(folder, data) || inside(data, folder))) throw new Stop('The older game has to lie in another folder than the new one.');
  if (data) isData(data);
  const port = await running(folder);
  if (port) throw new Stop(`The game in this folder is open right now (http://127.0.0.1:${port}). Close its black window first. Nothing was changed.`);

  const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return ''; } };
  const commit = git('rev-parse', '--short', 'HEAD'), loose = git('status', '--porcelain').split('\n').filter(Boolean).length, second = fs.existsSync(path.join(folder, LIST));
  if (loose) console.log(`(${loose} files of this copy are not committed; they go along as they are.)`);
  const built = fs.mkdtempSync(path.join(os.tmpdir(), 'battlebot-built-'));
  try {
    const { build } = await import('./build.js');
    await build({ to: built, labs: false });
    if (sounds) newSounds(sounds, built);
    const files = await gameFiles(ROOT, built), here = pointsHere(files);
    if (here.length) throw new Stop(`These would point back into the folder the game is made in: ${here.join(', ')}. Nothing was changed.`);
    const done = put(folder, files, { made: new Date().toISOString(), commit });
    console.log(`${second ? 'Brought up to date' : 'Copied'}: ${folder}\n  ${files.size} files of the game: ${done.new} new, ${done.changed} changed, ${done.same} as they were, ${done.gone} no longer needed.`);
    const house = houseMachines(), lacking = house.filter((m) => m.lacks.length).map((m) => m.name), bytes = house.flatMap((m) => m.files).reduce((s, f) => s + fs.statSync(path.join(HOUSE, f)).size, 0);
    if (codeMark(folder) !== codeMark()) console.log('  The house machines that came along are of no use there: core/ and sim/ in it are not the same as here. The game works all the same, its first fights wait.');
    else console.log(lacking.length ? `  Not put together in advance, so the first fight of each waits for it: ${lacking.join(', ')}. For that: node tools/ready.mjs, then this command once more.` : `  All ${house.length} house machines are put together already, ${(bytes / 1e6).toFixed(0)} MB.`);
    if (done.aside.length) console.log(`  Changed here by somebody, so the old ones lie in "replaced": ${done.aside.join(', ')}`);
  } finally {
    fs.rmSync(built, { recursive: true, force: true });
  }
  if (data) {
    const got = bring(data, folder);
    console.log(got ? `  Its data: ${got.files} files, ${(got.bytes / 1e6).toFixed(0)} MB, compared one by one. The older game was only read.` : '  It has data of its own already, which stays as it is. Nothing was taken from the older game.');
  }
  // Does it stand on its own?
  const env = { ...process.env, NODE_PATH: '' }, check = spawnSync(process.execPath, [path.join(folder, 'server/open.js'), '--check'], { cwd: folder, env, encoding: 'utf8', timeout: 120e3 });
  if (check.status !== 0) throw new Stop(`It lies there, but does not start:\n${check.stdout}${check.stderr}`);
  console.log(`  It can be opened: ${path.join(folder, 'Open battlebot.testbench.cmd')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error instanceof Stop ? error.message : error); process.exit(1); });
}
