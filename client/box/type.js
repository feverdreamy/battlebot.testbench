// The lettering: National Park, whose letters are shaped by a router bit. Loads it if the page has not, and draws letters into textures.
// And the sheet everything is written on: steel under layout blue, brushed on.
import { random } from '../look/textures.js';

const at = (weight) => `/fonts/national-park-latin-${weight}-normal.woff2`;
let ready = null;

export function lettering() {
  if (ready) return ready;
  const have = [...document.fonts].some((f) => /National Park/.test(f.family));
  if (!have) {
    const style = document.createElement('style');
    style.textContent = [400, 500, 600, 700, 800].map((w) => `@font-face{font-family:"National Park";font-weight:${w};font-display:swap;src:url(${at(w)}) format("woff2")}`).join('');
    document.head.append(style);
  }
  const wait = new Promise((r) => setTimeout(r, 2500));       // never hold up a fight for a font
  ready = Promise.race([Promise.all([500, 600, 700, 800].map((w) => document.fonts.load(`${w} 24px "National Park"`))).catch(() => null), wait]);
  return ready;
}

export const FACE = '"National Park", "Segoe UI", system-ui, sans-serif';

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

const sheets = new Map();
export function dye(w = 700, h = 260) {                     // an address for `background`
  const key = `${w}x${h}`; if (sheets.has(key)) return sheets.get(key);
  const c = canvas(w, h), g = c.getContext('2d'), rand = random(5), k = w / 700;
  g.fillStyle = '#262c80'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 0.8) {
    const wide = (200 + rand() * 500) * k, x = rand() * w - 150 * k, tone = rand();
    g.fillStyle = tone < 0.5 ? `rgba(18,21,84,${rand() * 0.24})` : tone < 0.93 ? `rgba(72,82,190,${rand() * 0.14})` : `rgba(170,180,215,${rand() * 0.16})`;
    g.fillRect(x, y, wide, 0.6 + rand() * 1.6);
  }
  for (const x of [230 * k, 470 * k]) {                     // where one stroke of the brush met the next
    const s = g.createLinearGradient(x - 26 * k, 0, x + 26 * k, 0); s.addColorStop(0, 'rgba(14,16,70,0)'); s.addColorStop(0.5, 'rgba(14,16,70,.26)'); s.addColorStop(1, 'rgba(14,16,70,0)');
    g.fillStyle = s; g.fillRect(x - 26 * k, 0, 52 * k, h);
  }
  const made = c.toDataURL('image/jpeg', 0.9); sheets.set(key, made); return made;
}
