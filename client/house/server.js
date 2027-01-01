// What the server says, told to the house. The page itself hears the same messages; this file only knows the workshop.
//   const wire = new Wire(net, live)       net: client/net.js. Before net.connect()
//   wire.seated                            the agents that have a room now, as the server knows them
// A 'bench' message says what has changed, not what it is now: the model is fetched, one at a time for each agent, and always the
// newest. What came while a fetch was on its way goes along with the next one, so nothing is told twice and nothing is left out.

const GONE = new Set(['gone', 'invited']);                   // invited: nobody has come yet, so nobody has the room

export class Wire {
  constructor(net, live) {
    Object.assign(this, { net, live, seated: [], benches: new Map(), films: new Map() });
    // In-flight reads hold their old line. Removing it rejects even a reply that arrives after the new machine.
    net.on('fresh', () => { this.benches.clear(); this.films.clear(); live.fresh(); });
    net.on('state', (m) => this.state(m));
    net.on('bench', (m) => this.changed(m));
    net.on('testing', (m) => this.testing(m));
    net.on('log', ({ agent, test }) => { if (test) this.tested(agent, test.ok); });
    net.on('crate', ({ agent, items, say }) => live.take(agent, items, say));
  }

  // Somebody who has come to the door and has not said yet who they are has no name, no colour and no look. They get their room with those
  state({ agents = [] }) {
    this.seated = agents.filter((a) => Number.isInteger(a.bench) && a.bench < 4 && a.name && !GONE.has(a.status));
    for (let seat = 0; seat < 4; seat++) this.live.sit(seat, this.seated.find((a) => a.bench === seat) ?? null);
    for (const a of this.seated) {
      this.live.tell(a.id, a);
      this.live.hold(a.id, a.status === 'fighting');
      if (a.status !== 'testing') this.tested(a.id);
      if (!this.benches.has(a.id)) this.fetch(a.id, { kind: 'open' });
    }
    for (const id of this.benches.keys()) if (!this.seated.some((a) => a.id === id)) this.benches.delete(id);
  }

  changed({ agent, rev, change }) { this.fetch(agent, { ...change, rev }); }

  async fetch(id, change) {
    const line = this.benches.get(id) ?? { going: false, waiting: [] };
    this.benches.set(id, line);
    line.waiting.push(change);
    if (line.going) return;
    line.going = true;
    while (line.waiting.length && this.benches.get(id) === line) {
      const news = line.waiting.splice(0);
      try {
        const model = await this.net.bench(id);
        if (this.benches.get(id) !== line) break;
        for (const one of news) { if (one.kind === 'open') this.live.open(id, model); else this.live.change(id, model, one); }
      } catch (e) {
        // nothing on the bench yet, or the server has gone away: the next message asks again
        if (!news.every((one) => one.kind === 'open')) console.warn(`the bench of ${id}: ${e.message}`);
      }
    }
    line.going = false;
  }

  // A test on their bench begins when its film does. It is over when the line about it is in the log, which says how it went, or at the
  // latest when they do something else
  testing({ t, agent, ...film }) { this.films.set(agent, film); this.live.test(agent, film); }

  tested(agent, ok = null) {
    if (!this.films.delete(agent)) return;
    this.live.test(agent, null, ok);
  }
}
