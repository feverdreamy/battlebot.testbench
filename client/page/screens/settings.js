// The settings: one page, a line for each. They are kept on this computer. #/settings/sounds: whose recordings one hears. They are used under a
// licence that asks for their names to be said.
import { ending } from '../system/ending.js';
import '../css/settings.css';
import { NAME } from '../../../core/name.js';
import { button, h, heading, link, note, slider } from '../system/pieces.js';

const LIST = [
  ['sound', 'Sound', [['on', 'On'], ['off', 'Off']], 'Or press the key M, anywhere.'],
  ['picture', 'Picture', [['auto', 'Best'], ['low', 'Simple']], 'Simple is for a busy computer.'],
  ['motion', 'Movement', [['auto', 'Normal'], ['less', 'Little']], 'Little: nothing glides or draws itself.'],
];
const loud = (v) => (v <= 0 ? 'Silent' : `${Math.round(v * 100)}`);

export const settings = {
  title: (app, r) => (r.id === 'sounds' ? 'Whose sounds these are' : 'Settings'),
  up: (r, app) => (r.id === 'sounds' ? { at: 'settings' } : app.last ?? { at: 'home' }),
  enter(app, r, was) {
    if (r.id === 'sounds') return credits(app);
    if (was && was.at !== 'settings') app.last = was;
    const lines = [], line = (name, what, say = null) => h('div', { className: 'line' }, h('span', { className: 'called' }, h('b', {}, name), say && h('small', {}, say)), what);
    // one of two, side by side: the chosen one is filled
    const either = ([key, name, list, say]) => {
      const node = h('div', { className: 'either-of', role: 'radiogroup', 'aria-label': name }, list.map(([v, words]) => h('button', { type: 'button', role: 'radio', onclick: () => { if (app.settings[key] === v) return; app.keep({ [key]: v }); app.changed?.(); } }, words)));
      lines.push(() => list.forEach(([v], k) => node.children[k].setAttribute('aria-checked', String(app.settings[key] === v))));
      return line(name, node, say);
    };
    const says = h('b', { className: 'much' }), volume = slider('How loud', app.settings.volume, (v) => { app.keep({ volume: v, ...(app.settings.sound === 'off' && v > 0 ? { sound: 'on' } : null) }); });
    const how = h('div', { className: 'loud' }, volume, says);
    lines.push(() => { says.textContent = loud(app.settings.volume); how.classList.toggle('off', app.settings.sound === 'off'); });
    const write = () => { for (const f of lines) f(); };
    app.onSettings = write;
    const [sound, ...rest] = LIST;
    app.fill(h('div', { className: 'words panel' }, heading({ title: 'Settings', size: app.L.narrow ? 1.7 : 2.3 }), either(sound), line('Loudness', how), rest.map(either),
      h('div', { className: 'about' }, button('Done', () => app.up(), { first: true }), link('Whose sounds these are', () => app.go({ at: 'settings', id: 'sounds' })), ending(app))));
    write();
    app.aside();
    app.sheet({ lie: 'whole' }, app.was ? 560 : 0);
  },
  leave(app) { app.onSettings = null; },
};

// What the list of recordings says (public/sounds/credits.json, written by tools/sounds.mjs from the files that are really used)
let asked = null;
const list = () => (asked ??= fetch('/sounds/credits.json').then((a) => { if (!a.ok) throw new Error(a.status); return a.json(); }).catch((e) => { asked = null; throw e; }));
// It was written before the game had its name
const named = (text) => text.replace(/\bKerf\b/g, NAME);
// 'TractorUrsusC328engine' is one word there. What is only a remark about a file is no recording
const CALLED = {
  CERannealingfurnace: 'CER annealing furnace', Grindingimperfectionsfrombillets: 'Grinding imperfections from billets', Ingotcuttingsaw: 'Ingot cutting saw', IMAGearedHeadDrillPress: 'IMA geared head drill press',
  MechanicalspringhammerATLAS4large: 'Mechanical spring hammer ATLAS 4, large', PneumatichammerZ300: 'Pneumatic hammer Z300', Metallatheusedtoproduceflywheels: 'Metal lathe used to produce flywheels',
};
const spaced = (name) => CALLED[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2').replace(/([A-Z]?\d+)([a-z]{3,})/g, '$1 $2');
const REMARK = /^(CC BY|stray )/;
// Whoever is named under a licence is also shown the way to it
const leads = (text) => { const [at] = /https?:\S+/.exec(text) ?? [null]; return at ? [text.slice(0, text.indexOf(at)), h('a', { href: at, target: '_blank', rel: 'noreferrer' }, at.replace(/^https?:\/\/|\/$/g, ''))] : [text]; };

function credits(app) {
  const body = h('div', { className: 'heard' }, note('One moment.'));
  app.fill(h('div', { className: 'words wide credits' }, heading({ title: 'Whose sounds these are', size: app.L.narrow ? 1.5 : 2.2, back: ['Settings', () => app.go({ at: 'settings' })] }), body));
  app.sheet({ lie: 'whole' }, app.was ? 560 : 0);
  app.aside();
  const r = app.route;
  list().then(({ long, recordings = [] }) => {
    if (app.route !== r) return;
    const by = new Map();
    for (const x of recordings) if (!REMARK.test(x.name)) { const who = x.by || 'Work With Sounds, without a name'; if (!by.has(who)) by.set(who, []); by.get(who).push(spaced(x.name)); }
    const [first, ...more] = long.map(named), licence = more.find((l) => /https?:/.test(l)), rest = more.filter((l) => l !== licence && ![...by.keys()].some((who) => l.startsWith(`${who}:`)) && !l.startsWith('Unknown:'));
    body.replaceChildren(...[h('p', { className: 'lead' }, first), ...rest.map((l) => h('p', {}, l)),
      by.size > 0 && h('dl', {}, [...by].map(([who, names]) => [h('dt', {}, who), h('dd', {}, names.join(', '))])), licence && h('p', {}, ...leads(licence))].filter(Boolean));
  }).catch(() => { if (app.route === r) body.replaceChildren(note('The list of the recordings did not come. '), link('Try again', () => credits(app))); });
}
