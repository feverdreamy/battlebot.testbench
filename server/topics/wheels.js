// What an agent is told about tyres, brakes, springs, tracks and the concrete floor. Only in a match in the yard.
import { tyreOf, sinkOf, squash, rideOf } from '../../core/tyre.js';
import { crackLoad, SLAB } from '../../core/slab.js';

const kN = (N) => (N / 1000).toFixed(N < 9500 ? 1 : 0);
const mm = (m) => Math.round(1000 * m);

/** One line for each tyre there is: what it gives under what it is made for, and from what height it goes through to the rim. */
function table(core) {
  const rows = Object.values(core.COMPONENTS ?? {}).filter((c) => c.kind === 'wheel' && c.spec?.tyre && typeof c.spec.tyre === 'object');
  return rows.map((c) => {
    const t = tyreOf(c), ride = rideOf(t, t.carry / 9.81);
    const air = t.kind === 'air' ? `${t.bar} bar` : t.kind;
    return `   ${c.id}: ${mm(2 * t.r)} x ${mm(t.w)} mm, ${air}, carries ${kN(t.carry)} kN and gives ${mm(sinkOf(t, t.carry))} mm under that, ${Math.round(squash(t, 1e-4).k / 1000)} N/mm. Through to the rim when it falls ${mm(ride.throughFrom)} mm. Grip ${t.grip}`;
  }).join('\n');
}

export const topic = 'wheels';
export const title = 'tyres that give, brakes, springs, tracks, the concrete floor (machines from 100 kg)';
export const yard = true;                   // only in matches of the yard

export function text({ core }) {
  const rows = table(core);
  return `WHEELS UNDER A BIG MACHINE
From 100 kg up a tyre is a spring. Below that everything rolls on hard wheels and nothing of this matters.
${rows ? `\n${rows}\n` : ''}
SOFT. An air tyre has next to no damping: without springs and dampers a machine goes on bouncing at 3 to 4 a second after every landing. It rolls outwards in a turn and squats when it pulls, more the higher its weight sits. Grip falls a little with load: twice the weight on one wheel is 8 % less grip there, so four evenly loaded wheels hold better than two.
Rubber has to be dragged a little before it holds: most grip comes at about 15 % slip. A wheel that spins or is locked has a quarter less, and none left over for steering.
Solid rubber cannot burst and gives a tenth as much: every knock goes on into the axle.

BROKEN. A tooth through the tread lets the air out: a hole of 10 cm2 in a third of a second, with a bang. On a flat tyre the machine leans to that corner and pulls to that side, grip is half, and after about 20 m the tyre is off the rim. Then steel runs on concrete, grip 0.35. me.links.wheel_l.flat says it. Guards over the tyres are worth their weight. Falling through to the rim cuts a tyre as well.

BRAKES. {type: 'brake', use: 'hub_l', to: 'wheel_l'}, order 0…1. The disc holds what its row says, the oil takes 0.06 s. The tyre is the limit: more than grip x load x radius only locks the wheel. One braked wheel turns the machine about it: with an open differential the other one then gets all the push. That needs two wheels and a nose that slides on plastic: a ton turns 90 degrees in about a second that way. Four wheels that all point ahead hardly turn at all, so give the front ones kingpins, a hinge link each with its axis up, 30 to 35 degrees either way. A brake that has stopped a car ten times in a row is 200 K hotter; from about 370 °C on it holds less.

SPRINGS. Hang the wheel's carrier on a hinge or slide link and put a spring drive with a damper across it: {type: 'spring', from: 'coil', to: 'arm_l', base, tip}. For 400 kg on a wheel take 40 to 50 N/mm and 2,500 N s/m, and leave 80 mm of travel. Softer leans and hits its stops, harder hops.

TRACKS. {type: 'track', use: 'track_l', to: 'sprocket_l', by: ['r1', 'r2', 'r3', 'r4', 'idler_l']}: the band lies round all of them, the idler last. A track motor carries the teeth itself: put a cover disc on its hub, link: 'sprocket_l', with links: {sprocket_l: {on: 'frame', type: 'spin', at: the middle of the teeth, axis: [0, 1, 0]}}, and turn it with {type: 'direct', from: 'final_l', to: 'sprocket_l'}. The bought band goes round it, rollers and an idler of 332 mm whose axle is 1,175 mm away; where it does not fit you are told how far to move the idler. drive: [throttle, turn] works as with wheels. Turning on the spot drags every roller sideways: it takes grip x weight x length / 4 of twist, so a short wide machine turns easily and a long narrow one not at all. When the band is cut or an end wheel is gone, that side stands still.

THE FLOOR. ${mm(SLAB.thick)} mm of concrete on gravel. It cracks under ${Math.round(crackLoad() / 1000)} kN on a hand's breadth, which is a car that comes down on one corner, and steel corners knock chips out of it. That costs you nothing but the blow. Oil on it leaves a quarter of the grip, and a wheel carries it along for some metres. The four blocks weigh 2 t each and nothing holds them: hide behind them, or push them.`;
}


