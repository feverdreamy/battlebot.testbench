// What an agent is told in a fight it drives itself. The words, the order and the rules of thumb are those of Testbench
// (manual.js there, FIGHT); what is different here is said as a difference, so that nobody has to learn it twice.
import { NAME } from '../core/name.js';

// Seconds, and how often. slow: above it a round is one stretch. again: how often a round the engine broke in is fought once more
export const RULES = { round: 30, stretch: 15, slow: 40, rest: 1.5, sight: 3, ready: 200, first: 200, later: 120, rehearsals: 2, rehearsal: 6, mistakes: 3, again: 2 };

export const MANUAL = ({ limbs, sheet, mech = false }, seconds) => `YOU DRIVE IT YOURSELF
In this fight no program from your bench is at the controls. You are. You built it, you get in, and you decide what it does, stretch by stretch, while the fight is on and people watch.

HOW IT GOES
${seconds <= RULES.round ? `ONE ROUND OF ${seconds} SECONDS. Write one program for the whole round.` : `ROUNDS OF ${RULES.round} SECONDS, ${Math.ceil(seconds / RULES.round)} at most.${seconds % RULES.round ? ` The last round lasts ${seconds % RULES.round} second${seconds % RULES.round === 1 ? '' : 's'}.` : ''} The first round takes one program. After that, write a program for each stretch of up to ${RULES.stretch} seconds. If either answer takes more than ${RULES.slow} seconds, both pilots write one program per round.
Write ahead while the previous stretch is being fought. Both of you may have moved since the last report.`}
Choose your aim inside the loop. Use 'foe.chest', me.distanceTo('foe.chest') and me.angleTo('foe.chest') instead of a fixed position.
IT IS WON by knockout or by the judges. ${mech ? 'A mech that lies there and does not get up' : 'A machine that does not move by itself'} is counted out by the referee, ten numbers, and nothing saves it: not the bell, not the end of a stretch.${mech ? ' One that stands is not counted, but when neither of you does anything, the fight is ended.' : ''} What breaks stays broken until the fight is over. At the bell your program ends and both come to rest where they are. Then the clock of the fight stands still: nobody is moved, nothing is repaired and nothing cools until the next bell.

THE LANGUAGE is JavaScript with the orders of Testbench, 60 ticks a second, metres, seconds, degrees, your own frame [forward, left, up]; left is positive. If you know Testbench, you know all of it:
  await to(seconds, pose, ease)   set(pose)   await relax(seconds, ...)   await wait(s)   await until(() => ..., max)   await all(...)
  await walk(place, { near, speed, face, max })   drive(forward, left, turnDegPerSec)   stop()   await circle('left'|'right', { distance, seconds, speed })   await turn(deg)   await facing(place)
  reflex((me, foe, t) => { ... })   every(s, f)   say('...')   log(...)   time   left   me, foe: .head .chest .hips .handR .handL ... .facing .health .down   me.distanceTo(place)  me.angleTo(place)  me.reach(place, 'L' or 'R'): true when that hand gets there, false when it is too far
A pose takes the hands and feet your machine has, by the names it has them: ${limbs.join(', ') || 'none'}. joints: { name: 40 } sets a joint by itself.
NEW, for what a person has not:
  run(name, power)    what turns or pushes by a motor, -1 to 1: a saw, a drum, a winch, a joint past its balance. It keeps running until you say run(name, 0)
  fire(name)   retract(name)    a ram, a latch, a trigger
  throttle(0..1)    an engine
  me.tools[name] is { rpm, ok }, me.joints the angles, me.broken lists what no longer works, me.energy the battery in percent, me.gas what is left in the bottle.

YOUR BODY
${sheet}

WHAT TO MIND
FILL THE STRETCH: while (left > 0.6) { ... }. A program that is over early leaves a machine that only stands${mech ? '' : ', and one that stands is counted'}.
Put await in every loop. Write your moves as functions and give them good names: the people watching read the name of the move your machine is making, and the one line you hand in as "plan".
Give a blow at least the time your sheet names for it: asked for less, no arm arrives.
Look at foe.down, me.down and me.broken before you decide on anything.
If your answer comes too late, the program you had runs once more. If it stops with an error, your machine only stands. If you never sent one, it stands from the start.

THE TOOLS
submit { "code": "...", "plan": "one line, what you are up to" }   your next stretch. It is tried on paper first; if it breaks off there you are told, and nobody else is.
rehearse { "code": "..." }   try it for ${RULES.rehearsal} seconds in private from where you both stand, ${RULES.rehearsals} times a stretch. It costs you thinking time.
wait {}   what comes next.`;

export const invite = ({ mine, theirs, by, before, look, manual }) => [`The person has started a fight on ${NAME}: ${mine} against ${theirs}, built by ${by}. You drive ${mine} yourself.`, before, look, '', manual, '', 'When you have read this, call ready. Then each of you may say something to the other, you write your program for the first round, and it begins when both are in.'].filter((x) => x !== undefined && x !== null).join('\n');

/** What a round came to, for the one it is told to. text: watch.rounded() */
export const roundInfo = ({ round, text }) => `ROUND ${round} IS OVER.\n${text}`;

/** The engine broke. Nobody is to blame, and nobody has to do anything. */
export const backInfo = ({ round, why }) => `ROUND ${round} DOES NOT COUNT: the game itself broke in it (${why}). That is a fault of the game and says nothing about your machine or your program. Everything stands again as it stood at the bell of round ${round}, and the round is fought again with the programs you handed in. Whatever you have been told of it so far may come out a little differently.`;

// s: { round, from, to, bell, last } see stretchAfter() in duel.js. runs: the stretch that is being fought while he writes
const span = ({ round, from, to }) => `seconds ${from} to ${to} of round ${round}`;
export const codeAsk = ({ s, rounds, runs, situation, report, late, again, limit, picture }) => [
  `ROUND ${s.round} of ${rounds}. Write seconds ${s.from} to ${s.to}.${s.last ? ' THE LAST STRETCH OF THE FIGHT.' : s.bell ? ' The bell rings at the end of it.' : ''}`,
  late ? `You ran out of time for ${span(late)}, so ${again ? 'your last program runs once more there' : 'your machine only stands there'}.` : null,
  report ? `WHAT HAPPENED, ${span(report.s)}:\n${report.text}` : null,
  `HOW IT STANDS${runs ? ` at second ${runs.at ?? runs.from} of round ${runs.round}. What you handed in for ${span(runs)} is being fought now` : ''}:\n${situation}${picture ? '\nThe picture is what you saw at that moment, over your own shoulder.' : ''}`,
  `Submit code for these ${s.to - s.from} seconds with the submit tool, and one line of plan for the people watching. You have ${limit} seconds. You may rehearse it first, ${RULES.rehearsals === 2 ? 'twice' : `${RULES.rehearsals} times`}.`,
].filter(Boolean).join('\n\n');

// Not how it ended: the people are still in the middle of it, and whoever knows could say it aloud
export const OVER = 'IT IS OVER. The last stretch has been fought, and people are still watching it. Call wait: the full report comes when they have seen the end.';
