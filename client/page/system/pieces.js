// THE PIECES. Every screen is made of these and of nothing else; pieces.html shows each of them in all its states.
// A piece is a function that gives a DOM node. What a node can do later stands on it: node.set(value) shows another value without building it anew.
import { NAME } from '../../../core/name.js';
import { pen } from './letters.js';

export const h = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style') node.setAttribute('style', v);
    else if (k in node && k !== 'list' && !k.startsWith('aria')) node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'string' ? tied(c) : c)));
  return node;
};
// A number and its unit stay on one line, and 100 x 50 is written with the right sign
const tied = (t) => t.replace(/(\d) x (?=\d)/g, '$1 × ').replace(/(\d) (mm|m\/s|m|kg|g|s|A|V|J|MPa|Wh|rpm|N m|N|min|h)\b/g, '$1\u00a0$2');
export const px = (rem) => rem * parseFloat(getComputedStyle(document.documentElement).fontSize);

// ---- the word written with one stroke. rem: height of the letters. fresh: it is written while one looks; otherwise it stands there
// While a page is written anew because something on it has changed, nothing on it is drawn as if it were new: anewQuietly(() => …)
let quietly = 0;
export const isQuiet = () => quietly > 0;
export const anewQuietly = (f) => { quietly++; try { return f(); } finally { quietly--; } };
// What stands in a piece, whatever was new about it when it came. data-says: for a piece that goes on by itself, like a clock
const saying = (n) => n.dataset?.says ?? n.outerHTML.replace(/ ?\bfresh(-words)?\b/g, '').replace(/--n: ?\d+;? ?/g, '').replace(/ (class|style)="\s*"/g, '');
// `is` becomes `next`, and every child that says the same stays as it is, with its focus, its scrolling and the finger on it. deep: selectors of children that
// are gone through in the same way. → Map(new node → the old one that stayed)
export function settle(is, next, deep = []) {
  const stayed = new Map(), olds = [...is.children], news = [...next.children], texts = olds.map(saying);
  let from = 0;
  for (const n of news) {
    let k = texts.indexOf(saying(n), from);
    if (k < 0) k = olds.findIndex((o, i) => i >= from && deep.some((d) => o.matches(d) && n.matches(d)));
    if (k < 0) { is.insertBefore(n, olds[from] ?? null); continue; }
    for (; from < k; from++) olds[from].remove();
    if (texts[k] !== saying(n)) for (const [a, b] of settle(olds[k], n, deep)) stayed.set(a, b);
    stayed.set(n, olds[k]);
    from = k + 1;
  }
  for (; from < olds.length; from++) olds[from].remove();
  return stayed;
}
export function word(text, rem, { fresh = !quietly, className = '' } = {}) {
  const node = h('span', { className: `word ${className}`.trim(), role: 'img', 'aria-label': text });
  node.set = (t, again = false) => {
    if (node.said === t && !again) return node;
    node.said = t;
    node.setAttribute('aria-label', t);
    const svg = pen(t, { size: px(rem), className: again ? 'fresh' : '' });
    svg.removeAttribute('role');
    svg.setAttribute('aria-hidden', 'true');
    node.replaceChildren(svg);
    return node;
  };
  return node.set(text, fresh && !quietly);
}
// The name of the game, one quiet line in the letters of the drawing. rem: height of its tall letters
export const mark = (rem) => { const svg = pen(NAME, { size: px(rem), small: true, weight: px(rem) * 0.105 }); return h('span', { className: 'mark', role: 'img', 'aria-label': NAME }, svg); };
// As large as the place allows, but not larger than `most`: for the one first thing of a sheet
export const wordFor = (text, wide, most, how) => {
  const units = pen(text, { size: 10, weight: 1 }).viewBox.baseVal.width;
  return word(text, Math.min(most, ((wide / units) * 10) / px(1)), how);
};

// How wide the column of words is, so that no name is ever wider
const columnOf = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--col')) || 380;

// ---- the enamel dot of an agent. The only place where its colour is seen, apart from its hits in a fight. It is the colour of its room: the one
// it has chosen itself, or that of its seat
export const SEATS = ['#c8402a', '#1f8a80', '#f0b429', '#2f62a4'], HEX = /^#[0-9a-f]{6}$/i;
export const enamelOf = (agent) => (HEX.test(agent?.colour ?? '') ? agent.colour : SEATS[agent?.bench] ?? '#8a9aa3');
export const dot = (agent, more = '') => h('i', { className: `dot ${more}`.trim(), style: `--enamel: ${enamelOf(agent)}`, 'aria-hidden': 'true', 'data-of': agent?.id });

