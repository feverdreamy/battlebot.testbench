// Whole outfits. Written with words that fit any robot ("the front", "the left side"), so they are a start and not an end: an agent
// puts one on,
// looks at the picture and goes on from there. What finds no place on a robot is left off, and the answer says so.
//   SCHEMES[name]   { name, say, paint: { base, accent, trim }, looks: [as in a design] }
const both = true, left = 'the left side', front = 'the front', top = 'the top', back = 'the back';
const scheme = (name, say, base, accent, trim, looks) => (
  { name, say, paint: { base, accent, trim }, looks: looks.map(([id, use, on, more = {}]) => ({ id, use, on, ...more })) }
);

export const SCHEMES = {
  duck: scheme(
    'duck', 'a rubber duck that means it', '#ffd21f', '#ff8a12', '#1b1b1f',
    [
      ['bill', 'duck-bill', front], ['eyes', 'googly-eyes', front, { at: 'near the top', both }],
      ['brows', 'eyebrows', front, { at: 'near the top', both }], ['wings', 'flapping-wing', left, { both, when: { hit: 'flap' } }],
      ['tail', 'tail-tuft', top, { at: 'near the back' }], ['tie', 'bow-tie', front, { at: 'near the bottom' }]
    ]
  ),
  dragon: scheme(
    'dragon', 'red and gold, for new year', '#b3121c', '#d9a521', '#2a0c0a',
    [
      ['skin', 'candy', 'all'], ['scales', 'scale-pattern', left, { both, colours: ['accent'] }],
      ['horns', 'dragon-horns', top, { at: 'near the front', both }],
      ['eyes', 'glow-eye', front, { at: 'near the top', both, when: { hit: 'flicker' } }],
      ['whiskers', 'dragon-whiskers', front, { both }], ['mane', 'flame-mane', left, { along: 'the top edge', both }],
      ['fins', 'spine-fins', top, { along: 'the middle, front to back' }],
      ['fire', 'underglow', 'the underside', { colour: '#ff2a10' }]
    ]
  ),
  racer: scheme(
    'race car', 'white with stripes and a number', '#f4f1ea', '#1f4fa8', '#c8141f',
    [
      ['stripes', 'stripes', top, { colours: ['accent', 'trim'] }], ['number', 'number', left, { text: '7', both }],
      ['sponsor', 'sponsor-patch', left, { at: 'near the back', both }],
      ['wing', 'spoiler', top, { at: 'near the back', colours: ['accent', 'trim'] }], ['lamps', 'headlamp', front, { both }],
      ['checks', 'checkers', back]
    ]
  ),
  police: scheme(
    'police', 'black, white and a light bar', '#16181d', '#f4f1ea', '#1f4bff',
    [
      ['bar', 'siren-bar', top, { does: 'flash' }], ['word', 'lettering', left, { text: 'POLICE', both, colours: ['accent'] }],
      ['plate', 'number-plate', back, { text: 'BOT 1' }], ['lamps', 'headlamp', front, { both }]
    ]
  ),
  shark: scheme(
    'shark', 'grey above, pale below, all teeth', '#5d6b78', '#e8ecee', '#7d1416',
    [
      ['mouth', 'shark-teeth-sticker', left, { at: 'near the front', both }],
      ['eyes', 'glass-eye', left, { at: 'near the front, near the top', both, colours: ['#0c0d10', '#0c0d10'] }],
      ['fin', 'fin-back', top, { colours: ['base'] }], ['fade', 'fade', left, { both, colours: ['accent'] }]
    ]
  ),
  bee: scheme(
    'bee', 'striped, with clear wings', '#ffc21a', '#17181a', '#f4f1ea',
    [
      ['stripes', 'tiger', top, { colours: ['accent'] }],
      ['fur', 'fur', top, { at: 'near the front', colours: ['#7a4a12', '#ffd23a'] }], ['wings', 'dragonfly-wing', top, { both }],
      ['feelers', 'antennae', top, { at: 'near the front', both }],
      ['eyes', 'glass-eye', front, { both, colours: ['#1a0c06', '#000000'] }]
    ]
  ),
  rust: scheme(
    'rust rat', 'old iron, chalk and one good eye', '#6b3a20', '#c9a56b', '#2b2d33',
    [
      ['skin', 'rust-look', 'all'], ['runs', 'rust-streaks', left, { both }], ['chalk', 'chalk', left, { text: 'NOT DEAD', both }],
      ['eye', 'monocle-eye', front], ['pipes', 'exhausts', top, { at: 'near the back', kind: 'stack' }]
    ]
  ),
  hotrod: scheme(
    'hot rod', 'black, flames, chrome', '#101114', '#ff7a12', '#d2d5da',
    [
      ['skin', 'candy', 'all', { colours: ['#17181d'] }], ['flames', 'flames', left, { at: 'near the front', both }],
      ['roof', 'flames', top], ['pipes', 'exhausts', left, { kind: 'side', both }],
      ['strip', 'chrome-strip', left, { along: 'the bottom edge', both }], ['grin', 'grille-mouth', front],
      ['lines', 'pinstripes', back]
    ]
  ),
  tiger: scheme(
    'tiger', 'orange with black stripes, ears and a tail', '#e8761a', '#141012', '#f7efe2',
    [
      ['coat', 'tiger', left, { both, colours: ['accent'] }], ['back', 'tiger', top, { colours: ['accent'] }],
      ['ears', 'cat-ears', top, { at: 'near the front', both, colours: ['base', '#e79aa5'] }],
      ['eyes', 'glass-eye', front, { both, colours: ['#b8d12a', '#2a3006'] }], ['whiskers', 'whiskers', front, { both }],
      ['tail', 'fox-tail', back, { colours: ['base', 'accent'] }]
    ]
  ),
  arcade: scheme(
    'arcade', 'a face of lamps and light round the edge', '#23184a', '#ff2f8f', '#19d3e0',
    [
      ['face', 'led-matrix', front, { text: 'eyes', when: { hit: 'x' } }],
      ['tube', 'neon-tube', top, { along: 'the rim', colours: ['accent'], does: 'pulse' }],
      ['under', 'underglow', 'the underside', { colours: ['trim'] }],
      ['word', 'lettering-outlined', left, { text: 'PLAYER 1', both, colours: ['trim', 'accent'] }]
    ]
  ),
  royal: scheme(
    'royal', 'a crown, a cape and far too much gold', '#3d1a6b', '#d8a83a', '#f4f1ea',
    [
      ['skin', 'candy', 'all'], ['crown', 'crown', top],
      ['cape', 'cape', top, { at: 'near the back', colours: ['#8a1020', '#f4f1ea'] }],
      ['lines', 'pinstripes', left, { both, colours: ['accent'] }],
      ['rim', 'chrome-strip', top, { along: 'the rim', colours: ['accent'] }], ['moustache', 'moustache', front]
    ]
  ),
};
