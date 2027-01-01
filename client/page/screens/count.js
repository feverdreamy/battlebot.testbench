// The last seconds: the fight, opened a moment before the bell, so that this moment has an address of its own. #/count[/<fight>]
import { fight, named } from './fight.js';

export const count = { ...fight, title: () => 'The last seconds', route: named, enter: (app, r) => fight.enter(app, { ...r, tab: 'count' }), leave: (app) => fight.leave(app) };
