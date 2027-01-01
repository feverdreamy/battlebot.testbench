// /house.html: the live house on the real server, without the rest of the page. Everything it does goes through client/house/live.js,
// as the page itself will do it.
// ?at=home|bench|room|shelf|machines|lift|store  (without it: the close shot)   ?who=0..3   ?sharp=1   ?still=60 stops after some pictures
// ?measure times them    ?speed=2    ?simple
import { Eye } from './house/eye.js';
import { Live } from './house/live.js';
import { makePage } from './house/page.js';
import { Wire } from './house/server.js';
import { Net } from './net.js';

const ask = new URLSearchParams(location.search), speed = Number(ask.get('speed') ?? 1), canvas = document.querySelector('#stage');
const net = new Net(), eye = new Eye(), live = new Live(canvas, eye, { sharpest: Number(ask.get('sharp') ?? 1.5) });
if (ask.has('simple')) live.plain = true;
const wire = new Wire(net, live), lab = globalThis.lab = { net, eye, live, wire, get house() { return live.house; }, get picture() { return live.picture; }, times: live.times };
const loop = lab.loop = { left: Infinity, held: false };

lab.step = (dt) => { lab.page?.tick(dt); live.step(dt); lab.page?.where(); };
lab.draw = () => live.picture.render(live.clock);

async function start() {
  const known = new Promise((ok) => { const off = net.on('state', () => { off(); ok(); }); });
  net.connect();
  await known;                                               // who is there decides how large the house is, and where one looks first
  await live.load();
  live.picture.measuring = ask.has('measure');
  addEventListener('resize', () => live.resize());
  lab.page = makePage(live);
  const at = ask.get('at'), seat = Number(ask.get('who') ?? live.seats.findIndex(Boolean));
  if (at === 'home') live.home({ cut: true });
  else if (at) live.look(at, Math.max(0, seat), { cut: true });
  else if (live.seats[seat]) live.watch(live.seats[seat].id, { cut: true });
  let last = performance.now();
  const frame = (now) => {
    if (loop.left-- <= 0) return document.body.classList.add('ready');
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (loop.held) return;                                   // tools/shot.mjs goes on by hand
    lab.step(dt * speed); lab.draw();
  };
  requestAnimationFrame(frame);
  await live.line;
  if (ask.has('still')) loop.left = Number(ask.get('still') || 60); else document.body.classList.add('ready');
}

start().catch((e) => { console.error(e.stack ?? e); document.body.dataset.error = e.message; });
