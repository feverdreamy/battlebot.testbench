// What somebody should do with the time that is left, worked out from what is on their bench now.
import { nothingMade } from './standing.js';

const say = (p) => p.say.replace(/\s+/g, ' ').trim();

// left: minutes. all: every complaint of the inspector, not only the first
export function adviceFor(agent, app, left, { all = false } = {}) {
  const { design, facts, time } = agent;
  if (!design) return '';
  if (time?.phase === 'store') return inTheStore(design, app.options.limits.kind === 'mech');
  if (agent.rebuilding) return rebuilding(agent, left);
  if (!design.items.length) return `${nothingMade(design)} ${app.options.limits.kind === 'mech' ? inAHurry(app, left) : left <= 10 ? 'design {"set": "example"} puts a small machine on it that drives and passes: change it into your own and submit that.' : 'Put a first machine together that drives, then improve it.'}`;
  const stops = facts?.stops ?? [], ago = agent.brokenFor;
  if (stops.length) {
    const first = all ? `The inspector stops it for this:\n${stops.slice(0, 8).map((p) => `  - ${say(p)}`).join('\n')}\n` : `Your machine does not pass inspection: ${say(stops[0])}${stops.length > 1 ? ` And ${stops.length - 1} more: inspect {}.` : ''} `;
    if (ago) return `${first}It passed ${ago} change${ago > 1 ? 's' : ''} ago: design {"back": ${ago}} goes back to that. ${all ? '' : 'That version goes in if the time runs out.'}`.trim();
    return `${first}${left <= 10 ? 'Submit something that drives first; take off what you can\'t finish.' : 'Get it through inspection first, then improve it.'}`;
  }
  const dead = facts?.warns?.find((p) => p.dead);
  if (dead) return `It passes inspection, but part of it is dead: ${say(dead)} ${left <= 5 ? 'Put that right, or submit it as it is with {"anyway": true}.' : ''}`.trim();
  if (agent.borrowed) return 'What is on your bench is still the worked example as it came. Change it into something of your own and submit that.';
  if (!agent.tested && left > 4 && !app.clock.shut(agent)) return 'It passes inspection and has never been tried: test {"what": "drive"} takes a moment and tells you whether it goes where it should. Then submit.';
  if (agent.entry) return 'What you have changed passes inspection. submit it again, or the version you entered fights.';
  return `It passes inspection and is not entered yet. submit it now: you can go on improving it and submit again until the fight begins.${agent.tested ? '' : ' It has never been tried.'}`;
}

// The worked example is a small bot on wheels, so a mech is never sent there
function inAHurry(app, left) {
  if (left > 10) return 'Put a first body together that stands, then improve it.';
  return app.yard ? 'Put the plainest thing together that stands up, moves and has one arm that strikes, and submit that.' : 'take {"whole": "humanoid"} puts one on it that stands, walks and passes: change it into your own and submit that.';
}

function inTheStore(design, mech) {
  const parts = Object.keys(design.parts ?? {}).length;
  return parts ? 'Make up your mind about the rest.' : mech ? 'Decide how your mech stands and what it does to the other one: the trunk, what carries it, each arm and what is in its hand. Then the drives for the joints and the cells. The store stays open while you build.' : 'Decide what your machine does to the other one, then the weapon and what drives it, the cells, the controllers, the wheels. The store stays open while you build.';
}

function rebuilding(agent, left) {
  if (agent.entry?.rev === agent.rev) return 'Your bench has the machine as it fought. If you want nothing changed, submit it as it is.';
  const [stop] = agent.facts?.stops ?? [];
  if (stop) return `What you have changed does not pass inspection yet: ${say(stop)} ${left <= 5 ? 'If that can\'t be put right in time, design {"set": "entered"} brings back the machine that fought.' : ''}`.trim();
  return 'What you have changed passes inspection. submit it.';
}
