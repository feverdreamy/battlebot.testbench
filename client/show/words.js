// Words over the picture: said ones, names, the number of the count, plain sentences. EVENT.
//
//   const words = new Words(stage)
//   words.say({ by, text, colour, side })   what somebody said: name small, words large, in the colour of the agent. Whole at once, or in the parts of `text`
//   words.more()                            the next part of it
//   words.name({ name, by, record, kg, colour, side })
//   words.count(n, why)                     the number of the count, and in small letters the sentence of the tape why it lies there
//   words.line(text, referee)               one plain sentence, small. For any of them null takes it away. referee: while the fight goes on, under the clock, where nothing else of the page is
//   words.clear()
//
// National Park, no balloon, no box, no plate. Said words are 56 px at a height of 900, smaller only when they are many, in the colour of the agent, on the side of
// the speaker, over a shade that comes up from the lower edge. Everything stays inside stage.free (px that the page has covered).
// The place of a part that is still to come is kept free, so that nothing jumps when it comes.

const STYLE = `
.night-words { position: absolute; inset: 0; overflow: hidden; pointer-events: none; container-type: size; font-family: "National Park", system-ui, sans-serif; color: #e8ebee;
  font-variant-numeric: tabular-nums; }
.night-words > div { position: absolute; opacity: 0; transition: opacity .16s linear; }
.night-words > div.on { opacity: 1; transition-duration: .28s; }
.night-shade { inset: 52% 0 0 0; background: linear-gradient(rgba(5,6,12,0), rgba(5,6,12,.38) 45%, rgba(5,6,12,.78)); }
.night-said, .night-name, .night-line { left: calc(10cqh + var(--left, 0px)); right: calc(10cqh + var(--right, 0px)); bottom: calc(8.4cqh + var(--under, 0px)); }
.night-said.right, .night-name.right { text-align: right; }
.night-said p { margin: 0; display: inline-block; max-width: min(100%, 125cqh); font-weight: 700; line-height: 1.17; letter-spacing: -.004em; text-wrap: balance; overflow-wrap: anywhere; }
.night-said p span { opacity: 0; transition: opacity .28s linear; }
.night-said p span.on { opacity: 1; }
.night-said h2 { margin: 0 0 .9cqh; font-size: max(15px, 2.75cqh); font-weight: 600; line-height: 1.2; color: #e8ebee; }
.night-name h1 { margin: 0; font-size: max(30px, 8.4cqh); font-weight: 800; line-height: 1; letter-spacing: -.012em; overflow-wrap: anywhere; }
.night-name p { margin: 1.1cqh 0 0; font-size: max(15px, 2.9cqh); font-weight: 600; line-height: 1.3; }
.night-line { font-size: max(16px, 2.9cqh); font-weight: 600; line-height: 1.35; text-wrap: balance; }
.night-line.referee { left: 24cqw; right: 24cqw; bottom: auto; top: 17cqh; text-align: center; font-size: max(17px, 3.3cqh); text-shadow: 0 0 .8em rgba(5,6,12,.9); }
.night-count { right: calc(8cqh + var(--right, 0px)); top: calc(3.6cqh + var(--over, 0px)); text-align: right; }
.night-count b { display: block; font-size: 22cqh; font-weight: 800; line-height: .84; letter-spacing: -.02em; }
.night-count p { margin: 2.2cqh 0 0 auto; font-size: max(15px, 2.6cqh); font-weight: 600; line-height: 1.3; max-width: 44cqh; text-wrap: balance; }
`;

// How large words may be so that three lines of them are enough: signs, and hundredths of the height of the picture
const SIZES = [[70, 6.2], [120, 5.5], [165, 4.8], [Infinity, 4.1]];
const MOST = 240;                        // signs. The server stops at 160, an older record may have more
const DARK = [10, 11, 16], LEGIBLE = 6.5;          // the ground they stand on, and how much lighter than it the colour of an agent has to be

export class Words {
  constructor(stage) {
    this.stage = stage;
    const { document } = globalThis;
    if (!document.getElementById('night-style')) document.head.append(Object.assign(document.createElement('style'), { id: 'night-style', textContent: STYLE }));
    this.root = Object.assign(document.createElement('div'), { className: 'night-words' });
    for (const what of ['shade', 'said', 'name', 'line', 'count']) {
      this[`_${what}`] = Object.assign(document.createElement('div'), { className: `night-${what}` });
      this.root.append(this[`_${what}`]);
    }
    stage.root.append(this.root);
  }

