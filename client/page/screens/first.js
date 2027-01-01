// Nobody is here yet: the page opens with the four sections, the rules, and one button that brings the first agent in (sections.js)
import { sections } from './sections.js';

export const first = {
  up: () => null,
  route: (r, app) => (app.here().length ? { instead: { at: 'home' } } : { at: 'first' }),
  enter(app, r) { sections.enter(app, r); },
  leave() { sections.leave(); },
};
