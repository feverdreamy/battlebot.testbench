// What a fabricated part costs.

/**
 * cut:   the rectangle of plate it comes from, and a waterjet that is paid by the area of the cut
 * mill:  the block it comes from, and machine time for everything that is removed, more in hard metal
 * print: the material it uses and the hours it takes
 */
export function priceOf(raw, material) {
  if (raw.price !== undefined && raw.price !== null) return raw.price;             // worked out step by step at the bench
  const { size, measured } = raw;
  const perCm3 = ((material.density ?? 1) * (material.price ?? 10)) / 1000;
  const volume = measured.volume / 1000;
  if (raw.process === 'print') {
    const printed = (raw.rest?.measured ?? measured).volume / 1000;                 // what was joined on comes on top
    return 1 + printed * perCm3 * (raw.infill ?? 1) + printed * 0.04 + (raw.extra ?? 0);
  }
  const block = ((size[0] + 6) * (size[1] + 6) * (size[2] + (raw.process === 'cut' ? 0 : 4))) / 1000;
  if (raw.sticker) return 2 + block * perCm3;
  const effort = Math.min(4, 0.5 + (material.cut ?? 1) * 0.7);
  if (raw.process === 'cut') {
    const thick = Math.max(size[2], 0.2);
    const flat = (2 * measured.volume) / thick;
    const edge = Math.max(0, measured.area - flat) / 100;            // cm² of cut face
    return 4 + block * perCm3 * 1.1 + edge * 0.07 * effort;
  }
  return 14 + block * perCm3 * 1.1 + Math.max(0, block - volume) * 0.09 * effort + (measured.area / 100) * 0.03;
}

/** A piece that is joined to another: priced like a part, less what it saves to have the machine set up for its neighbours. */
export const piecePrice = (piece, material) => priceOf(piece, material) - (piece.process === 'cut' ? 2 : 6);

/** Fitting two pieces together, and the time it takes to run the seam. mm: how long it is. */
export const seamPrice = (how, mm) => 2 + mm * ({ weld: 0.04, braze: 0.03 }[how] ?? 0.01);

/** One block with most of it milled away, and not something put together step by step at the bench. */
export const fromOneBlock = (raw) => raw.process === 'mill' && (raw.price === undefined || raw.price === null);