// ---- heading: where one is and the way back. { title, by, back: [words, go], size }
export function heading({ title, by = null, back = null, size = 1.9, fresh = true, agent = null, act = null }) {
  return h('header', { className: 'heading' },
    back && backTo(...back),
    h('h1', {}, wordFor(title.toUpperCase(), columnOf(), size, { fresh })),
    by && h('p', { className: 'by' }, agent && dot(agent), by, act));
}
export function backTo(text, go) {
  const b = h('button', { className: 'back', type: 'button', onclick: go });
  b.innerHTML = '<svg viewBox="0 0 18 11" aria-hidden="true"><path d="M17 5.5H1.5M6 1L1.5 5.5L6 10"/></svg>';
  b.append(text);
  return b;
}

// ---- tabs with numbers. list: [{ id, name, n, red }]; n is left out when it is 0
export function tabs(list, now, go) {
  const node = h('div', { className: 'tabs', role: 'tablist' });
  node.append(...list.map(({ id, name, n = 0, red = false }) => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(id === now), onclick: () => go(id),
    'aria-label': n ? `${name}, ${n}` : null,
  }, name, n ? h('b', { className: red ? 'red' : '' }, String(n)) : null)));
  node.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...node.children], next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next.focus();
    next.click();
  });
  return node;
}

// ---- measures: how much of a limit is used. big: the one first thing of the sheet, large and with the pen
//   measure({ name, value, k, of, red, act: [words, go] })     k: 0..1, or null when there is no limit
export function measure({ name, value, k = null, of = null, red = false, act = null, big = 0 }) {
  const said = big ? word(value, big) : h('b', {}, value);
  const node = h('div', { className: `measure${big ? ' big' : ''}${red ? ' red' : ''}${k === null ? ' open' : ''}` },
    h('span', { className: 'name' }, name), said,
    h('span', { className: 'bar', 'aria-hidden': 'true' }, h('i')),
    (of || act) && h('span', { className: 'of' }, of && h('span', {}, of), act && link(...act)));
  node.set = ({ value: v, k: share, red: bad }) => {
    if (v !== undefined) { if (big) said.set(v); else said.textContent = v; }
    if (share !== undefined) node.style.setProperty('--k', Math.max(0, Math.min(1, share ?? 0)).toFixed(4));
    if (bad !== undefined) node.classList.toggle('red', bad);
    return node;
  };
  return node.set({ k });
}

// ---- rows: a list in which every line can be pointed at and opened
//   rows([{ name, more, n, value, red, later, on, go, point }])      point(true | false): the pointer is on it, or gone
export const rows = (list, className = '') => h('div', { className: `rows ${className}`.trim() }, list.map(row));
export function row({ name, more = null, n = 0, value = '', red = false, later = false, on = false, go = null, point = null, start = null }) {
  return h(go ? 'button' : 'div', {
    className: `row${red ? ' red' : ''}${later ? ' later' : ''}${on ? ' on' : ''}`, type: go ? 'button' : null, onclick: go,
    onpointerenter: point && (() => point(true)), onpointerleave: point && (() => point(false)), onfocus: point && (() => point(true)), onblur: point && (() => point(false)),
  }, start, h('span', { className: 'what' }, name, n > 1 ? h('span', { className: 'n' }, ` × ${n}`) : null, more && h('small', {}, more)), h('span', { className: 'much' }, value));
}
// closed groups of rows; one of them can be open. [{ name, value, rows: [...], open }]
export function groups(list, { opened = null } = {}) {
  const node = h('div', { className: 'groups' });
  for (const g of list) {
    const inner = h('div', { className: 'inner' }, h('div', {}, rows(g.rows)));
    const head = h('button', { type: 'button', className: 'row head', 'aria-expanded': String(!!g.open), onclick: () => {
      const open = head.getAttribute('aria-expanded') !== 'true';
      for (const o of node.querySelectorAll('.head')) o.setAttribute('aria-expanded', String(o === head && open));
      opened?.(open ? g.name : null);
    } }, h('span', { className: 'what' }, g.name, g.n ? h('span', { className: 'n' }, ` ${g.n}`) : null), h('span', { className: 'much' }, g.value));
    node.append(head, inner);
  }
  return node;
}
// facts: names on the left, values on the right. [[name, value, red]]
export const facts = (list) => h('dl', { className: 'facts' }, list.filter(Boolean).map(([k, v, red]) => [h('dt', {}, k), h('dd', { className: red ? 'red' : '' }, v)]));

