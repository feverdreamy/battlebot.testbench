// The shape of the window, and what follows from it. Everything on the page is measured with these numbers; nobody else reads innerWidth.
//
//   u      how large a pen stroke, a margin and a letter are, 1 at 1600 x 900. On a small screen they shrink less than the window does
//   rem    16 * u pixels; rem(n) gives n of them
//   shape  'wide'    paper beside the live room, its edge upright, pulled to the left and right
//          'narrow'  a phone or a tall window: paper below the live room, its edge lying, pulled up and down
//   col    width of the column of words, edge the margin round it, strip the height of the strip at the foot of the window
export function layoutOf(W, H, dpr = 1) {
  const narrow = W < 760 || W / H < 0.95;
  const m = Math.min(W / 1600, H / 900);
  const u = narrow ? Math.max(1, Math.min(1.08, W / 640)) : m < 1 ? Math.max(0.86, m ** 0.6) : Math.min(2.4, m ** 0.95);
  const px = 16 * u, rem = (n) => n * px;
  const edge = narrow ? Math.max(18, rem(1.25)) : rem(2.25), status = rem(narrow ? 4.2 : 2.65);
  const strip = status + rem(narrow ? 7.4 : 4.75);
  const col = narrow ? Math.min(W - edge * 2, rem(36)) : Math.min(rem(23.6), W * 0.36);
  return { W, H, dpr, u, px, rem, edge, strip, status, col, narrow, shape: narrow ? 'narrow' : 'wide', room: H - strip, short: !narrow && H / u < 860 };
}
