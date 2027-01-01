// What somebody says: a balloon of real text in an inked line, beside their head and out of the way of the work. HTML over the picture,
// so it can be read at any distance. Without a page (tests) the words are kept and nothing is drawn.
import { Vector3 } from 'three';

const INK = '#120a16';
const STYLE = `.crew-talk { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
.crew-say { position: absolute; left: 0; top: 0; max-width: 270px; width: max-content; will-change: transform; isolation: isolate; opacity: 0; transition: opacity .2s; font: 600 15px/1.32 'National Park', 'Segoe UI', sans-serif; color: ${INK}; }
.crew-say.on { opacity: 1; }
.crew-say .paper { position: relative; padding: 12px 18px 13px; }
.crew-say .paper::before, .crew-say .who::before { content: ''; position: absolute; inset: 0; z-index: -1; filter: url(#crew-boil); }   /* the line trembles, the words do not */
.crew-say .paper::before { background: #fffaf0; border: 3px solid ${INK}; border-radius: 20px 24px 19px 25px; box-shadow: 4px 5px 0 var(--tint); }
.crew-say.named .paper { padding-top: 17px; }
.crew-say .who { position: absolute; left: 14px; top: -13px; z-index: 1; color: var(--on); padding: 2px 10px 3px; font-weight: 700; font-size: 13px; line-height: 19px; }
.crew-say .who::before { background: var(--tint); border: 2.5px solid ${INK}; border-radius: 8px 10px 7px 11px; }
.crew-say svg { position: absolute; width: 26px; height: 24px; overflow: visible; left: var(--x); }
.crew-say.above svg { top: calc(100% - 4px); } .crew-say.below svg { bottom: calc(100% - 4px); transform: scaleY(-1); }`;

let boils = false;
function boil() {
  if (boils) return;
  boils = true;
  const style = Object.assign(document.createElement('style'), { textContent: STYLE }), box = document.createElement('div');
  document.head.append(style);
  box.innerHTML = '<svg width="0" height="0" style="position:absolute"><filter id="crew-boil" x="-5%" y="-10%" width="110%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="1"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter></svg>';
  document.body.append(box.firstChild);
  const noise = document.querySelector('#crew-boil feTurbulence');
  let k = 0;
  // the line only lives while somebody is talking
  setInterval(() => { if (document.querySelector('.crew-say.on') && !document.hidden) noise.setAttribute('seed', 1 + (k = (k + 1) % 3)); }, 140);
}

// how long it takes to read, in seconds
export const readingTime = (text) => Math.min(9, 1.3 + String(text).length * 0.052);

const v = new Vector3(), work = new Vector3();

export class Bubbles {
  constructor(host) {
    this.host = host;
    this.list = [];
    if (!host || typeof document === 'undefined') return;
    boil();
    this.layer = Object.assign(document.createElement('div'), { className: 'crew-talk' });
    host.append(this.layer);
  }

  // who: a Worker. Returns how long it stays. A new one takes the place of the last one of the same worker
  say(who, text, { seconds = readingTime(text), named = false } = {}) {
    this.list = this.list.filter((one) => one.who !== who || void one.node?.remove());
    const one = { who, text: String(text), left: seconds, x: null };
    this.list.push(one);
    if (!this.layer) return seconds;
    const node = one.node = document.createElement('div'), paper = document.createElement('div');
    node.className = `crew-say above${named ? ' named' : ''}`;
    node.style.setProperty('--tint', who.tint);
    node.style.setProperty('--on', who.tintDark ? '#fffaf0' : INK);
    paper.className = 'paper';
    paper.textContent = one.text;
    node.append(paper);
    if (named) node.append(Object.assign(document.createElement('div'), { className: 'who', textContent: who.name }));
    node.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 26 24"><path d="M3 0 C6 9 9 16 12 23 C15 15 20 8 24 0" fill="#fffaf0" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
    this.layer.append(node);
    one.w = node.offsetWidth; one.h = node.offsetHeight;
    return seconds;
  }

  hush(who) { for (const one of this.list) if (one.who === who) one.left = 0; }

  step(dt, camera) {
    if (!this.list.length) return;
    const W = this.layer?.clientWidth ?? 1, H = this.layer?.clientHeight ?? 1;
    this.list = this.list.filter((one) => {
      one.left -= dt;
      if (one.left < -0.25) one.node?.remove();
      return one.left >= -0.25;
    });
    if (!this.layer) return;
    const taken = [];
    for (const one of this.list) this.place(one, camera, W, H, taken, dt);
  }

  // beside the head on the side away from the work, never over the work, never over another balloon
  place(one, camera, W, H, taken, dt) {
    const { who, node, w, h } = one, px = (p) => { p.project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H, p.z]; };
    const [hx, hy, hz] = px(v.copy(who.figure.head)), [bx, by] = px(v.copy(who.figure.pos)), half = Math.max(20, Math.abs(by - hy)), busy = who.focus && px(work.copy(who.focus));
    const seen = hz < 1 && hx > -40 && hx < W + 40 && hy > -60 && hy < H + 80;
    node.classList.toggle('on', seen && one.left > 0);
    if (!seen) { one.x = null; return; }
    const away = busy && Math.abs(busy[0] - bx) > 12 ? -Math.sign(busy[0] - bx) : 1;
    let best = null;
    for (const side of [away * 0.55, 0, -away * 0.55, away * 1.1, -away * 1.1]) {
      const x = Math.max(8, Math.min(W - w - 8, hx + side * (w / 2 + half * 0.3) - w / 2)), y = Math.max(16, hy - h - 26 - Math.abs(side) * -half * 0.35), box = [x, y, x + w, y + h];
      let cost = Math.abs(side) * 20 + (y <= 16 ? 60 : 0);
      if (busy) cost += Math.max(0, 1 - Math.hypot(busy[0] - (x + w / 2), (busy[1] - (y + h / 2)) * 1.4) / (w * 0.5 + 90)) * 400;
      for (const t of taken) if (box[0] < t[2] + 8 && box[2] > t[0] - 8 && box[1] < t[3] + 14 && box[3] > t[1] - 14) cost += 500;
      if (!best || cost < best.cost) best = { cost, x, y, box };
    }
    taken.push(best.box);
    const k = one.x == null ? 1 : 1 - Math.exp(-dt * 7);
    one.x = one.x == null ? best.x : one.x + (best.x - one.x) * k;
    one.y = one.y == null || k === 1 ? best.y : one.y + (best.y - one.y) * k;
    node.style.transform = `translate(${one.x.toFixed(1)}px, ${one.y.toFixed(1)}px)`;
    node.style.setProperty('--x', `${Math.max(16, Math.min(w - 44, hx - one.x - 13)).toFixed(0)}px`);
  }

  dispose() { this.layer?.remove(); this.list = []; }
}
