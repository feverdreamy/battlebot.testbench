// The sentence at the foot of every page. STATES-J08.md gives the order of the questions.
// Nothing here reads the clock, the page, a plan or the result of an unfinished fight.
import { clock } from './words.js';
import { recoveryText } from './recovery.js';
import { changedWhat, isReady as ready } from './readiness.js';

const line = (text, time = '', action = null, extra = null) => ({ text, time, action, extra });
const go = (label, at, id) => ({ label, route: { at, id } });
const say = (label, command, data) => ({ label, command, data });
const match = go('To the match', 'match'), more = say('5 minutes more', 'time', { minutes: 5 });
const name = (a) => a.name || a.label || 'Your agent';
const names = (list) => list.map(name).join(' and ');
const is = (list) => `${names(list)} ${list.length === 1 ? 'is' : 'are'}`;

const left = (end, now, what = 'left') => Number.isFinite(end) ? `${clock((end - now) / 1000)}${what ? ` ${what}` : ''}.` : '';
const deadline = (list) => list.map((a) => a.time?.until).filter(Number.isFinite).sort((a, b) => a - b)[0];
const duration = (list, now) => left(deadline(list), now) || 'No time limit.';
const done = (list) => list.length ? `${is(list)} ready. ` : '';
const result = (m) => go('See the result', 'result', m.fightId);

export function statusOf(state, view, now) {
  if (!state.known) return line('Connecting to the workshop.');
  if (!state.online) return line('Lost the workshop. Trying again.');
  const { match: m, queue = [], rematches } = state, here = state.agents.filter((a) => a.status !== 'gone');
  if (m && ['computing', 'showing'].includes(m.phase)) return fight(m, state.duel?.fightId === m.fightId ? state.duel : null, view, now);
  if (m?.phase === 'between') {
    const repair = here.filter((a) => m.rebuilding.includes(a.id));
    if (repair.length) {
      const through = here.filter((a) => [m.a, m.b].includes(a.robotId) && ready(a) && !repair.includes(a));
      return line(`${done(through)}${is(repair)} repairing.`, duration(repair, now), say('Start now', 'time', { minutes: 0 }), deadline(repair) && more);
    }
    if (m.returnBy) return line('Waiting for the builders to return.', left(m.returnBy, now, 'at most'));
    return line(`Round ${m.round + 1} starts${m.nextAt ? ' in' : ' soon.'}`, left(m.nextAt, now, ''));
  }
  const finishing = here.filter((a) => a.time?.phase === 'finish' && queue.some((q) => [q.a, q.b].includes(a.robotId)));
  if (finishing.length) {
    const others = here.filter((a) => ready(a) && !finishing.includes(a) && [queue[0].a, queue[0].b].includes(a.robotId));
    const text = `${done(others)}${is(finishing)} still changing ${finishing.length === 1 ? 'its machine' : 'their machines'}.`;
    return line(text, left(Math.max(...finishing.map((a) => a.time.until)), now, 'at most'), say('Start with what is there', 'begin'));
  }
  if (queue.length) return line(m?.nextAt ? 'The next match starts in' : 'The next match starts soon.', left(m?.nextAt, now, ''), match);
  const again = rematches?.open?.[0];
  if (again) {
    const waiting = again.sides.filter((s) => !s.done), builders = here.filter((a) => waiting.some((s) => s.agent === a.id));
    const text = builders.length ? `${is(builders)} preparing for the rematch.` : 'Waiting for the builders to return for the rematch.';
    return line(text, builders.length ? duration(builders, now) : '', say('Start now', 'rematchNow', { id: again.id }));
  }
  if (view.watching) return playing(view, null) ?? line('Opening the recording.');
  if (view.waits) {
    const need = here.filter((a) => view.waits.who.includes(a.id) && !ready(a));
    if (need.length) return line(`The fight starts when ${is(need)} ready.`, duration(need, now), match);
  }
  if (m?.phase === 'done' && (!here.length || here.every(ready))) return line('The match is over.', '', view.at === 'result' ? match : result(m));
  return workshop(here, view, now);
}

