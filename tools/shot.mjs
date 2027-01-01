// Takes screenshots of a page with an invisible Chrome, so that anyone working on the client can look at what they made.
//   node tools/shot.mjs <url> <out.png> [--size 1600x900] [--wait 2000] [--js "code to run first"] [--then 1500:"more code":second.png] [--log]
// --then may be repeated: wait that many ms, run the code (may be empty), save another picture. --log prints the page's console.
// Code that begins with @ is the name of a file with the code in it. --limit 90: seconds after which it gives up.
// --film <folder>: between  await hand.film(true)  and  await hand.film(false)  every picture the page draws, at most ten a second, as NNN-<ms>.jpg
// The code may use a real mouse and keyboard:  await hand.move(x, y)  .press(x, y, 'left')  .release(x, y, 'left')  .wheel(x, y, dy)  .key('Escape')
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { place } from './places.mjs';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // somebody may be playing on this computer

await place();

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const all = (name) => args.flatMap((a, i) => (a === '--' + name ? [args[i + 1]] : []));
const [url, out] = args;
const [w, h] = opt('size', '1600x900').split('x').map(Number);
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kerf-shot-'));       // this name is known to r3/plan/keeper.ps1, which gives it a fair share of the processor
const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${w},${h}`, '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const quit = (code) => { child.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
const limit = +opt('limit', 90);
setTimeout(() => { console.error(`shot: gave up after ${limit} s`); quit(1); }, limit * 1000).unref();

const endpoint = await new Promise((resolve, reject) => { let text = ''; child.stderr.on('data', (d) => { text += d; const m = /DevTools listening on (ws:\S+)/.exec(text); if (m) resolve(m[1]); }); child.on('exit', () => reject(new Error('Chrome closed: ' + text.slice(-400)))); });
const port = new URL(endpoint).port;
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl, { maxPayload: 1e9, perMessageDeflate: false });
await new Promise((r) => ws.on('open', r));
let n = 0, shots = 0, began = null; const waiting = new Map();
const send = (method, params = {}) => new Promise((resolve) => { waiting.set(++n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
ws.on('message', (data) => {
  const m = JSON.parse(data);
  if (m.id) { waiting.get(m.id)?.(m.result ?? m.error); waiting.delete(m.id); return; }
  if (m.method === 'Runtime.bindingCalled') { const { id, method, params } = JSON.parse(m.params.payload); send(method, params).then(() => send('Runtime.evaluate', { expression: `hand.done(${id})` })); return; }
  if (m.method === 'Page.screencastFrame') {
    began ??= Date.now(); fs.writeFileSync(`${opt('film')}/${String(++shots).padStart(3, '0')}-${Date.now() - began}.jpg`, Buffer.from(m.params.data, 'base64'));
    setTimeout(() => send('Page.screencastFrameAck', { sessionId: m.params.sessionId }), 90); return;
  }
  if (m.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && (args.includes('--log') || m.params.type === 'error')) console.log(`page ${m.params.type}:`, ...m.params.args.map((a) => a.value ?? a.description ?? a.type));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (code) => { if (!code) return; if (code[0] === '@') code = fs.readFileSync(code.slice(1), 'utf8'); const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) console.log('PAGE ERROR', r.exceptionDetails.exception?.description); else if (r.result?.value !== undefined) console.log(JSON.stringify(r.result.value)); };
const save = async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); console.log('saved', file); };

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
// what the page calls to have real input, not made-up events: they go the way of the mouse
const HAND = `(() => {
  const waiting = new Map(); let n = 0, held = 0;
  const say = (method, params) => new Promise((done) => { waiting.set(++n, done); devtools(JSON.stringify({ id: n, method, params })); });
  const mouse = (type, x, y, more) => say('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: held, ...more }), bit = { left: 1, right: 2, middle: 4 };
  const CODES = { Escape: 27, Home: 36 };
  window.hand = {
    done(id) { waiting.get(id)?.(); waiting.delete(id); },
    move: (x, y, button = 'none') => mouse('mouseMoved', x, y, { button }),
    press(x, y, button = 'left') { held = bit[button]; return mouse('mousePressed', x, y, { button, clickCount: 1 }); },
    release(x, y, button = 'left') { held = 0; return mouse('mouseReleased', x, y, { button, clickCount: 1 }); },
    wheel: (x, y, deltaY) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY }),
    film: (on) => (on ? say('Page.startScreencast', { format: 'jpeg', quality: 80 }) : say('Page.stopScreencast')),
    async key(key) {
      const code = CODES[key] ? key : /[0-9]/.test(key) ? 'Digit' + key : 'Key' + key.toUpperCase(), windowsVirtualKeyCode = CODES[key] ?? key.toUpperCase().charCodeAt(0);
      await say('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode }); await say('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
    },
  };
})()`;
await send('Runtime.addBinding', { name: 'devtools' });
await send('Page.addScriptToEvaluateOnNewDocument', { source: HAND });
await send('Page.navigate', { url });
await sleep(+opt('wait', 2000));
await run(opt('js', ''));
if (out && !out.startsWith('--')) await save(out);
for (const step of all('then')) {
  const [, ms, code, file] = /^(\d+):([\s\S]*?):((?:[A-Za-z]:)?[^:]*)$/.exec(step) ?? [];      // the file may begin with a drive, C:
  await sleep(+ms || 0); await run(code?.replace(/^"|"$/g, '')); if (file) await save(file);
}
quit(0);
