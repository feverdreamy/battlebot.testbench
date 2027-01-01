// A new round starts with a few seconds in hand, or with all of it for a very short one.
// The 'round' line lets us show it. Seconds already fought in the following round may still be closed.
export const RESERVE = 3;

export function readyRound(tape, round) {
  return tape.ended || Boolean(round && tape.until >= Math.min(round.to, round.from + RESERVE) - 1e-3);
}

// Jump as far as can be played smoothly. At a complete round or the end, leave the last pictures and the bell.
export function nowAt(tape) {
  if (tape.ended) return Math.max(0, (tape.bell ?? tape.length) - 0.4);
  const last = tape.rounds.at(-1);
  const open = tape.open;
  return Math.max(0, open - (last && open >= last.to ? 0.4 : RESERVE));
}
