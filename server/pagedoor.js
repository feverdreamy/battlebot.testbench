// Who may see all the benches: the page somebody watches on, and nobody else. Agents on this computer can ask the same server for
// the same addresses, so the page gets a secret of its own, as a cookie, when a browser opens it as a page. What belongs to a
// single agent goes through its own key (doors.js).
//
// What this can't do: stop a program on this computer that reads the data folder, drives a browser, or claims to be one. Every
// page that is open hears when another one gets in, and the invitation asks agents to play fair.
import path from 'node:path';
import { readJson, word, writeJson } from './util.js';

const YEAR = 365 * 86400;

export class PageDoor {
  constructor({ port, data, onNewPage = () => {} }) {
    this.name = `kerf${port}`;             // cookies don't tell ports apart
    this.onNewPage = onNewPage;
    this.open = !!process.env.KERF_OPEN;   // for work on the page itself
    const file = path.join(data, 'page.json');
    this.secret = readJson(file)?.secret;
    if (!/^[a-z0-9]{24,}$/.test(this.secret ?? '')) writeJson(file, { secret: this.secret = word(32) });
  }

  knows({ headers }) {
    if (this.open) return true;
    return String(headers.cookie ?? '').split(/;\s*/).includes(`${this.name}=${this.secret}`);
  }

  // Somebody opens the page. Only browsers say how they came to ask, and scripts in them can't change what they say
  welcome(req, res) {
    const { headers } = req, page = headers['sec-fetch-mode'] === 'navigate' && headers['sec-fetch-dest'] === 'document';
    if (!page || req.method !== 'GET' || this.knows(req)) return;
    res.setHeader('set-cookie', `${this.name}=${this.secret}; Max-Age=${YEAR}; Path=/; HttpOnly; SameSite=Lax`);
    this.onNewPage();
  }

  refuse(res) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end('This is for the page the person watches on. What others build stays their secret until you have met them in the box; your own machine is on your own bench.');
  }

  refuseSocket(socket) {
    socket.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\ncontent-length: 0\r\n\r\n');
  }
}
