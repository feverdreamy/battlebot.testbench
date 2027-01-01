// A match over a restart. What is written down is the match between two rounds, and what was planned after it. A round that was
// on when the server stopped has no end that anybody has seen, so it is fought again.
import { readJson, writeJson } from './util.js';

const LASTS = 12 * 3600e3;             // after that nobody remembers what it was about
const WAITS = 10 * 60e3;               // for somebody who was rebuilding and has not come back
const LOOKS_IN = 2 * 60e3;             // for the others, who would miss their report

const file = (ring) => ring.app.store.file('match.json');

export function remember(ring) {
  const { match: m, queue, app } = ring, on = ring.busy;
  if (!on && !queue.length) return writeJson(file(ring), null);
  const between = on && m.phase === 'between', late = between ? [...ring.expected.keys()] : [];
  const owners = on ? [...[ring.owner(m.a), ring.owner(m.b)].filter((a) => a && !a.driver).map((a) => a.key), ...late] : [];
  return writeJson(file(ring), {
    at: Date.now(), queue: queue.map(({ a, b }) => ({ a, b })),
    match: on ? { ...m, round: between ? m.round : m.round - 1, phase: 'between', fightId: null, owners, rebuilding: between ? [...[...m.rebuilding].filter((a) => !a.driver).map((a) => a.key), ...late] : [] } : null,
  });
}

export function recall(ring) {
  const kept = readJson(file(ring)), { store } = ring.app;
  writeJson(file(ring), null);
  if (!kept || Date.now() - kept.at > LASTS) return;
  const here = ({ a, b }) => store.robot(a) && store.robot(b);
  ring.queue = (kept.queue ?? []).filter(here);
  if (kept.match && here(kept.match)) {
    const { owners, rebuilding, ...match } = kept.match;
    ring.match = { ...match, rebuilding: new Set(), early: false };
    for (const key of owners) ring.expected.set(key, Date.now() + (rebuilding.includes(key) ? WAITS : LOOKS_IN));
    if (owners.length) writeJson(file(ring), kept);           // still waiting for them, should it stop again
    else ring.together();
  } else if (ring.queue.length) ring.next();
}
