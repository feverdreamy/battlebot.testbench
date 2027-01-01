// Where the game is at home on this computer: its port, who answers there, and the page in the browser. 4470 belongs to the first game, Kerf, which
// may run beside this one.
import { spawn } from 'node:child_process';
import { NAME } from '../core/name.js';

export const PORT = Number(process.env.PORT) || 4471;

/** Who answers at a port: 'game' this one, 'other' some other program, null nobody */
export async function atHome(port) {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(15e3) });
    return (await answer.text()).includes(`<title>${NAME}</title>`) ? 'game' : 'other';
  } catch (error) {
    return error.cause?.code === 'ECONNREFUSED' ? null : 'other';
  }
}

// What to do when somebody else has its place. Said by whoever notices it first, open.js or the server
export const OTHER = ['If another black window of the game is open, close it. Otherwise it is some other program: close that one, or give the',
  'game another place. For that open a command window in this folder and type', '', '   set BATTLEBOT_PORT=4475', '   "Open battlebot.testbench.cmd"'];

/** Opens the page in the browser of this computer. With --no-page it only says where it is */
export function showPage(port = PORT) {
  const address = `http://127.0.0.1:${port}`;
  if (process.argv.includes('--no-page')) console.log(`  The page is at ${address}`);
  else spawn('cmd', ['/c', 'start', '', address], { windowsHide: true, stdio: 'ignore' }).on('error', () => console.log(`  Open ${address} in your browser.`));
}
