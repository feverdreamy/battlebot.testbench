// What an agent is told about combustion engines, their fuel, water, starter and exhaust. Only in matches of the yard.

export const topic = 'engine';
export const title = 'petrol and diesel engines: fuel, cooling, starting, stalling (yard)';
export const yard = true;

const rowsOf = (core, group) => Object.values(core.COMPONENTS ?? {}).filter((c) => c.spec?.group === group && !c.closed);

/** One line for each engine that is for sale, with what it does best. */
function table(core) {
  return rowsOf(core, 'engine').map((c) => {
    const { curve, idle, maxRpm, fuel, waterKW } = c.spec;
    const strong = curve.reduce((a, b) => (b[1] > a[1] ? b : a));
    const kW = curve.map(([rpm, Nm]) => [rpm, (rpm * Nm * Math.PI) / 30000]).reduce((a, b) => (b[1] > a[1] ? b : a));
    return `   ${c.id}: ${fuel}, ${c.mass} kg, ${strong[1]} Nm at ${strong[0]} rpm, ${kW[1].toFixed(0)} kW at ${kW[0]}, idles at ${idle}, not over ${maxRpm ?? curve.at(-1)[0]}, ${waterKW} kW into its water`;
  }).join('\n');
}

export function text({ core }) {
  const rows = table(core);
  return `COMBUSTION ENGINES
${rows || '   (none in the store today)'}
An engine gives nothing standing still. It has to be started, kept above its idling speed, fed and cooled. In return it has more power for its weight than any battery.

EVERYTHING IT NEEDS, or the inspector stops you
   Held:      bolted by its feet or its bell to the frame. It turns round its own shaft with the torque it gives.
   Fuel:      {from: 'tank.out', to: 'eng.fuel', awg: 'fuel-8'}, the right fuel in the tank. A match takes less than two litres.
   Water:     {from: 'eng.water_out', to: 'rad.in', awg: 'water-20'} and {from: 'rad.out', to: 'eng.water_in', awg: 'water-20'}. The fan wants 12 V.
   Starting:  a starter bolted to its bell, {from: 'link.out', to: 'starter.leads', awg: '35mm2'}: it draws 400 A for half a second. Every cable from the battery on has to be that thick.
   Exhaust:   bolted to the manifold. When it is knocked off, hoses and cables within 150 mm of the port burn through, the nearest in about 5 s at full throttle.
   Throttle:  a signal lead {from: 'rx.ch1', to: 'eng.throttle'}.
   Work:      a gearbox for wheels (topic gearbox), or a pump, a belt or gears on its shaft.

HOW IT BEHAVES. It breathes in only what the throttle lets through, 0.1 s late. At idle a petrol engine has next to nothing to spare: let a clutch in with a jerk there and it stalls in a twentieth of a second. With auto on it starts again by itself after a second, as long as battery and starter live. A diesel has a governor: it holds its speed until you ask for more than it has, then it dies too.

WHAT BREAKS IT, AND HOW LONG IT TAKES
   Hole of 20 mm2 in the radiator: weaker after 48 s, stuck for good after 3 minutes. 400 mm2: 25 s and 2.5 minutes. A water hose cut through: empty in 5 s.
   Fuel line torn: it runs on what is in the line, just under a second. A hole in the tank empties it down to the hole.
   Starter cable or battery gone: it goes on running, but the next time it stalls it stays off.
   So: radiator behind steel, hoses short and away from the skin, tank low and in the middle.
me.engines.eng is { rpm, C, on, gear }, me.fuel the litres left. fire('eng') starts it, retract('eng') stops it. set('eng', 0…1) is its throttle when no gearbox hangs on it.`;
}
