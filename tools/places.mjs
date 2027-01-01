// An invisible Chrome takes a gigabyte, so no more than two run at once on one computer: whoever wants one waits here for a free place.
// A place is a file with the number of the program that has it. Copies of the game that lie side by side share the folder r3/chrome-slots
// that lies above them; without one it is a folder of the system.
//   await place()      goes back by itself when the program ends
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHORT } from '../core/name.js';

const MOST = 2;

function folder() {
  let at = fileURLToPath(new URL('..', import.meta.url));
  for (;;) {
    const shared = path.join(at, 'r3/chrome-slots'), up = path.dirname(at);
    if (fs.existsSync(shared)) return shared;
    if (up === at) return path.join(os.tmpdir(), `${SHORT}-chrome`);
    at = up;
  }
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export async function place() {
  const slots = folder();
  fs.mkdirSync(slots, { recursive: true });
  for (;;) {
    for (let k = 0; k < MOST; k++) {
      const file = path.join(slots, String(k));
      try {
        fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
        process.on('exit', () => { try { fs.rmSync(file, { force: true }); } catch { /* gone already */ } });
        return file;
      } catch { /* taken: by somebody who is still there? An empty file is one that is just being written */
        try { const who = Number(fs.readFileSync(file, 'utf8')); if (who && !alive(who)) fs.rmSync(file, { force: true }); } catch { /* somebody else was quicker */ }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}
