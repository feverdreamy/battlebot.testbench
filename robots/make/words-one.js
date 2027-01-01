// Andiron. Plants its boots, takes the mace up beside its head and goes to meet the other one with it. Then it comes down. It is never in a hurry.
posture('ready');                                                                 // feet well apart, knees soft: the mace is heavy and so is what comes back
const near = (n) => (foe[n] ? me.distanceTo(foe[n]) : 9), far = () => me.distanceTo('foe.chest');
const low = () => foe.chest[2] < .45;
const parts = () => ['head', 'chest', 'handL', 'handR', 'kneeL', 'kneeR'].filter((n) => foe[n] && me.reach(`foe.${n}`, 'mace'));     // what of the other one is under the mace now
let told = false, blows = 0, patience = 0, high = false, side = 'right', gap = 0;

const shield = (s = .3) => to(s, { handL: low() ? [.27, .07, .44] : [.26, .05, .64], head: { look: 'foe.head' } }, 'smooth');
const rest = async () => { high = false; relax(.4, 'hips'); await to(.4, { handR: [.15, -.2, .56] }, 'smooth'); };          // the weight comes back over the feet before anything else happens
async function up() {                                                             // the mace beside its head, and there it stays
  if (high) return; high = true;
  await to(.5, { handR: [.1, -.14, .9], handL: low() ? [.27, .07, .44] : [.26, .05, .64], hips: { turn: -12 } }, 'smooth');
}
const free = () => (me.handR[2] < .42 ? to(.25, { handR: [.36, -.13, .42] }, 'out') : 0);             // a mace that came down past its mark hangs between its own shins: out to the front first, or it holds a leg
async function down(n) {                                                          // from above, close past its own head, with the weight of the trunk in it
  high = false; blows++;
  await to(.35, { handR: `foe.${n}`, hips: { turn: 12 } }, 'strike');
  if (blows % 4 === 2) say('Mine.');
}
async function across(n) {                                                        // from the side, hips first, into whatever it stands on or thinks with
  high = false; blows++;
  await to(.4, { handR: [.04, -.36, foe[n][2] > .5 ? .64 : .46], hips: { turn: -12 } }, 'out');
  await to(.35, { handR: `foe.${n}`, hips: { turn: 12 } }, 'strike');
}
const bash = () => to(.25, { handL: foe.head && rand(0, 1) < .5 ? 'foe.head' : 'foe.chest' }, 'strike');      // the shield first: behind it the mace has time to come
async function away(s) {                                                          // out from under what comes back, and round to the other one's open side
  high = false; await free();
  await to(.4, { handR: [.15, -.2, .56], handL: low() ? [.27, .07, .44] : [.26, .05, .64], hips: { turn: 0 } }, 'smooth');      // first the weight comes back over the feet, with the shield before it, and then they move
  if (far() < 1.4 * gap) await circle(side, { distance: 1.5 * gap, seconds: s });
  if (rand(0, 1) < .3) side = side === 'left' ? 'right' : 'left';
}
async function salute() {                                                         // the mace up in front of its face, and down again
  await to(.6, { handR: [.2, -.1, .84] }, 'smooth'); await wait(.35); await rest();
}

await shield(.4);
if (far() > 1.8) await salute();
while (left > .6) {
  if (me.down) { high = false; await wait(.3); continue; }
  if (foe.down) {                                                                 // it lies there: a step back and wait, that is the custom of the house
    if (high) await rest();
    if (far() < .7) await walk('foe', { near: .85, speed: .3, max: 1.5 });
    if (!told) { told = true; say('Up with you.'); await salute(); } else await wait(.3);
    continue;
  }
  told = false;
  if (Math.abs(me.angleTo('foe.chest')) > 25) { await facing('foe'); continue; }
  const d = far(), under = parts();
  if (under.length) {                                                             // something is close enough
    patience = 0; gap = Math.max(gap, d);
    const big = under.filter((n) => n === 'head' || n === 'chest'), n = big.length ? pick(big) : pick(under);
    if (blows % 3 === 2 && !high) await across(n);
    else { if (!high && far() < .9 * gap) await bash(); await down(n); }
    if (blows % 2 === 0 && parts().length) await bash();                            // only into something: a shield thrown at the air takes the feet along
    await away(rand(.6, 1.1)); continue;
  }
  if (d > 1.3) { if (high) await rest(); await shield(.2); await walk('foe', { near: 1.1, speed: .42, max: 1 }); continue; }
  await up();                                                                     // near enough to be worth it: let it come under
  if (patience++ < 1) { await wait(.2); continue; }
  await walk('foe', { face: 'foe.chest', max: .9 });                // no word how near: as near as the blow wants it
}
