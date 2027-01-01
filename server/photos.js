// A photo of a bench as the person sees it. A page that is open takes it: asked over its socket, it answers with a JPEG or says
// why not (client/photo.js). Nobody waits long for it, because there is a drawing for every case.
//   → { t: 'photo', id, agent, rev, view: [azimuth, elevation], box: { min, max } | null in mm, w, h }
//   ← { t: 'photo', id, data: base64 } or { t: 'photo', id, no: 'why' }
import { typeOf } from './gallery.js';
import { word } from './util.js';

const PATIENCE = 3000;          // ms for one page
const LARGEST = 4e6;            // bytes
const VIEWS = { front: [0, 4], left: [90, 4], back: [180, 4], right: [-90, 4], top: [-90, 88], under: [-90, -80], iso: [-40, 24] };

export class Photos {
  constructor(app) {
    this.app = app;
    this.asked = new Map();     // id → { client, done }
  }

  // Pages that said they can, those somebody is looking at first
  pages() {
    return [...this.app.clients].filter((c) => c.readyState === 1 && c.photos).sort((a, b) => Number(!!a.away) - Number(!!b.away));
  }

  // → { photo } or { no: why there is none }
  async take(agent, { view = 'iso', box = null, w = 1000, h = 720 } = {}) {
    const pages = this.pages();
    if (!pages.length) return { no: 'no page of the workshop is open' };
    const angles = Array.isArray(view) ? view : VIEWS[view] ?? VIEWS.iso;
    let no = 'the page did not answer in time';
    for (const client of pages.slice(0, 2)) {
      const answer = await this.ask(client, { agent: agent.id, rev: agent.rev, view: angles, box, w, h });
      if (answer.photo) return answer;
      no = answer.no ?? no;
    }
    return { no };
  }

  ask(client, what) {
    const id = word(8);
    return new Promise((resolve) => {
      const done = (answer) => { clearTimeout(timer); this.asked.delete(id); resolve(answer); };
      const timer = setTimeout(done, PATIENCE, { no: 'the page did not answer in time' });
      this.asked.set(id, { client, done });
      this.app.send({ t: 'photo', id, ...what }, [client]);
    });
  }

  arrived({ id, data, no }, client) {
    const waiting = this.asked.get(id);
    if (waiting?.client !== client) return;
    if (typeof data !== 'string' || !data.length || data.length > LARGEST * 1.4) return waiting.done({ no: String(no ?? 'the page had no picture').slice(0, 160) });
    const photo = Buffer.from(data, 'base64');
    const real = typeOf(photo).ext === 'jpg' || photo.subarray(1, 4).toString() === 'PNG';
    return waiting.done(real ? { photo } : { no: 'the page sent something that is no picture' });
  }
}
