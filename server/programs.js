// Programs the app starts, and how it gets rid of them again.
import { spawn } from 'node:child_process';

// Ends a program we started, together with whatever that has started itself
export function endAll(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  else child.kill();
}
