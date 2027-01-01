// Drawings of machines from above, scribed in thin lines: on the plates beside the clock and on the bill before the fight.
const SVG = 'http://www.w3.org/2000/svg';
export const svg = (tag, attributes = {}, ...inside) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); e.append(...inside); return e; };
export const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside.filter((x) => x != null)); return e; };

const area = (p) => Math.abs(p.reduce((a, [x, y], k) => { const [u, v] = p[(k + 1) % p.length]; return a + x * v - u * y; }, 0));

// side 1 looks the other way, so that the two face each other. Returns { svg, paths: Map(item id → { p, hurt, mass }), long, wide } in mm.
export function drawing(model, side) {
  const items = (model.items ?? []).filter((i) => i.plan?.length > 2), xs = items.flatMap((i) => i.plan.map((p) => p[0])), ys = items.flatMap((i) => i.plan.map((p) => p[1]));
  const x0 = Math.min(...xs, 0), x1 = Math.max(...xs, 1), y0 = Math.min(...ys, 0), y1 = Math.max(...ys, 1), sign = side ? -1 : 1, long = x1 - x0, wide = y1 - y0;
  const box = svg('svg', { viewBox: side ? `${-x1} ${y0} ${long} ${wide}` : `${x0} ${-y1} ${long} ${wide}`, 'aria-hidden': 'true' }), paths = new Map();
  for (const i of [...items].sort((a, b) => area(b.plan) - area(a.plan))) {
    const p = svg('path', { d: `M${i.plan.map(([x, y]) => `${(x * sign).toFixed(1)} ${(-y * sign).toFixed(1)}`).join('L')}Z` });
    box.append(p); paths.set(i.id, { p, hurt: 0, mass: i.mass ?? 0.1 });
  }
  return { svg: box, paths, long, wide };
}
