// Every address and the screen that opens there. #/bench/a1/parts/wm_r: at = bench, id = a1, tab = parts, part = wm_r
import { bench } from './screens/bench.js';
import { count } from './screens/count.js';
import { fight } from './screens/fight.js';
import { first } from './screens/first.js';
import { home } from './screens/home.js';
import { invite } from './screens/invite.js';
import { match } from './screens/match.js';
import { rematch } from './screens/rematch.js';
import { result } from './screens/result.js';
import { robot } from './screens/robot.js';
import { robots } from './screens/robots.js';
import { sections } from './screens/sections.js';
import { settings } from './screens/settings.js';
import { store } from './screens/store.js';

export const SCREENS = {
  home,          // #/home                              who is here; goes on to first when nobody is
  first,         // #/first                             nobody is here yet: the four sections
  sections,      // #/sections[/bot-yard]               the four sections and the rules, with whoever is here
  invite,        // #/invite[/<agent>]
  bench,         // #/bench/<agent>[/parts|wiring|tests|program|notes[/<part>]]
  store,         // #/store[/<shelf>[/<part>]]
  robots,        // #/robots
  robot,         // #/robot/<robot>[/fights|program|notes]
  match,         // #/match[/<robot>]                   #/match/limits
  fight,         // #/fight[/<fight>[/<second>]]
  count,         // #/count[/<fight>]                   the seconds after a robot stops moving
  result,        // #/result[/<fight>]
  rematch,       // #/rematch[/<fight>]
  settings,      // #/settings[/sounds]
};
