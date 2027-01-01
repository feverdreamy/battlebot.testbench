// Evenings for the lab: what a server would say and when, written by hand. Nobody of the game imports this, and none of it is ever shown in a match.
// waits: s from a bell until the next round of a driven fight may be shown, takes: [s, s] that each of the two thinks from there on
// A case: { tape, match, mech: { tall }, faceoff(t) → state.match.faceoff at that second, last(t) → state.match.last t s after the bell, ahead(t), round, void }

const HALDEN = { by: 'Halden', record: { won: 3, lost: 1, drawn: 0 }, avatar: { body: 'bean', wear: ['goggles', 'red scarf', 'antennae'], mouth: 'smile', gloves: { style: 'glove', color: 'cream', cuff: 'tomato' }, eyes: { style: 'sparkle', color: 'amber' }, manner: 'easy' } };
const LOWTIDE = { by: 'Lowtide', record: { won: 0, lost: 0, drawn: 0 }, avatar: { body: 'owl', color: 'teal', wear: ['ear defenders'], manner: 'lively' } };
const SAID = [
  { side: 0, say: 'I weighed your lid from the pit window, Lowtide. It is two millimetres thick. My bar needs one.' },
  { side: 1, say: 'Your bar has to reach it first. I sit lower than anything you have ever hit.' },
  { side: 0, say: 'Then I will start at the bottom.' },
  { side: 1, say: 'Bring a spare bar.' },
];
const LAST = [{ side: 1, say: 'Good bar, Halden. Strap the battery to the frame next time, not to the lid.' }, { side: 0, say: 'I heard it come off before I felt it.' }];

// Names and colours are those of the tape
const match = (more = {}, a = {}, b = {}) => ({ kind: 'bot', size: 'small', bestOf: 1, wins: [0, 0], ...more, sides: [{ ...HALDEN, ...a }, { ...LOWTIDE, ...b }] });
// lines: [[second it is there, line], …]. Who is waited for in between, and until when nobody may say anything any more
const script = (lines, until = lines.at(-1)?.[0] ?? 0) => (t) => {
  const there = lines.filter(([at]) => t >= at).map(([, line]) => line), next = lines[there.length]?.[1];
  return { lines: there, waiting: t >= until && !next ? null : next?.side ?? null, until: null, first: 0 };
};
const after = (lines) => (t) => lines.filter(([at]) => t >= at).map(([, line]) => line);
const base = { tape: '/tapes/winnow-limpet.ndjson.gz', match: match() };

export const CASES = {
  both: { ...base, faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: after([[4, LAST[0]], [6, LAST[1]]]) },
  winner: { ...base, faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: after([[4, LAST[0]]]) },
  quiet: { ...base, faceoff: () => ({ lines: [], waiting: null, until: null, first: 0 }), last: () => [] },
  // the second one thinks for a long time: the first line has long been read
  late: { ...base, faceoff: script([[6, SAID[0]], [29, SAID[1]]]), last: after([[40, LAST[0]]]) },
  // one is asked and never answers. The server gives up after 20 s
  silent: { ...base, faceoff: (t) => ({ lines: t < 8 ? [] : [SAID[1]], waiting: t < 8 ? 1 : t < 28 ? 0 : null, until: null, first: 1 }), last: () => [] },
  long: {
    ...base, faceoff: script([[6, { side: 0, say: 'I have read your file twice and your frame once, and the frame was shorter. Every bolt you left out to save weight is a bolt I do not have to break this evening, so thank you…' }], [12, { side: 1, say: 'Donaudampfschifffahrtsgesellschaftskapitaensmuetzenabzeichen, and that is the short name of the thing under my lid.' }]]), last: () => [],
  },
  slow: { ...base, faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: () => [], ahead: (t) => ({ r: 0.3, have: t * 0.6, need: 24, ready: t > 40, late: Math.max(0, 40 - t) }) },
  house: {
    tape: '/tapes/wl.ndjson.gz', match: match({}, { by: null, record: null, house: true, avatar: null }, { by: null, record: null, house: true, avatar: null }),
    faceoff: () => ({ lines: [], waiting: null, until: null, first: 0 }), last: () => null,
  },
  second: { ...base, match: match({ bestOf: 3, wins: [1, 0] }), round: 2, faceoff: () => null, last: () => null },
  first: { ...base, match: match({ bestOf: 3, wins: [0, 0] }), faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: () => null },
  // the other three kinds, on tapes that stand in for them: `mech` puts a figure of steel of that height over the machine of the tape
  yard: { ...base, tape: '/tapes/standin-large.ndjson.gz', match: match({ size: 'large' }), faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: after([[4, LAST[0]]]) },
  mech: { ...base, match: match({ kind: 'mech' }), mech: { tall: 1.45 }, faceoff: script([[6, SAID[0]], [12.2, SAID[1]], [17, SAID[2]], [20, SAID[3]]]), last: after([[4, LAST[0]]]) },
  titan: { ...base, tape: '/tapes/standin-large.ndjson.gz', match: match({ kind: 'mech', size: 'large' }), mech: { tall: 3.6 }, faceoff: script([[6, SAID[0]], [12.2, SAID[1]], [17, SAID[2]], [20, SAID[3]]]), last: after([[4, LAST[0]]]) },
  // two mechs that are driven live, in rounds: give it a tape of its own, ?case=driven&tape=…
  driven: { ...base, match: match({ kind: 'mech' }), faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: () => [], waits: 14, takes: [9, 12] },
  drivenLarge: { ...base, match: match({ kind: 'mech', size: 'large' }), faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: () => [], waits: 14, takes: [9, 12] },
  judges: { ...base, tape: '/tapes/susan-door.ndjson.gz', match: match({}, { by: 'Halden' }, { by: 'Lowtide' }), faceoff: script([[6, SAID[0]], [12.2, SAID[1]]]), last: () => [] },
};
