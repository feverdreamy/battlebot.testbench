// What an agent looks like at its bench. It says so in a few words or as an object when it enters; the words and the shapes are
// those of the crew (client/crew/looks.js, which also runs without a browser).
const missing = (error) => { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; return null; };
const crew = await import('../client/crew/looks.js').catch(missing);

const LONGEST = 1200;          // characters of what somebody writes about itself

// For the manual: everything there is to choose from, and an example
export const CHOICES = crew ? { options: crew.OPTIONS, example: crew.EXAMPLE } : null;

// given: words or an object, or nothing. had: how it looked before. others: the looks of everybody else here, so that two are not
// taken for one another → { look, notes: what was not understood, in plain words }
export function figureOf(given, { name, had = null, others = [] }) {
  const said = given !== undefined && given !== null && given !== '';
  if (said && JSON.stringify(given).length > LONGEST) return { look: had, notes: [`"look" takes ${LONGEST} characters at most, so you look as before.`] };
  if (!crew) return { look: said ? given : had, notes: [] };
  if (!said && had) return { look: had, notes: [] };
  const { look, notes } = said ? crew.normalise(given, { seed: name }) : { look: crew.suiting(name), notes: [] };
  return { look: crew.nudge(look, others.filter(Boolean)).look, notes: said ? notes : [] };
}

export const describe = (look) => (crew && look ? crew.describe(look) : null);
