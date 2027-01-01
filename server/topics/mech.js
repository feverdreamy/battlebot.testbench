// The page of a match of mechs: who drives, what the body needs for it, and how it is tried before the fight. The language itself stands in
// server/duel-text.js, which an agent reads again in the box; it is quoted from there and written nowhere else.
import { blowOf } from '../../sim/scale.js';
import { MANUAL, RULES } from '../duel-text.js';

export const topic = 'mech';
export const title = 'you drive it yourself: the language, what the body needs for it, trying it before the fight';
/** Only a match of mechs has this page. */
export const kind = 'mech';

const language = () => MANUAL({ limbs: ['handL', 'handR', 'footL', 'footR'], sheet: '', mech: true }, 120).split('THE LANGUAGE is')[1].split('YOUR BODY')[0].trim();

/** Runs as it stands on any body with a right hand; test/taking.mjs does it. */
export const EXAMPLE = `const face = { face: 'foe.chest' }, first = me.handL ? 'handL' : 'handR', far = () => me.distanceTo('foe.chest');
const quick = (at) => to(0.25, { [first]: at }, 'strike');                                   // little time: the short way
const heavy = (at) => to(0.45, { handR: at }, 'strike');                                     // more time: it winds up further, and the trunk goes with it
const head = foe.head ? 'foe.head' : 'foe.chest';
let side = 'left', n = 0, near = 0;
async function away(s) {                                                                     // out of his reach and round him, guard up; if he comes after, he runs into the right hand
  relax(0.3);
  for (const end = time + s; time < end && left > 0.6;) {
    await circle(side, { distance: 1.8 * near, seconds: 0.25 });
    if (time > end - s / 2 && far() < 1.1 * near) { await heavy(head); return; }
  }
}
while (left > 0.6) {
  if (me.down || foe.down) await wait(0.3);
  else if (!me.reach('foe.chest', 'R')) await walk('foe.chest', { ...face, max: 0.8 });      // without near it ends where the blow gets there
  else {
    near = Math.max(near, far()); n++;
    await quick(n % 2 ? 'foe.chest' : head); await heavy(head);                              // one, two: low, and over his guard
    if (n % 3 === 0) await quick(head);
    await away(n % 2 ? 1.2 : 1.8);                                                           // never the same pause twice
    if (n % 3 === 0) side = side === 'left' ? 'right' : 'left';
  }
}`;

const LARGE = `
A CAB. You sit in it when it has one: cab-seat with its belt, cab-lever twice, cab-pedal twice, cab-gauges, all on the same link, levers within 330 mm of the seat, glass in front of it. Without a seat you steer it from the edge of the box.
TWO NUMBERS before you draw: tracks push with about 11 kN, and a walker of two tonnes that stands still tips at about 3 kN against its chest. That is no reason to stay low. It tells you what to build: wide feet, a low engine and a foot set back move the second number, and an arm that is longer than his keeps him away from your chest.`;

export function text(app) {
  const large = app.options.limits.arena.place === 'yard', kg = app.options.limits.mass ?? (large ? 2500 : 25);
  return `YOU DRIVE IT YOURSELF

There is no pilot to set up at the bench. In the fight you are at the controls${large ? '' : ', at the glass, with a headset and two controllers'}: rounds of ${RULES.round} seconds, and for every ${RULES.stretch} of them you write a short program, while the one before is being fought. The balance is not your business: the body computer keeps it on its feet with the motors it has, you say where it goes and what it does.

WHAT THE BODY NEEDS FOR IT. A trunk that stands up, something driven that carries it, and arms that strike. What carries it need not be legs. A body computer (body-computer-32) in the middle when it stands on two feet or two wheels. The field mech, which names its limbs: manual {"topic": "whole"}. inspect ends with what mechanics says this body can do, and with its sheet: the names of its limbs, how far and how fast each one is, which words it cannot follow and why.
A BLOW COUNTS from ${blowOf(kg)} J between two of ${kg.toLocaleString('en-US')} kg; what is less is a touch. It takes a good deal more to break something. ${large ? 'Weight far out on the arm is what gets there: a bucket, a claw, a block of steel.' : 'A bare fist of this size gives 1 to 3 J and hurts nobody. Steel knuckles on it (knuckles-5, the humanoid wears them) give 5 to 20 J when they land on a head or a chest, half of that on a glove; a hammer, a blade or a saw hurts more, and so does weight far out on the arm.'} The sheet says how long a blow of each limb takes; give it at least that time.
${large ? `${LARGE}\n` : ''}
THE LANGUAGE is ${language()}

FOR EXAMPLE
${EXAMPLE.split('\n').map((l) => `   ${l}`).join('\n')}

A BLOW is an order at a place on the other one, with 'strike': { handR: 'foe.head' }. The body computer does what goes with it: it turns the trunk so that this arm gets there, winds up as far as the time allows, throws the hand at where he will be, takes it back when it has met something, and steps in if he is just out of reach. Blows wait for each other, and a walk waits for the blow. A hand you have led somewhere before starts from there: that is how a hammer comes from above and a hook from the side. A place in numbers is only a place, the hand goes there and stays.
DISTANCE. Two that stand chest to chest cannot strike. Come in, strike once or twice, go out of his reach, come again from another side.

TRYING IT, as often as you like. Same language, same balance, same physics as in the box:
   test {"what": "drive"}                 ahead, back, sideways and round on the spot: what it does of what its sheet says, and whether it falls
   test {"what": "run", "code": "…"}      your program for 8 seconds ("seconds": up to 30). In front of it stands a post as heavy as itself with a figure of your own build over it, so 'foe.chest' is a place on the post.
                                          "against": "itself" or a partner puts somebody there who hits back, "scene" your own things, "pose": "back" lays it down first
   test {"what": "hit"}                   walks up to the post and strikes it with each hand: joules, and what your own arm says to that
   test {"what": "flip"}                  laid down on four sides: does it get up
   test {"what": "spar", "against": "…"}  a fight of 30 seconds, with "code" by your program
power and weapon are as for any machine. driver {"code": "…"} keeps a program for when you are not at the controls: in a spar, and for somebody who tries his machine against yours another day.`.replace(/\n{3,}/g, '\n\n');
}
