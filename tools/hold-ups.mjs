// node tools/hold-ups.mjs <url> <seconds> [start ms] [threshold ms, default 250]  long frames and what the page was busy with in them
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { SourceMap } from 'node:module';
const W = new URL('..', import.meta.url).pathname.slice(1).replaceAll('%20', ' '); const { default: WebSocket } = await import('ws');
const [url, secs = '45'] = process.argv.slice(2), profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kerf-shot-'));
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1600,900', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const end = () => { child.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(0); }, 300); };
const ep = await new Promise((ok) => { let t = ''; child.stderr.on('data', (d) => { t += d; const m = /listening on (ws:\S+)/.exec(t); if (m) ok(m[1]); }); });
const pg = (await (await fetch(`http://127.0.0.1:${new URL(ep).port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(pg.webSocketDebuggerUrl, { maxPayload: 1e9, perMessageDeflate: false }); await new Promise((r) => ws.on('open', r));
let n = 0; const w = new Map(); const send = (method, params = {}) => new Promise((r) => { w.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
ws.on('message', (d) => { const m = JSON.parse(d); if (m.id) { w.get(m.id)?.(m.result ?? m.error); w.delete(m.id); } });
await send('Page.enable'); await send('Runtime.enable'); await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.fr=[];let p=performance.now();(function f(){const n=performance.now(),a=window.page?.ring?.arena;fr.push([n,n-p,a?.phase,a?.t,a?.quality,n-p>100&&document.querySelector('.fight .time, .fight time, .leaf.fight')?.innerText?.slice(0,60).replace(/\\s+/g,' ')]);p=n;requestAnimationFrame(f)})();` });
await send('Profiler.start'); await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, +secs * 1000));
const fr = (await send('Runtime.evaluate', { expression: 'JSON.stringify(fr)', returnByValue: true })).result.value; const { profile: P } = await send('Profiler.stop'); const now_ = (await send('Runtime.evaluate', { expression: 'performance.now()', returnByValue: true })).result.value, since = +(process.argv[4] ?? 0), threshold = +(process.argv[5] ?? 250);
const shot = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${W}hold-ups.png`, Buffer.from(shot.data, 'base64'));
const F = JSON.parse(fr), maps = new Map();
const fighting = F.filter((f, i) => f[2] === 'fight' || F[i - 1]?.[2] === 'fight');
if (fighting.length) {
  const times = fighting.map((f) => f[1]).sort((a, b) => a - b), q = (p) => times[Math.ceil(p * times.length) - 1].toFixed(1);
  console.log('Fight intervals, including transitions', { frames: times.length, first: fighting[0][0].toFixed(1), last: fighting.at(-1)[0].toFixed(1), tape: fighting.at(-1)[3], p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), over100: times.filter((d) => d > 100).length });
}
console.log('frames', F.length, 'over 100 ms:'); for (const [n, d, phase, t, quality, line] of F) if (d > 100) console.log(' ', n.toFixed(1), d.toFixed(1), phase, t?.toFixed(3), quality, line);
const by = new Map(P.nodes.map((x) => [x.id, x])); for (const x of P.nodes) for (const c of x.children ?? []) by.get(c).parent = x.id;
const nameOf = (x) => { const c = x.callFrame; if (!c.url) return c.functionName || '(native)'; let m = maps.get(c.url); if (m === undefined) { const f = `${W}public${new URL(c.url).pathname}.map`; m = fs.existsSync(f) ? new SourceMap(JSON.parse(fs.readFileSync(f, 'utf8'))) : null; maps.set(c.url, m); } const e = m?.findEntry(c.lineNumber, c.columnNumber); return e?.originalSource ? `${e.originalSource.split('/').slice(-2).join('/')}:${e.originalLine + 1}${e.name ? ' ' + e.name : ''}` : `${path.basename(c.url)}:${c.lineNumber}:${c.columnNumber} ${c.functionName}`; };
const self = new Map(), total = new Map(); let t = 0; P.samples.forEach((id, i) => { const d = P.timeDeltas[i] / 1000; t += d; const x = by.get(id); const k = nameOf(x); self.set(k, (self.get(k) ?? 0) + d); const seen = new Set(); for (let y = x; y; y = by.get(y.parent)) { const m = nameOf(y); if (!seen.has(m)) { seen.add(m); total.set(m, (total.get(m) ?? 0) + d); } } });
// each standstill by itself: what the thread did in it. The clock of the profile and that of the page meet at the end
const off = now_ - (P.endTime / 1000); let at = P.startTime / 1000 + off; const inside = F.filter((f) => f[1] > threshold && f[0] > since).map((f) => ({ f, by: new Map() }));
P.samples.forEach((id, i) => { const d = P.timeDeltas[i] / 1000; at += d; const one = inside.find(({ f }) => at > f[0] - f[1] && at <= f[0]); if (!one) return; const seen = new Set(); let first = true; for (let y = by.get(id); y; y = by.get(y.parent)) { const m = nameOf(y); if (seen.has(m)) continue; seen.add(m); const e = one.by.get(m) ?? [0, 0]; e[0] += d; if (first) e[1] += d; first = false; one.by.set(m, e); } });
for (const { f, by: b } of inside) console.log(`\n${f[0].toFixed(1)} ms: stands ${f[1].toFixed(1)} ms\n   ` + [...b].filter(([k]) => !/^\(root|requestAnim/.test(k)).sort((x, y) => y[1][0] - x[1][0]).slice(0, 34).map(([k, [w, o]]) => `${Math.round(w)}/${Math.round(o)} ${k}`).join('\n   '));
const top = (m, k) => [...m].filter(([a]) => !/^\((root|program|idle)/.test(a)).sort((a, b) => b[1] - a[1]).slice(0, k).map(([a, b]) => `${Math.round(b)} ms  ${a}`).join('\n  '); console.log('SELF\n ', top(self, 22)); console.log('WITH WHAT IT CALLS\n ', top(total, 45)); end();
