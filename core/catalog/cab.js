/*
 * What a machine needs to be driven from the inside: a seat with its belt, two levers, pedals, gauges.
 *
 *   CAB           rows for the store
 *   cabFrom()     → design.cab, made whole from the parts that are really there: whoever screws a seat and two levers into a machine has a cab,
 *                 without measuring anything. What the design says itself stands.
 *
 * A horn is not here: 'air-horn' stands on the shelf of the looks, and it is the same horn.
 */
import { FORMS } from './forms/index.js';
import * as cab from './forms/cab.js';
import { component } from './build.js';

for (const [id, form] of Object.entries(cab)) if (typeof form?.build === 'function') FORMS[id] = form;

const S355 = 'steel-s355', row = (def) => ({ ...component({ kind: 'cab', material: S355, shock: 3000, classes: ['heavy'], ...def }), yard: true, suits: [80, 3000], wear: def.spec.wear ?? 0, does: def.does, needs: [], mounts: FORMS[def.shape.form].mounts(def.shape), hold: [] });

export const CAB = [
  row({ id: 'cab-seat', name: 'Seat out of a small digger, with its belt', price: 45, mass: 11.5, tough: 900, hollow: 'springs and foam under the cover', does: 'seat chair pilot cab belt sit driver',
    say: 'Where the pilot sits. The belt holds it when the machine goes over. A machine without a seat is steered from the edge of the box.', spec: { group: 'seat', high: 130, wear: 0.3 }, shape: { form: 'cabseat', w: 360, d: 380, h: 130, back: 330 } }),
  row({ id: 'cab-lever', name: 'Lever with a trigger, 225 mm', price: 28, mass: 1.7, tough: 160, does: 'lever joystick control pilot cab valve', say: 'Leans four ways, turns and has a trigger. The pilot holds one in each hand; it goes the way the valves open. Within 330 mm of the seat.',
    spec: { group: 'lever', wear: 0.2 }, shape: { form: 'cablever', long: 225 } }),
  row({ id: 'cab-pedal', name: 'Pedal that tips both ways', price: 14, mass: 1.3, tough: 160, does: 'pedal foot control pilot cab', say: 'One for each foot or track.', spec: { group: 'pedal', wear: 0.3 }, shape: { form: 'cabpedal', w: 84, l: 150 } }),
  row({ id: 'cab-gauges', name: 'Gauges in their box: oil, revolutions, heat', price: 22, mass: 1.4, tough: 60, does: 'gauge dial instrument panel cab pilot', say: 'What the pilot reads while it drives: bar of oil, engine speed, degrees of the water, and how much oil is left.',
    spec: { group: 'gauges', wear: 0.2 }, shape: { form: 'cabgauges', w: 372, h: 124, d: 58 } }),
];

/**
 * items: [{ id, use, link, group, spot(p) → a point of the part in the frame of the design, mm }]. Gives back what client/show/cab.js wants, or null when there is no seat.
 * on: which item is what, so that the page moves the lever that is there and draws none of its own.
 */
export function cabFrom(given, items) {
  const find = (group) => items.filter((i) => i.group === group), seat = find('seat')[0], mm = (p) => p.map((v) => Math.round(v * 10) / 10);
  if (!seat) return given ?? null;
  const mine = (list) => list.filter((i) => i.link === seat.link), high = seat.high ?? 130, at = mm(seat.spot([10, 0, high])), ahead = seat.spot([1010, 0, high]), look = ahead.map((v, k) => Math.round(v - seat.spot([10, 0, high])[k]) / 1000);
  const side = (i) => { const [a, b] = [i.spot([0, 0, 0]), at]; return (a[0] - b[0]) * -look[1] + (a[1] - b[1]) * look[0]; };        // > 0: on the left of whoever sits there
  const levers = mine(find('lever')).sort((a, b) => side(b) - side(a)), pedals = mine(find('pedal')).sort((a, b) => side(b) - side(a)), dials = mine(find('gauges'))[0];
  const cab = { link: seat.link, seat: at, look }, on = { seat: seat.id };
  if (levers.length) { const l = levers[0], r = levers.at(-1); cab.levers = { l: mm(l.spot([0, 0, 0])), r: mm(r.spot([0, 0, 0])), long: l.long ?? 225 }; on.levers = [l.id, r.id]; }
  if (pedals.length) { cab.pedals = mm([0, 1, 2].map((k) => (pedals[0].spot([0, 0, 0])[k] + pedals.at(-1).spot([0, 0, 0])[k]) / 2)); on.pedals = [pedals[0].id, pedals.at(-1).id]; }
  if (dials) { const f = dials.face; cab.gauges = mm(dials.spot(f.at)); on.gauges = dials.id; }
  const out = { ...cab, ...(given ?? {}), on: { ...on, ...(given?.on ?? {}) } };
  // what is left open: places round the seat where a hand and a foot find something
  const near = (x, y, z) => mm([at[0] + look[0] * x - look[1] * y, at[1] + look[1] * x + look[0] * y, at[2] + z]);
  out.levers ??= { l: near(250, 200, -90), r: near(250, -200, -90), long: 225 }; out.pedals ??= near(330, 0, -130); out.gauges ??= near(430, 0, 20);
  return out;
}
