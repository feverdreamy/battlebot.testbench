// The last lines of every answer: what the machine weighs and costs now, what is wrong with it, and what comes next.
import { kg, listed, money } from './util.js';

const LOST = 4;              // changes without passing inspection before somebody is told the way back

// problems: true for all of them, 'stops' for what would keep it out of the box, false when they are told elsewhere
export function standing(agent, app, { problems = true, next = true } = {}) {
  const { facts, design } = agent;
  if (!facts || !design.items.length) return next ? `NOW: ${emptyBench(design)}` : '';
  const out = [`NOW: ${nowLine(facts, app)}`];
  if (problems) out.push(...problemLines(facts.stops, 'Stops it at inspection', 10));
  if (problems === true) out.push(...problemLines(facts.warns, 'Worth knowing', 6));
  if (next) out.push(whatNext(agent, app), low(agent, app));
  const ago = agent.brokenFor;
  if (next && ago >= LOST) out.push(`It last passed inspection ${ago} changes ago; design {"back": ${ago}} goes back to how it was then.`);
  return out.filter(Boolean).join('\n');
}

// A mech that lies there like a car is told so: once while it is being built, and once more when it would pass. No rule, and nothing stops it
const FROM = 12, LOW = 0.7;                 // items on it before one can say anything; height by length
function low(agent, app) {
  const { facts } = agent, said = agent.lowSaid ?? 0, size = facts.size, done = !facts.stops.length;
  if (app.options.limits.kind !== 'mech' || !size || facts.items < FROM || said > (done ? 1 : 0) || size[2] >= LOW * size[0]) return '';
  agent.lowSaid = done ? 2 : 1;
  const now = `${Math.round(size[0]).toLocaleString('en-US')} mm long and ${Math.round(size[2]).toLocaleString('en-US')} mm high`;
  return done ? `IT IS LOW FOR A MECH: ${now}. If it looks like a vehicle, it still wants a trunk that stands up and arms. If it is a creature that is meant to be like that, or a weapon reaches far out in front, leave it.`
    : `So far it is low, ${now}. That is fine when the body still comes on top. A mech stands up: think of the trunk and the arms before the weight and the money are gone.`;
}

// Weight, money, where it is heavy, how big it is, and whether it would pass
export function nowLine(facts, app) {
  const { limits } = app.options;
  return `${weightLine(facts, limits)}, ${moneyLine(facts, limits)}${place(facts)}. ${verdict(facts)}`;
}

// null: there is no limit on it today
const weightLine = (facts, limits) => {
  if (limits.mass === null) return kg(facts.mass);
  const left = limits.mass - facts.mass;
  return `${kg(facts.mass)} of ${limits.mass} kg (${left >= 0 ? `${kg(left)} left` : `${left > -0.0005 ? 'less than 1 g' : kg(-left)} too heavy`})`;
};

const place = ({ com, size }) => (com ? `, centre of mass [${com.map((x) => Math.round(x)).join(', ')}], ${size.map((x) => Math.round(x)).join(' x ')} mm` : '');

const moneyLine = (facts, limits) => (limits.money === null ? money(facts.price) : `${money(facts.price)} of ${money(limits.money)}`);

function verdict(facts) {
  if (facts.stops.length) return `${facts.stops.length} thing${facts.stops.length > 1 ? 's' : ''} would stop it at inspection.`;
  return facts.warns.length ? `It passes inspection, with ${facts.warns.length} remark${facts.warns.length > 1 ? 's' : ''}.` : 'It passes inspection.';
}

export function problemLines(problems, title, most) {
  if (!problems.length) return [];
  const lines = problems.slice(0, most).map((p) => `  - ${p.say}`);   // the inspector's sentences name the culprit themselves
  if (problems.length > most) lines.push(`  - and ${problems.length - most} more: inspect {} lists them all`);
  return [`${title}:`, ...lines];
}

export const firstStep = ([first]) => `Begin with assemble {"items": [{"id": "${first}", "use": "${first}", "at": [0, 0, 40]}]}, then add the others to it, each with "at", "rot" and "fix".`;

// In a sentence, for the clock
export const nothingMade = (design) => {
  const n = Object.keys(design.parts ?? {}).length;
  return n ? `You have ${n} part${n > 1 ? 's' : ''} and no robot yet.` : 'Your bench is still empty.';
};

function emptyBench(design) {
  const parts = Object.keys(design.parts);
  if (!parts.length) return 'your bench is empty. The catalogue has the stock and the components, fabricate and craft make parts, assemble puts them together.';
  const has = `${listed(parts, 12)} ${parts.length > 1 ? 'are' : 'is'} made and lying on the bench.`;
  if (parts.length < 5) return `${has} assemble {"items": [...]} puts parts and components on the robot.`;
  // Whoever goes on making parts has usually no idea how to begin putting them together
  return `${has} That is ${parts.length} parts, and no robot yet: put the first ones together and see how they fit before you make more. ${firstStep(parts)}`;
}

// Somebody wants to do something with a machine that is not there yet
export const noRobot = (agent, app, to) => `There is no robot to ${to} yet.\n\n${standing(agent, app)}`;

export function whatNext(agent, app) {
  const { facts, design } = agent;
  const kinds = new Set(design.items.map((item) => app.core.COMPONENTS[item.use]?.kind ?? design.parts[item.use]?.make ?? 'part'));
  if (facts.stops.length) return '';
  if (!design.wires.length && (kinds.has('motor') || kinds.has('gearmotor') || kinds.has('battery'))) return 'Nothing is wired yet, and nothing moves without wires: see the wire tool.';
  if (!agent.tested && !agent.lastFight) return 'It has not been tried yet: test {"what": "power"} runs every motor on the bench, test {"what": "spar"} puts it in the box with somebody.';
  if (!agent.entry) return 'It can be submitted. Until then you can change anything.';
  if (agent.entry.rev !== agent.rev) return 'You have changed it since you submitted it. The box gets the submitted version until you submit again.';
  return '';
}
