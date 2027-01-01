// Fiddler. Beckons from out of reach, darts in, brings the large claw round, holds the saw to whatever the other one puts in its way, and is off again before the answer comes down.
// It could have a leg off anybody in the first ten seconds. It shows them what the claw can do first: the saw is for later.
const far = () => me.distanceTo('foe.chest');
const OUT = 1.1, CLAW = .55, SAW = .43;                                          // m from its chest: past the end of its arm; from where the claw strikes, and the saw
const LATE = 50;                                                                 // s: until then the saw stands still at its shell; from then on it runs and goes for the legs
const TUCKED = [.16, .24, .42];                                                  // the saw close to its own shell while the claw is at work
let way = pick([1, -1]), scared = 0, beckoned = 0;

// An arm goes up right over me: in a moment it comes down
reflex(() => { for (const n of ['handR', 'handL']) { const h = foe[n]; if (h && h.vel[2] > .8 && h[2] > foe.chest[2] && far() < .7) scared = time; } });
const safe = () => scared < time - .25;

const carry = (s = .35) => to(s, { handR: [.36, -.12, .36], handL: time < LATE ? TUCKED : [.3, .14, .4], hips: { turn: 0 } }, 'out');      // the claw before its face, as a crab does
const come = (d, s = .8) => walk('foe', { near: d, speed: s, max: 1.5 });
const leg = () => { const l = ['kneeL', 'kneeR'].filter((n) => foe[n]); return l.length ? `foe.${l.sort((a, b) => me.distanceTo(foe[a]) - me.distanceTo(foe[b]))[0]}` : 'foe.hips'; };
async function off(s = .5) { drive(-1, 0, 45 * way); await carry(.3); await wait(s); stop(); way = -way; }
async function beckon() {                                                        // what a fiddler crab does all day: come here, or go away
  for (let i = 0; i < 2 && far() > .9; i++) { await to(.4, { handR: [.2, -.2, .62], hips: { turn: 14 * way } }, 'smooth'); await to(.35, { handR: [.4, -.06, .38], hips: { turn: -6 * way } }, 'smooth'); }
  if (beckoned++ === 1) say('Closer. Closer.');
}
// The claw goes back over the shell by itself when it is told to strike: it only has to be there at the right distance
const there = async () => { await carry(.2); await walk('foe', { near: CLAW, speed: .8, max: 1.5, face: 'foe.chest' }); return far() < CLAW + .12; };
async function sweep(at) {                                                       // the trunk winds up to the right, and all of it comes round
  if (!await there()) return;
  await to(.3, { handR: at, hips: { turn: 25 } }, 'strike'); await wait(.1);
}
async function club(at) {                                                        // twice, with the saw's arm between: something always gets past a guard
  if (!await there()) return;
  await to(.3, { handR: at, hips: { turn: 10 } }, 'strike'); await to(.25, { handL: 'foe.chest' }, 'strike'); await to(.3, { handR: 'foe.chest' }, 'strike'); await wait(.1);
}
async function cut(at) {                                                         // right up to it, and the saw stays on as long as nothing comes down
  run('saw', 1); await to(.3, { handL: [.36, .1, .24], handR: [.06, -.34, .46], hips: { turn: -20 } }, 'out');
  await walk(at, { near: SAW, speed: .6, max: 1.4 });
  for (let t = 0; t < 1 && me.distanceTo(at) < SAW + .14 && safe(); t += .2) await to(.2, { handL: { at, offset: [0, rand(-.02, .02), rand(-.03, .03)] }, hips: { turn: -24 } }, 'smooth');
  run('saw', .4);
}
// a shield, a haft, a fist: what it holds out at least a hand's breadth in front of itself. If there is nothing, the breastplate
const held = () => { const c = far() - .12, l = ['handL', 'handR'].filter((n) => foe[n] && foe[n][2] > .3 && me.distanceTo(foe[n]) < c); return l.length ? `foe.${l.sort((a, b) => me.distanceTo(foe[a]) - me.distanceTo(foe[b]))[0]}` : 'foe.chest'; };

if (time > LATE) run('saw', .4);
await carry(.4);
while (left > .5) {
  if (me.down) { await wait(.3); continue; }
  const d = far(), aside = me.angleTo('foe.chest');
  if (foe.down) {                                                                // it stays off and waits behind its claw: nobody is run over here
    if (d < .85) await off(.35); else if (Math.abs(aside) > 25) await facing('foe'); else await beckon();
    await wait(.2); continue;
  }
  if (!safe() && d < .75 && rand(0, 1) < .5) { await off(.45); continue; }
  if (Math.abs(aside) > 30) { await facing('foe'); continue; }
  if (d > 1.7) { await come(1.4, 1.2); continue; }
  if (d > OUT + .15) { if (rand(0, 1) < .45) await beckon(); else await circle(way > 0 ? 'left' : 'right', { distance: 1.2, speed: .8, seconds: .8 }); await facing('foe'); await come(OUT); }
  const move = pick(time < LATE ? ['sweep', 'sweep', 'club', 'club'] : ['sweep', 'club', 'cut', 'cut', 'cut']);
  if (move === 'sweep') await sweep(foe.head && rand(0, 1) < .6 ? 'foe.head' : 'foe.chest');
  if (move === 'club') await club(held());
  if (move === 'cut') await cut(leg());
  await off(rand(.35, .7));
}
