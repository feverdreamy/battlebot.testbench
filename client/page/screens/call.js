// Somebody who is here but does not listen any more: their program has ended, or they went on with something else after the match. Their bench,
// their machine and their notebook are kept. What the app had started itself it starts again; for the others there is a message to paste.
import { button, h, link } from '../system/pieces.js';
import { hear } from '../system/state.js';
import { copied } from './program.js';

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export const quiet = (a) => a.hears === false && !['invited', 'arriving', 'fighting', 'gone'].includes(a.status);
const did = new Map();                                                 // what became of it, as long as the page is open: it is written anew with every change

export function callBack(app, list, { first = false } = {}) {
  const name = (a) => a.name ?? a.label ?? 'them', said = h('p', { className: 'note', role: 'status' });
  const tell = () => { said.textContent = list.map((a) => did.get(a.id)).filter(Boolean).at(-1) ?? ''; };
  const call = (a) => () => {
    const off = hear('invite', async (m) => {
      if (m.agent !== a.id) return;
      off(); clearTimeout(stop);
      did.set(a.id, (await copied(m.text)) ? `Copied. Paste it to ${name(a)}, in the window it runs in.` : 'The browser did not allow copying. Press the button once more.');
      tell();
    }), stop = setTimeout(off, 8000);
    if (!app.say('recall', { agent: a.id })) return off();
    if (a.starts) { did.set(a.id, `${name(a)} is being started again.`); tell(); }
  };
  tell();
  return h('div', { className: 'call-back' }, h('p', {}, `${listed(list.map(name))} ${list.length > 1 ? 'are' : 'is'} not listening any more.`),
    h('div', { className: 'buttons' }, list.map((a) => (first ? button : link)(a.starts ? `Start ${name(a)} again` : `Copy a message for ${name(a)}`, call(a), first ? { first: true } : {}))), said);
}
