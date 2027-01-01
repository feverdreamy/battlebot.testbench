import { clock } from './words.js';

export function recoveryText({ to = 0, retry }) {
  return `The game hit an error. ${retry ? 'This round starts again' : 'The fight picks up from the last save'} at ${clock(Math.floor(to + 1e-6))}.`;
}

export function recentRecovery(duel, tape, now = Date.now()) {
  const back = tape?.backs?.at(-1), current = duel?.recovery;
  const line = (back?.at ?? 0) > (current?.at ?? 0) ? back : current;
  return line?.at && now - line.at < 9000 && now >= line.at - 1000 ? recoveryText(line) : '';
}