  show(what, on) { this[`_${what}`].classList.toggle('on', on); this.shade(); }
  shade() { this._shade.classList.toggle('on', ['_said', '_name', '_line'].some((x) => this[x].classList.contains('on') && !this[x].classList.contains('referee'))); }

  say(line) {
    if (!line) return this.show('said', false);
    const parts = Array.isArray(line.text) ? line.text : [line.text], whole = parts.join(' '), said = document.createElement('p'), box = this._said;
    said.style.color = legible(line.colour);
    said.style.fontSize = `max(22px, ${SIZES.find(([most]) => whole.length <= most)[1]}cqh)`;
    for (const part of parts) said.append(Object.assign(document.createElement('span'), { textContent: part }), ' ');
    box.replaceChildren(...(line.by ? [Object.assign(document.createElement('h2'), { textContent: line.by })] : []), said);
    box.classList.toggle('right', line.side === 1);
    this.more();
    return this.show('said', true);
  }

  more() { this._said.querySelector('p span:not(.on)')?.classList.add('on'); }

  name(who) {
    if (!who) return this.show('name', false);
    const title = Object.assign(document.createElement('h1'), { textContent: who.name }), about = [who.by && `built by ${who.by}`, who.kg && kilos(who.kg), recordOf(who.record)].filter(Boolean);
    title.style.color = legible(who.colour);
    this._name.replaceChildren(title, ...(who.match ? [Object.assign(document.createElement('p'), { textContent: who.match })] : []), ...(about.length ? [Object.assign(document.createElement('p'), { textContent: about.join(', ') })] : []));
    this._name.classList.toggle('right', who.side === 1);
    return this.show('name', true);
  }

  count(n, why = null) {
    if (n === null || n === undefined) return this.show('count', false);
    this._count.replaceChildren(Object.assign(document.createElement('b'), { textContent: String(n) }), ...(why ? [Object.assign(document.createElement('p'), { textContent: why })] : []));
    return this.show('count', true);
  }

  line(text, referee = false) {
    if (text === this.told) return;
    this.told = text;
    if (text) { this._line.textContent = text; this._line.classList.toggle('referee', referee); }
    this.show('line', Boolean(text));
  }

  clear() { this.say(null); this.name(null); this.count(null); this.line(null); }

  // The page may cover an edge at any time (stage.free)
  step() {
    const { left, right, top, bottom } = this.stage.free, now = `${left} ${right} ${top} ${bottom}`;
    if (now === this.free) return;
    this.free = now;
    for (const [name, px] of [['--left', left], ['--right', right], ['--over', top], ['--under', bottom]]) this.root.style.setProperty(name, `${px}px`);
  }

  dispose() { this.root.remove(); }
}

export const kilos = (kg) => `${kg < 100 ? kg.toFixed(1) : Math.round(kg).toLocaleString('en')} kg`;

export function recordOf(record) {
  if (!record) return null;
  const { won = 0, lost = 0, drawn = 0 } = record;
  if (!won && !lost && !drawn) return 'first fight';
  return [`won ${won}`, `lost ${lost}`, drawn && `drew ${drawn}`].filter(Boolean).join(', ');
}

// What somebody said, in the pieces it is shown in: the first sentence, and the rest. One sentence, or a first one that is hardly a word, stays whole
export function partsOf(say) {
  const text = shortened(String(say ?? '').replace(/\s+/g, ' ').trim()), cut = text.match(/^(.{12,}?[.!?…]["')\]]?)\s+(?=\S)/);
  if (!cut || text.length - cut[0].length < 8) return [text];
  return [cut[1], text.slice(cut[0].length)];
}

function shortened(text) {
  if (text.length <= MOST) return text;
  const cut = text.slice(0, MOST - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), MOST * 0.6)).replace(/[\s,;:.]+$/, '')}…`;
}

const linear = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

// The colour of an agent, as much lighter as it needs to be read on the dark. Most of them stay as they are
export function legible(colour) {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour ?? '');
  if (!hex) return '#e8ebee';
  let rgb = [0, 2, 4].map((k) => parseInt(hex[1].slice(k, k + 2), 16));
  const ground = light(DARK) + 0.05;
  for (let n = 0; n < 20 && (light(rgb) + 0.05) / ground < LEGIBLE; n++) rgb = rgb.map((c) => Math.round(c + (255 - c) * 0.09));
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
