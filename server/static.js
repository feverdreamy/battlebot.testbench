// Sends the files of the page.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.map': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.hdr': 'application/octet-stream', '.jsonl': 'application/x-ndjson',
};
const SQUEEZE = /html|javascript|css|json|svg/;
const squeezed = new Map(); // file and its time → gzip

export function serveFile(req, res, folder, name) {
  const file = path.normalize(path.join(folder, name));
  let stat = null;
  try {
    stat = file.startsWith(folder) ? fs.statSync(file) : null;
  } catch { /* not there */ }
  if (!stat?.isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end(name === 'index.html' ? 'The page is not built yet. Run: node tools/build.js' : 'Nothing here.');
  }
  const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  const tag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`;
  const head = { 'content-type': type, etag: tag, 'cache-control': 'no-cache' }; // asked for again every time, sent only when it changed
  if (req.headers['if-none-match'] === tag) {
    res.writeHead(304, head);
    return res.end();
  }
  if (SQUEEZE.test(type) && stat.size > 2000 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
    const key = `${file} ${tag}`;
    if (!squeezed.has(key)) {
      if (squeezed.size > 40) squeezed.clear();
      squeezed.set(key, zlib.gzipSync(fs.readFileSync(file), { level: 6 }));
    }
    const body = squeezed.get(key);
    res.writeHead(200, { ...head, 'content-encoding': 'gzip', 'content-length': body.length });
    return res.end(body);
  }
  res.writeHead(200, { ...head, 'content-length': stat.size });
  if (req.method === 'HEAD') return res.end();
  return fs.createReadStream(file).pipe(res);
}