// ---- the red pencil: what is not right, with the numbers that stand at the parts. [{ say, more, go, point }]
export const pencil = (list, title = null) => h('div', { className: 'pencil' }, title && h('h2', {}, title),
  h('ol', {}, list.map((t, k) => h('li', {}, h(t.go ? 'button' : 'div', {
    type: t.go ? 'button' : null, onclick: t.go ?? null, onpointerenter: t.point && (() => t.point(true)), onpointerleave: t.point && (() => t.point(false)),
    onfocus: t.point && (() => t.point(true)), onblur: t.point && (() => t.point(false)),
  }, h('i', { className: 'num' }, String(k + 1)), h('span', {}, t.say, t.more && h('small', {}, t.more)))))));

// ---- a choice: one of a few. [[value, words, more, off]]; off: why it can't be taken now
export function choice(list, value, pick, { name = '' } = {}) {
  const node = h('div', { className: 'choice', role: 'radiogroup', 'aria-label': name });
  node.set = (now) => {
    node.replaceChildren(...list.map(([v, words, more, off]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(v === now), disabled: !!off, onclick: () => { node.set(v); pick(v); node.querySelector('[aria-checked=true]')?.focus(); },
    }, h('span', {}, words), (off || more) && h('small', {}, off || more))));
    return node;
  };
  return node.set(value);
}

// ---- a field: one line that is sent with Enter. send(text) may give back what is shown instead for a while
export function field({ label, send, value = '', button = 'Send', type = 'text' }) {
  const node = h('form', { className: 'field' });
  const input = h('input', { type, placeholder: label, 'aria-label': label, value, autocomplete: 'off', oninput: () => node.classList.toggle('full', !!input.value) });
  const said = h('p', { className: 'said' });
  node.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const answer = send(text);
    input.value = '';
    node.classList.remove('full');
    if (!answer) return;
    said.textContent = answer;
    node.classList.add('sent');
    setTimeout(() => node.classList.remove('sent'), 5000);
  });
  node.classList.toggle('full', !!value);
  node.append(input, h('button', { type: 'submit' }, button), said);
  return node;
}

// ---- buttons. first: the one thing to do here (one on a sheet). off: why it can't be pressed; it is said under it
export function button(text, go, { first = false, red = false, off = null, busy = false } = {}) {
  const b = h('button', { type: 'button', className: `button${first ? ' first' : ''}${red ? ' red' : ''}${busy ? ' busy' : ''}`, onclick: go, disabled: !!off || busy }, text);
  return off ? h('span', { className: 'why' }, b, h('small', {}, off)) : b;
}
// two or three of them beside each other
export const buttons = (...list) => h('div', { className: 'buttons' }, list);
export const link = (text, go, { red = false } = {}) => h('button', { type: 'button', className: `link${red ? ' red' : ''}`, onclick: go }, text);

// What cannot be taken back is asked about once more, in the same place: "Call the match off" → "Really? Call it off  Go on"
export function sure(text, words, act, { yes = 'Yes', no = 'No' } = {}) {
  const node = h('span', { className: 'sure' }), ask = () => node.replaceChildren(link(text, () => node.replaceChildren(`${words} `, link(yes, () => { ask(); act(); }, { red: true }), ' ', link(no, ask))));
  ask();
  return node;
}

