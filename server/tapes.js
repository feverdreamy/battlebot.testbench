// Recordings of fights, and in another folder those of tests on the bench. While one is being computed its lines go to
// whoever is watching and into a gzip file at once.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const IN_MEMORY = 1;   // finished tapes kept ready to send, for the browser that asks right after. Up to 10 MB each
const ON_DISK = 300;   // older tapes than this many are deleted; the result stays in the list

export class Tapes {
  constructor(folder, { most = ON_DISK } = {}) {
    this.folder = folder;
    this.most = most;
    this.open = new Map(); // fight id → { lines, done, listeners, gzip }
    fs.mkdirSync(folder, { recursive: true });
    for (const name of fs.readdirSync(folder)) if (name.endsWith('.part')) fs.rmSync(path.join(folder, name), { force: true });      // cut off when the server went down
  }

  file(id) {
    return path.join(this.folder, `${String(id).replace(/[^\w-]/g, '')}.jsonl.gz`);
  }

  begin(id) {
    const gzip = zlib.createGzip({ level: 5 });
    const part = `${this.file(id)}.part`;
    const out = fs.createWriteStream(part);
    gzip.pipe(out);
    const written = new Promise((resolve) => out.on('close', resolve));
    this.open.set(id, { lines: [], done: false, listeners: new Set(), gzip, part, written });
  }

  // `line` is one line of the tape as text, without the line end
  add(id, line) {
    const tape = this.open.get(id);
    if (!tape || tape.done) return;
    tape.lines.push(line);
    tape.gzip.write(`${line}\n`);
    for (const listener of tape.listeners) listener.line(line);
  }

  async finish(id) {
    const tape = this.open.get(id);
    if (!tape || tape.done) return;
    tape.done = true;
    for (const listener of tape.listeners) listener.end();
    tape.listeners.clear();
    tape.gzip.end();
    await tape.written;
    if (tape.dropped) fs.rmSync(tape.part, { force: true });
    else fs.renameSync(tape.part, this.file(id));
    this.tidy();
  }

  // The fight was stopped or never got to an end
  drop(id) {
    const tape = this.open.get(id);
    if (tape && !tape.done) {
      tape.dropped = true;
      this.finish(id).then(() => this.open.delete(id));
      return;
    }
    this.open.delete(id);
    fs.rmSync(this.file(id), { force: true });
  }

  tidy() {
    const finished = [...this.open].filter(([, tape]) => tape.done);
    for (const [id] of finished.slice(0, -IN_MEMORY)) this.open.delete(id);
    const files = fs.readdirSync(this.folder).filter((f) => f.endsWith('.gz')).map((f) => path.join(this.folder, f));
    if (files.length <= this.most) return;
    const oldest = files.map((f) => ({ f, at: fs.statSync(f).mtimeMs })).sort((a, b) => a.at - b.at);
    for (const { f } of oldest.slice(0, files.length - this.most)) fs.rmSync(f, { force: true });
  }

  has(id) {
    return this.open.has(id) || fs.existsSync(this.file(id));
  }

  // Sends a tape as newline-separated JSON, following along while it is still being made
  send(id, req, res) {
    const head = { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' };
    const tape = this.open.get(id);
    if (tape) {
      res.writeHead(200, head);
      res.flushHeaders();                        // the page is there before the first line is
      for (const line of tape.lines) res.write(`${line}\n`);
      if (tape.done) return res.end();
      const listener = { line: (line) => res.write(`${line}\n`), end: () => res.end() };
      tape.listeners.add(listener);
      res.on('close', () => tape.listeners.delete(listener));
      return undefined;
    }
    const file = fs.createReadStream(this.file(id));
    file.on('error', () => { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('That is not on tape any more.'); });
    file.on('open', () => {
      const zipped = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
      res.writeHead(200, { ...head, 'cache-control': 'private, max-age=86400', ...(zipped ? { 'content-encoding': 'gzip' } : {}) });
      (zipped ? file : file.pipe(zlib.createGunzip())).pipe(res);
    });
    return undefined;
  }
}
