// Where a picture of an agent's own comes from (decals.js): an address on the net, a file on this computer, or a data: URL with the bytes in it.
//
//   bring(given, { net }) → Promise of the bytes, or a sentence that says what to do instead
//
// This server does here what somebody else tells it to, so it is particular about it. From the net it takes https and nothing else, and never from an
// address that is not out there for everybody: every name is looked up here, everything it stands for is looked at, and the connection goes to exactly
// what was looked at, again at every redirect. It says nothing about who asks, waits a while and no longer, and stops reading when it is too much.
// From this computer it takes files on its own drives, and whatever is not a picture is all one: missing, locked, a folder or a list of passwords,
// the answer is the same.
import dns from 'node:dns';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { headOf, MOST_BYTES } from './pixels.js';

export { MOST_BYTES };
const PATIENCE = 20e3, HOPS = 5;                          // ms for everything together, redirects one after the other
const KINDS = 'PNG, JPEG, WebP or GIF', TOO_LARGE = `That picture is larger than ${MOST_BYTES / 1e6} MB, the most a file may have. Bring a smaller copy: about 1000 dots on its longer side are all that is ever shown.`;
const HEAD = { accept: 'image/png,image/jpeg,image/webp,image/gif', 'accept-encoding': 'identity', 'user-agent': 'Mozilla/5.0 (compatible; image-fetch/1.0)' };
const no = (text) => { throw new Error(text); };

export function bring(given, { net: way = NET } = {}) {
  const asked = String(given).trim();
  if (/^data:/i.test(asked)) return inline(asked);
  if (/^https?:/i.test(asked)) return fetched(asked, way);
  if (/^file:/i.test(asked) || onDisk(asked)) return fromDisk(asked);
  return no(`"${asked.length > 80 ? `${asked.slice(0, 77)}...` : asked}" is no place to get a picture from. "picture" takes an https address, the full path of a file on this computer such as C:\\Users\\you\\cat.png, a data: URL, or the id of a picture you have brought before.`);
}

async function inline(url) {
  const comma = url.indexOf(','), head = url.slice(0, comma), body = url.slice(comma + 1);
  if (comma < 0) no('That data: URL has nothing in it. It goes data:image/png;base64, and then the bytes.');
  if (/svg/i.test(head)) no(SVG);
  if (body.length > MOST_BYTES * 1.4) no(TOO_LARGE);
  let bytes = null;
  try { bytes = /;base64$/i.test(head) ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body), 'latin1'); } catch { /* not written as an address has to be */ }
  if (!bytes || !headOf(bytes)) no(`What is in that data: URL is not a whole ${KINDS} picture. For anything but a small one the path of a file is the better way.`);
  return bytes;
}
const SVG = 'An SVG is a drawing and not a picture, and is not taken. use: "own-drawing" takes its paths; or save it as a PNG and bring that.';

// ---- from the net

