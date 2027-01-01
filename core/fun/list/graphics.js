// Shelf three: what is printed, cut, painted, sprayed, plated and screwed on for looks.
import { MARKS } from '../art/marks.js';

export const graphics = [
  {
    family: 'lettering', foot: [1, 0.4], name: 'Lettering', say: 'your words. face picks the typeface', lies: 'print', fix: 'vinyl', of: 'letters high', rows: [
    {
      id: 'lettering', name: 'Cut vinyl letters', size: [4, 28, 400], grams: 1, dollars: 3, colours: ['#f4f1ea'], takes: {
        text: 'NAME', face: '@faces', curve: 0, slant: 0, space: 0, fit: 0
      }, say: 'one colour. curve: radius in mm, positive arches up'
    },
    {
      id: 'lettering-outlined', name: 'Letters with an edge', size: [6, 32, 400], grams: 2, dollars: 6, colours: ['#ffd21f', '#c8141f'], takes: {
        text: 'NAME', face: '@faces', curve: 0, slant: 0, space: 0.05, fit: 0
      }, say: 'second colour round them'
    },
    {
      id: 'lettering-block', name: 'Letters with a block shadow', size: [8, 36, 400], grams: 3, dollars: 8, colours: [
        '#ffd21f', '#c8141f', '#1a1b24'
      ], takes: {
        text: 'NAME', face: '@faces', curve: 0, slant: 8, space: 0.06, fit: 0
      }, say: 'edge and a deep shadow, as on a comic'
    },
    {
      id: 'number', name: 'Race number', size: [16, 60, 600], grams: 3, dollars: 5, colours: ['#15161c', '#f4f1ea'], takes: {
        text: '7', shape: ['disc', 'square', 'none'], face: '@faces'
      }, say: 'on a round or square field'
    },
    {
      id: 'brush-lettering', name: 'Brush lettering', size: [8, 36, 400], grams: 2, dollars: 9, fix: 'paint', colours: ['#f4f1ea'], takes: {
        text: 'NAME', drips: 0, curve: 0, fit: 0
      }, say: 'painted by hand. drips: 0 to 1'
    },
    {
      id: 'stencil-lettering', name: 'Stencilled letters', size: [8, 30, 400], grams: 1, dollars: 3, fix: 'paint', colours: ['#f4f1ea'], takes: {
        text: 'UNIT 7', soft: 1, fit: 0
      }, say: 'sprayed through card, soft at the edge'
    },
    {
      id: 'chalk', name: 'Chalk', size: [10, 34, 400], grams: 1, dollars: 1, fix: 'chalk', colours: ['#eeeae0'], takes: { text: 'BACK SOON', fit: 0 }, say: 'comes off with the first scrape'
    },
    {
      id: 'raised-letters', name: 'Chrome letters', lies: 'flat', words: true, fix: 'glue', of: 'letters high', size: [8, 24, 200], grams: 18, dollars: 14, colours: ['#d2d5da'], takes: { text: 'TURBO', face: '@faces' }, say: 'standing letters, as on the back of a car'
    },
    {
      id: 'embroidered-patch', name: 'Sewn patch', lies: 'bend', size: [24, 70, 300], of: 'wide', grams: 6, dollars: 8, fix: 'glue', colours: ['#22305e', '#ffd21f'], takes: {
        text: '', shape: [
          'round', 'shield', 'bar', 'diamond', 'pennant', 'octagon', 'arrow'
        ], mark: ['none', ...MARKS], high: 1, worn: 0
      },
        say: 'thread on cloth, capitals and digits. Two lines split by |, bent over and under the mark on a round one. Third colour: the edge. worn: 0 to 1'
    },
  ] },
  {
    family: 'stickers', name: 'Stickers', say: 'printed, with a white edge or cut to shape', lies: 'print', fix: 'vinyl',
      of: 'wide', rows: [
    {
      id: 'flames', name: 'Hot rod flames', size: [60, 240, 2400], grams: 5, dollars: 14, colours: [
        '#ffd23a', '#ff7a12', '#c3160e'
      ], takes: { licks: 5, high: 0.4 }, say: 'long licks from the front to the back, three colours. both: true for the other side'
    },
    {
      id: 'eyes-angry', name: 'Painted angry eye', size: [20, 70, 700], grams: 1, dollars: 4, colours: [
        '#f8f6ee', '#c8141f', '#111114'
      ], takes: {}, say: 'one eye. both: true for the pair'
    },
    {
      id: 'shark-teeth-sticker', name: 'Painted shark mouth', size: [60, 220, 2400], grams: 5, dollars: 12, colours: [
        '#f8f6ee', '#b3121c', '#111114'
      ], takes: { teeth: 11 }, say: 'as on the nose of old aeroplanes'
    },
    {
      id: 'skull-sticker', name: 'Skull and bones', size: [20, 70, 700], grams: 1, dollars: 4, colours: ['#f4f1ea'], takes: {}, say: 'cut from one colour'
    },
    {
      id: 'pin-up-kettle', name: 'Nose art: flying kettle', size: [40, 110, 700], grams: 2, dollars: 9, colours: [
        '#c9ccd2', '#c8141f', '#f4f1ea'
      ], takes: {
        text: '', what: [
          'kettle', 'toaster', 'anvil', 'brick', 'mug', 'boot'
        ], mood: ['cross', 'asleep', 'cheeky', 'calm'], wings: true, face: '@faces'
      }, say: 'painted by hand, with a face and a ribbon for a name. Colours: body, trim, wings'
    },
    {
      id: 'cartoon-bang', name: 'BANG', size: [30, 100, 800], grams: 2, dollars: 6, colours: [
        '#ffd21f', '#c8141f', '#111114'
      ], takes: { text: 'BANG!' }, say: 'a ragged star with a word'
    },
    {
      id: 'speech-bubble', name: 'Speech bubble', size: [30, 100, 800], grams: 2, dollars: 4, colours: ['#ffffff', '#111114'], takes: {
        text: 'SORRY!', kind: ['say', 'shout', 'think', 'whisper'], tail: ['left', 'right', 'middle'], screen: true, face: '@faces'
      }, say: 'says what you like, lines split by |. tail: where the foot points. screen: printed dots in its shade'
    },
    {
      id: 'comic-panels', name: 'Comic strip', size: [60, 180, 1400], grams: 4, dollars: 12, colours: [
        '#ffffff', '#111114', '#ffd21f', '#e01b24', '#2a6cff'
      ], takes: {
        text: 'THE LID|WHERE?|BEHIND YOU', scenes: '', rows: 1, style: ['colour', 'ink'], seed: 1, face: '@faces'
      },
        say: 'a picture for every line, split by |. scenes, in any order: face-off, bang, lid, dark, duck, saw, win, heap, crowd, tea'
    },
    {
      id: 'warning', name: 'Warning sign', size: [16, 44, 400], grams: 1, dollars: 2, colours: ['#ffc21a', '#111114'], takes: {
        sign: ['bolt', 'blade', 'hand', 'hot', 'eye', 'duck', 'bang'], text: ''
      }, say: 'a yellow triangle'
    },
    {
      id: 'hazard-stripe', name: 'Hazard stripes', size: [40, 200, 2400], of: 'long', grams: 4, dollars: 4, colours: ['#ffc21a', '#111114'], takes: { high: 0.12, lean: 45 }, say: 'a band of slanted bars'
    },
    {
      id: 'arrows', name: 'Lift here arrows', size: [16, 50, 400], grams: 1, dollars: 2, colours: ['#c8141f'], takes: {
        text: '', kind: ['lift', 'plain', 'chevrons', 'jack', 'curved', 'hand'], count_of: 2, face: '@faces'
      }, say: 'for whoever carries it. A second colour puts them on a label. turn points them'
    },
    {
      id: 'sponsor', name: 'Sticker of a firm that never was', size: [16, 55, 500], grams: 1, dollars: 1, colours: [], takes: {
        firm: [
          'oxdaughters', 'halfpint', 'tallow', 'ninetoes', 'grumm', 'moth', 'slab', 'pickle', 'dent', 'wobble', 'norefund', 'gravel'
        ]
      }, say: 'twelve invented firms, each with a design of its own'
    },
    {
      id: 'sponsor-patch', name: 'A field of sponsors', size: [60, 160, 1200], grams: 4, dollars: 6, colours: [], takes: { count_of: 6 }, say: 'several at once, as on a racing car'
    },
    {
      id: 'barcode', name: 'Bar code', size: [14, 40, 300], grams: 1, dollars: 1, colours: ['#ffffff', '#111114'], takes: {
        text: '4004113', kind: ['plain', 'skyline', 'teeth', 'dripping', 'comb'], price: '', high: 0.62
      }, say: 'a real one (Code 39, capitals and digits): plain, a phone can read it'
    },
    {
      id: 'kill-marks', name: 'Tally of wins', size: [20, 60, 500], grams: 1, dollars: 2, colours: ['#f4f1ea', '#c8141f'], fix: 'paint', takes: {
        wins: 3, sign: ['bars', ...MARKS], row: 5, lost: 0
      }, say: 'as many as you claim. The last ones can be crossed out with lost'
    },
    {
      id: 'inspection', name: 'Inspection seal', size: [12, 30, 200], of: 'across', grams: 1, dollars: 1, colours: ['#1f7a3d', '#ffffff'], takes: {
        text: 'PASSED', kind: ['seal', 'dial', 'stamp', 'tag'], year: 26, small: 'INSPECTED BY NOBODY'
      }, say: 'nobody inspected anything. small: the small print'
    },
    {
      id: 'splat', name: 'Paint splat', size: [20, 90, 900], grams: 2, dollars: 3, fix: 'paint', colours: ['#39d353'], takes: { seed: 1 }, say: 'thrown at it'
    },
    {
      id: 'plaster', name: 'Sticking plaster', lies: 'bend', fix: 'glue', size: [16, 55, 400], of: 'long', grams: 1, dollars: 1, colours: ['#e3b48c', '#c8141f'], takes: {
        kind: ['strip', 'crossed', 'butterfly', 'square'], print: ['plain', 'cloth', ...MARKS], wide: 0.3, used: 0.2
      }, say: 'for dents. print: a mark in the second colour. used: 0 new to 1 coming off'
    },
    {
      id: 'own-drawing', name: 'Your own drawing', size: [10, 100, 2400], grams: 2, dollars: 6, colours: [
        '#111114', '#ffffff', '#c8141f'
      ], takes: {
        paths: [], view: null, code: ''
      }, say: 'paths: [["#colour", "SVG path"], …], or code that draws with the words of a part and returns flat shapes'
    },
    {
      id: 'own-picture', name: 'Your own picture', size: [10, 160, 2400], grams: 2, dollars: 6, colours: [], reads: true, takes: {
        picture: '', cut: ['whole', 'rounded', 'round']
      }, say: 'a picture file you found or made: PNG, JPEG, WebP or GIF. It keeps its proportions, and where it is see-through your robot shows. picture: an https address, the full path of a file on this computer, a data: URL, or the id of one you have brought before'
    },
  ] },
  {
    family: 'patterns', name: 'Patterns', say: 'cover one side of an item, or a field of it', lies: 'print', fix: 'paint',
      of: 'wide', rows: [
    {
      id: 'stripes', name: 'Racing stripes', size: [40, 300, 3600], of: 'long', grams: 5, dollars: 6, colours: ['#f4f1ea'], takes: {
        count_of: 2, wide: 18, apart: 8
      }, cover: true, say: 'from front to back'
    },
    {
      id: 'checkers', name: 'Checkers', size: [30, 160, 2400], grams: 5, dollars: 6, colours: ['#111114', '#f4f1ea'], takes: { each: 14, high: 0.4 }, cover: true, say: 'two colours'
    },
    {
      id: 'camouflage', name: 'Camouflage', size: [60, 300, 3600], grams: 8, dollars: 9, colours: [
        '#5b6236', '#3a3f24', '#8a7b4f', '#1f2016'
      ], takes: {
        each: 45, seed: 1, kind: ['woodland', 'desert', 'dazzle', 'pixels']
      }, cover: true, say: 'covers the whole side'
    },
    {
      id: 'pinstripes', name: 'Pinstripes', size: [40, 180, 1400], grams: 1, dollars: 12, colours: ['#f2d24a'], takes: { swirls: 3 }, say: 'thin lines pulled by hand, the same left and right'
    },
    {
      id: 'tiger', name: 'Tiger stripes', size: [40, 220, 2400], grams: 5, dollars: 7, colours: ['#15110d'], takes: {
        count_of: 9, seed: 1, high: 0.6
      }, cover: true, say: 'from both edges to the middle'
    },
    {
      id: 'leopard', name: 'Leopard spots', size: [40, 220, 2400], grams: 5, dollars: 7, colours: ['#15110d', '#a8641e'], takes: {
        kind: ['leopard', 'cheetah', 'giraffe'], each: 20, seed: 1, high: 0.6
      }, cover: true, say: 'rings with a darker middle, plain spots, or the tiles of a giraffe'
    },
    {
      id: 'dots', name: 'Dots', size: [30, 200, 2400], grams: 4, dollars: 5, colours: ['#f4f1ea'], takes: { each: 12, apart: 28 }, cover: true, say: 'in rows, every second one moved'
    },
    {
      id: 'scale-pattern', name: 'Scale pattern', size: [30, 200, 2400], grams: 5, dollars: 8, colours: ['#d9a521', '#8a1008'], takes: { each: 18 }, cover: true, say: 'drawn scales with a light edge'
    },
    {
      id: 'half-tone', name: 'Half-tone', size: [40, 220, 2400], grams: 4, dollars: 6, colours: ['#111114'], takes: {
        shape: ['dots', 'lines', 'squares', ...MARKS], towards: [
          'top', 'bottom', 'front', 'back', 'middle', 'edge', 'corner'
        ], each: 7, high: 0.6
      }, cover: true, say: 'dots that shrink towards one side'
    },
    {
      id: 'fade', name: 'Fade', size: [40, 260, 3600], grams: 5, dollars: 8, colours: ['#c3160e'], takes: {}, cover: true, say: 'a colour that thins out towards the top'
    },
    {
      id: 'plaid', name: 'Tartan', size: [40, 200, 2400], grams: 5, dollars: 8, colours: [
        '#b3121c', '#143a2a', '#f2d24a'
      ], takes: {
        kind: ['tartan', 'gingham', 'windowpane', 'argyle'], each: 40, high: 0.6
      }, cover: true, say: 'crossing bands, or diamonds. each: one repeat, mm'
    },
    {
      id: 'cow', name: 'Cow patches', size: [60, 260, 2400], grams: 6, dollars: 6, colours: ['#141414'], takes: {
        each: 70, hidden: ['none', ...MARKS], seed: 1, high: 0.6
      }, cover: true, say: 'moo. hidden: one of the patches is a duck, a kettle, …, in the second colour if there is one'
    },
    {
      id: 'galaxy', name: 'Night sky', size: [40, 220, 2400], grams: 5, dollars: 10, colours: [
        '#12123a', '#7a2f8f', '#e9e4ff'
      ], takes: {
        kind: ['clouds', 'spiral', 'constellation'], stars: 120, planets: 1, seed: 1, high: 0.6
      }, cover: true, say: 'sprayed clouds, stars and planets. The constellations are a spanner, a duck and a kettle'
    },
    {
      id: 'circuit', name: 'Circuit traces', size: [40, 200, 2400], grams: 4, dollars: 8, colours: ['#2fd07a', '#e8c26a'], takes: {
        kind: ['board', 'bus'], each: 6, chips: 1, seed: 1, high: 0.6
      }, cover: true, say: 'tracks that never cross, metal pads, chips with names. Third colour: the board under it'
    },
  ] },
  {
    family: 'finishes', name: 'Paint and wraps', say: 'a whole item, or several: on: ["lid", "side_l"]', lies: 'finish',
      fix: 'paint', of: 'item', rows: [
    {
      id: 'metallic', name: 'Metallic paint', dollars: 14, colours: ['#2a5fc0'], takes: { flake: 0.5 }, say: 'fine silver flake under clear coat'
    },
    {
      id: 'candy', name: 'Candy paint', dollars: 24, colours: ['#b3121c'], takes: {},
        say: 'clear colour over silver: deep and glowing'
    },
    {
      id: 'pearl', name: 'Pearl paint', dollars: 26, colours: ['#f4efe6', '#e7a6c8'], takes: {}, say: 'a second colour where the light grazes'
    },
    {
      id: 'flip-flop', name: 'Flip-flop paint', dollars: 38, colours: [
        '#5a2fb0', '#12a37a', '#d9a521'
      ], takes: {}, say: 'changes colour as it turns past you'
    },
    {
      id: 'big-flake', name: 'Glitter flake', dollars: 28, colours: ['#d9a521'], takes: { flake: 1 }, say: 'like the seat of an old rowing boat motor'
    },
    { id: 'matte', name: 'Matt paint', dollars: 8, colours: ['#26282d'], takes: {}, say: 'no shine at all' },
    { id: 'gloss', name: 'Gloss paint', dollars: 9, colours: ['#ffd21f'], takes: {}, say: 'plain and very shiny' },
    {
      id: 'crackle', name: 'Crackle paint', dollars: 16, colours: ['#1a1a1d', '#d9a521'], takes: { each: 9 }, say: 'the top coat tears and shows the second colour'
    },
    {
      id: 'glow-paint', name: 'Glow in the dark', dollars: 14, colours: ['#b8ff9a'], takes: {},
        say: 'pale green by day, shines when the hall goes dark'
    },
    {
      id: 'chrome-wrap', name: 'Chrome wrap', dollars: 34, colours: ['#d2d5da'], takes: {}, fix: 'vinyl',
        say: 'a mirror. Any colour'
    },
    {
      id: 'carbon-wrap', name: 'Carbon wrap', dollars: 18, colours: ['#1b1c20'], takes: {}, fix: 'vinyl',
        say: 'looks like carbon, is a sticker'
    },
    {
      id: 'wood-grain', name: 'Wood grain', dollars: 16, colours: ['#8a5a2e', '#4a2a12'], takes: {}, fix: 'vinyl', say: 'as on an old estate car'
    },
    {
      id: 'rust-look', name: 'Rust', dollars: 12, colours: ['#7a3a18', '#c86a2a'], takes: { much: 0.6 }, say: 'painted rust over the old paint'
    },
    {
      id: 'holo-wrap', name: 'Rainbow foil', dollars: 30, colours: ['#c9ccd6'], takes: {}, fix: 'vinyl',
        say: 'every colour, depending on where you stand'
    },
  ] },
  {
    family: 'weather', name: 'Wear and dirt', say: 'for a robot that has seen something', lies: 'print', fix: 'paint', of: 'wide',
      rows: [
    {
      id: 'rust-streaks', name: 'Rust streaks', size: [30, 120, 1200], grams: 0.5, dollars: 3, colours: ['#7a3a18'], takes: { count_of: 6, seed: 1 }, say: 'run down from an edge'
    },
    {
      id: 'chips', name: 'Chipped edges', size: [40, 180, 1800], of: 'long', grams: 0.5, dollars: 3, colours: ['#b9bcc2', '#2a2b30'], takes: {
        kind: ['edge', 'all over', 'scratches'], much: 0.5, seed: 1
      }, say: 'bare metal and primer where the paint has gone. edge: put its top at an edge'
    },
    {
      id: 'mud', name: 'Dried mud', size: [40, 180, 1800], grams: 6, dollars: 1, colours: ['#6b5538'], takes: {
        kind: ['splash', 'spatter', 'tracks'], much: 0.5, seed: 1
      }, say: 'splashed up from below, thrown from a wheel at the front, or left by a tyre'
    },
    {
      id: 'scorch', name: 'Scorch mark', size: [30, 110, 900], grams: 0.5, dollars: 2, colours: ['#17120e', '#5a3a22'], takes: { seed: 1 }, say: 'as if something had burnt there'
    },
    {
      id: 'bullet-holes', name: 'Bullet hole stickers', size: [20, 90, 700], grams: 1, dollars: 2, fix: 'vinyl', colours: ['#c9ccd2', '#15161a'], takes: {
        kind: ['metal', 'glass', 'cartoon'], count_of: 5, row: false, seed: 1
      }, say: 'nobody is fooled. row: true sets them in a line, as from a film'
    },
    {
      id: 'stitches', name: 'Stitched scar', lies: 'bend', fix: 'glue', size: [30, 110, 900], of: 'long', grams: 3, dollars: 3, colours: ['#1a1412', '#b0584a'], takes: {
        kind: ['thread', 'staples', 'baseball', 'laces', 'wire'], count_of: 8, wide: 1, crooked: 0.6, seed: 1
      }, say: 'a seam and what holds it. Colours: thread, seam'
    },
  ] },
  {
    family: 'trim', foot: [0.8, 0.35], name: 'Chrome and bodywork', say: 'for show: plated plastic and thin sheet', lies: 'flat', fix: 'screws', of: 'long', rows: [
    {
      id: 'chrome-strip', name: 'Chrome strip', lies: 'path', wide: 8, fix: 'glue', size: [40, 240, 3600], grams: 12, dollars: 6, colours: ['#d2d5da'], takes: {}, say: 'half round, along an edge'
    },
    {
      id: 'piping', name: 'Rubber piping', lies: 'path', wide: 6, fix: 'glue', size: [40, 240, 3600], grams: 12, dollars: 3, colours: ['#c8141f'], takes: {
        kind: ['bead', 'double', 'rope', 'lace'], fat: 1, stitched: true
      }, say: 'a coloured bead sewn along an edge. fat: 2 is twice as thick. A second colour is the thread, the twist or the lace'
    },
    {
      id: 'exhausts', name: 'Exhaust pipe', size: [50, 170, 1600], grams: 70, dollars: 18, colours: ['#d2d5da', '#4a5fa8'], takes: {
        kind: ['straight', 'side', 'stack', 'organ'], pipes: 3
      }, say: 'chrome, blued where it would be hot'
    },
    {
      id: 'hood-scoop', name: 'Air scoop', foot: [0.72, 0.72], size: [40, 110, 900], grams: 40, dollars: 10, colours: ['body', '#141519'], takes: {
        kind: ['scoop', 'twin', 'cowl', 'ship'], mesh: ['wire', 'bars', 'holes', 'open'], wide: 0.62, high: 0.3
      }, say: 'breathes nothing. cowl opens to the back, ship is the bent funnel of a steamer'
    },
    {
      id: 'blower', name: 'Blower with butterflies', foot: [0.62, 0.62], size: [50, 110, 700], grams: 130, dollars: 34, watts: 0.4, colours: ['#d2d5da', '#c8141f'], takes: {
        kind: ['butterflies', 'stacks', 'cleaner'], throats: 3, ribs: 7, speed: 1
      }, moves: true, shows: ['open', 'close', 'blip'], say: 'a toothed belt, throats that open with show, all of it empty'
    },
    {
      id: 'vents', name: 'Louvre plate', foot: [0.8, 0.7], size: [30, 90, 900], grams: 16, dollars: 5, colours: ['body', '#141519'], takes: {
        kind: ['louvres', 'gills', 'slats', 'porthole'], slots: 6, high: 0.62
      }, say: 'pressed slots, open to the back. high is the height for a length of 1'
    },
    {
      id: 'spoiler', name: 'Rear wing', of: 'wide', size: [80, 300, 1900], grams: 110, dollars: 24, colours: ['body', '#141519'], takes: { high: 0.22 }, say: 'on two posts. Gives no grip at this speed'
    },
    {
      id: 'car-fins', name: 'Tail fin of a fifties car', foot: [0.2, 0.8], size: [60, 200, 1800], grams: 70, dollars: 18, watts: 0.5, colours: ['body', '#d2d5da', '#e01818'], takes: {
        lamps: ['rocket', 'bullet', 'blade', 'none'], high: 0.42, sweep: 0.5, chrome: true
      }, shows: ['on', 'off', 'blink'], say: 'one. both: true for the pair, with tail lamps. sweep: 0 upright to 1 far back'
    },
    {
      id: 'bonnet-figure', name: 'Bonnet figure', foot: [0.4, 0.4], of: 'high', size: [20, 55, 300], grams: 30, dollars: 14, colours: ['#d2d5da'], takes: {
        kind: ['bird', 'rocket', 'hare', 'spanner', 'snail', 'pig'], base: ['cap', 'step', 'plinth'], lean: 14
      }, say: 'chrome, leaning into the wind. A second colour paints the base'
    },
    {
      id: 'wheel-trims', name: 'Wheel trim', foot: [0.86, 0.86], of: 'across', size: [30, 80, 700], grams: 22, dollars: 7, colours: ['#d2d5da', '#141519'], takes: {
        kind: ['spokes', 'turbine', 'moon', 'star', 'wire', 'flower', 'saw'], count_of: 5, dish: 0.12, badge: ['none', ...MARKS]
      }, fix: 'clip', say: 'clips on a wheel and turns with it. dish: how far it bulges. A badge is weighted and stays level'
    },
    {
      id: 'key', name: 'Wind-up key', foot: [0.5, 0.5], of: 'high', size: [30, 80, 600], grams: 34, dollars: 9, watts: 0.6, colours: ['#d8a83a'], takes: {
        kind: ['clover', 'butterfly', 'heart', 'crank'], speed: 0.4, stem: 0.32
      }, moves: true, say: 'turns slowly in its back. speed in turns a second'
    },
    {
      id: 'pipework', name: 'Brass pipes', lies: 'path', wide: 26, size: [60, 240, 2400], grams: 80, dollars: 20, colours: ['#c79a3e', '#b0603a'], takes: {
        pipes: 3, run: ['crossed', 'side by side'], tap: ['wheel', 'lever', 'none'], gauge: true, age: 0.2
      }, say: 'with unions, saddles and a tap for nothing. age: 0 polished to 1 green'
    },
    {
      id: 'gears-deco', name: 'Gears that drive nothing', foot: [0.9, 0.6], of: 'wide', size: [30, 100, 900], grams: 60, dollars: 14, watts: 0.6, colours: ['#c79a3e', '#8a8d92'], takes: {
        count_of: 4, kind: ['mixed', 'clock', 'solid', 'crossed'], speed: 0.12, seed: 1
      }, moves: true, say: 'they mesh and turn all the same. Another seed, another train'
    },
  ] },
  {
    family: 'plates', foot: [0.95, 0.35], name: 'Plates, signs, prizes', say: 'metal, enamel and card', lies: 'flat', fix: 'screws', of: 'wide', rows: [
    {
      id: 'number-plate', name: 'Number plate', size: [30, 90, 520], grams: 18, dollars: 6, colours: ['#f4f1ea', '#15161c'], takes: { text: 'BOT 1' }, say: 'pressed tin'
    },
    {
      id: 'name-badge', name: 'Enamel badge', words: true, size: [16, 44, 300], grams: 16, dollars: 9, fix: 'glue', colours: ['#12304f', '#d8a83a'], takes: {
        text: '', shape: ['shield', 'round', 'wings', 'bar', 'octagon'], mark: ['none', ...MARKS], rays: true, face: '@faces'
      },
        say: 'coloured glass in brass. Two lines at most, split by |, a mark above them. rays: lines from the middle under the glass'
    },
    {
      id: 'trophy', name: 'Trophy', of: 'high', size: [24, 70, 500], grams: 60, dollars: 12, colours: ['#d8a83a', '#2a1a12'], takes: { text: '1ST' }, say: 'won or bought'
    },
    {
      id: 'medal', name: 'Medal on a ribbon', words: true, of: 'high', size: [20, 60, 300], grams: 16, dollars: 5, colours: [
        '#d8a83a', '#c8141f', '#f4f1ea'
      ], takes: {
        text: '', mark: ['none', ...MARKS], shape: ['round', 'star', 'cross', 'cog'], ribbon: ['stripes', 'edged', 'split', 'plain']
      }, moves: true, say: 'swings. Colours: metal, ribbon, stripes. On a lid it hangs from a little stand'
    },
    {
      id: 'road-sign', name: 'Road sign', words: true, size: [30, 80, 700], grams: 34, dollars: 8, colours: ['#c8141f', '#ffffff'], takes: {
        text: '', kind: [
          'stop', 'round', 'triangle', 'arrow', 'diamond'
        ], mark: ['none', ...MARKS], no: false, post: true, bent: 0, face: '@faces'
      },
        say: 'on a post when it stands on a lid. Words, a mark or both. no: true strikes them out. bent: 0 to 1, from reversing into it. Third colour: words'
    },
    {
      id: 'rosette', name: 'Rosette', words: true, of: 'across', size: [24, 70, 400], grams: 10, dollars: 4, colours: ['#2a5fc0', '#f4f1ea'], takes: {
        text: '', mark: ['none', ...MARKS], tiers: 2, tails: 2, face: '@faces'
      }, fix: 'glue', say: 'pleated ribbon round a card, tails that blow about'
    },
    {
      id: 'keep-out', name: 'Tin sign', words: true, size: [30, 90, 700], grams: 26, dollars: 6, colours: [
        '#f2d24a', '#15161c', '#c8141f'
      ], takes: {
        text: '', mark: [
          'robot', 'none', ...MARKS.filter((m) => m !== 'robot')
        ], shape: ['wide', 'tall', 'round'], rust: 0.4, bent: 0.15, face: '@faces'
      }, say: 'printed tin. The first line goes into the band. rust and bent: 0 to 1'
    },
  ] },
];
