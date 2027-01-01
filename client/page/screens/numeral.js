// The one large figure of a page: the number in the letters of the drawing, its unit beside it in small ones, for kg is not KG
import '../css/numeral.css';
import { h, word } from '../system/pieces.js';

export function numeral(value, unit, rem, how) {
  const said = word(value, rem, how), of = h('span', { className: 'unit' }, unit);
  const node = h('div', { className: `numeral${unit === '°' ? ' degrees' : ''}` }, said, of);
  node.set = (v, u) => { said.set(v); if (u !== undefined && of.textContent !== u) of.textContent = u; return node; };
  return node;
}
