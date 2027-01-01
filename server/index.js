// The server: a small web server on this computer only, in front of the app. The page you watch, the doors agents
// come through, and the tapes of fights.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { NAME } from '../core/name.js';
import { App } from './app.js';
import { Doors } from './doors.js';
import { atHome, OTHER, PORT as port, showPage } from './home.js';
import { launch, roster } from './drivers.js';
import { PageDoor } from './pagedoor.js';
import { loadShelf } from './engine.js';
import { endAll } from './programs.js';
import { serveFile } from './static.js';
import { readJson, writeJson } from './util.js';

const FOLDER = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = path.join(FOLDER, 'public');
const DATA = process.env.KERF_DATA ? path.resolve(process.env.KERF_DATA) : path.join(FOLDER, 'data');
const here = `http://127.0.0.1:${port}`;
// Where agents and links are sent. Only another one when the game is hosted somewhere
const home = (process.env.PUBLIC_URL || here).replace(/\/+$/, '');
const OPENS = process.argv[1]?.endsWith('open.js') || process.argv.includes('--open');
const LARGEST = 8e6;     // bytes in one request
const SLOW = 5000;       // ms before a long answer over MCP is announced

const report = (error) => console.error(String(error?.stack ?? error).slice(0, 1500));
process.on('uncaughtException', report);
process.on('unhandledRejection', report);

const app = new App({ port, home, folder: FOLDER, data: DATA, core: await loadShelf(), roster, launch, quick: !!process.env.KERF_QUICK, seed: Number(process.env.KERF_SEED) || null });
const doors = new Doors(app);
const page = new PageDoor({ port, data: DATA, onNewPage: () => app.newPage() });

// Only this computer, and no other website's scripts
const HOSTS = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
function friendly({ headers }) {
  if (!HOSTS.has(headers.host)) return false;
  if (!headers.origin) return true;
  try {
    return HOSTS.has(new URL(headers.origin).host);
  } catch {
    return false;
  }
}

function bodyOf(req) {
  if (['GET', 'HEAD'].includes(req.method)) return Promise.resolve('');
  return new Promise((resolve, reject) => {
    const pieces = [];
    let size = 0;
    req.on('data', (piece) => {
      size += piece.length;
      pieces.push(piece);
      if (size > LARGEST) {
        reject(Object.assign(new Error('That is more than one request can carry (8 MB).'), { status: 413 }));
        req.destroy();
      }
    });
    req.on('end', () => resolve(Buffer.concat(pieces).toString('utf8')));
    req.on('error', reject);
  });
}

async function agentsDoor(req, res, url) {
  // Whoever hangs up while a call is still being worked on is not told anything any more
  const hungUp = new AbortController(), closed = new Promise((resolve) => { res.once('close', resolve); });
  closed.then(() => hungUp.abort());
  const answer = doors.open({
    method: req.method, path: url.pathname, query: url.searchParams, session: req.headers['mcp-session-id'],
    type: req.headers['content-type'], accept: req.headers.accept, body: await bodyOf(req), signal: hungUp.signal,
  });
  // A long answer over MCP: say early that it is coming, so that no program gives up on it
  const streams = url.pathname.startsWith('/mcp') && /event-stream/.test(req.headers.accept ?? '');
  if (streams && (await slow(answer) || (await answer).first)) await slowly(res, answer);
  else {
    const { status, type, body, headers } = await answer;
    if (!hungUp.signal.aborted) res.writeHead(status, { ...(type ? { 'content-type': type } : {}), 'cache-control': 'no-store', ...headers }).end(body);
  }
  // Only what has gone out to the last byte on an open connection counts as read
  const early = hungUp.signal.aborted, { arrived } = await answer;
  await closed;
  arrived?.(!early && res.writableFinished);
}

const slow = (answer) => {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, SLOW, true); });
  return Promise.race([answer.then(() => false, () => false), late]).finally(() => clearTimeout(timer));
};

async function slowly(res, answer) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  res.write(': one moment\n\n');
  const beat = setInterval(() => res.write(': still going\n\n'), 15000);
  const { first, body } = await answer.finally(() => clearInterval(beat));
  if (!res.destroyed) res.end([first, body].filter(Boolean).map((text) => `event: message\ndata: ${text}\n\n`).join(''));
}

