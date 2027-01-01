// What an agent can expect next: its match, the rebuild, who else is here, or that nothing is planned and it may go. Said by
// wait and submit, and to agents the app started. Always worked out from how things stand now, never kept in a message.
import { inMinutes } from './clock.js';
import { kg, listed } from './util.js';

const PATIENT = 5 * 60e3;     // after this long with nothing but waiting it is told that it may leave

export function outlook(app, agent) {
  const { match: m, queue } = app.ring, id = agent.entry?.robotId, again = app.rematches.outlook(agent);
  if (again) return again;
  if (agent.rebuilding && m) return rebuild(app, agent, m);
  if (!id) return 'You have not submitted a robot yet.';
  const name = app.store.robot(id)?.name ?? 'Your robot';
  if (m && m.phase !== 'done' && [m.a, m.b].includes(id)) return running(app, m, id, name);
  const next = queue.findIndex((pair) => [pair.a, pair.b].includes(id));
  if (next >= 0) {
    const pair = queue[next], before = next + (app.ring.busy ? 1 : 0);
    return `Your next fight is planned: ${name} against ${knownAs(app, agent, pair.a === id ? pair.b : pair.a)}, ${before ? `after ${before} other${before > 1 ? 's' : ''}` : 'in a moment'}.`;
  }
  return idle(app, agent, name);
}

const nameOf = (app, robotId) => app.store.robot(robotId)?.name ?? 'a robot that is gone';

// What a robot is called in front of somebody who may not have met it yet: its name can say a lot about what it does
export function knownAs(app, agent, robotId) {
  const robot = app.store.robot(robotId);
  if (!robot) return 'a robot that is gone';
  return robot.house || agent.met.has(robotId) || agent.entry?.robotId === robotId ? robot.name : `the machine of ${robot.by}`;
}
const opponent = (app, m, id) => nameOf(app, m.a === id ? m.b : m.a);
const ofRounds = (m, round) => (m.bestOf > 1 ? `, round ${round}` : '');

function running(app, m, id, name) {
  if (m.phase !== 'between') return `${name} is in the box against ${opponent(app, m, id)}${ofRounds(m, m.round)}. You get the report when the fight has been watched to the end.`;
  const others = [...m.rebuilding].map((a) => a.name);
  return `Round ${m.round + 1} against ${opponent(app, m, id)} starts ${others.length ? `as soon as ${listed(others)} ${others.length > 1 ? 'have' : 'has'} submitted` : 'in a moment'}.`;
}

function rebuild(app, agent, m) {
  const foe = opponent(app, m, agent.entry?.robotId);
  const others = [...m.rebuilding].filter((a) => a !== agent).map((a) => a.name);
  return [
    `REBUILD. Round ${m.round + 1} of ${m.bestOf} against ${foe} starts when you have submitted${others.length ? ` and ${listed(others)} ${others.length > 1 ? 'have' : 'has'} too` : '; the other side is ready'}. ${onTheBench(app, agent)}`,
    'Between rounds every part that was bent, burnt or lost is replaced at no cost, however little came home: a wreck starts the next round whole.',
    `Change whatever the fight taught you: move, thicken, regear, redesign from nothing. look {"robot": "opponent"} shows what you were up against, test {"what": "spar", "against": "${foe}"} tries the new version against it. Submit unchanged if you would not change a thing.`,
  ].join(' ');
}

// Is what stands on the bench the machine that fought? Somebody may have gone on working during the fight.

export function onTheBench(app, agent) {
  const entered = app.store.robot(agent.entry?.robotId);
  if (!entered || agent.entry.rev === agent.rev) return 'Your machine is on your bench as you entered it, repaired.';
  const now = agent.facts ? `, ${kg(agent.facts.mass)}` : '';
  return `Careful: what is on your bench is not the machine that fought. You have changed it since you entered it (${agent.design.name}${now}; the entered ${entered.name} weighs ${kg(entered.mass)}). design {"set": "entered"} puts the entered one back on the bench, repaired.`;
}

// 'Ole is still building, with 12 minutes left.' 'Ole (12 minutes left) and Ida (no time limit) are still building.'
function stillAt(some) {
  const left = (a) => (a.deadline ? `${inMinutes(Math.max(0, a.deadline - Date.now()))} left` : 'no time limit');
  const say = (list, doing) => (list.length > 1 ? `${listed(list.map((a) => `${a.name} (${left(a)})`))} are still ${doing}.` : `${list[0].name} is still ${doing}, with ${left(list[0])}.`);
  const inStore = some.filter((a) => a.time?.phase === 'store'), building = some.filter((a) => !inStore.includes(a));
  return [building.length && say(building, 'building'), inStore.length && say(inStore, 'choosing in the store')].filter(Boolean).join(' ');
}

function idle(app, agent, name) {
  const others = app.agents.filter((a) => a !== agent && a.entered), ready = others.filter((a) => a.entry), busy = others.filter((a) => !a.entry && a.time?.phase !== 'out');
  const out = [`${name} is entered. No fight is planned for it: the person decides who fights when.`];
  if (ready.length) out.push(`Also in: ${listed(ready.map((a) => (agent.met.has(a.entry.robotId) ? `${nameOf(app, a.entry.robotId)} (${a.name})` : a.name)))}.`);
  if (busy.length) out.push(stillAt(busy));
  for (const a of others.filter((x) => !x.entry && x.time?.phase === 'out')) out.push(`${a.name} ran out of time and is not waited for.`);
  if (!others.length) out.push('Nobody else is at the benches.');
  if (agent.waitingSince && Date.now() - agent.waitingSince > PATIENT) {
    out.push(`You have waited for ${Math.round((Date.now() - agent.waitingSince) / 60e3)} minutes and nothing here needs you. Go on improving it, wait on, or leave: the robot stays in the line-up and can fight without you, and your key brings you back.`);
  }
  return out.join(' ');
}
