// Makes the bodies of the four agents beforehand, so that the page need not spend five seconds on each:
//   node tools/bodies.mjs [name ...]        writes public/look/bodies/<name>.bin, for everybody when no name is given
//   node tools/bodies.mjs index             only index.json: which look is in which file. It is written after every run
// To be run again when a look in client/house/agents.js or the tailor changes. A file that does not fit any more is not used: the
// page then makes the body itself, on its own thread, as it does for anybody it has no file for.
import fs from 'node:fs';
import os from 'node:os';
import { gzipSync } from 'node:zlib';
import { order } from '../client/crew/figure.js';
import { normalise } from '../client/crew/looks.js';
import { AGENTS } from '../client/house/agents.js';
import { toPlanes } from '../client/house/packed.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
globalThis.self = { postMessage: (answer) => { self.answer = answer; } };
await import('../client/crew/port/tailor.js');

const HOW = { pos: { width: 3, step: 0.0005 }, nor: { width: 4 }, col: { width: 4 }, fin: { width: 4 }, dat: { width: 4 }, idx: { width: 1 } };
const FINE = 64;                                             // normals: a tenth of a degree is enough, and half the file

function pack(key, skin) {
  const head = { key, groups: {}, more: {} }, planes = [];
  let at = 0;
  for (const [level, mesh] of Object.entries(skin)) {
    head.groups[level] = {}; head.more[level] = { tris: mesh.tris, box: mesh.box };
    for (const [name, how] of Object.entries(HOW)) {
      const data = name === 'nor' ? mesh.nor.map((x) => Math.round(x / FINE) * FINE) : mesh[name], bytes = toPlanes(data, how);
      head.groups[level][name] = { type: data.constructor.name, at, bytes: bytes.length, length: data.length, how };
      planes.push(bytes); at += bytes.length;
    }
  }
  const text = Buffer.from(JSON.stringify(head)), long = Buffer.alloc(4);
  long.writeUInt32LE(text.length);
  return Buffer.concat([long, text, gzipSync(Buffer.concat(planes), { level: 9 })]);
}

fs.mkdirSync('public/look/bodies', { recursive: true });
const wanted = process.argv.slice(2);
for (const { name, look } of AGENTS.filter((a) => !wanted.length || wanted.includes(a.name))) {
  const began = Date.now(), { key, message } = order(normalise(look, { seed: name }).look);
  self.onmessage({ data: { n: 1, ...message } });
  if (self.answer.error) throw new Error(`${name}: ${self.answer.error}`);
  const file = pack(key, self.answer.r);
  fs.writeFileSync(`public/look/bodies/${name}.bin`, file);
  console.log(name, self.answer.r.fine.tris, 'triangles', Math.round(file.length / 1024), 'kB', Date.now() - began, 'ms');
}

// read from the files themselves, so that it is right even when only one of them was made
const keyIn = (file) => { const bytes = fs.readFileSync(`public/look/bodies/${file}`); return JSON.parse(bytes.subarray(4, 4 + bytes.readUInt32LE(0)).toString()).key; };
const files = fs.readdirSync('public/look/bodies').filter((file) => file.endsWith('.bin'));
fs.writeFileSync('public/look/bodies/index.json', JSON.stringify(Object.fromEntries(files.map((file) => [keyIn(file), file])), null, 1));