// Everything that is not somewhere on the open net: this computer, the rooms round it, and what is kept for other things
const CLOSED = new net.BlockList(), OPEN6 = new net.BlockList();
for (const [address, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) CLOSED.addSubnet(address, bits, 'ipv4');
OPEN6.addSubnet('2000::', 3, 'ipv6');
for (const [address, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) CLOSED.addSubnet(address, bits, 'ipv6');
export function isPublic(address) {
  const kind = net.isIP(address);
  if (kind === 4) return !CLOSED.check(address, 'ipv4');
  return kind === 6 && !/^::ffff:/i.test(address) && OPEN6.check(address, 'ipv6') && !CLOSED.check(address, 'ipv6');
}
const HOME = (host) => `${host} is not on the open internet but on this computer or in the network round it, and nothing is fetched from there. If the picture is on this computer, give the full path of the file.`;

// The two things that go out. Only a test puts others in their place; the check of every address stands above them and holds for both
const NET = {
  resolve: (name) => dns.promises.lookup(name, { all: true, verbatim: true }),
  get(options, heard) {
    const request = https.get(options, heard);
    request.on('socket', (socket) => socket.once('connect', () => { if (!isPublic(socket.remoteAddress)) request.destroy(new Error(HOME(options.hostname))); }));
    return request;
  },
};

function addressOf(text, from) {
  let url;
  try { url = new URL(text, from); } catch { no('That is not an address anybody can go to. It looks like https://somewhere.org/cat.png.'); }
  if (url.protocol !== 'https:') no(`${from ? 'That address leads on to one that' : 'That address'} begins with ${url.protocol}//, and only https:// is fetched. Many pictures are at the same address with https; otherwise download it and give the path of the file.`);
  if (url.port || url.username || url.password) no(`${from ? 'That address leads on to one' : 'That is an address'} with a ${url.port ? 'port' : 'name'} of its own in it, and those are not fetched. Download the picture and give the path of the file.`);
  return url;
}

async function fetched(address, way) {
  const until = Date.now() + PATIENCE;
  let url = addressOf(address);
  for (let hop = 0; hop <= HOPS; hop++) {
    const { status, to, bytes } = await one(url, way, until - Date.now());
    if (to) { url = addressOf(to, url); continue; }
    if (status !== 200) no(`${url.hostname} answers with ${status}${{ 401: ', which means it is not for everybody', 403: ', which means it does not hand that out to programs', 404: ', which means there is nothing at that address', 410: ', which means it is gone', 429: ', which means too many have asked' }[status] ?? ''}. Try another picture, or download this one yourself and give the path of the file.`);
    if (headOf(bytes)) return bytes;
    const text = bytes.toString('latin1', 0, 400).replace(/^\xef\xbb\xbf/, '').trimStart();
    if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?(<!DOCTYPE svg[^>]*>\s*)?<svg/i.test(text)) no(SVG);
    no(text.startsWith('<') ? 'At that address is a web page, and not the picture itself. Find the address of the picture in it, which often ends with .png or .jpg, or download it and give the path of the file.' : `What is at that address is no ${KINDS} picture this game can show. Save it as one of these and give the path of the file.`);
  }
  return no(`That address leads on to another one more than ${HOPS} times. Give the one it ends at.`);
}

function one(url, { resolve, get }, ms) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return new Promise((done, fail) => {
    if (net.isIP(host) && !isPublic(host)) return fail(new Error(HOME(host)));
    const lookup = (name, options, back) => {
      resolve(name).then((all) => {
        if (!all.length || all.some(({ address }) => !isPublic(address))) back(new Error(HOME(host)));
        else if (options.all) back(null, all);
        else back(null, all[0].address, all[0].family);
      }, back);
    };
    const request = get({ hostname: host, port: 443, path: url.pathname + url.search, headers: HEAD, agent: false, lookup }, (reply) => {
      const { statusCode: status, headers } = reply, end = (answer) => { clearTimeout(timer); reply.destroy(); done(answer); };
      if ([301, 302, 303, 307, 308].includes(status) && headers.location) return end({ to: headers.location });
      if (status !== 200) return end({ status });
      if (Number(headers['content-length']) > MOST_BYTES) return stop(TOO_LARGE);
      const pieces = [];
      let size = 0;
      reply.on('data', (piece) => { size += piece.length; if (size > MOST_BYTES) stop(TOO_LARGE); else pieces.push(piece); });
      reply.on('error', wrong);
      return reply.on('end', () => end({ status, bytes: Buffer.concat(pieces) }));
    });
    const stop = (text) => { clearTimeout(timer); fail(new Error(text)); request.destroy(); };
    const wrong = ({ code, message }) => stop(message.startsWith(host) ? message : ['ENOTFOUND', 'EAI_AGAIN', 'ENODATA'].includes(code) ? `${host} cannot be found. Look at how it is spelled, or this computer is not on the internet now: a file on it works all the same.` : `${host} cannot be reached${/^[A-Z_]+$/.test(code) ? ` (${code})` : ''}. Try another picture, or download it yourself and give the path of the file.`);
    const timer = setTimeout(() => stop(`${host} did not send the picture within ${PATIENCE / 1000} seconds. Try another one, or download it yourself and give the path of the file.`), Math.max(1, ms));
    return request.on('error', wrong);
  });
}

// ---- from this computer

const WINDOWS = process.platform === 'win32', DRIVE = /^[a-z]:[\\/]/i;
// Names behind which Windows keeps no file but a machine
const MACHINES = /(^|[\\/])(con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$)\s*(\.[^\\/]*)?(?=[\\/]|$)/i;
/** The path as this computer writes it, or null: relative, on another computer, or no file at all. Nothing is touched to find that out */
export function onDisk(asked) {
  let file = asked;
  if (/^file:/i.test(file)) try { file = fileURLToPath(file); } catch { return null; }
  if (/\0/.test(file) || /^[\\/]{2}/.test(file)) return null;
  if (!WINDOWS) return file.startsWith('/') && !/^\/(dev|proc|sys)\//.test(file) ? file : null;
  file = file.replace(/^\/(?:mnt\/)?([a-z])\//i, '$1:/');                      // as shells write it that come from elsewhere
  return DRIVE.test(file) && !file.slice(2).includes(':') && !MACHINES.test(file.slice(2)) ? file : null;
}

const NOTHING = `There is no picture at that path that can be used. It takes the full path of a ${KINDS} file on a drive of this computer.`;
async function fromDisk(asked) {
  let handle = null, bytes = null, large = false;
  try {
    const real = await fs.promises.realpath(onDisk(asked));                    // where it really is: a link may lead to another computer
    if (onDisk(real) && (await fs.promises.stat(real)).isFile()) {
      handle = await fs.promises.open(real, 'r');
      const { size } = await handle.stat();
      large = size > MOST_BYTES;
      bytes = large ? (await handle.read(Buffer.alloc(65536), 0, 65536, 0)).buffer : await handle.readFile();
    }
  } catch { bytes = null; } finally { await handle?.close(); }
  if (!bytes || !headOf(bytes)) no(NOTHING);
  if (large) no(TOO_LARGE);
  return bytes;
}
