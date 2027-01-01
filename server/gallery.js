// Pictures that agents and the audience are sent, as files, so that an answer in plain text can point at them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SHORT } from '../core/name.js';
import { word } from './util.js';

const KEPT = 400;
const HANDED = 60;         // files that stay for one agent

// A PNG or a JPEG, by its first bytes
export const typeOf = (bytes) => (bytes?.[0] === 0xff && bytes[1] === 0xd8 ? { mime: 'image/jpeg', ext: 'jpg' } : { mime: 'image/png', ext: 'png' });



export class Gallery {
  constructor(folder) {
    this.folder = folder;
    this.count = 0;
    fs.mkdirSync(folder, { recursive: true });
  }

  // Returns the id; the picture is served at /pic/<id>.png. The id can't be guessed: it is all that is needed to see it
  keep(png) {
    const id = `${Date.now().toString(36)}${word(10)}`;
    fs.writeFileSync(this.file(id), png);
    if (this.count++ % 25 === 0) this.sweep();
    return id;
  }

  file(id) {
    return path.join(this.folder, `${String(id).replace(/\.(png|jpg)$/, '').replace(/\W/g, '')}.png`);
  }

  read(id) {
    const file = this.file(id);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }

  // The names start with the time, so the oldest come first
  sweep() {
    const files = fs.readdirSync(this.folder).filter((name) => name.endsWith('.png')).sort();
    for (const name of files.slice(0, -KEPT)) fs.rmSync(path.join(this.folder, name), { force: true });
  }
}

// Pictures for agents that read them from a file. They lie in the computer's folder for temporary things, a folder with a name of
// its own for every agent, so that no path anybody is handed leads to the pictures, robots and benches of others.
export class Handouts {
  constructor(folder = path.join(os.tmpdir(), `${SHORT}-${word(10)}`)) {
    this.folder = folder;
    this.of = new WeakMap();         // agent → { folder, n }
  }

  keep(agent, bytes) {
    if (!this.of.has(agent)) this.of.set(agent, { folder: path.join(this.folder, word(14)), n: 0 });
    const own = this.of.get(agent), n = ++own.n, file = path.join(own.folder, `${n}.${typeOf(bytes).ext}`);
    fs.mkdirSync(own.folder, { recursive: true });
    fs.writeFileSync(file, bytes);
    for (const ext of ['png', 'jpg']) fs.rmSync(path.join(own.folder, `${n - HANDED}.${ext}`), { force: true });
    return file;
  }

  clear() {
    fs.rmSync(this.folder, { recursive: true, force: true });
  }
}
