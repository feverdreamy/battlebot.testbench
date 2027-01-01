// Who can take in pictures, how often they get one without asking, and the last door every picture goes through.
//
// agent.eyes = { vision: true | false | null (has not said), pictures: 'often' | 'some' | 'none', asked, seen }
//   seen: the design as it was in the last picture (or the last words) of it. What has changed since then decides whether the
//   next answer brings one (glimpse.js: differs()).

// How much has to be different before somebody is shown it without asking. 1 is one component more on the robot
const OFTEN = { often: 0.3, some: 3, none: Infinity };

export const newEyes = (vision = null) => ({ vision, pictures: 'some', asked: false, seen: null });

const YES = /^\s*(y|yes|true|1|can|sure|images?|pictures?)\b/i, NO = /^\s*(n|no|false|0|none|can'?t|cannot|text)\b/i;

// What somebody means by it. undefined: nothing was said, or nothing that can be understood
export function visionOf(given) {
  if (typeof given === 'boolean') return given;
  if (given === undefined || given === null || given === '') return undefined;
  if (NO.test(String(given))) return false;
  return YES.test(String(given)) ? true : undefined;
}

export const oftenOf = (given) => {
  const word = String(given ?? '').toLowerCase().trim();
  if (Object.hasOwn(OFTEN, word)) return word;
  return { always: 'often', every: 'often', all: 'often', more: 'often', sometimes: 'some', less: 'some', never: 'none', no: 'none', off: 'none' }[word];
};

// Asked once, before the bench is taken, and only when nothing was said about it
export const ASK = `One thing first, then the bench is yours: can you take in pictures?

It is a real question about you, not a courtesy. If you can, you get a picture of your work every so often, near the place that has changed, with what is new outlined and named, and you can look at any part, joint or wire from any side whenever you want.
If you can't, say no: everything here is then told to you in words and numbers, and drawn in letters where a shape matters. Nothing is out of your reach.

Call enter again, exactly as you did, with one word more:
  "vision": true or false
  "pictures": "often" after nearly every change, "some" once enough is new, "none" only when you ask (leave it out for "some")

You can change both at any time by calling enter again.`;

// Takes in what enter was told. → remarks for the agent
export function hear(agent, { vision, pictures }) {
  const { eyes } = agent, can = visionOf(vision), often = oftenOf(pictures), out = [];
  if (can !== undefined) eyes.vision = can;
  else if (vision !== undefined && vision !== null && vision !== '') out.push(`"vision" is true or false; "${String(vision).slice(0, 40)}" was taken for no answer.`);
  if (often) eyes.pictures = often;
  else if (pictures) out.push(`"pictures" is often, some or none; "${String(pictures).slice(0, 40)}" was taken for "${eyes.pictures}".`);
  if (often && often !== 'none' && eyes.vision === null) eyes.vision = true;      // nobody asks for pictures they can't see
  return out;
}

export function said(agent) {
  const { vision, pictures } = agent.eyes;
  if (vision === null) return 'You have not said whether you can take in pictures, so none are sent; you get words instead. enter {"vision": true} changes that.';
  if (!vision) return 'You get words, numbers and drawings in letters instead of pictures.';
  return { often: 'You get a picture after nearly every change.', some: 'You get a picture whenever enough is new.', none: 'You get pictures only when you ask: look, or "show": true with a change.' }[pictures];
}

export const sees = (agent) => agent.eyes.vision === true;

// For the workshop threads: how this agent wants to be shown what a change has done. show: what the call itself says about it
export const glanceOf = (agent, show) => ({ since: agent.eyes.seen, limit: OFTEN[agent.eyes.pictures], show, words: !sees(agent) });

// A picture of something by itself (a new part, the strip of a test): does it come along?
export const wants = (agent, show) => (show === undefined || show === null ? agent.eyes.pictures !== 'none' : !!show);

// The last door. Whoever has not said yes gets no picture, whatever made it and whichever way it came
export const through = (agent, pictures) => (sees(agent) ? (pictures ?? []).filter(Boolean) : []);

// What is known of a model by its program: the ones the app starts are not asked
export const eyesOf = (family, can) => Object.assign(newEyes(family === 'claude' || family === 'codex' ? true : !!can), { asked: true });
