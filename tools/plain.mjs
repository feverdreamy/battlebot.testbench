// A very small file server for pages that need no game: public/ and the project's own JSON files.
//   node tools/plain.mjs <port>
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.map': 'application/json', '.ogg': 'audio/ogg' };
http.createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/\/$/, '/index.html');
  const file = ['public', '.'].map((dir) => path.join(root, dir, name)).find((f) => f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file) { response.writeHead(404).end('not here'); return; }
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.readFile(file, (e, all) => response.end(all));               // in one piece: in small ones the room takes half a minute on a busy computer
}).listen(Number(process.argv[2]), '127.0.0.1');
