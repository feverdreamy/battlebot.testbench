// Runs a page on the graphics card with an invisible Chrome, hands it numbers and takes numbers back.
//   await onCard({ page: 'tools/set/light-page.js', head: {…}, data: { name: typed array, … }, say }) → { name: Buffer, … }
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { place } from '../places.mjs';

const CHROMES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
];

export async function onCard(o) { await place(); return run(o); }
function run({ page, head, data, say = () => 0, limit = 400 }) {
  return new Promise((resolve, reject) => {
    const results = {}, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'battlebot-light-')); let child;
    const close = (error) => {
      clearTimeout(timer); child?.kill(); server.close(); server.closeAllConnections();
      setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} error ? reject(error) : resolve(results); }, 400);
    };
    const timer = setTimeout(() => close(new Error(`the card gave no answer in ${limit} s`)), limit * 1000);
    const server = http.createServer((req, res) => {
      const [, kind, name] = req.url.split('/');
      if (req.method === 'POST') {
        const parts = []; req.on('data', (d) => parts.push(d));
        req.on('end', () => {
          res.end('ok'); const body = Buffer.concat(parts); if (kind === 'say') say(body.toString());
          else if (kind === 'fail') close(new Error(body.toString())); else if (kind === 'done') close();
          else results[name] = body;
        });
        return;
      }
      if (kind === 'data') {
        const a = data[name]; res.setHeader('content-type', 'application/octet-stream');
        return res.end(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
      }
      if (kind === 'head') return res.end(JSON.stringify(head));
      if (kind === 'page.js') { res.setHeader('content-type', 'text/javascript'); return res.end(fs.readFileSync(page)); }
      res.setHeader('content-type', 'text/html'); res.end('<!doctype html><script type="module" src="/page.js"></script>');
    });
    server.listen(0, '127.0.0.1', () => {
      child = spawn(CHROMES.find((p) => fs.existsSync(p)), [
        '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--mute-audio', '--enable-gpu',
        '--use-angle=d3d11', '--ignore-gpu-blocklist', `http://127.0.0.1:${server.address().port}/`
      ], { stdio: 'ignore' });
      child.on('error', close);
    });
  });
}
