// The tape's scheduled seconds include rests. The last round may be shorter.
// A count can delay a bell. An early finish must never give the result away.
export function scheduled(head, n) {
  const { seconds, rounds } = head;
  if (!rounds || !Number.isFinite(seconds)) return rounds?.seconds ?? seconds;
  return Math.max(0, Math.min(rounds.seconds, seconds - (n - 1) * (rounds.seconds + (rounds.rest ?? 0))));
}

export function remaining(head, round, t) {
  const from = round?.from ?? 0, length = scheduled(head, round?.n ?? 1);
  return length > 0 ? Math.max(0, length - Math.max(0, t - from)) : null;
}
