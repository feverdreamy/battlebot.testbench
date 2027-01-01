// Pictures of the moving bench, taken inside the page and sent out over its console. The server must be running: node tools/plain.mjs 4754
//   node tools/benchfilm.mjs <folder> "film=quoin&ahead=60" stills 20 [every 6] [--size 1600x900]     one every 6 s, with a list of what is going on
//   node tools/benchfilm.mjs <folder> "film=quoin&ahead=60" film 30 [fps 30] [--size 2560x1440]        every picture of so many seconds, as film_00001.jpg …
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), at = args.indexOf('--size'), size = at < 0 ? '1600x900' : args.splice(at, 2)[1], [folder, query, what = 'stills', much = '10', more] = args;
fs.mkdirSync(folder, { recursive: true });
const wait = "for (let k=0;k<1300 && !document.body.classList.contains('ready') && !document.body.dataset.error;k++) await new Promise(r=>setTimeout(r,200)); if (document.body.dataset.error) return console.error(document.body.dataset.error);";
const code = what === 'film' ? `await lab.film.shoot(${much}, { fps: ${more ?? 30} });` : `await lab.film.stills(${much}, { every: ${more ?? 6} });`, told = ' console.log(lab.watch.told);';
const port = process.env.PORT ?? 4754, shot = fileURLToPath(new URL('./shot.mjs', import.meta.url)), begun = Number(process.env.FROM ?? 0);
const child = spawn('node', [shot, `http://127.0.0.1:${port}/moving-bench.html?${query}&by=hand&sharp=2`, '--size', size, '--wait', '800', '--log', '--js', wait + code + told], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
let n = begun;
const list = [];
readline.createInterface({ input: child.stdout }).on('line', (line) => {
  const m = /FRAME (\S+) data:image\/jpeg;base64,(\S+)(?: (.*))?$/.exec(line);
  if (!m) { if (!/potentially uninitialized/.test(line)) console.log(line.slice(0, 6000)); return; }
  const name = what === 'film' ? `film_${String(++n).padStart(5, '0')}.jpg` : `t${m[1]}.jpg`;
  fs.writeFileSync(path.join(folder, name), Buffer.from(m[2], 'base64'));
  if (m[3]) { list.push(m[3]); console.log(name, m[3]); }
});
child.on('exit', (code_) => { if (list.length) fs.writeFileSync(path.join(folder, 'list.txt'), list.join('\n')); console.log(`${what === 'film' ? n - begun : list.length} pictures`); process.exit(code_ ?? 0); });
