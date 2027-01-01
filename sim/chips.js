// Teeth that chip.
//
// Pressed hard enough near its corner, a hard edge does not wear, it loses a flake. Chai and Lawn (Edge chipping of
// brittle materials, Acta Materialia 2007) give the force: F = 9.3 K h^1.5 for a flake that starts h behind the edge.
// Along an edge of width b that is F / b = 1.9 K sqrt(h). K is how well the steel stops a crack: S7 is made for that,
// D2 and carbide are not. Below that force nothing comes off, but from half of it on every blow opens the crack a bit.
//
//   chance({ N, wide, kic, land, angle })   share of the chipping force this blow was
//   growCrack(zone, share, random)        adds it up. Returns the size of the flake in mm when one comes off, or 0

import { MATERIALS } from '../core/catalog/materials.js';
import { kicOf as toughnessOf } from '../core/edge.js';

const { max, min, sqrt, cbrt } = Math;

// MPa m^0.5: a column of the materials (kic). These come as tips of tools and are no stock.
const TIPS = { hss: 20, carbide: 13, alumina: 4 };

export const kicOf = (id, material = {}) => material.kic ?? TIPS[id] ?? toughnessOf(MATERIALS[id] ?? material);

/** N: force on the tooth, wide: mm of edge that took it, land: mm how far from its corner it is pressed, angle: between its faces. */
export function chance({ N, wide, kic, land, angle = 90 }) {
  return N / max(wide, 1) / (1.9 * 31.6 * kic * sqrt(max(land, 0.5)) * min(1, angle / 90));
}

export function growCrack(zone, share, random) {
  // No two teeth come out of the oven the same.
  zone.temper ??= 0.75 + 0.5 * random();
  const over = share / zone.temper;
  if (over < 0.5) return 0;
  zone.crack = (zone.crack ?? 0) + 0.25 * ((over - 0.5) / 0.5) ** 3 * (0.6 + 0.8 * random());
  if (zone.crack < 1 && over < 1) return 0;
  zone.crack = 0;
  const tall = zone.toothH * 1000;
  return min(0.45 * tall, max(1.2, 1.6 * cbrt(tall / 20) * min(over, 2.5) * (0.7 + 0.6 * random())));
}
