import './css/system.css';
import { app } from './system/app.js';
import { repairs } from './system/repairs.js';
import { finished } from './system/finished.js';
import { startPair, waiting } from './screens/match.js';
import { shows } from './screens/ring.js';
import { SCREENS } from './screens.js';

shows(app);
app.startPair = () => startPair(app);
repairs(app);
finished(app);
app.waiting = () => waiting(app);                                  // a fight that is to begin when both are ready, wherever one is meanwhile
app.start(SCREENS);
