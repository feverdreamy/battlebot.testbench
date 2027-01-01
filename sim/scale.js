// How big a machine is, for every number in the engine and at the referee's table that was found on machines of 13.6 kg.
//
//   scaleOf(mass) → { L, N, J, ms, cut }      all of them 1 for 13.6 kg
//     L    lengths and the time a frame takes to ring     goes with the cube root of the weight
//     N    forces: metal holds by its cross-section        with its square
//     J    energies, and lumps of metal                    with the weight itself
//     ms   times of a blow                                 like L
//     cut  lumps too small to bother with                  like J, but a tenth of that at least and 30 times at most: the
//          shapes are not exact enough for finer ones, and a fist-sized hole has to be seen on any machine
//
// It goes in steps of doubling, 9.6 to 19.2 kg are all 1: two machines that weigh about the same are judged by the same
// numbers, and nobody gets another referee by leaving out a bolt. Only for thresholds of that kind, which are rough anyway.
// Where a weight stands in a formula of physics (FLEX_MS in contact.js) the weight itself belongs there.
//
// What stays the same for every size, and why: speeds at which steel strikes instead of pushing (STRIKE_SPEED), at which a
// machine crawls or a rotor counts as turning, because the ground under them is the same; temperatures, hardness, toughness
// per volume and the few centimetres of metal that take in a blow (NEAR), because it is the same metal; the width of a
// wire that catches in a tooth (COMB), because a wire is a wire; shares, seconds and counts.

const FEATHER = 13.6;             // kg
const known = new Map();

export function scaleOf(mass) {
  const step = Math.round(Math.log2((mass > 0 && mass < Infinity ? mass : FEATHER) / FEATHER));
  if (!known.has(step)) {
    const J = 2 ** step, L = Math.cbrt(J);
    known.set(step, Object.freeze({ L, N: L * L, J, ms: L, cut: Math.min(Math.max(J, 0.1), 30) }));
  }
  return known.get(step);
}

/**
 * J from which on the blow of a mech is one, for its pilot, the referee and the picture alike. An arm is about as fast at any size,
 * and what it meets is metal: this goes with the cross-section. With the weight it would be 384 J between two of two tons, whose
 * buckets and tusks give 150 to 450: they tore arms off, and "nothing had landed".
 * Without steps, for it stands on the sheet of every mech and is looked at from both sides: with those of scaleOf two that weigh 19 and 20 kg would have had 3 and 5 J.
 */
export function blowOf(mass) {
  const J = 3 * ((mass > 0 && mass < Infinity ? mass : FEATHER) / FEATHER) ** (2 / 3);
  return Math.max(1, J < 10 ? Math.round(10 * J) / 10 : Math.round(J));
}
