// The graphics card can take a picture away: a driver starts anew, the computer wakes up, another program needs all of it. Then a canvas stays
// empty for good, and one would look at blue paper. The address says where one is, so the page simply opens again there. Not more than
// once in twenty seconds: a card that has given up altogether must not make it flicker.
import { SHORT } from '../../../core/name.js';

const KEY = `${SHORT}.lost`, EVERY = 20e3;
let going = false;
export function mend(canvas) {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (going) return;
    going = true;
    let last = 0;
    try { last = Number(sessionStorage.getItem(KEY)) || 0; sessionStorage.setItem(KEY, String(Date.now())); } catch { /* a private window keeps nothing */ }
    console.warn('The graphics card has taken the picture away: the page opens again.');
    setTimeout(() => location.reload(), Date.now() - last > EVERY ? 600 : EVERY);
  });
}
