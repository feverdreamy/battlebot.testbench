// The concrete floor of the yard: a slab on hard ground, what cracks it and what knocks a hole in it. Numbers only.
//
//   crackLoad(patch, thick) → N          load on a round patch (radius, m) at which the slab lets go underneath
//   crackReach(N, patch, thick) → m      how far the cracks run
//   crater(joules, N, patch) → { r, deep, mm3 } | null      only where the pressure is more than concrete stands
//   spread(litres) → m                   radius of what runs out on it

const { PI, sqrt, log10, cbrt, max, min } = Math;

export const SLAB = {
  thick: 0.2,                // m
  E: 30e9, nu: 0.15,         // C30
  ground: 80e6,              // N/m3, gravel that has been rolled
  pull: 2.9e6,               // Pa, plain pull. In bending it stands 1.4 times as much, but that first crack is underneath and nobody sees it
  crush: 30e6,               // Pa
};
const SPLIT = 4 * SLAB.crush;               // Pa on a small spot before it comes out in chips
const CHIPS = 33e3;                         // mm3 for every kJ that goes into it

/** m over which the slab shares a load with the ground beside it (Westergaard 1926). */
const stiffLength = (h) => (SLAB.E * h ** 3 / (12 * (1 - SLAB.nu ** 2) * SLAB.ground)) ** 0.25;

/** Pa at the underside for every newton. */
const strain = (patch, h) => 0.316 / h ** 2 * (4 * log10(stiffLength(h) / max(patch, 0.02)) + 1.069);

export const crackLoad = (patch = 0.1, h = SLAB.thick) => SLAB.pull / strain(patch, h);

export function crackReach(N, patch = 0.1, h = SLAB.thick) {
  const over = N / crackLoad(patch, h) - 1;
  return over > 0 ? max(0.25, 1.5 * stiffLength(h) * sqrt(over)) : 0;
}

export function crater(joules, N, patch) {
  if (!(N / (PI * max(patch, 0.002) ** 2) > SPLIT) || !(joules > 0)) return null;
  const mm3 = CHIPS * joules / 1000;
  const deep = min(25, max(3, 0.55 * cbrt(mm3)));                            // mm. A bowl: half its depth on average
  return { mm3, deep, r: sqrt(2 * mm3 / (PI * deep)) / 1000 };
}

export const spread = (litres, film = 1.5) => sqrt(litres * 1e-3 / (PI * film * 1e-3));
