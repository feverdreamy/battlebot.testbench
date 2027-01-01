// Every limit there is, one line each, made from FIELDS of core/limits.js: a new one there is a new line here. Each can be any number the
// simulation can carry, or no limit where that is allowed. What nobody has typed follows the weight and says so.
//   #/match/limits
import { button, h, heading, link, note } from '../system/pieces.js';
import { classes, FIELDS, get, limitsNow, much, readField, sayField, sayLimits, yard } from '../system/rules.js';

const HEADS = { mass: 'What a robot may be', volts: 'What may be in it', 'looks.mass': 'Only for looks, on top', 'arena.box': 'The arena', 'arena.place': 'Where they are built' };
const edge = (f) => `${f.axes ? `${much(f.from)} to ${f.to.map(much).join(' × ')}` : `${much(f.from)} to ${much(f.to)}`} ${f.unit}`.replace(/^(.*) \$$/, '$$$1').replace(' to ', ' to ');

export const limits = {
  enter(app) {
    const node = h('div', { className: 'words limits' }), rows = new Map(), send = (more) => app.say('options', { options: { limits: more } });
    app.sheet({ lie: 'whole' }, app.was ? 600 : 0);
    app.aside();
    // one line: what it is called, what it is now, a place to type, and "no limit"
    const line = (f) => {
      const id = `limit-${f.key.replace('.', '-')}`, now = h('b', { className: 'now' }), state = h('small', {});
      if (f.choices) {
        const pick = h('div', { className: 'either', role: 'radiogroup', 'aria-label': f.label }, Object.entries(f.choices).map(([v, words]) => h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => send({ [f.key]: v }) }, words.replace(/^./, (c) => c.toUpperCase()))));
        rows.set(f.key, (l) => { for (const b of pick.children) b.setAttribute('aria-checked', String(get(l, f.key) === b.dataset.v)); });
        return h('div', { className: 'limit wide' }, h('span', { className: 'called' }, h('span', {}, f.label), h('small', {}, f.say)), pick);
      }
      const said = h('small', { className: 'red', role: 'alert' }), input = h('input', { id, type: 'text', autocomplete: 'off', placeholder: f.axes ? 'like 900 × 900 × 700' : edge(f), 'aria-label': `${f.label}, ${edge(f)}`, 'aria-describedby': `${id}-now` });
      now.id = `${id}-now`;
      const none = f.none && h('button', { type: 'button', className: 'link none', onclick: () => send({ [f.key]: null }) }, 'No limit');
      const take = (e) => {
        e?.preventDefault();
        if (!input.value.trim()) return;
        const v = readField(f.key, input.value);
        said.textContent = v === undefined ? (f.axes ? 'Three numbers, like 900 × 900 × 700.' : 'Type a number.') : '';
        if (v === undefined) return;
        const list = [v].flat(), low = list.some((x) => x !== null && x < f.from), high = list.some((x, i) => x !== null && x > (f.axes ? f.to[i] : f.to));
        if (low || high) said.textContent = `It goes from ${edge(f)}, so it stands at the ${low ? 'lowest' : 'highest'}.`;
        input.value = '';
        send({ [f.key]: v });
      };
      const back = h('button', { type: 'button', className: 'link usual', onclick: () => send({ [f.key]: 'usual' }) }, 'As usual');
      rows.set(f.key, (l) => {
        const typed = l.typed.includes(f.key), v = get(l, f.key);
        now.textContent = sayField(f.key, v).replace(/^./, (c) => c.toUpperCase());
        state.textContent = typed ? 'set by you' : f.key === 'mass' ? '' : 'as usual for this weight';
        back.hidden = !typed || f.key === 'mass';
        if (none) none.hidden = v === null;
      });
      return h('form', { className: 'limit', onsubmit: take }, h('label', { className: 'called', htmlFor: id }, h('span', {}, f.label), h('small', {}, f.say)), h('span', { className: 'is' }, now, state), h('span', { className: 'field' }, input, h('button', { type: 'submit' }, 'Set')), h('span', { className: 'acts' }, none, back), said);
    };
    const sections = [];
    for (const f of FIELDS) { if (HEADS[f.key]) sections.push(h('section', {}, h('h2', {}, HEADS[f.key]))); sections.at(-1).append(line({ ...f, label: f.label.replace('of the box', 'of the arena'), say: f.say?.replace('The box it has to fit into', 'The space it must fit in') })); }
    // what the person asks of everybody, in words, and the time in the store
    const wish = h('textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Something you ask of all robots', placeholder: 'For example: no spinning weapons, or: it has to look like an insect' }), keep = button('Tell everybody', () => app.say('options', { options: { brief: wish.value } }));
    const store = h('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', placeholder: '0 to 120 min', 'aria-label': 'Minutes in the store before the time to build' }), storeNow = h('b', { className: 'now' });
    sections.push(h('section', {}, h('h2', {}, 'And what else counts'),
      h('div', { className: 'limit' }, h('span', { className: 'called' }, h('span', {}, 'Something you ask of all robots'), h('small', {}, 'Everybody who is here is told, and everybody who comes later. The house does not check it.')), h('span', { className: 'ask' }, wish, keep)),
      h('form', { className: 'limit', onsubmit: (e) => { e.preventDefault(); const n = parseInt(store.value, 10); store.value = ''; if (n >= 0) app.say('options', { options: { store: n } }); } }, h('span', { className: 'called' }, h('span', {}, 'Time in the store'), h('small', {}, 'So many minutes to choose parts before the time to build begins.')), h('span', { className: 'is' }, storeNow, h('small', {}, '')), h('span', { className: 'field' }, store, h('button', { type: 'submit' }, 'Set')), h('span', { className: 'acts' }, h('button', { type: 'button', className: 'link', onclick: () => app.say('options', { options: { store: 0 } }) }, 'None')))));
    const sum = h('p', { className: 'does-now sum' }), usual = h('div', { className: 'buttons usual-ones' }, classes().map((p) => link(p.name, () => send(p.preset))));
    node.append(heading({ title: 'The limits', size: 2.1, back: ['The next match', () => app.go({ at: 'match' })] }), sum, h('div', { className: 'start-from' }, note('Start from a class. Everything you have typed goes back to it:'), usual), h('div', { className: 'sections' }, sections));
    app.fill(node);
    const show = () => {
      const l = limitsNow(), { options } = app.state;
      for (const fresh of rows.values()) fresh(l);
      sum.textContent = `${l.name}. ${yard(l) ? 'Built in the yard. Two work areas share a crane.' : 'Built in the workshop.'}`;
      classes().forEach((p, k) => usual.children[k].classList.toggle('on', l.preset === p.preset));
      if (document.activeElement !== wish) wish.value = options.brief ?? '';
      storeNow.textContent = options.store ? `${options.store} minutes` : 'None';
    };
    show();
    let was = JSON.stringify(app.state.options);
    app.changed = () => { const now = JSON.stringify(app.state.options); if (now !== was) { was = now; show(); } };
  },
  say: sayLimits,
};