function workshop(here, view, now) {
  if (!here.length && view.at === 'match') return line(view.id === 'limits' ? 'Choose the limits for this match.' : 'Choose two machines and set the rules.', '', go('Invite an agent', 'invite'));
  if (!here.length) return line('The workshop is empty.', '', view.at === 'invite' ? match : go('Invite an agent', 'invite'));
  const bench = (a) => view.at === 'bench' && view.id === a.id ? match : go('See the bench', 'bench', a.id);
  const fighting = here.filter((a) => a.status === 'fighting');
  if (fighting.length) return line(`${is(fighting)} in the fight.`, '', match);
  const stopped = here.find((a) => a.error && !['designing', 'testing'].includes(a.status));
  if (stopped) return line(`${name(stopped)} has stopped.`, left(stopped.time?.until, now), bench(stopped));
  const hereNow = here.filter((a) => !['invited', 'arriving'].includes(a.status)), through = hereNow.filter(ready);
  const working = hereNow.filter((a) => !ready(a));
  for (const phase of ['grace', 'free', 'out', 'store', 'finish', 'rebuild']) {
    const who = working.filter((a) => a.time?.phase === phase);
    if (!who.length) continue;
    const text = {
      grace: `${names(who)} ${who.length === 1 ? 'needs' : 'need'} to pass inspection.`,
      free: `Waiting for ${names(who)} to pass inspection.`,
      out: `${names(who)} ran out of time. The others can go on.`,
      store: `${is(who)} choosing parts.`,
      finish: `${is(who)} finishing up.`,
      rebuild: `${is(who)} repairing.`,
    };
    return line(text[phase], left(deadline(who), now), ['grace', 'free', 'out'].includes(phase) ? more : bench(who[0]));
  }
  const away = working.find((a) => a.hears === false || a.status === 'resting');
  if (away) return line(`Waiting to hear from ${name(away)}.`, left(away.time?.until, now), bench(away));
  if (working.length) {
    const tests = working.filter((a) => a.status === 'testing'), changes = working.filter((a) => a.robotId);
    const busy = tests.length ? tests : changes.length ? changes : working;
    if (!tests.length && changes.length === 1 && changedWhat(changes[0])) {
      const a = changes[0];
      return line(`${done(through)}${name(a)} went back to work on ${changedWhat(a)}.`, duration(busy, now), bench(a));
    }
    const what = tests.length ? 'testing' : changes.length ? `changing ${busy.length === 1 ? 'its machine' : 'their machines'}` : 'building';
    return line(`${done(through)}${is(busy)} ${what}.`, duration(busy, now), changes.length && !tests.length ? match : bench(busy[0]));
  }
  const invited = here.find((a) => a.status === 'invited'), arriving = here.find((a) => a.status === 'arriving');
  if (invited) return line(`Waiting for ${name(invited)} to join.`, '', go('Invitation', 'invite', invited.id));
  if (arriving) return line(`${name(arriving)} is on the way.`, '', bench(arriving));
  if (through.length === 1) return line(`${name(through[0])} is ready. Choose an opponent.`, '', match);
  const action = through.length === 2 && view.start ? say('Start the fight', 'fight', view.start) : match;
  return line(through.length === 2 ? 'Both are ready.' : 'Everyone is ready.', '', action);
}

// 'showing' begins before the machines even exist. Only the page can say whether the picture is running.
function fight(m, duel, view, now) {
  const looking = view.watching && view.id === m.fightId, watch = looking ? null : go('Watch the fight', 'fight', m.fightId);
  const recovery = [duel?.recovery, looking && view.back, m.void].find((r) => r && now - r.at < 10000);
  if (recovery) return line(recoveryText(recovery), '', watch);
  const play = looking && playing(view, m);
  if (play) return play;
  const face = m.faceoff, sides = duel?.sides.filter((s) => !s.gone && !s.house) ?? [];
  if (face?.waiting != null && face.until) return line(`Waiting for ${m.sides[face.waiting].by} to speak.`, left(face.until, now, 'at most'), watch);
  const outside = sides.filter((s) => !s.ready);
  if (duel?.part === 'ready' && outside.length) return line(`Waiting for ${outside.map((s) => s.by).join(' and ')} to climb in.`, left(duel.readyUntil, now, 'at most'), watch);
  const pilots = sides.filter((s) => s.thinking);
  if (pilots.length) {
    const text = pilots.length === 1 ? `${pilots[0].by} is choosing the next move.` : `${pilots.map((s) => s.by).join(' and ')} are choosing their next moves.`;
    return line(text, left(Math.max(...pilots.map((s) => s.thinking.until)), now, 'at most'), watch);
  }
  if (!looking) return line(`${m.sides.map((s) => s.robot).join(' against ')}. The fight is waiting for you.`, '', watch);
  if (m.stands != null && m.stands < 2) return line(`Putting ${m.sides[m.stands].robot} together.`);
  if (view.progress && view.progress.of > view.progress.have) return line(`Working out the next ${view.progress.of} seconds.`, `${view.progress.have} of ${view.progress.of}.`);
  if (view.phase === 'intro') return line(`Introducing ${m.sides.map((s) => s.robot).join(' and ')}.`);
  if (view.phase === 'corner' && view.nextReady) return line('The next round is ready.');
  return line(duel?.part === 'fight' || view.dry || view.phase === 'corner' ? 'Working out the next seconds of the fight.' : 'Getting the arena ready.');
}

function playing(view, m) {
  if (view.failed) return line('The recording stopped.', '', match);
  if (view.paused) return line('Paused at', `${clock(view.t)}.`, { label: 'Go on', resume: true });
  if (view.dry) return null;
  if (view.phase === 'fight') return line(m ? `Round ${view.round || m.round}.` : 'Replay.', Number.isFinite(view.left) ? `${clock(view.left)} left.` : `${clock(view.t)} played.`);
  if (view.phase === 'replay') return line('Watching the last moments.');
  if (['end', 'over'].includes(view.phase)) return line(m ? `Round ${m.round} is over.` : 'The replay is over.');
  return null;
}
