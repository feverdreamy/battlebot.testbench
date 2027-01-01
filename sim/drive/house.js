// What a mech does when nobody drives it: a house machine without a program of its own, and whatever is tried at the bench without one.
// It boxes with whatever hands it has: guard up and round him out of his reach, a step that is only meant to look like one, in, one two, out again. Some come, some
// let the other one come and meet him; which of the two it is today is drawn by lot. In the language of words.js.
export const HOUSE = `const hands = ['handL', 'handR'].filter((h) => me[h]), one = hands[0], two = hands[1] ?? hands[0], far = () => me.distanceTo('foe.chest'), face = { face: 'foe.chest' };
const waits = rand(0, 1) < 0.5 ? rand(0.8, 1.3) : rand(0.2, 0.5);                        // s it stays outside: one lets him come, one comes
let near = 0, side = pick(['left', 'right']), n = 0;
const gets = () => hands.length > 0 && me.reach('foe.chest', one.at(-1));
const head = () => (foe.head ? 'foe.head' : 'foe.chest');
// One of his fists is on its way, or not back yet: that is when he stands open
const open = () => ['handL', 'handR'].some((h) => foe[h] && (Math.hypot(foe[h][0] - foe.chest[0], foe[h][1] - foe.chest[1]) > 0.75 * near || foe[h][2] < foe.chest[2] - 0.1 || foe[h].vel[2] > 1.5));
const jab = (at) => to(0.25, { [one]: at }, 'strike');
const cross = (at) => to(0.45, { [two]: at }, 'strike');
const out = async () => {                                                               // back out of his reach, off his line, the guard up
  relax(0.3);                                                                           // no faster than it keeps its feet
  for (const end = time + 0.9; time < end && far() < 1.55 * near;) await circle(side, { distance: 1.8 * near, seconds: 0.2 });
};
const after = async () => { if (!gets()) await walk('foe.chest', { ...face, max: 0.4 }); };         // he gives way: a step after him, and the next one
const feint = async () => { drive(0.4, 0); await wait(0.25); drive(-0.4, 0); await wait(0.3); stop(); };
const round = async (s) => {                                                            // round him at a distance; whoever comes in meanwhile runs into the right hand
  for (const end = time + s; time < end && left > 0.6;) {
    await circle(side, { distance: 1.8 * near, speed: 0.5, seconds: 0.25 });
    if (gets() && (far() < 1.1 * near || open())) { stop(); await cross(head()); await out(); return; }
  }
};
while (left > 0.6) {
  if (me.down) await wait(0.3);
  else if (Math.abs(me.angleTo('foe.chest')) > 40) await facing('foe.chest');
  else if (foe.down) { if (near && far() < 1.6 * near) await out(); else await wait(0.3); }
  else if (!gets()) await walk('foe.chest', { ...face, max: 0.8 });                     // without a word how near: up to where the blow gets there
  else {
    near = Math.max(near, far()); n++;
    if (n % 3 === 1) { await jab('foe.chest'); await after(); await cross(head()); }             // low, and over his guard: from above the weight of the arm goes with it
    if (n % 3 === 2) { await jab(head()); await cross(head()); await after(); await jab('foe.chest'); }
    if (n % 3 === 0) { await cross(head()); await after(); await jab(head()); }
    await out();
    if (rand(0, 1) < 0.35) side = side === 'left' ? 'right' : 'left';
    await round(waits * rand(0.7, 1.3));
    if (rand(0, 1) < 0.35) await feint();
  }
}`;
