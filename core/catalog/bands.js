// Small rubber bands for machines of 5 to 80 kg, as they are made for snow blowers, barrows and robots: steel cords in rubber, closed, with lugs.
// Until now the store had one band, of an excavator (62 kg), and no tool makes one: no small machine could have tracks at all.
import { component } from './build.js';

// width, pitch, links, r: how it lies in the store, round two wheels of (r - 10) mm. Strength from its cords: 40 mm carry two of 1.2 kN each side of the lugs
const BANDS = [[40, 20, 49, 60], [40, 20, 36, 60], [60, 20, 60, 60], [80, 25, 60, 85]];
const THICK = 12, LUG = 5;

export const SMALL_BANDS = BANDS.map(([w, pitch, links, r]) => {
  const length = pitch * links, mass = Math.round(length * w * (THICK + 0.45 * LUG) * 1.35e-6 * 1000) / 1000;       // rubber 1.15, with the cords 1.35
  return component({
    id: `track-rubber-${w}-${length}`, name: `Small rubber track, ${w} mm wide, ${length} mm round`, kind: 'track', classes: 'fh', price: Math.round(18 + 60 * mass), mass, material: 'rubber', tough: 30 * w, shock: 9000, needs: ['track'],
    say: `Steel cords in rubber, ${links} links of ${pitch} mm. Runs on wheels without teeth of any size: put them where it lies tight. The last one named is the idler, and when that goes the band goes.`,
    spec: { group: 'track', pitch, links, w, grip: 0.75, breakN: 60 * w }, shape: { form: 'cordband', pitch, links, w, r, thick: THICK, lug: LUG },
  });
});
