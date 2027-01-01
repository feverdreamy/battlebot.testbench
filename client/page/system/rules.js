// The limits of the match and what the page says about them, all from core/limits.js. What nobody has chosen stands as "no limit"
import { classFor, FIELDS, limitsFrom, PRESETS, sayLimits, usualFor } from '../../../core/limits.js';
import { state } from './state.js';
import { usd } from './words.js';

export { classFor, FIELDS, limitsFrom, PRESETS, sayLimits, usualFor };
export const limitsNow = () => state.options.limits ?? limitsFrom('feather');
// The classes that can be chosen. Those for mechs come when the server says that mechs can be built (state.mechs)
export const classes = (kind = null) => Object.values(PRESETS).filter((p) => (p.kind !== 'mech' || state.mechs) && (!kind || p.kind === kind));

// The four kinds of machine, each with the class one begins with. Mechs stand here as soon as the server says that they can be built
export const FOUR = [['bot/shop', 'Small bots', 'feather'], ['bot/yard', 'Large bots', 'car'], ['mech/shop', 'Small mechs'], ['mech/yard', 'Large mechs']];
export const fourOf = (l) => `${l.kind ?? 'bot'}/${l.arena.place}`;
export const yard = (limits = limitsNow()) => limits.arena?.place === 'yard';
export const much = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 3 });
export const weightOf = (l) => (l.mass === null ? 'any weight' : `up to ${much(l.mass)} kg`);
export const moneyOf = (l) => (l.money === null ? 'as much money as it takes' : `${usd(l.money)} for parts`);
export const kgOf = (l) => (l.mass === null ? null : `${much(l.mass)} kg`);
export const sizeOf = (size) => (size === null ? 'any size' : `${size.map(much).join(' × ')} mm`);
export const get = (o, key) => key.split('.').reduce((at, k) => at?.[k], o);

// ---- reading what was typed: "$100,000", "100k", "1.2 t", "4,5 m", "900 x 900 x 700", "no limit". → a value for limitsFrom, or undefined
const number = (text) => {
  const m = /(\d[\d.,\s]*)\s*([a-z/]*)/i.exec(text);
  if (!m) return null;
  return { n: parseFloat(m[1].replace(/[\s,](?=\d{3}(\D|$))/g, '').replace(',', '.')), unit: m[2].toLowerCase() };
};
const UNITS = {
  mass: { g: 0.001, kg: 1, t: 1000, ton: 1000, tons: 1000, tonne: 1000, tonnes: 1000, lb: 0.4536, lbs: 0.4536 }, money: { k: 1e3, m: 1e6, million: 1e6 }, size: { cm: 10, m: 1000, metres: 1000, mm: 1 }, tip: { 'km/h': 1 / 3.6, kmh: 1 / 3.6, mph: 0.447 }, volts: { kv: 1000 },
  gas: { psi: 0.069 }, oil: { psi: 0.069 }, fuel: { ml: 0.001 }, 'looks.mass': { g: 0.001 }, 'looks.money': { k: 1e3 }, 'arena.box': { cm: 0.01, mm: 0.001 }, 'arena.lid': { cm: 0.01, mm: 0.001 },
};
export const FIELD = new Map(FIELDS.map((f) => [f.key, f]));
export function readField(key, text) {
  const f = FIELD.get(key), t = text.trim().toLowerCase();
  if (!t || /^(no|any|none|free|unlimited)\b/.test(t)) return f.none ? null : undefined;
  if (f.axes) {
    // one unit at the end counts for all three: "0.9 x 0.9 x 0.7 m"
    const all = t.split(/\s*(?:x|×|\*|by)\s*/).map(number), k = UNITS.size[all.findLast((a) => a?.unit)?.unit] ?? 1;
    if (all.some((a) => !a || !(a.n > 0)) || ![1, 3].includes(all.length)) return undefined;
    const list = all.map((a) => a.n * (UNITS.size[a.unit] ?? k));
    return list.length === 3 ? list : [list[0], list[0], list[0]];
  }
  const a = number(t);
  return a && a.n >= 0 ? a.n * (UNITS[key]?.[a.unit] ?? 1) : undefined;
}
// One limit in words, as it stands in a row: "13.6 kg", "900 × 900 × 700 mm", "any weight"
export function sayField(key, v) {
  const f = FIELD.get(key);
  if (v === null || v === undefined) return f.none;
  if (f.choices) return f.choices[v];
  if (f.axes) return sizeOf(v);
  return f.unit === '$' ? usd(v) : `${much(v)} ${f.unit === 'l' ? (v === 1 ? 'litre' : 'litres') : f.unit}`;
}
// What the page sends: { key: value } on top of the limits there are
export const change = (key, value) => ({ limits: { [key]: value } });