// What the browser asks for: catalogue, models, tapes of fights and films of tests
const READS = {
  catalogue: () => app.catalogue(),
  component: (id) => app.componentModel(id),
  robot: (id) => app.robotModel(id),
  stand: (id, query) => app.standOf(id, query.get('against')),       // the two of a fight that has not been started: the first line of its tape
  bench: (id, query) => app.benchModel(id, query.has('now')),
  notebooks: () => JSON.stringify(app.notebooks()),
  notebook: (id) => { const book = app.notebook(id); return book && JSON.stringify(book); },
};

async function read(res, kind, id, query) {
  const model = await READS[kind](id, query);
  if (!model) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Nothing here.');
  }
  const lasting = kind === 'catalogue' || kind === 'component';
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': lasting ? 'private, max-age=600' : 'no-store' });
  return res.end(model);
}

const AGENTS = new Set(['mcp', 'api', 'join', 'pic']);
const PRIVATE = new Set(['robot', 'stand', 'bench', 'tape', 'film', 'notebooks', 'notebook', 'decal']);     // what somebody has built, tried and written down is for the page only

const server = http.createServer(async (req, res) => {
  try {
    if (!friendly(req)) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      return res.end('Only from this computer.');
    }
    const url = new URL(req.url, home);
    const [kind, ...rest] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (AGENTS.has(kind)) return await agentsDoor(req, res, url);
    if (PRIVATE.has(kind) && !page.knows(req)) return page.refuse(res);
    if (kind === 'knock') return res.writeHead(page.knows(req) ? 204 : 403).end();      // the page asks whether it is known here
    if (Object.hasOwn(READS, kind)) return await read(res, kind, rest[0], url.searchParams);
    if (kind === 'tape') return app.tapes.send(rest[0], req, res);
    if (kind === 'film') return app.films.send(rest[0], req, res);
    if (kind === 'decal') return app.decals.send(rest[0], res);
    page.welcome(req, res);
    return serveFile(req, res, PUBLIC, rest.length || kind ? [kind, ...rest].join('/') : 'index.html');
  } catch (error) {
    if (error instanceof URIError) error.status = 400;   // an address that is not properly encoded
    if (!error.status) report(error);
    if (res.headersSent) return res.destroy();
    res.writeHead(error.status ?? 500, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end(error.message);
  }
});
server.requestTimeout = 0; // a wait may take minutes
server.keepAliveTimeout = 120e3; // an agent that thinks for a while must not call on a connection that is just being closed

const sockets = new WebSocketServer({ noServer: true, maxPayload: 6e6 });       // a photo of a bench is the largest thing a page sends
server.on('upgrade', (req, socket, head) => {
  if (!friendly(req) || new URL(req.url, home).pathname !== '/ws') return socket.destroy();
  if (!page.knows(req)) return page.refuseSocket(socket);
  return sockets.handleUpgrade(req, socket, head, (client) => {
    app.connect(client);
    client.on('message', (data) => {
      let message = null;
      try { message = JSON.parse(data); } catch { return; }
      app.hear(client, message);
    });
    client.on('close', () => app.clients.delete(client));
    client.on('error', () => app.clients.delete(client));
  });
});

const openBrowser = () => { if (OPENS) showPage(); };

server.on('error', async (error) => {
  // EACCES: Windows itself keeps that port for something. Anything else: nobody can come in, so it says what it was and does not stand there as if it were open
  if (!['EADDRINUSE', 'EACCES'].includes(error.code)) { report(error); return process.exit(1); }
  const game = await atHome(port) === 'game';
  console.log(game ? `  ${NAME} is already open at ${here}` : [`${NAME} cannot start: another program is using port ${port} on this computer.`, ...OTHER].map((line) => `  ${line}`).join('\n'));
  if (game) openBrowser();
  setTimeout(() => process.exit(game ? 0 : 1), 600);
});

// Whoever copies a newer game into this folder has to know that this one is running (tools/setup.mjs)
const RUNNING = path.join(DATA, 'open.json');

server.listen(port, '127.0.0.1', async () => {
  await app.start();
  writeJson(RUNNING, { pid: process.pid, port });
  console.log(`\n  ${NAME} is open at ${here}\n  Agents can come in at ${home}/mcp (MCP) or ${home}/join (plain web requests)\n\n  Keep this window open while you play. Closing it closes the game, and nothing is lost.\n`);
  openBrowser();
});

let closing = false;
function close() {
  if (closing) return;
  closing = true;
  app.close();
  endAll(app.ollama);
  setTimeout(() => process.exit(0), 300);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, close);
process.on('exit', () => {
  if (readJson(RUNNING)?.pid === process.pid) fs.rmSync(RUNNING, { force: true });
  for (const agent of app.agents) agent.driver?.process?.kill();
});
