// The end of a session, wherever one looks for it: everybody goes home, the match stops, and nobody comes in without an invitation. Asked twice.
// Then nobody is here any more, and the page of itself is the first one again.
import { h, link } from './pieces.js';

let asks = null;                                           // on which page it asks: the question stays while that page is written anew
export function ending(app) {
  const node = h('span', { className: 'ends' });
  const show = () => node.replaceChildren(...(asks === app.route ? [h('span', {}, 'Everybody goes home, and the match and all time stop. Nobody comes back without an invitation. Robots and fights stay. '),
    link('End it', () => { asks = null; if (app.say('end')) app.go({ at: 'home' }); }, { red: true }), link('No, go on', () => { asks = null; show(); })]
    : [link('End the session', () => { asks = app.route; show(); })]));
  show();
  return node;
}
