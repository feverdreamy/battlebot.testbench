// Where the parts of a robot lie before they are used. A tidy person's bench: what is large lies straight on the wood, everything
// else in trays, like things beside each other in rows, all square to the edge of the bench. No three.js in here, only rectangles.
//
//   layOut([{ id, kind, w, d, h }], areas, options) -> { spots: Map(id -> { x, y, z, turned }), trays: [{ x, y, z, w, d }] }
//
// w and d are how much room a part takes on the bench, h how high it is. areas: [{ x, y, w, d, z }], corner and size, in metres.
// turned: a quarter turn, so that it fits. x and y are the middle of a part or a tray, z what it stands on.
export const TRAY = { rim: 0.010, floor: 0.004, high: 0.017 };            // the trays of the shop: a rim, a floor of felt

const GROUPS = [
  ['turning', /motor|wheel|hub|pulley|sprocket|gear|servo|ram/],
  ['electrics', /battery|esc|receiver|switch|bec|pdb|light|valve|tank|regulator/],
  ['small', /./],
];
const groupOf = (part) => GROUPS.find(([, words]) => words.test(part.kind))[0];

// Rows of a given width, high things behind. -> { w, d, spots: [{ part, x, y }] } with the corner at 0, 0
function rows(parts, wide, gap) {
  const spots = [];
  let x = 0, y = 0, deep = 0, w = 0;
  for (const part of parts) {
    if (x > 0 && x + part.w > wide) { y += deep + gap; x = 0; deep = 0; }
    spots.push({ part, x: x + part.w / 2, y: y + part.d / 2 });
    x += part.w + gap; deep = Math.max(deep, part.d); w = Math.max(w, x - gap);
  }
  // every row in the middle of its depth looks calmer than all of them pushed to the back
  return { w, d: y + deep, spots };
}

// The tray of one group: the width that wastes the least room and is not too long
function trayFor(parts, gap, widest) {
  const like = [...parts].sort((a, b) => b.h - a.h || a.kind.localeCompare(b.kind) || b.w * b.d - a.w * a.d);
  let best = null;
  for (let wide = 0.12; wide <= widest + 1e-6; wide += 0.02) {
    const made = rows(like, wide, gap), w = made.w + 2 * (gap + TRAY.rim), d = made.d + 2 * (gap + TRAY.rim), long = Math.max(w / d, d / w);
    const cost = w * d * (1 + 0.35 * Math.max(0, long - 1.6));
    if (!best || cost < best.cost) best = { ...made, w, d, cost };
  }
  return best;
}

const apart = (a, b, gap) => a.x + a.w + gap <= b.x + 1e-9 || b.x + b.w + gap <= a.x + 1e-9 || a.y + a.d + gap <= b.y + 1e-9 || b.y + b.d + gap <= a.y + 1e-9;

// Rectangles into the areas, the largest first, each into the corner where it leaves the least odd space
function fit(boxes, areas, gap) {
  const there = [];
  for (const box of [...boxes].sort((a, b) => b.w * b.d - a.w * a.d)) {
    let best = null;
    for (const [n, area] of areas.entries()) {
      const mine = there.filter((t) => t.area === n), xs = [area.x, area.x + area.w], ys = [area.y, area.y + area.d];
      for (const t of mine) { xs.push(t.x - gap, t.x + t.w + gap); ys.push(t.y - gap, t.y + t.d + gap); }
      for (const turned of box.fixed ? [false] : [false, true]) {
        const w = turned ? box.d : box.w, d = turned ? box.w : box.d;
        for (const x0 of xs) for (const y0 of ys) for (const [x, y] of [[x0, y0], [x0 - w, y0], [x0, y0 - d], [x0 - w, y0 - d]]) {
          if (x < area.x - 1e-9 || y < area.y - 1e-9 || x + w > area.x + area.w + 1e-9 || y + d > area.y + area.d + 1e-9) continue;
          const one = { x, y, w, d };
          if (!mine.every((t) => apart(one, t, gap))) continue;
          const cost = n * 0.02 + (area.y + area.d - y - d) * 0.6 + Math.abs(x - (area.towards ?? area.x)) * 0.4 + (turned ? 0.02 : 0);
          if (!best || cost < best.cost) best = { ...one, turned, area: n, cost };
        }
      }
    }
    if (best) there.push({ ...best, box }); else return null;
  }
  return there;
}

export function layOut(parts, areas, { gap = 0.012, large = 0.17, widest = 0.34 } = {}) {
  const spots = new Map(), trays = [], big = [], small = new Map();
  for (const part of parts) {
    if (Math.max(part.w, part.d) >= large) big.push(part);
    else small.set(groupOf(part), [...(small.get(groupOf(part)) ?? []), part]);
  }
  // Plates of nearly the same size lie on each other. When there still is no room, more and more of the flat ones are piled up
  for (const thick of [0.008, 0.02, 0.05, 0.2]) {
    const piles = [], alone = [...big].sort((a, b) => b.w * b.d - a.w * a.d);
    for (const part of alone) {
      const under = part.h <= thick && piles.find((p) => p.flat && p.w * 1.02 >= part.w && p.d * 1.02 >= part.d && p.high + part.h < 0.08 && (thick > 0.02 || p.w * p.d < part.w * part.d * 1.8));
      if (under) { under.list.push([part, under.high]); under.high += part.h + 0.001; } else piles.push({ w: part.w, d: part.d, high: part.h + 0.001, flat: part.h <= thick, list: [[part, 0]] });
    }
    const wide = Math.min(widest, ...areas.map((a) => Math.max(a.w, a.d)).sort((a, b) => b - a).slice(0, 1));
    const filled = [...small.values()].map((list) => ({ ...trayFor(list, gap, wide), tray: true })), put = fit([...piles, ...filled], areas, gap * 1.4);
    if (!put && thick < 0.2) continue;
    for (const { box, x, y, w, d, turned, area } of put ?? overflow([...piles, ...filled], areas)) {
      const mid = { x: x + w / 2, y: y + d / 2 }, z = areas[area].z;
      if (!box.tray) { for (const [part, up] of box.list) spots.set(part.id, { ...mid, z: z + up, turned, pile: box.list }); continue; }
      trays.push({ ...mid, z, w, d });
      for (const s of box.spots) {
        const u = s.x + gap + TRAY.rim - box.w / 2, v = box.d / 2 - s.y - gap - TRAY.rim;
        spots.set(s.part.id, { x: mid.x + (turned ? -v : u), y: mid.y + (turned ? u : v), z: z + TRAY.floor, turned });
      }
    }
    return { spots, trays };
  }
}

// nothing helps, the robot is larger than the bench: everything in a heap, evenly over the areas
function overflow(boxes, areas) {
  return boxes.map((box, i) => {
    const area = i % areas.length, a = areas[area];
    return { box, area, turned: false, w: box.w, d: box.d, x: a.x + (a.w - box.w) / 2, y: a.y + ((i * 0.37) % 1) * Math.max(0, a.d - box.d) };
  });
}
