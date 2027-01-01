// Small things several files here need.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

// A random word. No look-alike letters, because people read these out and type them.
export function word(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => LETTERS[b % LETTERS.length]).join('');
}

export function slug(text) {
  const plain = String(text ?? '').normalize('NFKD').toLowerCase();
  return plain.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'robot';
}

// Seconds a program of an agent's own gets for itself, and more for the tests it runs: physics takes its time, and
// that isn't the program's fault
export const PROGRAM = { itself: 20, tests: 90 };

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// A picture that goes with an answer. The answer waits this long for it and then goes without: whoever asked may hang up before
const FOR_A_PICTURE = 20e3;
export const inTime = (promise, otherwise = null, ms = FOR_A_PICTURE) => Promise.race([promise, sleep(ms).then(() => otherwise)]);

// Writes next to the file first and then swaps, so a crash half way never leaves half a file.
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${word(6)}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value));
  fs.renameSync(temporary, file);
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function digest(...texts) {
  const hash = createHash('sha1');
  for (const text of texts) hash.update(text);
  return hash.digest('base64url').slice(0, 20);
}

// Changes with every change to the code in a folder
export function versionOf(folder) {
  const files = fs.readdirSync(folder, { recursive: true }).filter((name) => name.endsWith('.js')).sort();
  return digest(...files.map((name) => fs.readFileSync(path.join(folder, name))));
}

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export const kg = (value) => {
  if (!Number.isFinite(value)) return '? kg';
  return Math.abs(value) < 1 ? `${Math.round(value * 1000)} g` : `${value.toFixed(2)} kg`;
};

export const money = (value) => (Number.isFinite(value) ? `$${Math.round(value).toLocaleString('en-US')}` : '$?');

// 'a, b and c'
export function listed(words, limit = 6) {
  const all = words.length > limit ? [...words.slice(0, limit - 1), `${words.length - limit + 1} more`] : [...words];
  if (all.length < 2) return all.join('');
  return `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}

export const oneLine = (text, limit = 240) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > limit ? flat.slice(0, limit - 1).trimEnd() + '…' : flat;
};
