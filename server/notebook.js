// What an agent writes down for itself: about an opponent, about a subject of its own ("weapon", "wiring"), whatever it wants to
// know the next time it builds. A notebook belongs to a builder and not to a conversation: it is there again after a restart,
// on another day, and for a new conversation once it is known who that is.
//   data/notebooks/<id>.json   { id, key, name, model, start, robots: [{ id, name }], notes: [{ n, at, about, foe, text }], count, made, touched }
//   look: what its builder looks like (figure.js) · key: of its bench · start: what the app has to start to get it back, for one the app started · foe: the robot a note is about
import fs from 'node:fs';
import path from 'node:path';
import { readJson, word, writeJson } from './util.js';
import { sameName } from './who.js';

export const NOTE = 800;       // characters in one note
export const PAGE = 2400;      // on one page, before its owner is asked to draw it together. That much is handed out again by itself
const FULL = 16;               // notes on a page; then it has to be drawn together before more go on it
const PAGES = 24;

const plain = (text) => String(text ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const title = (about) => plain(about).replace(/\s+/g, ' ').slice(0, 40).toLowerCase() || 'general';

export class Notebook {
  constructor(shelf, data) {
    this.shelf = shelf;
    Object.assign(this, { key: null, name: null, model: null, start: null, robots: [], notes: [], count: 0, made: Date.now(), touched: Date.now(), ...data });
  }

  save() {
    this.touched = Date.now();
    const { shelf, ...data } = this;
    writeJson(shelf.file(this.id), data);
  }

  owns(robotId) {
    return this.robots.some((robot) => robot.id === robotId);
  }

  // It has entered this robot
  built({ id, name }) {
    const known = this.robots.find((robot) => robot.id === id);
    if (known?.name === name) return;
    if (known) known.name = name;
    else this.robots.push({ id, name });
    this.save();
  }

  // Notes on one page. An opponent's page is everything about any machine of the same builder.
  // page: { about } or { about, robots: a Set of robot ids }
  on(page) {
    return this.notes.filter((note) => (page.robots ? page.robots.has(note.foe) : !note.foe && note.about === title(page.about)));
  }

  // instead: true for all of the page, or the numbers of the notes that this one replaces. Without a text they are only struck out
  write(page, given, instead = null) {
    const text = plain(given), here = this.on(page);
    const out = instead === true ? here : this.notes.filter((note) => [instead ?? []].flat().map(Number).includes(note.n));
    const left = here.filter((note) => !out.includes(note)), most = instead === true ? PAGE : NOTE;
    if (!text && !out.length) throw new Error('There is nothing in it. Send what you want to keep as "write".');
    if (text.length > most) throw new Error(`That is ${text.length} characters, and ${instead === true ? 'a page takes' : 'one note takes'} ${most}. Say it shorter${instead === true ? '' : ', or make two notes of it'}.`);
    if (text && left.length >= FULL) throw new Error(`The page on ${page.about} has ${left.length} notes, which is as many as it takes. Draw them together first: ${together(page)}`);
    if (text && !left.length && !here.length && this.pages().length >= PAGES) throw new Error(`There are ${PAGES} pages in it already. Use one of those: ${this.pages().map((p) => p.about).join(', ')}.`);
    this.notes = this.notes.filter((note) => !out.includes(note));
    const note = text ? { n: ++this.count, at: Date.now(), about: page.robots ? page.about : title(page.about), foe: page.foe ?? null, text } : null;
    if (note) this.notes.push(note);
    this.save();
    return { note, out: out.length };
  }

  // Every subject with its notes, the one written on last first. Opponents are sorted into pages by whoever knows who built what
  pages(builderOf = (id) => id) {
    const found = new Map();
    for (const note of this.notes) {
      const key = note.foe ? `foe ${builderOf(note.foe)}` : note.about;
      const page = found.get(key) ?? { notes: [] };
      Object.assign(page, { about: note.about, foe: note.foe });
      page.notes.push(note);
      found.set(key, page);
    }
    return [...found.values()].sort((a, b) => b.notes.at(-1).n - a.notes.at(-1).n);
  }
}

export const lengthOf = (notes) => notes.reduce((sum, note) => sum + note.text.length, 0);
export const together = (page) => `notebook {"about": "${page.foe ? page.name ?? page.about : page.about}", "write": "all of it in a few sentences", "instead": true} puts one text in place of them all.`;

// ---- all of them

export class Shelf {
  constructor(folder) {
    this.folder = folder;
    fs.mkdirSync(folder, { recursive: true });
    this.books = new Map();
    for (const name of fs.readdirSync(folder).filter((file) => file.endsWith('.json'))) {
      const data = readJson(path.join(folder, name));
      if (data?.id) this.books.set(data.id, new Notebook(this, data));
    }
  }

  file(id) {
    return path.join(this.folder, `${id}.json`);
  }

  get(id) {
    return this.books.get(id) ?? null;
  }

  drop(book) {
    this.books.delete(book.id);
    fs.rmSync(this.file(book.id), { force: true });
  }

  // Of whoever has this bench key, or has built this robot
  byKey(key) {
    return [...this.books.values()].find((book) => book.key === key) ?? null;
  }

  byRobot(id) {
    return [...this.books.values()].find((book) => book.owns(id)) ?? null;
  }

  // The same for every machine of one builder
  builderOf = (robotId) => this.byRobot(robotId)?.id ?? robotId;

  // The notebook of an agent that is here; its first one is made when there is something to go into it
  of(agent) {
    const book = agent.book ??= this.byKey(agent.key) ?? new Notebook(this, { id: `n${word(8)}`, key: agent.key, name: agent.name, model: agent.model, start: agent.startId ?? null });
    if (!this.books.has(book.id)) this.books.set(book.id, book);
    if (agent.look) book.look = agent.look;
    if (agent.name) Object.assign(book, { name: agent.name, model: agent.model ?? book.model, start: agent.startId ?? null });
    return book;
  }

  // Somebody who is new here gives a name. Several notebooks can have the same one, because copies of a model pick the same
  // names; the name of a robot it has built tells which is meant. free(book): nobody at a bench is using it
  claimed({ name, model, robot }, free) {
    return this.named({ name, model }, free).find((book) => book.robots.some((one) => sameName(one.name, robot))) ?? null;
  }

  named({ name, model }, free = () => true) {
    return [...this.books.values()].filter((book) => sameName(book.name, name) && (!model || !book.model || book.model === model) && book.robots.length && free(book))
      .sort((a, b) => b.touched - a.touched);
  }

  // Builders from before there were notebooks: whoever has a bench on disk and has entered a robot. benches: [{ key, name, model, entry }]
  adopt(benches, robot) {
    for (const { key, name, model, entry, start } of benches) {
      const record = entry && robot(entry.robotId);
      if (!record || this.byKey(key)) continue;
      const book = new Notebook(this, { id: `n${word(8)}`, key, name, model, start: start ?? null, robots: [{ id: record.id, name: record.name }] });
      this.books.set(book.id, book);
      book.save();
    }
  }
}
