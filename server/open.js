// What the double click on "Open battlebot.testbench.cmd" starts. It looks whether everything is there, says in plain words what is not, and opens the
// page: that of the game that is running already, or it starts one.
//   node server/open.js              node server/open.js --no-page     without opening the browser
//   node server/open.js --check      only says whether all of it is there, and loads it once
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME } from '../core/name.js';
import { atHome, OTHER, PORT, showPage } from './home.js';

const FOLDER = fileURLToPath(new URL('..', import.meta.url)), here = (...parts) => path.join(FOLDER, ...parts);
const say = (...lines) => console.log(lines.map((line) => (line ? `  ${line}` : '')).join('\n'));
const stop = (...lines) => { say('', ...lines, ''); process.exit(1); };

// What it cannot run without, and what to do about it
const NEEDED = ['node_modules/ws', 'node_modules/three', 'node_modules/@dimforge/rapier3d-simd-compat', 'node_modules/manifold-3d', 'node_modules/opentype.js', 'node_modules/quickjs-emscripten', 'node_modules/@fontsource/national-park/files',
  'public/index.html', 'public/js/page/main.js', 'public/look/rooms.json', 'public/sounds/sounds.json', 'core/index.js', 'sim/index.js', 'robots/house'];
const missing = NEEDED.filter((name) => !fs.existsSync(here(name)));
if (missing.length) {
  stop(`${NAME} cannot start, because something of it is missing in`, FOLDER, '', ...missing.map((name) => `   ${name}`), '',
    'Most likely a copy that was not finished, or a folder that was moved or cleared away. Copy the game here once more:',
    'your robots, fights and notebooks are in the folder "data" and stay as they are.');
}

if (process.argv.includes('--check')) {
  const { loadBrains, loadCore, loadShelf, loadSim } = await import('./engine.js');
  await Promise.all([loadShelf(), loadCore(), loadSim(), loadBrains(), import('./app.js'), import('./doors.js'), import('./manual.js')]);
  say(`Everything of ${NAME} is there.`);
  process.exit(0);
}

const who = await atHome(PORT);
if (who === 'game') {
  say('', `${NAME} is open already, at http://127.0.0.1:${PORT}`, 'Here is its page. This window closes by itself; the game runs in the other one.', '');
  showPage();
  setTimeout(() => process.exit(0), 2500);
} else if (who === 'other') {
  stop(`${NAME} cannot start: its place on this computer (port ${PORT}) is taken, and what is there does not answer like the game.`,
    ...OTHER);
} else {
  say('', `${NAME} is starting. Its page opens by itself in a moment.`);
  await import('./index.js');
}
