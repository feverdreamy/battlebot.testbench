// What an agent is told about oil: pump, valve bank, hoses, rams, oil motors. Only in matches of the yard.

export const topic = 'oil';
export const title = 'oil: pump, valves, hoses, rams and oil motors (yard)';
export const yard = true;

const open = (core, test) => Object.values(core.COMPONENTS ?? {}).filter((c) => test(c) && !c.closed);
const area = (d) => (Math.PI / 4) * d * d;

function table(core) {
  const rams = open(core, (c) => c.spec?.group === 'ram').map(({ id, mass, spec: s }) => `   ${id}: ${mass} kg, stroke ${s.stroke} mm, pushes ${((area(s.bore) * s.bar) / 10000).toFixed(0)} kN${s.back === 0 ? ' and comes back by the weight on it' : ` and pulls ${((area(s.bore) - area(s.rod)) * s.bar / 10000).toFixed(0)}`} at ${s.bar} bar, takes ${(area(s.bore) * s.stroke * 1e-6).toFixed(2)} l`);
  const pumps = open(core, (c) => c.spec?.group === 'pump').map(({ id, mass, spec: s }) => `   ${id}: ${mass} kg, ${s.ccm} cm3 a turn, so ${(s.ccm * 1.5).toFixed(0)} l/min at 1,500 rpm, up to ${s.bar} bar, not over ${s.maxRpm} rpm`);
  const motors = open(core, (c) => c.spec?.group === 'oilmotor').map(({ id, mass, spec: s }) => `   ${id}: ${mass} kg, ${s.Nm} Nm at ${s.bar} bar, up to ${s.maxRpm} rpm`);
  return [...pumps, ...rams, ...motors].join('\n');
}

export function text({ core }) {
  return `OIL
${table(core) || '   (none in the store today)'}
A thumb-thick hose moves tonnes. Pressure makes force, litres a minute make speed: force in kN = bore in mm squared x bar / 12,700; mm a second = l/min x 21,200 / bore squared.

THE ROUND TRIP, every hose of it or the inspector stops you. Which section moves which ram follows from the hoses, as a controller follows from its wires.
   {from: 'oil.out', to: 'pump.in', awg: 'oil-12'}      tank to pump
   {from: 'pump.out', to: 'bank.P', awg: 'oil-12'}      pump to valve bank: the relief valve that saves the pump is in there
   {from: 'bank.T', to: 'oil.back', awg: 'oil-12'}      back to the tank
   {from: 'bank.A1', to: 'ram.A', awg: 'oil-12'} and {from: 'bank.B1', to: 'ram.B', awg: 'oil-12'}      A pushes out, B pulls in, both of the same section
   {from: 'rx.ch3', to: 'bank.s1', awg: 26}             the lead that moves the lever of section 1
   The pump needs a shaft that turns: {type: 'direct', from: 'eng', to: 'pump'} on the engine, or a belt or gears from any motor. An oil motor also needs a hose from drain to the tank.
Leave slack where a hose goes over a joint: the inspector says how much. Lay it on the inside of the arm.

WORKING IT. {type: 'ram', from: 'ram', to: 'boom', base, tip}, then set('boom', -1…1): how far the valve opens. All rams share what the pump gives, and the engine feels it: a heavy lift at idle stalls it, so open the throttle first. The lever in the middle locks the ram, and a load stays where it is. A worn ram lets it sink by itself, some mm a second.

WHAT BREAKS IT. A hose cut to a ram: its force is gone in a third of a second, the load comes down, and the oil lies on the floor, where nobody has grip. The line from the pump cut: what is up stays up, nothing moves any more. A pump that sucks air because the tank is empty gives nothing. A bent rod jams.
me.oil is { bar, l, C }, me.links.boom.at where the arm is. A program that sees l fall should shut the levers.`;
}
