// Is somebody still going over? Two tonnes fall for three seconds, longer than the breath after a bell, and the corner would show them hanging in the middle of it (duelworker.js, rest).
const LEAN = 0.2, GOING = 0.14;                         // rad and rad/s: whoever leans that far and goes on leaning so fast is falling. Who stands sways less, who lies is still

export const LONGEST = 4;                               // s, more than any fall takes
export const tilts = (machines) => machines.map((m) => Math.acos(Math.max(-1, Math.min(1, m.up()))));

/** was, now: how far each leans, `seconds` apart. */
export const falling = (was, now, seconds) => now.some((a, i) => a > LEAN && Math.abs(a - was[i]) > GOING * seconds);
