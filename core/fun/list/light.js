// Shelf one: everything that takes current. What a row means stands in ../list.js.
export const light = [
  {
    family: 'strips', name: 'Strips and tubes', say: 'run along an edge, a rim or a line', lies: 'path', wide: 10, fix: 'tape',
      shows: [
      'on', 'off', 'blink', 'pulse', 'chase', 'flicker', 'rainbow'
    ], rows: [
    {
      id: 'led-strip', name: 'LED strip', size: [40, 200, 3000], grams: 4, dollars: 4, watts: 1, colours: ['#ffffff'],
      takes: { gap: 8.3 }, say: 'small white squares on tape, one colour. gap: mm between lamps'
    },
    {
      id: 'led-strip-pixels', name: 'LED strip, every lamp its own colour', size: [40, 200, 3000], grams: 5, dollars: 8, watts: 1.6,
      colours: ['#ff2a1a', '#ffb400'], takes: { gap: 8.3 }, say: 'runs patterns: chase, rainbow, flicker'
    },
    {
      id: 'neon-tube', name: 'Silicone neon tube', size: [40, 250, 3000], wide: 8, grams: 22, dollars: 9, watts: 2, colours: ['#ff2f6d'], takes: {
        lines: 1, does: ['on', 'pulse', 'blink', 'flicker', 'chase', 'rainbow']
      }, say: 'a soft tube that glows evenly, like neon. lines: 1 to 4 side by side, each its own colour'
    },
    {
      id: 'neon-word', name: 'Word bent from neon tube', lies: 'flat', size: [40, 160, 900], of: 'wide', grams: 30, dollars: 18,
      watts: 3, colours: ['#ff5a1e'], takes: {
        text: 'OPEN', plate: ['clear', 'black', 'wood', 'mirror', 'none']
      }, say: 'your word in glowing tube on a plate'
    },
    {
      id: 'underglow', name: 'Underglow', size: [80, 400, 3000], grams: 9, dollars: 10, watts: 4, colours: ['#ff1e3c'],
      takes: { gap: 16 }, along: 'the rim', say: 'faces the floor and lights it. Put it on the underside'
    },
    {
      id: 'light-pipe', name: 'Light pipe', size: [40, 180, 1200], wide: 7, grams: 12, dollars: 5, watts: 0.5, colours: ['#7ad7ff'],
      takes: { cut: ['spiral', 'rings', 'dots', 'frosted'], every: 8, ends: 1 },
      say: 'clear acrylic rod that glows where it is scratched. every: mm between cuts, ends: 1 or 2 lamps, a second colour runs into the first'
    },
    {
      id: 'fairy-lights', name: 'Fairy lights', size: [80, 400, 4000], wide: 16, grams: 9, dollars: 5, watts: 0.4, colours: ['#ffb24a'],
      takes: { gap: 34, shape: ['drop', 'star', 'heart', 'ball', 'lantern', 'icicle'], sag: 0.5 }, fix: 'ties',
      say: 'tiny lamps on twisted copper wire that hangs in bows on a wall. sag: 0 to 1. More colours take turns'
    },
    {
      id: 'christmas-lights', name: 'Coloured bulbs', size: [80, 400, 4000], wide: 22, grams: 40, dollars: 9, watts: 3, colours: [
        '#ff3020', '#ffc21a', '#28b04a', '#2a6cff'
      ], takes: { gap: 48, shape: ['pear', 'globe', 'candle'] }, fix: 'ties', say: 'fat bulbs in four colours, as on a fairground'
    },
    {
      id: 'el-wire', name: 'Glow wire', size: [60, 300, 4000], wide: 3, grams: 4, dollars: 7, watts: 0.4, colours: ['#38ffd0'],
      takes: { shape: ['straight', 'wave', 'zigzag', 'loops', 'heartbeat'], swing: 16, lines: 1 },
      say: 'as thin as string, glows all round. swing: how far it swings out, mm, lines: 1 to 5 side by side, each with its own colour'
    },
    {
      id: 'seam-light', name: 'Light behind the seam', size: [40, 200, 2000], wide: 3, grams: 3, dollars: 5, watts: 1, colours: ['#ff5a12', 'body'],
      takes: { edge: ['clean', 'torn', 'cracked', 'stitched', 'bolted'], open: 2.4, heat: 0.5 },
      say: 'only a glowing gap, as if it were hot inside. open: mm, heat: 0 to 1, how white it gets. Second colour: the lips'
    },
  ] },
  {
    family: 'lamps', foot: [0.8, 0.6], name: 'Lamps', say: 'one lamp in a housing', lies: 'flat', fix: 'screws', of: 'across', shows: [
      'on', 'off', 'blink', 'pulse', 'dim', 'speed'
    ], rows: [
    {
      id: 'led-dot', name: 'Single LED in a bezel', size: [4, 8, 16], grams: 2, dollars: 1, watts: 0.1, colours: ['#ff2a1a'], takes: {
        bezel: ['chrome', 'black', 'brass', 'none'], shape: ['round', 'flat', 'square']
      }, say: 'the plain 5 mm kind, in a ring'
    },
    {
      id: 'led-ring', name: 'LED ring', size: [20, 45, 200], grams: 9, dollars: 7, watts: 1.6, colours: ['#4ab8ff'],
      takes: { lamps: 16 }, say: 'a round board with lamps, for round an eye or a hub. chase runs round'
    },
    {
      id: 'headlamp', name: 'Headlamp', size: [16, 34, 220], grams: 26, dollars: 9, watts: 3, colours: ['#fff1cf', '#c9ccd2'], takes: {
        bucket: ['chrome', 'black', 'body']
      }, say: 'round, with a ribbed glass and a mirror behind it. Throws a cone of light'
    },
    {
      id: 'headlamp-square', name: 'Square headlamp', foot: [0.9, 0.7], size: [18, 40, 240], grams: 28, dollars: 9, watts: 3,
      colours: ['#fff1cf', '#c9ccd2'],
      takes: { lamps: 1, lid: 0, tape: ['none', 'cross', 'stripes'], bucket: ['black', 'chrome', 'body'], wiper: false },
      shows: ['on', 'off', 'blink', 'pulse', 'dim', 'open', 'closed', 'wipe'],
      say: 'the eighties kind. lamps: 1 or 2, lid: 0 to 1, a flap that makes it look tired (third colour), tape: as for a race, wiper: with a small motor'
    },
    {
      id: 'angel-eyes', name: 'Headlamp with a glowing ring', foot: [0.9, 0.9], size: [20, 38, 220], grams: 30, dollars: 14, watts: 3.4,
      colours: ['#cfe6ff', '#17181a'],
      takes: {
        ring: ['round', 'open', 'hexagon', 'dots'], rings: 1, brow: 0
      }, shows: ['on', 'off', 'blink', 'pulse', 'dim', 'open', 'closed'],
      say: 'black inside, a ring of light round the lens. rings: 1 to 3, brow: 0 to 1, a lid that slants like a cross eyebrow'
    },
    {
      id: 'spot-bar', name: 'Row of spot lamps', foot: [0.9, 0.24], size: [60, 160, 900], of: 'wide', grams: 90, dollars: 28, watts: 8,
      colours: ['#fff6e2', '#17181a'],
      takes: {
        lamps: 4, shape: ['round', 'square'], cover: ['none', 'grille', 'smile', 'cross']
      }, shows: ['on', 'off', 'blink', 'pulse', 'dim', 'chase'],
      say: 'on a bar, for a roof. lamps: 1 to 9, cover: a grille, or a cloth cover with a smile or a cross of tape'
    },
    {
      id: 'beacon', name: 'Turning beacon', size: [18, 40, 180], grams: 38, dollars: 14, watts: 2, colours: ['#ff8a00'], takes: {
        shape: ['dome', 'tall', 'low'], cage: false
      }, moves: true, say: 'a coloured dome with a mirror going round in it. cage: true puts wires over it'
    },
    {
      id: 'siren-bar', name: 'Police light bar', size: [60, 150, 1200], of: 'wide', grams: 80, dollars: 26, watts: 6,
      colours: ['#1f4bff', '#ff1e1e'], takes: {
        shape: ['blocks', 'domes'], does: ['flash', 'chase', 'pulse', 'on']
      }, say: 'two colours that flash by turns'
    },
    {
      id: 'tail-light', name: 'Tail lamp', foot: [0.8, 0.3], size: [18, 42, 240], of: 'wide', grams: 14, dollars: 6, watts: 0.8,
      colours: ['#e01818', '#ff9a12'],
      takes: {
        shape: ['round', 'long', 'wedge', 'heart', 'bars'], share: 0, frame: ['chrome', 'black', 'body']
      }, shows: ['on', 'off', 'blink', 'pulse', 'dim'],
      say: 'ribbed glass with lamps one can count behind it. share: 0 to 1, how much of it has the second colour'
    },
    {
      id: 'indicator', name: 'Turn indicator', foot: [0.4, 0.4], size: [10, 26, 120], of: 'long', grams: 8, dollars: 4, watts: 0.6,
      colours: ['#ff9a12', '#8a8d92'],
      takes: {
        shape: ['bullet', 'disc', 'arrow', 'drop'], stalk: 0.45, body: ['chrome', 'black', 'body']
      }, shows: ['on', 'off', 'blink', 'pulse', 'dim'],
      moves: true, say: 'on a rubber stalk that gives when it is hit. stalk: 0.1 to 0.85 of its length'
    },
    {
      id: 'speed-lamp', name: 'Lamp that follows the weapon', size: [8, 20, 100], grams: 9, dollars: 8, watts: 1.2,
      colours: ['#2f8bff', '#ff2a10'], takes: { of: '' }, shows: ['speed', 'on', 'off'],
      say: 'goes from the first colour to the second as the weapon comes up to speed. of: a drive'
    },
    {
      id: 'porthole', name: 'Glowing porthole', foot: [0.95, 0.9], size: [20, 50, 260], grams: 40, dollars: 12, watts: 1,
      colours: ['#ffb347', '#b98a3c'],
      takes: { bolts: 8, inside: ['lamp', 'fish', 'eye', 'gears'], bars: 0 }, moves: true,
      say: 'thick glass in a brass ring. inside: an old bulb, two goldfish, something that looks back, or clockwork. bars: 0 to 5'
    },
    {
      id: 'vacuum-tube', name: 'Radio valve', foot: [0.45, 0.45], size: [20, 46, 140], of: 'high', grams: 12, dollars: 9, watts: 0.6,
      colours: ['#ff7a22'],
      takes: { tubes: 1, shape: ['pear', 'slim', 'globe'], base: ['bakelite', 'brass', 'ceramic'] },
      say: 'glass with a glowing thread and silver at its top. tubes: 1 to 5 in a row on a chassis'
    },
    {
      id: 'plasma-ball', name: 'Plasma ball', foot: [0.76, 0.76], size: [40, 80, 260], grams: 120, dollars: 30, watts: 2,
      colours: ['#8a3cff', '#ff6ad5'],
      takes: {
        arcs: 9, core: ['ball', 'star', 'coil'], base: ['black', 'brass', 'wood']
      }, moves: true, say: 'small lightning in a glass ball. arcs: 2 to 16'
    },
    {
      id: 'lava-lamp', name: 'Lava lamp', foot: [0.38, 0.38], size: [50, 110, 400], of: 'high', grams: 180, dollars: 24, watts: 3,
      colours: ['#ff3c14', '#ffb02e'],
      takes: {
        blobs: 5, shape: ['rocket', 'bottle', 'tube'], glitter: false
      }, moves: true, say: 'wax that rises and sinks. blobs: 1 to 9. Third colour: the metal'
    },
    {
      id: 'reactor', name: 'Glowing core', foot: [0.95, 0.95], size: [24, 60, 300], grams: 45, dollars: 22, watts: 3, colours: ['#6fdcff', '#3b3f46'],
      takes: {
        spokes: 10, shape: ['round', 'hexagon', 'octagon'], core: ['rings', 'star', 'grid', 'eye'], turns: false
      }, moves: true,
      say: 'coils of copper round a light, under a clear lid, for the middle of a chest. spokes: 3 to 18, turns: the coils go round'
    },
  ] },
  {
    family: 'screens', foot: [1, 0.45], name: 'Screens', say: 'show text, numbers and faces', lies: 'flat', fix: 'screws', of: 'wide', shows: [
      'any text', 'heart', 'skull', 'eyes', 'x', 'smile', 'off'
    ], rows: [
    {
      id: 'led-matrix', name: 'LED matrix', size: [30, 100, 900], grams: 40, dollars: 16, watts: 2.5, colours: ['#ff3b1f'], takes: {
        text: 'HELLO', cols: 32, rows: 8
      }, say: 'round dots on a black board. Longer text runs through'
    },
    {
      id: 'led-matrix-colour', name: 'LED matrix in colours', size: [30, 100, 900], grams: 48, dollars: 26, watts: 4, colours: ['#ff4422', '#ffd21a'],
      takes: {
        text: 'HELLO', cols: 32, rows: 16, fill: ['gradient', 'plain', 'split', 'rainbow', 'fire'],
        frame: ['black', 'alu', 'gold', 'wood', 'bare'], picture: ''
      },
      shows: ['any text', 'heart', 'fire', 'stars', 'eyes', 'skull', 'angry', 'smile', 'x', 'off'],
      say: 'text in two colours, a rainbow or fire, or your own picture. picture: rows of letters with / between them, one for each lamp: r o y l g c b v p w s n f, 1 and 2 for your colours, . for dark'
    },
    {
      id: 'mouth-matrix', name: 'Mouth on a matrix', size: [40, 110, 700], grams: 44, dollars: 18, watts: 2, colours: ['#ff2f2f'],
      takes: { text: '' }, shows: [
        'smile', 'grin', 'angry', 'flat', 'o', 'talk', 'x', 'off'
      ], say: 'smiles, bares its teeth, talks'
    },
    {
      id: 'digits', name: 'Seven segment display', foot: [0.95, 0.5], size: [16, 40, 400], grams: 14, dollars: 6, watts: 0.8, colours: ['#ff2015'],
      takes: { text: '88:88', slant: 7, frame: ['black', 'brass', 'wood', 'bare'] },
      shows: [
        'a number', 'a word of few letters', 'off'
      ], say: 'digits of seven bars: a clock, a count of hits, HELP. text: what it starts with and how many places there are'
    },
    {
      id: 'nixie', name: 'Row of glowing number tubes', foot: [0.95, 0.4], size: [30, 90, 400], grams: 70, dollars: 45, watts: 2,
      colours: ['#ff6a1e', '#5a2f18'],
      takes: { text: '13', base: ['wood', 'black', 'brass'], tint: false }, shows: ['a number', 'off'],
      say: 'orange wire numbers in glass, ten behind each other in every tube. text: up to six digits, tint: coloured glass'
    },
    {
      id: 'small-tv', name: 'Small television', size: [40, 80, 500], grams: 160, dollars: 30, watts: 3, colours: ['#a9c9d6', '#b5512f'], takes: {
        text: '', aerial: ['rabbit', 'loop', 'none'], legs: false
      }, shows: [
        'face', 'noise', 'bars', 'any text', 'off'
      ], say: 'a wooden set with a curved tube. It shows a face, bars or snow'
    },
    {
      id: 'ticker', name: 'Long running text', foot: [0.95, 0.14], size: [80, 260, 1600], grams: 70, dollars: 24, watts: 3,
      colours: ['#ffb000', '#ff2a10'],
      takes: {
        text: 'NOW FIGHTING', cols: 80, rows: 8, speed: 22, fill: ['plain', 'split', 'gradient', 'rainbow'],
        frame: ['black', 'alu', 'gold', 'bare']
      },
      shows: ['any text', 'off'], say: 'low and long, for a side. speed: 3 to 90 lamps a second'
    },
    {
      id: 'gauge', name: 'Dial with a needle', foot: [0.95, 0.95], size: [16, 38, 200], of: 'across', grams: 22, dollars: 8, watts: 0.2,
      colours: ['#f4efe0', '#c8281e'],
      takes: {
        dial: ['rpm', 'fuel', 'boost', 'mood', 'clock'], text: '', of: '', rim: ['chrome', 'brass', 'black']
      }, moves: true, shows: ['0..1', 'speed', 'volts', 'off'],
      say: 'a round instrument. The needle follows what a program says, a drive or the battery. of: a drive, or volts. dial: mood goes from content to furious'
    },
  ] },
  {
    family: 'eyes', foot: [0.85, 0.85], name: 'Eyes', say: 'look best in twos: both: true', lies: 'flat', fix: 'glue', of: 'across', shows: [
      'open', 'closed', 'angry', 'sleepy', 'dizzy', 'x', 'left', 'right'
    ], rows: [
    {
      id: 'googly-eyes', name: 'Googly eye', size: [6, 28, 260], grams: 3, dollars: 1, watts: 0, colours: ['#fbfbf7', '#101012'], takes: {
        pupil: 0.52, lid: 0, lashes: false
      }, shows: [],
        say: 'a loose black disc under a clear dome. It rolls with every knock. lid: 0 to 0.9, a coloured half over it, in the third colour; lashes on that'
    },
    {
      id: 'glass-eye', name: 'Glass eye', size: [8, 26, 200], grams: 14, dollars: 8, watts: 0, colours: ['#d99a1e', '#3a1c06'], takes: {
        pupil: ['round', 'slit', 'goat'], setting: ['plain', 'claws', 'plate']
      }, shows: [], say: 'a doll maker\'s eye with depth in it'
    },
    {
      id: 'glow-eye', name: 'Glowing glass eye', size: [8, 28, 200], grams: 16, dollars: 13, watts: 0.8, colours: ['#ffae1a', '#a01205'], takes: {
        pupil: ['slit', 'round', 'goat'], seat: ['black', 'brass', 'bone'], brow: 0
      }, say: 'the same, lit from behind'
    },
    {
      id: 'lidded-eye', name: 'Eye with lids on servos', size: [16, 34, 240], grams: 38, dollars: 26, watts: 1, colours: [
        '#f5f2ea', '#2b6fb3', '#e4a11b'
      ], takes: {
        pupil: ['round', 'slit', 'goat'], sleepy: 0.12
      }, moves: true, say: 'blinks, squints, falls asleep. Third colour: the lids. sleepy: 0 wide awake to 1'
    },
    {
      id: 'shutter-eye', name: 'Camera shutter eye', foot: [0.95, 0.95], size: [16, 36, 200], grams: 30, dollars: 24, watts: 1,
      colours: ['#26282d', '#ff3b1f'],
      takes: {
        blades: 7, open: 0.75, ring: ['marks', 'plain', 'ribbed', 'bolts', 'teeth'], core: ['rings', 'iris', 'lens']
      }, moves: true,
      say: 'steel blades that open and close over a lamp, and blink. blades: 4 to 12, open: 0 to 1, how far when nobody says anything'
    },
    {
      id: 'screen-eye', name: 'Round screen eye', foot: [0.95, 0.95], size: [18, 34, 160], grams: 18, dollars: 18, watts: 0.6,
      colours: ['#2fd0ff', '#ffffff'],
      takes: {
        pupil: ['round', 'slit', 'star', 'heart', 'target', 'square'],
        mood: ['calm', 'sleepy', 'angry', 'happy', 'surprised', 'heart', 'star', 'x', 'dizzy'], rim: ['black', 'chrome', 'brass']
      },
      shows: ['open', 'closed', 'angry', 'sleepy', 'happy', 'surprised', 'heart', 'star', 'dizzy', 'x', 'left', 'right', 'off'],
      say: 'a drawn eye that looks about, blinks and shows hearts. mood: how it looks when nobody says anything'
    },
    {
      id: 'spider-eyes', name: 'Cluster of eight eyes', size: [30, 80, 400], of: 'wide', grams: 24, dollars: 14, watts: 0.8,
      colours: ['#1a0508', '#ff1e2c'], takes: { count_of: 8 }, say: 'two large, six small, black and wet'
    },
    {
      id: 'cat-eyes', name: 'Reflecting cat eyes', foot: [0.95, 0.6], size: [10, 26, 120], of: 'wide', grams: 12, dollars: 4, watts: 0,
      colours: ['#c8f25a', '#e9e6dc'],
      takes: {
        beads: 2, housing: ['plastic', 'iron', 'brass']
      }, shows: [],
        say: 'out of the road: glass beads that shine back where the light comes from. beads: 1 to 4. Second colour: the plastic'
    },
    {
      id: 'stalk-eyes', name: 'Eye on a stalk', foot: [0.34, 0.34], size: [20, 60, 300], of: 'high', grams: 18, dollars: 7, watts: 0, colours: [
        '#fbfbf7', '#6cbf3a', '#2a6b3a'
      ],
      takes: {
        neck: ['tentacle', 'spring', 'bellows', 'goose'], pupil: ['round', 'slit', 'goat'], sleepy: 0
      }, shows: [], moves: true,
      say: 'nods whenever the robot stops. sleepy: 0 to 1, how far its lids are down. Second colour: the skin, third: the iris'
    },
    {
      id: 'monocle-eye', name: 'Eye with a monocle', foot: [0.88, 0.88], size: [18, 38, 200], grams: 24, dollars: 10, watts: 0, colours: [
        '#f5f2ea', '#c9a24a', '#3a6f9c', '#7a5a48'
      ],
      takes: { pupil: ['round', 'slit', 'goat'], sleepy: 0.35, chain: 12 }, shows: [], moves: true,
      say: 'gold rim, fine chain that swings. chain: links, 0 for none. Third colour: the iris, fourth: the lids'
    },
    {
      id: 'goggles', name: 'Goggles', foot: [0.95, 0.4], size: [40, 110, 500], of: 'wide', grams: 60, dollars: 14, watts: 0, colours: [
        '#7a4a22', '#c79a3e', '#3fa8b5'
      ],
      takes: {
        rims: ['round', 'riveted', 'octagon', 'square'], strap: ['leather', 'elastic'], loupe: false
      }, shows: [], fix: 'ties',
      say: 'two brass cups on a strap. loupe: two small lenses on an arm. Colours: leather, metal, glass'
    },
    {
      id: 'eyebrows', name: 'Eyebrow on a servo', size: [14, 36, 260], of: 'wide', grams: 12, dollars: 12, watts: 0.6,
      colours: ['#17120e'], takes: { bushy: 0.5 }, moves: true, shows: ['angry', 'surprised', 'calm'],
      say: 'one brow. turn it for a mood, or let a program do it'
    },
    {
      id: 'eyelashes', name: 'Eyelashes', foot: [0.95, 0.4], size: [14, 34, 260], of: 'wide', grams: 2, dollars: 2, watts: 0, colours: ['#0d0d0f'],
      takes: {
        count_of: 9, long: 1, curl: 0.8, lower: false
      }, shows: [],
        say: 'of rubber, curled round a warm rod. long: 0.4 to 2, curl: 0 to 1.6, lower: a second row below. A second colour is eye shadow with glitter'
    },
    {
      id: 'scanner-eye', name: 'Running red eye', foot: [0.95, 0.2], size: [40, 120, 700], of: 'wide', grams: 24, dollars: 14,
      watts: 1.4, colours: ['#ff1408', '#17181a'],
      takes: { lamps: 16, shape: ['bar', 'visor', 'vee'], high: 0.2 }, shows: ['on', 'off', 'fast'],
      say: 'a light that runs from side to side behind dark glass. lamps: 5 to 40, high: 0.08 to 0.5 of its width. Second colour: the housing'
    },
  ] },
  {
    family: 'lasers', foot: [0.6, 0.4], name: 'Lasers for show', say: '5 mW, harmless, only seen in dust and smoke and where they end',
    lies: 'point', fix: 'screws', of: 'long', shows: ['on', 'off', 'blink', 'sweep'], rows: [
    {
      id: 'laser-dot', name: 'Laser, one dot', size: [14, 26, 60], grams: 9, dollars: 6, watts: 0.3, colours: ['#ff1010'],
      takes: { aim: 0 }, say: 'one beam forwards. aim: degrees down from level, less than 0 is up'
    },
    {
      id: 'laser-line', name: 'Laser, a line', size: [14, 26, 60], grams: 10, dollars: 9, watts: 0.3, colours: ['#20ff30'],
      takes: { spread: 60, aim: 0 }, say: 'a flat fan that draws a line over whatever it meets'
    },
    {
      id: 'laser-cross', name: 'Laser cross', size: [14, 26, 60], grams: 10, dollars: 10, watts: 0.3, colours: ['#ff1010'],
      takes: { spread: 30, aim: 0 }, say: 'two lines at right angles'
    },
    {
      id: 'laser-stars', name: 'Laser, a sky of stars', size: [14, 28, 60], grams: 12, dollars: 14, watts: 0.4, colours: ['#20ff30'],
      takes: { spread: 70, dots: 60, aim: 0 }, say: 'dots all over the hall'
    },
    {
      id: 'laser-ring', name: 'Laser, a circle', size: [14, 26, 60], grams: 11, dollars: 12, watts: 0.3, colours: ['#3060ff'],
      takes: { spread: 24, aim: 0 }, say: 'a cone of light that ends in a circle'
    },
    {
      id: 'laser-turret', name: 'Laser on a turning head', foot: [0.66, 0.66], size: [20, 46, 120], of: 'high', grams: 38, dollars: 28,
      watts: 1, colours: ['#20ff30', '#1c1d22'],
      takes: {
        beams: 1, shape: ['dot', 'line', 'cross', 'ring', 'stars'], sweep: 80, base: ['disc', 'tower', 'tripod']
      }, moves: true,
      say: 'sweeps the hall. beams: 1 to 4, sweep: degrees from side to side. Second colour: the housing'
    },
  ] },
  {
    family: 'noise', foot: [0.8, 0.6], name: 'Sound', say: 'needs current. The hall hears it', lies: 'flat', fix: 'screws', of: 'across',
    shows: ['on', 'off'], rows: [
    {
      id: 'speaker', name: 'Loudspeaker', foot: [0.9, 0.9], size: [24, 60, 380], of: 'wide', grams: 70, dollars: 12, watts: 3,
      colours: ['#17181a', '#c9a24a'],
      takes: {
        sound: ['roar', 'laugh', 'growl', 'fanfare', 'beep', 'purr'], cones: 1, grille: ['none', 'mesh', 'bars', 'cross'],
        box: ['plate', 'round', 'case']
      },
      moves: true,
        say: 'a paper cone that moves when it plays. cones: 1 to 3, box: case has nickel corners. Second colour: the cone'
    },
    {
      id: 'air-horn', name: 'Air horn', ahead: true, foot: [0.8, 0.45], size: [50, 120, 700], of: 'long', grams: 90, dollars: 16,
      watts: 4, colours: ['#c9ccd2', '#c8281e'],
      takes: {
        horns: 2, shape: ['trumpet', 'cone', 'curled'], pump: true
      }, say: 'chrome trumpets on a small compressor. Loud. horns: 1 to 5'
    },
    {
      id: 'clown-horn', name: 'Squeeze horn', ahead: true, size: [40, 110, 500], of: 'long', grams: 45, dollars: 9, watts: 0,
      colours: ['#d8a83a', '#141416'], takes: { coils: 1, mouth: 1 }, shows: [],
      say: 'brass with a rubber ball. Honks when it is hit. coils: 0 to 3, mouth: 0.6 to 1.6 wide'
    },
    {
      id: 'bell', name: 'Bell', foot: [0.7, 0.4], size: [14, 40, 260], of: 'high', grams: 32, dollars: 6, watts: 0, colours: ['#d8a83a', '#6a1410'],
      takes: { kind: ['hand', 'cow', 'ship', 'jingle', 'desk', 'bicycle'], count_of: 1 }, shows: [], moves: true,
      say: 'rings with every knock. count_of: up to 7 in a row, not for desk and bicycle. Second colour: handle, strap or foot'
    },
    {
      id: 'gong', name: 'Gong', foot: [0.85, 0.3], size: [50, 120, 600], of: 'high', grams: 210, dollars: 28, watts: 0,
      colours: ['#b98a3c', '#6a1410'],
      takes: {
        frame: ['wood', 'tube', 'none'], boss: 0.6, mallet: true
      }, shows: [], moves: true, fix: 'ties', say: 'hammered bronze on two cords. boss: 0 to 1, the knob in the middle'
    },
    {
      id: 'siren', name: 'Wind-up siren', foot: [0.62, 0.4], size: [30, 70, 400], of: 'high', grams: 110, dollars: 20, watts: 5,
      colours: ['#c8281e', '#c9ccd2'],
      takes: {
        slots: 8, heads: 1, crank: true
      }, moves: true, say: 'a drum full of holes that turns in a drum full of holes. slots: 4 to 16: more is higher, heads: 1 or 2'
    },
    {
      id: 'music-box', name: 'Music box', foot: [0.95, 0.72], size: [30, 60, 200], of: 'wide', grams: 60, dollars: 18, watts: 0.4,
      colours: ['#d8a83a', '#5a2f18'],
      takes: { top: ['glass', 'dancer', 'mirror'], pins: 90, body: ['wood', 'tin', 'velvet'] }, moves: true,
      say: 'a pin drum and a steel comb behind glass, or a figure that turns on the lid. Plays while it waits'
    },
  ] },
  {
    family: 'air', foot: [0.8, 0.45], name: 'Smoke, bubbles, sparks of paper', say: 'thin, harmless, gone in seconds', lies: 'flat',
    fix: 'screws', of: 'long', shows: ['on', 'off', 'puff'], rows: [
    {
      id: 'smoke-tube', name: 'Small smoke machine', size: [24, 60, 300], grams: 60, dollars: 24, watts: 8,
      colours: ['#d9dde2', '#26282d'], takes: { every: 0, tubes: 1 },
      say: 'puffs white smoke. Lights and lasers show in it. every: seconds, 0 = steadily. tubes: 1 to 4'
    },
    {
      id: 'bubble-machine', name: 'Bubble machine', size: [40, 80, 320], grams: 110, dollars: 22, watts: 3,
      colours: ['#4cc3e8', '#ffffff'], takes: { big: 1, many: 9 }, moves: true,
      say: 'a wheel of rings, a fan, soap. big: 0.4 to 2.5, many: bubbles a second'
    },
    {
      id: 'confetti-cannon', name: 'Confetti tube', foot: [0.6, 0.32], size: [40, 100, 400], grams: 50, dollars: 16, watts: 0.2, colours: [
        '#ff4d6d', '#ffd23f', '#3fc1c9'
      ],
      takes: { tubes: 1, pattern: ['spiral', 'stripes', 'stars', 'dots', 'plain'], aim: 25 }, shows: ['fire'],
      say: 'one shot from every tube, foil over its mouth. Best kept for the end. tubes: 1 to 5, aim: degrees it leans forward'
    },
    {
      id: 'cold-spark', name: 'Cold spark fountain', foot: [0.95, 0.55], size: [30, 60, 240], of: 'wide', grams: 60, dollars: 26,
      watts: 6, colours: ['#ffc46a', '#1b1c20'],
      takes: {
        nozzles: 1, high: 0.5, case: ['black', 'chrome', 'wood']
      }, say: 'a small white fountain that burns nobody. nozzles: 1 to 5, high: 0 to 1'
    },
    {
      id: 'steam-whistle', name: 'Steam whistle', foot: [0.36, 0.36], size: [24, 60, 260], of: 'high', grams: 48, dollars: 15, watts: 2,
      colours: ['#d8a83a', '#6a1410'],
      takes: {
        pipes: 1, valve: ['lever', 'pull', 'wheel'], dome: ['round', 'flat', 'ball']
      }, say: 'brass, a short white puff and a note. pipes: 1 to 5 make a chord'
    },
    {
      id: 'fan-streamers', name: 'Fan with ribbons', foot: [0.8, 0.8], size: [40, 80, 400], of: 'across', grams: 55, dollars: 12,
      watts: 2, colours: ['#ff4a12', '#ffc21a'],
      takes: { ribbons: 7, cut: ['flame', 'tongue', 'streamer'], long: 1.2, base: ['pot', 'brazier', 'copper'] }, moves: true,
      say: 'silk in the wind of a fan, lit from below: a fire that is none. ribbons: 2 to 14, long: 0.6 to 2 times its width'
    },
  ] },
];
