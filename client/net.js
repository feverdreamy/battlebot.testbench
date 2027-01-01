// The line to the server: one socket that reconnects by itself, a few cached requests, and how numbers are written.

const WAIT = [400, 900, 2000, 4000];   // ms before trying again

export class Net {
  constructor() {
    this.listeners = new Map();
    this.cache = new Map();
    this.tries = 0;
    this.online = false;
    this.state = null;
    this.left = false;                 // the person has left a fight that is still on
  }

  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type).delete(fn);
  }

  emit(type, message) {
    for (const fn of this.listeners.get(type) ?? []) fn(message);
  }

  connect() {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${scheme}://${location.host}/ws`);
    this.socket = socket;
    socket.onopen = () => {
      this.tries = 0;
      this.away();
      this.setOnline(true);
    };
    socket.onmessage = (event) => this.receive(event.data);
    let opened = false;
    socket.addEventListener('open', () => { opened = true; });
    socket.onclose = () => {
      this.setOnline(false);
      if (!opened) this.knock();
      setTimeout(() => this.connect(), WAIT[Math.min(this.tries++, WAIT.length - 1)]);
    };
  }

  // The benches are for the page only, and it is known by a cookie it gets when it is opened. One that was open since before that,
  // or whose cookies were cleared, opens itself again, once.
  async knock() {
    const reply = await fetch('/knock').catch(() => null);
    if (reply?.status !== 403 || Date.now() - Number(sessionStorage.getItem('kerf knocked') ?? 0) < 60e3) return;
    sessionStorage.setItem('kerf knocked', String(Date.now()));
    location.reload();
  }

  // Whether anybody watches the fight on this page. The server holds its end back for somebody who does.
  // It can also take photos of the benches for the agents (photo.js).
  away() {
    const on = document.hidden || this.left;
    this.send('away', { on, photos: true, view: on ? null : this.picture?.() ?? null });
  }

  setOnline(online) {
    if (this.online === online) return;
    this.online = online;
    this.emit('online', online);
  }

  receive(data) {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return console.warn('The server sent something that is not JSON.');
    }
    if (message.t === 'state') {
      const before = this.state;
      this.state = message;
      settled(message.agents);
      // Before the camera or the new owners see a single frame. The same agents can keep the same seats.
      // A change of the venue in Options also needs a reload, but the server then still has their designs.
      if (before && (before.began !== message.began || before.options?.limits?.arena?.place !== message.options?.limits?.arena?.place)) this.emit('fresh');
    }
    this.emit(message.t, message);
  }

  // Returns false when nobody is listening, so that the page can say so.
  send(t, body = {}) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify({ t, ...body }));
    return true;
  }

  // ---- requests

  async json(path) {
    const reply = await fetch(path);
    if (!reply.ok) throw new Error(`${path} answered ${reply.status}`);
    return reply.json();
  }

  // Asked for once and kept. A failure is not kept.
  once(path) {
    if (!this.cache.has(path)) {
      const asked = this.json(path);
      asked.catch(() => this.cache.delete(path));
      this.cache.set(path, asked);
    }
    return this.cache.get(path);
  }

  catalogue() { return this.once('/catalogue'); }
  component(id) { return this.once(`/component/${encodeURIComponent(id)}`); }
  // An improved robot keeps its id, so its revision is part of what is remembered
  robot(id) {
    const rev = this.state?.robots?.find((r) => r.id === id)?.rev ?? 0;
    return this.once(`/robot/${encodeURIComponent(id)}?rev=${rev}`);
  }
  bench(agent, now = false) { return this.json(`/bench/${encodeURIComponent(agent)}${now ? '?now' : ''}`); }

  // What a tape says about the fight as a whole: both machines in its first line, the result in its last
  async result(fightId) {
    const reply = await fetch(`/tape/${encodeURIComponent(fightId)}`);
    if (!reply.ok || !reply.body) throw new Error(`The tape of fight ${fightId} is missing.`);
    const reader = reply.body.pipeThrough(new TextDecoderStream()).getReader();
    let tail = '', head = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      tail += value;
      if (!head && tail.includes('\n')) head = JSON.parse(tail.slice(0, tail.indexOf('\n')));
      const cut = tail.trimEnd().lastIndexOf('\n');
      if (cut > 0) tail = tail.slice(cut + 1);
    }
    const last = JSON.parse(tail);
    return { result: last.k === 'end' ? last.result : null, robots: head?.robots ?? [] };
  }
}

// `picked` says that somebody never chose how they look and got one of the crew's own ideas. The crew gives each of these to one only, so whoever is
// seen in a second place, in the yard or beside the box, would get another one there. The server has decided it: from here on it is their look
function settled(agents) { for (const a of agents ?? []) if (a.look?.picked) delete a.look.picked; }

// ---- numbers as people read them

export const kg = (value) => {
  if (!Number.isFinite(value)) return '–';
  if (value === 0) return '0 g';
  if (value < 0.0995) return `${(value * 1000).toFixed(value < 0.00995 ? 1 : 0)} g`;
  if (value < 0.9995) return `${Math.round(value * 1000)} g`;
  return `${value.toFixed(value < 100 ? 2 : 1)} kg`;
};

export const money = (value) => (Number.isFinite(value) ? `$${Math.round(value).toLocaleString('en-US')}` : '–');

export const mm = (size) => (size?.length === 3 ? `${size.map((x) => Math.round(x)).join(' × ')} mm` : '–');

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// left_side -> left side
export const plain = (id) => String(id ?? '').replace(/[_]+/g, ' ').trim();

export const clock = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const joules = (J) => {
  if (!Number.isFinite(J)) return '–';
  return J >= 10000 ? `${(J / 1000).toFixed(1)} kJ` : `${Math.round(J).toLocaleString('en-US')} J`;
};

// "3 min ago", "yesterday"
export function ago(when) {
  const at = typeof when === 'number' ? when : Date.parse(when);
  if (!Number.isFinite(at)) return '';
  const minutes = (Date.now() - at) / 60000;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  if (minutes < 60 * 24) return count(Math.floor(minutes / 60), 'hour') + ' ago';
  if (new Date(at).toDateString() === new Date(Date.now() - 864e5).toDateString()) return 'yesterday';
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
}
