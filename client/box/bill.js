// What stands there before the box is lit: a plate with who meets whom. As soon as the tape has begun both machines are on it, drawn from above
// to the same scale, with their real lengths.
import { CLASSES } from '../../core/rules.js';
import { drawing, el, svg } from './plan.js';
import { dye, FACE } from './type.js';

const READ = 1400;                                          // ms the drawings stay at least, or they would only flash past

export const BILL_STYLE = () => `
.kb { position: absolute; inset: 0; display: grid; grid-template-rows: 1fr auto; background: #262c80 url(${dye(1600, 1000)}) 50% 50%/cover; opacity: 0; transition: opacity .45s; font-size: 1.12em; }
.kb.show { opacity: 1; } .kb::before { content: ""; position: absolute; inset: 1.6em; border: 1px solid rgb(232 235 238 / .8); }
.kb-pair { display: grid; grid-template-columns: 1fr auto 1fr; gap: 0 2.4em; align-items: end; padding: 5em 5em 1em; align-content: center; }
.kb-one { display: grid; gap: .35em; justify-items: end; text-align: right; min-width: 0; } .kb-one.b { justify-items: start; text-align: left; }
.kb-plan { height: 40vh; width: 100%; display: flex; align-items: flex-end; justify-content: flex-end; opacity: 0; transition: opacity .5s; } .kb-one.b .kb-plan { justify-content: flex-start; } .kb-plan.show { opacity: 1; }
.kb-plan > div { position: relative; padding-bottom: 2.7em; } .kb-plan svg { display: block; width: 100%; height: 100%; overflow: visible; } .kb-plan path { vector-effect: non-scaling-stroke; fill: none; stroke: #e8ebee; stroke-width: 1.1; stroke-opacity: .85; stroke-linejoin: round; }
.kb-long { position: absolute; left: 0; right: 0; bottom: .5em; height: 1.5em; text-align: center; font-size: 1em; line-height: 1.4; } .kb-long::before { content: ""; position: absolute; left: 0; right: 0; top: 0; border-top: 1px solid; opacity: .8; } .kb-long i { position: absolute; left: 0; top: -.9em; height: 1.5em; border-left: 1px solid; opacity: .8; } .kb-long i + i { left: auto; right: 0; }
.kb-one h2 { font: 800 4.1em/1 ${FACE}; margin: .16em 0 0; overflow-wrap: anywhere; text-wrap: balance; } .kb-one p { margin: 0; font-size: 1.15em; opacity: .9; min-height: 1.3em; }
.kb-mid { font: 600 1.5em/1 ${FACE}; padding-bottom: 2em; opacity: .85; }
.kb-foot { position: relative; margin: 0 3.4em 3em; border-top: 1px solid rgb(232 235 238 / .8); padding-top: .7em; display: flex; justify-content: space-between; gap: 2em; font-size: 1.1em; }
@media (max-width: 760px) { .kb::before { inset: .8em; } .kb-pair { grid-template-columns: 1fr; padding: 2.4em 2em 1em; gap: 1em; } .kb-one, .kb-one.b { justify-items: start; text-align: left; } .kb-plan, .kb-one.b .kb-plan { height: 21vh; justify-content: flex-start; } .kb-one h2 { font-size: 3em; } .kb-mid { padding: 0; } .kb-foot { margin: 0 2em 2em; flex-direction: column; gap: .2em; } }
@media (max-height: 520px) { .kb-pair { padding-top: 2.6em; } .kb-plan { height: 34vh; } .kb-one h2 { font-size: 2.6em; } .kb-foot { margin-bottom: 2.2em; } }
`;

export class Bill {
  constructor(root) { this.root = root; this.box = null; this.drawn = 0; }

  // sides: [{ robot, by, colour }] or null, head: the first line of the tape once it is there. Nothing at all takes the plate away
  show(sides, head = null) {
    if (!sides && !head) return this.hide();
    if (!this.box) { this.box = el('section', 'kb'); this.root.append(this.box); this.drawn = 0; requestAnimationFrame(() => this.box?.classList.add('show')); }
    const names = [0, 1].map((k) => ({ name: head?.robots[k]?.name ?? sides?.[k]?.robot, by: sides?.[k]?.by ?? head?.sides?.[k]?.by })).filter((x) => x.name), rules = CLASSES[head?.arena?.class];
    const scale = head ? Math.max(...head.robots.map((m) => Math.hypot(m.size?.[0] ?? 300, m.size?.[1] ?? 300))) : 1;
    const ones = names.map(({ name, by }, k) => el('div', `kb-one ${k ? 'b' : 'a'}`, this.plan(head?.robots[k], k, scale), el('h2', '', name), el('p', '', by ? `built by ${by}` : '')));
    const seconds = head?.seconds, long = seconds ? (seconds % 60 ? `${Math.round(seconds)} seconds` : seconds === 60 ? '1 minute' : `${seconds / 60} minutes`) : null;
    const facts = rules ? [`${rules.name}, up to ${rules.mass} kg`, `${head.arena.box} m box`, long].filter(Boolean).join(', ') : '';
    this.box.replaceChildren(el('div', 'kb-pair', ones[0], ones[1] ? el('div', 'kb-mid', 'against') : null, ones[1]), el('div', 'kb-foot', el('span', '', facts), el('span', '', head ? 'The lights are being switched on' : 'The machines are being weighed in')));
    if (head) { this.drawn = performance.now(); requestAnimationFrame(() => { for (const p of this.box?.querySelectorAll('.kb-plan') ?? []) p.classList.add('show'); }); }
  }

  plan(model, side, scale) {
    const holder = el('div', 'kb-plan'); if (!model?.items?.some((i) => i.plan?.length > 2)) return holder;
    const d = drawing(model, side), inner = el('div', '', d.svg, el('div', 'kb-long', el('i'), el('i'), `${Math.round(d.long)} mm`)), wide = d.long / scale;
    inner.style.width = `min(${(wide * 62).toFixed(1)}vh, ${(wide * 100).toFixed(1)}%)`; d.svg.style.height = 'auto'; holder.append(inner); return holder;
  }

  read() { const left = this.box && this.drawn ? READ - (performance.now() - this.drawn) : 0; return new Promise((r) => setTimeout(r, Math.max(0, left))); }

  hide() { const { box } = this; this.box = null; if (!box) return; box.classList.remove('show'); setTimeout(() => box.remove(), 480); }
}
