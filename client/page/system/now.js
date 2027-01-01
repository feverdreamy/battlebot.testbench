// The line stays even when a fight takes over the rest of the page. Only the words or seconds
// that changed are written again. Replace a button only when it would do something else.
import { h } from './pieces.js';
import { statusOf } from './status.js';
import { state } from './state.js';
import { remaining, scheduled } from './round-clock.js';
import { overOf } from '../../box/tape.js';

function viewOf(app, now, seen) {
  const { at, id } = app.route, watching = ['fight', 'count'].includes(at);
  const view = { at, id, watching, waits: app.waits, start: !watching && app.startPair?.() };
  const ring = app.ring;
  if (!watching || ring?.fight !== id) return view;
  const tape = ring.arena?.tape, t = ring.t, corner = ring.night?.corner;
  const round = tape?.round(t), rounds = tape?.head?.rounds;
  const back = tape?.backs.at(-1);
  if (back && ring.live) {
    // Older live tapes have no wall time. Mark each new cut once, never while watching a recording.
    if (!seen.has(back)) seen.set(back, { retry: true, at: now, ...back });
    view.back = seen.get(back);
  }
  const from = corner?.on && corner.round ? overOf(tape, corner.round) : 0;
  const n = corner?.on && corner.round ? corner.round.n + 1 : 1;
  if (rounds && !tape.ended && !corner?.ready && Number.isFinite(from) && !tape.rounds.some((r) => r.n === n)) {
    const of = scheduled(tape.head, n);
    view.progress = { have: Math.max(0, Math.floor(tape.until - from)), of };
  }
  // Use the scheduled limit, never a knockout or how far ahead the game has got.
  return { ...view, t, phase: ring.phase, paused: ring.paused, failed: !!ring.broken, dry: !!ring.arena?.dry,
    round: round?.n, left: tape?.head ? remaining(tape.head, round, t) : null, nextReady: corner?.ready };
}

export function nowLine(app, root) {
  const text = h('span', { role: 'status', 'aria-atomic': 'true' }), time = h('b', { role: 'timer' });
  const node = h('div', { id: 'now', role: 'region', 'aria-label': 'What is happening' }, h('p', {}, text, ' ', time));
  root.after(node);
  const seen = new WeakMap();
  let keys;
  const fresh = () => {
    if (!app.route) return;
    const now = Date.now(), view = viewOf(app, now, seen), line = statusOf(state, view, now);
    if (text.textContent !== line.text) text.textContent = line.text;
    if (time.textContent !== line.time) time.textContent = line.time;
    const acts = [line.extra, line.action].filter((a) => a && !(a.route && a.route.at === view.at && a.route.id === view.id));
    const next = JSON.stringify(acts);
    if (keys === next) return;
    keys = next;
    for (const b of node.querySelectorAll('button')) b.remove();
    for (const a of acts) {
      const act = () => {
        if (a.route) return app.go(a.route);
        if (a.resume) return app.ring?.pause(false);
        if (!app.say(a.command, a.data)) return;
        // A second press before the reply must not queue a second fight.
        if (a.command === 'fight') { b.disabled = true; setTimeout(() => { b.disabled = false; }, 1500); }
      };
      const b = h('button', { type: 'button', onclick: act }, a.label);
      node.append(b);
    }
  };
  return fresh;
}
