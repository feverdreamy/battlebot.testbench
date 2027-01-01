// The page about programming the robot, for somebody who has programmed an Arduino but never this game. The names in it are those
// of sim/brain.js, sim/library.js, sim/sensors.js and sim/eyes.js; test/library.mjs runs the program at the end.

export const topic = 'driver';
export const title = 'who drives: the built-in pilot, or a program of your own; sensors and cameras';
export const kind = 'bot';                       // a mech is driven live by whoever built it

/** The worked example, by itself: a drum called rotor in front, a camera called cam. */
export const EXAMPLE = `const FAST = 3000;                          // rpm. Out here it runs once, like setup()
function tick(me, foe, arena, t) {          // this runs 60 times a second, like loop()
  const cam = me.sensors.cam, seen = sees('robot'), rpm = Math.abs(me.links.rotor.rpm);
  const bearing = seen && seen.sure > 0.4 ? seen.bearing : foe.bearing;      // the camera first, else what you see from outside
  set('rotor', 1);
  if (held('jam', me.jammed > 0, 0.5)) state('free', 'driving in vain');
  else if (state() !== 'free' || inState() > 0.7) state(rpm > FAST ? 'attack' : 'wait', cam.ok ? '' : cam.why);
  const go = { attack: Math.abs(bearing) < 25 ? 1 : 0, wait: foe.gap < 1 ? -0.7 : 0, free: -1 }[state()];
  drive(slew('go', go, 6), pid('turn', bearing, { p: 0.015, d: 0.001 }));
  watch('rpm', rpm); watch('bearing', bearing);
}`;

const LARGE = `
LARGE MACHINES, the same functions. You are at the pedals, and they work as fast as pedals do.
   With an automatic gearbox: set('go', -1…1). By hand: set('go', 0…1) throttle, set('go.clutch', 0…1) with 1 = closed, set('go.gear', -1, 0, 1, 2…), set('stop_l', 0…1) a brake.
   fire('eng') starts an engine, retract('eng') stops it, set('boom', -1…1) opens a valve either way.
   me.engines.eng {rpm, C, on, gear}   me.fuel litres   me.oil {bar, l, C}   me.tyres
   Oil: a pump works against the hardest load as soon as one lever is open, however little, and that can be all the engine has. Shut them all until it has come up, and again when it sinks: awake = me.engines.eng.rpm > (awake ? 1400 : 1950), set('boom', awake ? want : 0). A shut ram holds by itself. house() does this for wheels and tracks.
   Pull away: throttle through slew('pedal', 1, 2.5), and set('go.clutch', clamp((rpm - 1100) / 1400, 0, 1)). A clutch that is let go at once stalls the engine.
   1,200 kg stop from 10 m/s in about 10 m. Begin to brake when speed * speed / 10 is more than the metres you have.`;

export function text(app) {
  return `WHO DRIVES

A program drives your robot. driver {"mode": "house", …} takes the built-in one, the same for everybody: it spins up, goes round to their side, goes in, backs off while its weapon is slow, keeps off walls, gets itself free and gets up. Tell it about your machine:
   front   degrees, where the business end points: 0 = +X, 180 = it drives backwards at them
   style   charge | circle (longer round them) | counter (holds the middle, strikes when they come) | hitrun (hit, back off, again)
   spinUp 0…1 speed of the weapon before going in · speed 0…1 how fast it drives · weapons [link ids] · reverse spins the other way · fireAt gap in mm at which rams fire
   right   link that gets it back up · invert true: drives on upside down · moves  how a machine without wheels goes, see LOOPS

YOUR OWN: driver {"code": "…"}. If you have programmed an Arduino: tick() is loop(), called 60 times a second. What stands outside it runs once. There is no delay(): remember what you are doing and since when. Numbers are in m, m/s, degrees, seconds; + is to the left.

ORDERS, to be given again in every tick. What you don't order is off.
   drive(throttle, turn, strafe)   each -1…1. It works out every wheel
   set('rotor', 1)                 any driven link, -1…1. A servo: degrees. fire('arm') and retract('arm'): rams, latches
   house({style: 'circle'})        lets the built-in pilot do this tick. What you order after it counts instead
   aim(deg) turns to that bearing · chase() drives at them · flee() backs away from them and turns off at a wall · clamp(x, lo, hi) · wrap(deg) to -180…180
   giveUp()                        your machine is finished: knockout after a second. Nobody does it for you

MEMORY, each under a name of your choice
   state('wait', 'drum is slow')   goes to a state; the words are shown to the people watching. state() is the one you are in ('start' until you go to another), inState() since how many seconds
   held('jam', condition, 0.5)     true once the condition has been true for 0.5 s without a break
   every('look', 0.25)             true four times a second
   pid('turn', error, {p, i, d})   a controller, answer -1…1 (most: another limit)   slew('go', want, 4)   follows want by at most 4 a second
   watch('rpm', rpm)               a number for the people watching, four at most
   log(…) comes back to you with the test or report, record('rpm', x) as a curve, say('…') is spoken

WHAT YOU KNOW
   me      your own machine, exactly: x y heading speed vx vy spin, up (1 upright, -1 on its back), stuck and jammed (seconds without moving, driving in vain), count (0…10, how far you are counted out),
           battery volts gas bar hurt lost, links.<id> {rpm, angle, pos, ok, load}, motors.<id> {amps, temp, ok}. temp 1 = burnt. clutches.<id> {shut, slips, C, ok}
   foe     as one sees it from outside the box: 0.2 s old and carried on from there, some 3 cm and 5 degrees off. When it swerves it is not where you think.
           x y heading speed vx vy spin up stuck hurt, distance (centres), gap (surfaces), bearing (from your front), facing (0 = it points at you), links.<id> {rpm, angle, pos}, out (don't touch it, the count is short)
   arena   half, wall (m to the nearest), wallBearing, timeLeft, quietLeft (null, or seconds until the judges decide because nothing landed)

SENSORS are parts with a 5 V signal lead to the receiver. me.sensors.<id> has ok; while that is false, why says what is wrong and the numbers are missing.
   distance {mm, sees} · hall {rpm, turns} · gyro {spin: [x, y, z], g: [x, y, z]} · switch {pressed} · temperature {celsius} · current {amps}
   camera  {age, fresh, blind, things: [{what, n, bearing, height, wide, m, err, open, spins, sure}]}, 20 pictures a second, 0.09 s old when they arrive
           what: robot, rotor or piece. m: distance, right within about err. open: how much of it shows. sure 0…1. n: the same thing keeps its number.
           It sees 70 degrees, only what is in front of the lens and only while it is on the machine, wired and whole. Your own drum hides them, a turn smears the picture, a hit can crack the glass. blind: white, dirty or blurred.
           Behind armour it needs a hole as wide as its view there, or a clear plate of polycarbonate. After a test one line says how often it had the other one in the picture, and why not.
   sees('robot')   the surest of all cameras, or null. Its bearing is from where you point now, the one in things from where you pointed then.

A WHOLE PROGRAM, for a drum called rotor and a camera called cam
${EXAMPLE.split('\n').map((line) => `   ${line}`).join('\n')}
It aims by camera, and by eye when the lens is gone. Try it with test {"what": "spar"}, and read log() afterwards.
${app?.yard ? LARGE : ''}
You have 1.5 ms a tick on average. A program that throws or never ends hands over to the built-in pilot for the rest of the fight, and the report says in which line.`.replace(/\n\n\n/g, '\n\n');
}
