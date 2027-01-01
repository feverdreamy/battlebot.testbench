// The door to everything that can be heard. One desk for the whole page: the shop, the fight and the yard share it.
//
//   play('hammer', { material: 'steel', force: 0.8, on: 'vise', at: mesh })     once
//   const saw = loop('bandsaw', { material: 'aluminium', at: machine });  saw.set({ feed: 0.7 });  saw.off();  saw.stop()
//   room('hall')    listen(camera)    stage('shop')    volume('voices', 0.4)    mute()
//
// Nothing starts before the person has clicked or pressed a key. Everything may be called before that: it is simply not heard.
import { Desk, GROUPS } from './desk.js';
import { SHOTS } from './shots.js';
import { RUNS } from './runs.js';
import { ROOMS } from './rooms.js';
import { wallMarks } from './shots/yard.js';

let one = null;
/** The desk itself, for whoever needs more than the words below (the fight does) */
export function desk() {
  if (one) return one;
  one = new Desk();
  const wake = () => one.start();
  if (globalThis.navigator?.userActivation?.hasBeenActive) wake();
  for (const kind of ['pointerdown', 'keydown']) globalThis.addEventListener?.(kind, wake, true);
  return one;
}

export const play = (name, told) => desk().play(name, told);
export const prepare = (name, told) => desk().prepare(name, told);
export const loop = (name, told) => desk().loop(name, told);
export const room = (name, how) => desk().room(name, how);
export const rain = (on) => desk().rain(on);
export const listen = (camera) => desk().listen(camera);
export const stage = (name) => desk().setStage(name);
export const volume = (group, value) => desk().volume(group, value);
export const mute = (on) => desk().mute(on);
/** Which recordings are needed from now on, and by whom: want('shop', ['file', 'drill']). Until they are there everything is computed */
export const want = (who, names) => desk().files.want(who, names);
/** Whose recordings they are, to be named somewhere in the game -> { short, long: [lines] } or null */
export const credits = () => desk().files.credits();
/** How quickly time goes in the shop. 3 is three times as quick: fewer and closer strokes, never higher ones */
export const pace = (x) => { desk().pace = Math.max(0.25, Math.min(8, Number(x) || 1)); };

export { GROUPS, ROOMS, RUNS, SHOTS, wallMarks };