// ---- the sentence with changeable words
//   sentence(['A fight between ', { key: 'a', value, options: [[value, words, more]], own: { label, read } }, ' and ', …, '.'], change)
//   own: something that is not in the list can be typed in; read(text) gives the value, or null when it says nothing
//   an option that is a text alone is a heading over those that follow; ones with a function as value do that instead of being chosen
export function sentence(parts, change) {
  const node = h('p', { className: 'sentence' });
  let open = null;
  // Only an open choice listens outside its own sentence.
  const shut = () => { document.removeEventListener('pointerdown', away); open?.list.remove(); open?.word.setAttribute('aria-expanded', 'false'); open = null; };
  const away = (e) => { if (!node.isConnected || (open && !open.list.contains(e.target) && !open.word.contains(e.target))) shut(); };
  const keys = (e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); const w = open.word; shut(); w.focus(); } };
  node.addEventListener('keydown', keys);
  const slot = (p) => {
    const words = (v) => p.say?.(v) ?? p.options.find((o) => Array.isArray(o) && o[0] === v)?.[1] ?? String(v);
    const box = h('span', { className: 'slot' });
    const w = h('button', { type: 'button', className: 'can', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
    const label = () => {
      const text = tied(String(words(p.value)));
      if (p.render) p.render(w, text);
      else if (w.textContent !== text) w.textContent = text;
    };
    const take = (v) => { p.value = v; label(); shut(); w.focus(); change(p.key, v); };
    const menu = () => {
      const options = p.options.map((o, k) => {
        if (!Array.isArray(o)) return h('span', { className: 'over' }, o);
        const [v, text, more] = o;
        return h('button', { type: 'button', role: 'option', 'aria-selected': String(v === p.value), 'data-at': k, onclick: () => {
          const [next] = p.options[k];
          if (typeof next === 'function') { shut(); next(); } else take(next);
        } }, text, more && h('small', {}, more));
      });
      if (p.own) {
        const own = field({ label: p.own.label, button: 'Take', send: (text) => {
          const v = p.own.read(text);
          if (v === null || v === undefined) return p.own.not ?? 'That is not a number';
          take(v);
          return null;
        } });
        own.dataset.says = p.own.label;                 // keep the typing, including the selection and any warning
        options.push(own);
      }
      return h('span', { className: 'list', role: 'listbox' }, options);
    };
    w.addEventListener('click', () => {
      if (open?.word === w) return shut();
      shut();
      const list = menu();
      box.append(list);
      open = { list, word: w };
      document.addEventListener('pointerdown', away);
      w.setAttribute('aria-expanded', 'true');
      const r = list.getBoundingClientRect(), wide = document.documentElement.clientWidth - 12;
      if (r.right > wide) list.style.marginLeft = `${wide - r.right}px`;
      if (r.bottom > document.documentElement.clientHeight - px(5)) list.classList.add('up');
      (list.querySelector('[aria-selected=true]') ?? list.querySelector('button'))?.focus();
    });
    box.set = (next) => {
      p = next;
      label();
      if (open?.word === w) {
        const { list } = open, focused = list.contains(document.activeElement);
        settle(list, menu());
        if (focused && !list.contains(document.activeElement)) w.focus();
      }
    };
    label();
    box.append(w);
    return box;
  };

  // A new rule can add a clause in the middle of a sentence. Keep each word by its key, even when
  // the choices behind the word changed while its label stayed the same.
  let slots = new Map();
  node.shut = shut;
  node.set = (more, send) => {
    change = send;
    const next = new Map();
    let at = node.firstChild;
    for (const p of more) {
      let child;
      if (typeof p === 'string') {
        if (at?.nodeType === Node.TEXT_NODE) { child = at; if (child.data !== p) child.data = p; }
        else child = document.createTextNode(p);
      } else {
        child = slots.get(p.key);
        if (child) child.set(p); else child = slot(p);
        next.set(p.key, child);
      }
      // Discard a removed clause before its successor. Moving an existing focused word would blur it.
      if (child.parentNode === node) {
        while (at && at !== child) { const old = at; at = at.nextSibling; old.remove(); }
        at = child.nextSibling;
      } else node.insertBefore(child, at);
    }
    while (at) { const old = at; at = at.nextSibling; old.remove(); }
    if (open && !node.contains(open.word)) shut();
    slots = next;
  };
  node.set(parts, change);
  return node;
}

// ---- a line with a hand on it, 0..1: how far a robot is taken apart, where the fight is
export function slider(name, value, move, { step = 0.05 } = {}) {
  const way = h('span', { className: 'way', tabIndex: 0, role: 'slider', 'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i'));
  let now = value;
  const node = h('span', { className: 'slider' }, way);
  node.set = (v) => { now = Math.max(0, Math.min(1, v)); way.style.setProperty('--k', now); way.setAttribute('aria-valuenow', Math.round(now * 100)); return node; };
  const at = (e) => { const r = way.getBoundingClientRect(); node.set((e.clientX - r.left) / r.width); move(now); };
  way.addEventListener('pointerdown', (e) => { way.setPointerCapture(e.pointerId); at(e); });
  way.addEventListener('pointermove', (e) => { if (way.hasPointerCapture(e.pointerId)) at(e); });
  way.addEventListener('keydown', (e) => {
    const d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    node.set(now + d);
    move(now);
  });
  return node.set(value);
}
// A word that opens something, with such a line while it is open: "Take apart", "Cut open". get() 0..1, set(k, ms)
export function opener(name, get, set, full = 1) {
  const line = slider(name, get(), (k) => { set(k, 0); show(k); });
  const b = h('button', { type: 'button', onclick: () => { const k = get() > 0.02 ? 0 : full; set(k, 700); show(k); } }, name);
  const node = h('span', { className: 'opener' }, b, line);
  const show = (k = get()) => { b.setAttribute('aria-pressed', String(k > 0.02)); node.classList.toggle('open', k > 0.02); line.set(k); };
  node.show = show;
  show();
  return node;
}

// ---- what somebody has said or written, in their own words
export const quote = (text, who = null) => h('blockquote', {}, h('p', {}, text), who && h('footer', {}, who));
export const note = (text, className = '') => h('p', { className: `note ${className}`.trim() }, text);
// A place in which a drawing is put (app.put): it keeps its size, the drawing goes there by itself
export const place = (className = '', label = '') => h('div', { className: `place ${className}`.trim(), role: label ? 'img' : null, 'aria-label': label || null });
