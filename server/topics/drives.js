// What an agent is told about clutches and brakes that are worked by order, and in the yard about gearboxes and the differential too.

export const topic = 'gearbox';
export const title = 'clutches and brakes you work by order, flywheels; with an engine: gearbox and differential';

const open = (core, group) => Object.values(core.COMPONENTS ?? {}).filter((c) => c.spec?.group === group && !c.closed);

function table(core) {
  const boxes = open(core, 'gearbox').map(({ id, mass, spec: s }) => `   ${id}: ${mass} kg, ${s.ratios.map((r) => (r * (s.final ?? 1)).toFixed(1)).join(', ')} to 1 and ${(s.reverse * (s.final ?? 1)).toFixed(1)} backwards, takes ${s.Nm} Nm from the engine${s.diff ? ', with differential' : ''}`);
  const others = [...open(core, 'clutch').filter((c) => !c.spec.watts).map(({ id, mass, spec: s }) => `   ${id}: ${mass} kg, slips above ${s.Nm} Nm`), ...open(core, 'halfshaft').map(({ id, spec: s }) => `   ${id}: snaps at ${s.Nm} Nm, bends ${s.angle} degrees`)];
  return [...boxes, ...others].join('\n');
}

const rows = (core, group) => open(core, group).filter((c) => c.spec.watts).map(({ id, mass, spec: s }) => `   ${id}: ${s.Nm} Nm, shaft ${s.d} mm, ${s.od} x ${s.w} mm, ${mass} kg, ${s.watts} W, acts in ${s.ms} ms${s.brake?.shut ? ', shut without current' : ''}`);

/** The page for machines of every size: a clutch and a brake with a coil. */
function byOrder(core) {
  const [clutches, brakes] = [rows(core, 'clutch'), rows(core, 'brake')]; if (!clutches.length && !brakes.length) return '';
  return `CLUTCH AND BRAKE BY ORDER
${[...clutches, ...brakes].join('\n')}
A CLUTCH joins two shafts when you say so. A wheel behind it keeps its speed while the wheels of the machine fight for grip, and gives in a tenth of a second what its motor took seconds to put in.
drives {"grab": {"type": "clutch", "from": "fly", "to": "lay", "use": "clutch"}}      from: a link or a motor, to: a link, use: the item
A BRAKE holds a shaft against the frame: a disc that stands within a second, an arm that stays where it is.
drives {"stop": {"type": "brake", "use": "brake", "to": "fly"}}
   set('grab', 0…1) how hard it is pressed, given again every tick. fire('grab') is 1 for this tick. No order, no current, no signal: open. brake-hold-… is the other way round: springs shut it, and it opens while it gets current and an order of 1.
WHERE IT SITS. The item stands still: bolts through its flange into the plate that carries the shafts, and it stays on that link (mostly the frame). One shaft ends in it from each side, each at least a fifth of its length in, and they must not touch. Each shaft has bearings of its own. No gears are in it: put a gear, belt or chain drive behind it.
WIRES. power: two leads from the battery side of the machine, 20 AWG for the small ones. signal: a servo lead from a channel of the receiver.
WHAT IT DOES. While the two sides turn at different speeds it slips with the torque in its name, on both. Together they end at I1 x w / (I1 + I2), and the rest of the energy is heat in its lining: half of it when both weigh the same, nearly all of it when a small wheel is let loose on a heavy arm. So put gears between it and what is heavy: at N:1 an arm of I feels like I / N2. For an arm that throws 13 kg from 0.35 m (1.6 kg m2) and a wheel of 0.005 kg m2 that is 15:1 to 20:1.
   A crank and a rod do the last step well: they start the arm softly, end its way by themselves and bring it home again. Open the clutch before the arm is at the end of its way.
   Let the crank rest with the arm down and crank and rod in one line. Then weight on the arm cannot turn it, and the clutch starts with next to nothing to move.
   Run the wheel no faster than the throw needs: about 300 J put 11 kg a metre up. A throw that meets nothing throws your own machine, so look before you shut the clutch (a sensor-distance along the arm).
IT WEARS. Above 250 C it holds less, above 320 C it chars and never holds as much again, at 450 C it is burnt out and passes nothing on. inspect works out speed, time and heat for your wheel, and says so when the weight or the motor behind it is more than it holds. Letting it slip for seconds is what kills it.
   me.clutches.grab {shut 0…1, slips rpm between its halves, C, ok}. A brake shows in me.links.fly.rpm.`;
}

export function text(app) {
  const all = byOrder(app.core);
  return app.yard ? `${all ? `${all}\n\n\n` : ''}${withEngine(app.core)}` : all || 'No clutch and no brake that is worked by order is in the store today.';
}

function withEngine(core) {
  return `FROM THE ENGINE TO THE WHEELS
${table(core) || '   (none in the store today)'}
{type: 'gearbox', from: 'eng', use: 'box', by: ['plate', 'half_l', 'half_r'], to: ['wheel_l', 'wheel_r'], auto: true}
The engine, the clutch and the gearbox are bolted end to end, bell on bell, in one line. One half shaft goes from each side of the gearbox into the hub of a wheel. Two wheels in to: is what the differential is for.

DRIVING WITH auto. set('go', -1…1): the sign is the way, the size the throttle. It lets the clutch in by itself between 1.4 and 3.5 times idling speed, opens it below 1.2, and shifts in a quarter of a second without pull. Changing from forwards to backwards takes 0.6 s and brakes first. If your program only gives orders to the wheels, the gearbox makes them into throttle and one brake.
WITHOUT auto you do it: set('go', 0…1) throttle, set('go.clutch', 0…1) where 1 is closed, set('go.gear', -1, 0, 1, 2…).

THE DIFFERENTIAL gives both wheels the same twist and lets them turn as they like. That is why it goes round corners, and why it is helpless with one wheel in the air or on oil: the other gets no more than 5 % of the pull. Hold the one that spins with its brake and the other gets everything. The same trick steers: brake left, turn left.

THE CLUTCH slips before teeth break. Pushing against a wall at full throttle it smells after 8 s and is burnt after 13; let go for some seconds and it cools. me.engines.eng.gear and rpm tell you: revs high and no movement is a slipping clutch.

BRAKES. {type: 'brake', use: 'hub_l', to: 'wheel_l'}, set('stop_l', 0…1). A brake that holds without current: start: 'closed', and 1 lets go. A CLUTCH of its own, {type: 'clutch', from: 'motor or link', use: 'cl', to: 'drum', ratio: 6, start: 'open'}, lets a heavy drum go on turning when its motor is stopped, and takes the knock of a hit: it slips above its Nm.

A shaft that is geared to another one by two ways can't turn. Drives make a tree.`;
}
