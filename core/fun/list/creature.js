// Shelf two: faces, animals, cloth and company.
export const creature = [
  {
    family: 'mouths', foot: [0.9, 0.35], name: 'Mouths, noses, moustaches', say: 'for the front', lies: 'flat', fix: 'glue', of: 'wide', shows: [], rows: [
    {
      id: 'shark-mouth', name: 'Shark mouth', size: [60, 220, 1800], grams: 45, dollars: 18,
      colours: [ '#f4f1e6', '#7d1416', '#2b2d33' ], takes: { teeth: 15, open: 0.5, grin: 0.4, rows: 2 },
      say: 'moulded teeth round a red throat. open: 0 to 1, grin: 1 laughs, -1 sulks, rows: 1 to 3'
    },
    {
      id: 'row-of-teeth', name: 'Row of teeth', lies: 'path', wide: 16, of: 'long', size: [40, 200, 2400], grams: 24, dollars: 8, colours: ['#f4f1e6', '#b8443e'], takes: {
        kind: ['shark', 'crocodile', 'human', 'saw', 'piranha'], high: 16
      }, say: 'foam teeth in a gum, along an edge or a jaw'
    },
    {
      id: 'fangs', name: 'Pair of fangs', size: [16, 44, 300], grams: 9, dollars: 5, colours: ['#f4efdc', '#8e2a2c'],
      takes: { long: 1.4, gap: 1, from: ['above', 'below'] },
      say: 'long, curved, of cast resin in a gum. gap: how far apart'
    },
    {
      id: 'tusks', name: 'Pair of tusks', size: [40, 120, 700], grams: 60, dollars: 14, colours: ['#efe6cc', '#c79a3e'],
      takes: { kind: ['boar', 'elephant', 'walrus', 'mammoth'], apart: 1, rings: 2, worn: 0.3 },
      say: 'cast ivory resin with brass rings. worn: 0 new, 1 yellow and split'
    },
    {
      id: 'grille-mouth', name: 'Car grille as a mouth', size: [60, 180, 1500], grams: 80, dollars: 22,
      colours: ['#d2d5da', '#131418'],
      takes: { kind: ['bars', 'teeth', 'mesh', 'slots'], bars: 9, grin: 0.4, high: 0.36 },
      say: 'chrome in a frame that grins, or sulks at grin: -1'
    },
    {
      id: 'moustache', name: 'Moustache', size: [30, 100, 700], grams: 12, dollars: 5, colours: ['#2a1a10'],
      takes: { kind: ['handlebar', 'walrus', 'pencil', 'brush'], full: 1, grey: 0 }, say: 'real hair, waxed at the tips'
    },
    {
      id: 'beard', name: 'Beard', size: [40, 110, 700], grams: 20, dollars: 7, colours: ['#7a4a22', '#c79a3e'],
      takes: { kind: ['full', 'goatee', 'wizard', 'braids', 'chops'], long: 0.8, wave: 0.4 }, moves: true,
      say: 'real fibre on a net, hangs from whatever you call the chin. Braids have brass beads'
    },
    {
      id: 'moving-jaw', name: 'Jaw on a servo', foot: [0.95, 0.5], size: [60, 150, 800], grams: 95, dollars: 32, watts: 2, colours: [
        '#f4f1e6', '#7d1416', '#3f7d3a'
      ],
      takes: {
        teeth: 10, kind: ['crocodile', 'human', 'robot', 'bones'], open: 0.45, under: 0, tongue: ['short', 'long', 'none']
      }, moves: true, fix: 'screws', shows: ['open', 'closed', 'talk', 'snap'],
      say: 'snaps, chews, talks. It is foam: it bites nobody. open: 0 to 1 at rest, under: -0.3 to 0.5, how far the lower jaw stands out. Third colour: the skin'
    },
    {
      id: 'lips', name: 'Rubber lips', size: [30, 90, 600], grams: 26, dollars: 7, colours: ['#d8203a'],
      takes: { full: 1, open: 0.15, smile: 0.3 }, say: 'cast rubber, glossy. smile: -1 pouts'
    },
    {
      id: 'tongue', name: 'Tongue', size: [20, 60, 400], of: 'long', grams: 14, dollars: 4, colours: ['#e0607a'],
      takes: { wide: 1, curl: 0.4, fork: 0 }, moves: true,
      say: 'soft and wet. It hangs out and wobbles. fork: 1 is a snake'
    },
    {
      id: 'duck-bill', name: 'Duck bill', size: [40, 130, 800], grams: 32, dollars: 9,
      colours: ['#ff9a1a', '#b85e00', '#3a2414'], takes: { long: 0.8, open: 0.1, freckles: 0 },
      say: 'two bent sheets of foam, with nostrils. It quacks along when it is hit'
    },
    {
      id: 'beak', name: 'Hooked beak', size: [30, 90, 600], of: 'long', grams: 30, dollars: 9,
      colours: ['#e8b32a', '#2a2420', '#f4f1ea'],
      takes: { kind: ['eagle', 'parrot', 'toucan', 'raven', 'shoebill'], hook: 1, open: 0.15 },
      say: 'moulded in two halves. Second colour: its tip, third: the skin behind it'
    },
    {
      id: 'pig-snout', name: 'Pig snout', size: [24, 60, 400], grams: 18, dollars: 5, colours: ['#f0a0a8'],
      takes: { wrinkles: 3, turned: 0.2, holes: ['round', 'slit', 'heart'] },
      say: 'soft rubber with two holes. turned: how far it points up'
    },
    {
      id: 'clown-nose', name: 'Red nose', size: [14, 40, 300], of: 'across', grams: 6, dollars: 2, colours: ['#e2121f'],
      takes: { kind: ['foam', 'glass', 'knitted'], long: 0 }, say: 'a ball of foam. long: 1 is what lying does'
    },
    {
      id: 'whiskers', foot: [0.14, 0.14], name: 'Whiskers', size: [30, 110, 600], of: 'long', grams: 3, dollars: 2,
      colours: ['#f2f0ea'], takes: { count_of: 4, droop: 0.2, curl: 0 }, moves: true,
      say: 'one side, of nylon wire. Take both: true'
    },
    {
      id: 'dragon-whiskers', foot: [0.05, 0.05], name: 'Long dragon whisker', size: [80, 260, 1400], of: 'long',
      grams: 10, dollars: 8, colours: ['#d9a521', '#c01818'], takes: { wave: 0.5, tuft: 1 }, moves: true,
      say: 'one long feeler that swings behind every move'
    },
  ] },
  {
    family: 'ears', foot: [0.4, 0.3], name: 'Ears and horns', say: 'both: true gives the pair', lies: 'flat', fix: 'glue', of: 'high', shows: [], rows: [
    {
      id: 'cat-ears', name: 'Cat ear', size: [16, 46, 300], grams: 7, dollars: 3, colours: ['#1b1b1f', '#e79aa5'],
      takes: { tuft: 0.4, fold: 0, notch: false }, moves: true,
      say: 'plush over wire, felt inside. fold: 0 stands, 1 hangs. notch: from a disagreement'
    },
    {
      id: 'rabbit-ears', name: 'Rabbit ear', size: [40, 130, 700], grams: 14, dollars: 4,
      colours: ['#efece6', '#eda9b0', '#c8141f'], takes: { bent: 0.3, wide: 1, bow: false }, moves: true,
      say: 'long and soft. bent: 0 stands, 1 hangs'
    },
    {
      id: 'mouse-ears', name: 'Round ear', size: [20, 55, 360], grams: 9, dollars: 3, colours: ['#6d6a68', '#e6a7ae'],
      takes: { cup: 0.5, wide: 1, torn: 0 }, say: 'mouse, bear or panda, as you colour it. torn: somebody bit it'
    },
    {
      id: 'elephant-ears', name: 'Elephant ear', size: [50, 140, 1000], grams: 30, dollars: 7,
      colours: ['#85868c', '#c79aa0'], takes: { kind: ['african', 'asian'], folds: 0.5, torn: 0.2 }, moves: true,
      say: 'a large sheet of soft leather that flaps in the draught'
    },
    {
      id: 'devil-horns', name: 'Small devil horn', size: [14, 38, 260], grams: 8, dollars: 3, colours: ['#a81414'],
      takes: { curl: 0.5, rings: 0 }, say: 'red rubber. curl: 0 straight, 1 hooked'
    },
    {
      id: 'bull-horns', name: 'Bull horn', size: [30, 95, 700], of: 'long', grams: 36, dollars: 9,
      colours: ['#e8dcc0', '#2b2019', '#c79a3e'], takes: { curl: 1, rings: 4, capped: false },
      say: 'to the side and up. capped: with brass balls, so nobody gets hurt'
    },
    {
      id: 'ram-horns', name: 'Ram horn', size: [30, 80, 600], of: 'across', grams: 48, dollars: 12,
      colours: ['#a98a5e', '#3a2c20'], takes: { turns: 1.4, rings: 16, flare: 0.5 },
      say: 'curled, with rings. flare: how far it winds outwards'
    },
    {
      id: 'dragon-horns', name: 'Dragon horn', size: [40, 130, 900], of: 'long', grams: 42, dollars: 14,
      colours: ['#d9a521', '#5a1210', '#f3e2b0'], takes: { rings: 7, back: 0.5, tuft: true },
      say: 'ringed, with a side point. back: 0 stands up, 1 lies flat'
    },
    {
      id: 'antlers', name: 'Antler', size: [50, 150, 1100], grams: 48, dollars: 12, colours: ['#a37b4f'],
      takes: { points: 5, spread: 1, velvet: false }, say: 'a stag\'s, cast in light foam. velvet: it is spring'
    },
    {
      id: 'unicorn-horn', name: 'Unicorn horn', size: [30, 110, 700], grams: 20, dollars: 7,
      colours: ['#f7e9f2', '#e7b84a'], takes: { twist: 3, base: ['band', 'jewels', 'flowers', 'plain'], bend: 0 },
      say: 'twisted, pearl and gold'
    },
    {
      id: 'antennae', name: 'Insect feeler', size: [30, 100, 600], grams: 5, dollars: 3, colours: ['#17181a', '#ffc21a'],
      takes: { knob: ['ball', 'club', 'feather', 'star', 'heart', 'none'], coils: 3, bend: 0.4 }, moves: true,
      say: 'spring wire with something at the end. Never stands still'
    },
  ] },
  {
    family: 'wings', foot: [0.28, 0.25], name: 'Wings and fins', say: 'both: true gives the pair', lies: 'flat', fix: 'screws', of: 'span', shows: [
      'flap', 'spread', 'fold', 'still'
    ], rows: [
    {
      id: 'feather-wing', name: 'Feather wing', size: [60, 220, 1800], grams: 60, dollars: 24,
      colours: ['#f6f3ea', '#d9d2c0'], takes: { layers: 3, spread: 0.7 }, shows: [],
      say: 'three rows of real feathers on wire'
    },
    {
      id: 'flapping-wing', name: 'Feather wing on a servo', size: [50, 150, 1000], grams: 85, dollars: 42, watts: 3,
      colours: ['#ffd21f', '#f2a900'], takes: { spread: 0.8, layers: 3 }, moves: true,
      say: 'flaps when it is told to, or when it is hit'
    },
    {
      id: 'bat-wing', name: 'Bat wing', size: [60, 240, 1800], grams: 55, dollars: 22, colours: ['#5a1210', '#1c1416'],
      takes: { fingers: 4, spread: 0.8 }, shows: [], say: 'skin between long fingers. The skin tears'
    },
    {
      id: 'dragonfly-wing', name: 'Dragonfly wing', size: [50, 170, 900], grams: 12, dollars: 14,
      colours: ['#bfe6ea', '#2b3a2c'], takes: { pairs: 2, wide: 1, veins: 15 }, moves: true, shows: [],
      say: 'clear film with dark veins, shimmers'
    },
    {
      id: 'butterfly-wing', name: 'Butterfly wing', size: [50, 170, 1000], grams: 18, dollars: 14,
      colours: ['#ff8a1a', '#141012', '#fdf6e6', '#4a78c8'],
      takes: { kind: ['monarch', 'peacock', 'swallowtail', 'moth'], veins: 5, open: 0.7 }, moves: true, shows: [],
      say: 'printed cloth on wire. Fourth colour: the eye spots'
    },
    {
      id: 'fin-back', name: 'Back fin', size: [20, 70, 700], of: 'high', grams: 22, dollars: 6,
      colours: ['#5d6b78', '#e8ecef'], takes: { lean: 0.5, bites: 0, stripes: 0 }, shows: [],
      say: 'a shark\'s, cut from stiff foam. bites: from colleagues'
    },
    {
      id: 'spine-fins', name: 'Row of back plates', lies: 'path', wide: 10, size: [60, 300, 2400], of: 'long', grams: 30,
      dollars: 12, colours: ['#d9a521', '#a3150f'], takes: { high: 34, plates: 9, lean: 0.5 }, shows: [],
      say: 'pointed plates that grow towards the middle and shrink again'
    },
    {
      id: 'fish-tail', name: 'Fish tail', size: [40, 140, 900], of: 'high', grams: 28, dollars: 9,
      colours: ['#ff7a2a', '#ffd9a0', '#3a1a10'],
      takes: { kind: ['goldfish', 'tuna', 'veil', 'koi'], fork: 0.5, rays: 16 }, moves: true, shows: [],
      say: 'swings from side to side'
    },
  ] },
  {
    family: 'tails', foot: [0.18, 0.16], name: 'Tails, manes, hair', say: 'they swing, burn and come off in tufts', lies: 'flat', fix: 'glue', of: 'long', shows: [], rows: [
    {
      id: 'fox-tail', name: 'Bushy tail', size: [50, 200, 1200], grams: 34, dollars: 10, colours: ['#d9641e', '#f7f2e8'],
      takes: { bushy: 1, tip: 0.3, rings: 0, curl: 0.5 }, moves: true,
      say: 'thick fur with a pale tip. rings: a racoon\'s'
    },
    {
      id: 'tail-tuft', name: 'Tail feathers', size: [30, 80, 600], grams: 10, dollars: 5, colours: ['#ffd21f', '#ffe680'],
      takes: { feathers: 7, fan: 1, curl: 0.5 }, say: 'a small upright fan'
    },
    {
      id: 'lizard-tail', name: 'Jointed tail', size: [80, 260, 1600], grams: 80, dollars: 20,
      colours: ['#b3170f', '#d9a521'], takes: { joints: 9, end: ['flame', 'blade', 'club', 'rattle'] }, moves: true,
      say: 'plates on a cord, thinner and thinner'
    },
    {
      id: 'devil-tail', name: 'Tail with an arrow', size: [50, 170, 900], grams: 14, dollars: 5, colours: ['#a81414'],
      takes: { end: ['arrow', 'heart', 'fork', 'plug'], curl: 0.5, thick: 1 }, moves: true,
      say: 'rubber on spring wire. A second colour is for its end'
    },
    {
      id: 'flame-mane', name: 'Mane of flames', lies: 'path', wide: 24, size: [60, 260, 2400], grams: 28, dollars: 14,
      colours: [ '#c3160e', '#ff7a12', '#ffd23a' ], takes: { high: 46, wild: 0.4 }, moves: true,
      say: 'curled locks of felt in three colours, red below, yellow at the tips'
    },
    {
      id: 'mane', name: 'Mane', lies: 'path', wide: 22, size: [60, 260, 2400], grams: 34, dollars: 10,
      colours: ['#4a2c17'], takes: { high: 60, falls: ['both', 'left', 'right'], wave: 0.3 }, moves: true,
      say: 'long hair that falls to one side or both. More colours lie one after the other: a rainbow'
    },
    {
      id: 'mohawk', name: 'Mohawk', lies: 'path', wide: 14, size: [40, 180, 1600], grams: 24, dollars: 7,
      colours: ['#39d353', '#1a6a2a'], takes: { high: 45, full: 1, spiked: false },
      say: 'a stiff brush, dipped in a second colour. spiked: with sugar water'
    },
    {
      id: 'wig', name: 'Wig', size: [60, 160, 700], of: 'across', grams: 70, dollars: 14, colours: ['#e9e4d8', '#1b1b20'],
      takes: { kind: ['curls', 'judge', 'long', 'bob', 'beehive', 'punk'], big: 0.5, fringe: true }, moves: true,
      say: 'a full head of hair, sewn on a cap'
    },
    {
      id: 'feather-crest', name: 'Feather crest', lies: 'path', wide: 10, size: [40, 160, 1400], grams: 14, dollars: 9,
      colours: ['#e01b24', '#ffb400'], takes: { high: 70, full: 1, lean: 0.5 }, moves: true,
      say: 'a line of long feathers'
    },
    {
      id: 'pompom', name: 'Pompom', size: [14, 45, 300], of: 'across', grams: 7, dollars: 2,
      colours: ['#f2f0ea', '#c8141f'], takes: { kind: ['wool', 'strands', 'tinsel'], second: 0.2, loose: 0.2 },
      say: 'second: how much of it is in the second colour'
    },
  ] },
  {
    family: 'hides', foot: [0.8, 0.6], name: 'Hides, scales, spikes', say: 'soft sheets that follow the surface, and what stands on them', lies: 'bend', fix: 'glue', of: 'wide', shows: [], rows: [
    {
      id: 'fur', name: 'Fur', size: [30, 160, 1500], grams: 40, dollars: 9, colours: ['#6b4a2c', '#c9a57a'], takes: { deep: 14, high: 0.7, spots: 0 }, say: 'a piece of long pile, cut to a rounded shape. high: how high it is, as a share of its width'
    },
    {
      id: 'scales', name: 'Rows of scales', size: [30, 160, 1500], grams: 48, dollars: 14, colours: ['#c79a2a', '#7d1210'], takes: { each: 16, high: 0.7 }, say: 'plastic scales that overlap like tiles'
    },
    {
      id: 'shell', name: 'Turtle shell', lies: 'flat', size: [60, 220, 1600], grams: 160, dollars: 26,
      colours: ['#4c6b2f', '#c9b36a'], takes: { pattern: ['rings', 'star', 'plain'], high: 0.36, spikes: 0 },
      say: 'vacuum-formed, the plates laid on one by one. spikes: 1 is a tortoise with a grudge'
    },
    {
      id: 'spikes', name: 'Rubber spikes', lies: 'flat', size: [8, 26, 260], of: 'high', grams: 6, dollars: 2,
      colours: ['#1d1d20', '#8a8a90'], takes: { kind: ['cone', 'thorn', 'stud', 'crystal'], wide: 1, worn: 0 },
      say: 'soft: they bend. Use count and along for a row'
    },
    {
      id: 'studs', name: 'Row of studs', lies: 'path', wide: 12, size: [40, 200, 2400], of: 'long', grams: 26, dollars: 6,
      colours: ['#c9ccd2', '#17171a'], takes: { kind: ['pyramid', 'cone', 'dome'], gap: 16, high: 1 },
      say: 'on a rubber strap, as on a leather jacket. Chrome, until you say another colour'
    },
    {
      id: 'claws', name: 'Claws', lies: 'flat', size: [16, 50, 400], grams: 16, dollars: 5,
      colours: ['#1a1714', '#8a6a48'], takes: { kind: ['bird', 'bear', 'cat', 'sloth'], toes: 4, long: 1 },
      say: 'resin claws in a foot of rubber or plush'
    },
    {
      id: 'paw', name: 'Paw', lies: 'flat', size: [24, 70, 500], grams: 24, dollars: 7,
      colours: ['#8a5a34', '#e8a0a6', '#ece4d2'], takes: { kind: ['cat', 'bear', 'rabbit'], toes: 4, claws: 0.3 },
      say: 'plush, with felt pads sewn on by hand'
    },
    {
      id: 'tentacle', name: 'Tentacle', lies: 'flat', size: [40, 150, 1000], of: 'long', grams: 44, dollars: 12,
      colours: ['#6a3d8f', '#e7a6c8'], takes: { kind: ['octopus', 'squid'], curl: 1.7, suckers: 26 }, moves: true,
      say: 'soft silicone with suckers. It never quite stops'
    },
    {
      id: 'bone-ribs', name: 'Ribs', lies: 'path', wide: 60, size: [60, 200, 1600], of: 'long', grams: 60, dollars: 16,
      colours: ['#ece4cf'], takes: { kind: ['ribs', 'fish', 'dragon', 'spine'], count_of: 8, reach: 1, worn: 0.4 },
      say: 'a spine with ribs that lie round the body. worn: some are broken'
    },
    {
      id: 'moss', name: 'Moss and ferns', size: [30, 120, 900], grams: 18, dollars: 6,
      colours: ['#4e7a2a', '#8fae4a', '#c8402a'],
      takes: { kind: ['forest', 'moss', 'fern', 'mushrooms', 'meadow'], wild: 0.6, high: 0.7 },
      say: 'as if it had stood in the wood for years. Third colour: mushrooms and flowers'
    },
  ] },
  {
    family: 'hats', foot: [0.62, 0.62], name: 'Hats and helmets', say: 'for the top', lies: 'flat', fix: 'glue', of: 'across', shows: [], rows: [
    {
      id: 'top-hat', name: 'Top hat', size: [30, 100, 700], grams: 34, dollars: 9, colours: ['#15151a', '#a01822'], takes: { high: 0.9, bent: 0.1 }, say: 'silk, with a band. bent: how crooked'
    },
    {
      id: 'bobble-hat', name: 'Bobble hat', size: [30, 95, 700], grams: 36, dollars: 8, colours: ['#2f6db3', '#f4f1ea'],
      takes: { stripes: 2, bobble: 1, slouch: 0 }, moves: true, say: 'knitted, rolled brim, a pompom that wobbles'
    },
    {
      id: 'crown', name: 'Crown', size: [24, 80, 600], grams: 30, dollars: 12,
      colours: [ '#e2b23a', '#c01830', '#2a5fc0' ], takes: { points: 8, high: 0.52, gems: true, cap: true },
      say: 'gold card with glass stones, velvet inside'
    },
    {
      id: 'party-hat', name: 'Party hat', size: [20, 60, 400], grams: 8, dollars: 1,
      colours: [ '#ff4d6d', '#3fc1c9', '#ffd23f' ],
      takes: { print: ['stripes', 'spiral', 'zigzag', 'dots', 'stars'], high: 1.25, frill: false }, fix: 'tape',
      say: 'a paper cone with a rubber band that is already too tight'
    },
    {
      id: 'cowboy-hat', name: 'Cowboy hat', size: [40, 130, 800], grams: 42, dollars: 11, colours: ['#8a5a30', '#3a2413'],
      takes: { crease: ['cattleman', 'pinch', 'open'], high: 0.42, curl: 0.7 },
      say: 'blocked felt with a leather strap. curl: how far the brim is bent up'
    },
    {
      id: 'pirate-hat', name: 'Pirate hat', size: [40, 130, 800], grams: 40, dollars: 12,
      colours: ['#17161a', '#d8b24a', '#c8141f'],
      takes: { kind: ['tricorn', 'bicorn'], badge: ['skull', 'star', 'spanner', 'none'], feather: true },
      say: 'felt, with gold braid. Third colour: the plume'
    },
    {
      id: 'chef-hat', name: 'Chef\'s hat', size: [30, 90, 600], grams: 20, dollars: 6, colours: ['#f7f6f2', '#c8321e'],
      takes: { pleats: 18, puff: 0.6, lean: 0.4, splash: 0 }, moves: true,
      say: 'a soft white mushroom of cotton. splash: how much of the sauce it got'
    },
    {
      id: 'wizard-hat', name: 'Wizard hat', size: [40, 120, 800], grams: 32, dollars: 9, colours: ['#2a2f7d', '#f2d24a'],
      takes: { stars: 14, bent: 0.6, crumple: 0.6 }, moves: true, say: 'with stars and moons. Its tip hangs over'
    },
    {
      id: 'viking-helmet', name: 'Horned helmet', size: [40, 120, 700], grams: 70, dollars: 16,
      colours: ['#9aa0a8', '#e8dcc0', '#c79a3e'],
      takes: { horns: ['bull', 'up', 'ram', 'none'], guard: ['nose', 'spectacle', 'none'], dents: 0.3 },
      say: 'no viking wore horns. Looks right all the same'
    },
    {
      id: 'hard-hat', name: 'Hard hat', size: [40, 120, 700], grams: 60, dollars: 8, colours: ['#ffc21a', '#d8dde0'],
      takes: { ribs: 3, brim: ['peak', 'round'], tape: false, scuffs: 0.3 },
      say: 'plastic, with the sticker still on. It protects nothing here'
    },
    {
      id: 'propeller-cap', name: 'Propeller cap', size: [30, 90, 500], grams: 26, dollars: 8,
      colours: [ '#e01b24', '#ffd23f', '#2a6cff' ], takes: { gores: 8, blades: 2, peak: true }, moves: true,
      say: 'cotton slices. The propeller turns when it drives'
    },
    {
      id: 'santa-hat', name: 'Santa hat', size: [30, 100, 700], grams: 28, dollars: 6,
      colours: ['#c8141f', '#f7f6f2', '#2f7d3a'], takes: { long: 0.5, flop: 0.8, stripes: 0, bell: false }, moves: true,
      say: 'red felt, white fur, a bobble. stripes: and it is an elf\'s, in the third colour'
    },
    {
      id: 'halo', name: 'Halo', foot: [0.2, 0.2], size: [30, 90, 500], grams: 12, dollars: 6, watts: 0.5, colours: ['#ffd98a', '#c9ccd2'],
      takes: {
        style: ['ring', 'double', 'rays', 'stars', 'broken'], high: 0.75, slant: 8
      }, moves: true, shows: ['on', 'off'], say: 'a glowing ring on a wire that sways. high: above the surface, in widths, slant: degrees'
    },
  ] },
  {
    family: 'cloth', foot: [0.3, 0.1], name: 'Cloth', say: 'moves with the wind of driving, tears and burns', lies: 'flat', fix: 'ties', of: 'long', moves: true, shows: [], rows: [
    {
      id: 'cape', name: 'Cape', size: [60, 240, 1600], grams: 38, dollars: 12, colours: ['#b3121c', '#1d1d24', '#e2b23a'],
      takes: { print: ['plain', 'star', 'bolt', 'skull', 'stripes', 'hem', 'ragged'], wide: 0.9, collar: false },
      say: 'hangs from two points and flies behind. Second colour: the lining, third: the print'
    },
    {
      id: 'flag', name: 'Flag on a pole', size: [40, 150, 1200], grams: 26, dollars: 8, colours: ['#f4f1ea', '#c8141f'], takes: {
        print: ['stripes', 'skull', 'checker', 'plain', 'cross', 'star', 'bolt'], high: 1.5
      }, say: 'whips when it drives'
    },
    {
      id: 'pennant', name: 'Pennant on a whip', size: [40, 120, 900], grams: 14, dollars: 5,
      colours: ['#ff7a12', '#f4f1ea'],
      takes: {
        high: 2.2, print: ['plain', 'halves', 'stripes', 'checker', 'border', 'chevrons'],
        end: ['point', 'swallow', 'square']
      },
      say: 'on a bending glass rod, as on a beach buggy'
    },
    {
      id: 'scarf', name: 'Scarf', size: [60, 220, 1400], grams: 28, dollars: 7, colours: ['#c8141f', '#f4f1ea'],
      takes: { stripes: 5, wide: 1, ends: false },
      say: 'knitted. ends: only the last hand\'s breadth in the second colour'
    },
    {
      id: 'streamers', name: 'Streamers', size: [40, 180, 1400], grams: 8, dollars: 3,
      colours: [ '#ff4d6d', '#ffd23f', '#3fc1c9' ], takes: { count_of: 5, wide: 1, curl: 0 },
      say: 'thin ribbons that draw every turn in the air. curl: as on a present'
    },
    {
      id: 'bow-tie', name: 'Bow tie', of: 'wide', moves: false, fix: 'glue', size: [16, 60, 400], grams: 8, dollars: 3,
      colours: ['#c8141f', '#ffffff'], takes: { print: ['dots', 'stripes', 'plain'], full: 1 },
      say: 'silk, tied, and glued so that it stays tied'
    },
    {
      id: 'necktie', name: 'Necktie', size: [40, 160, 900], grams: 14, dollars: 4,
      colours: ['#22305e', '#c9a24a', '#f4f2ec'],
      takes: { print: ['stripes', 'dots', 'check', 'half', 'plain'], stripes: 6, wide: 1, collar: false },
      say: 'for a serious robot. collar: true, for a very serious one'
    },
    {
      id: 'skirt', name: 'Fringe', lies: 'path', wide: 8, size: [80, 400, 3600], grams: 40, dollars: 9,
      colours: ['#d9c48a', '#a8803a'],
      takes: { kind: ['threads', 'grass', 'tassels', 'beads', 'feathers'], high: 50, full: 0.7 },
      say: 'hangs from a braid round the lower edge and swings'
    },
    {
      id: 'rags', name: 'Rags', size: [40, 140, 900], grams: 14, dollars: 2, colours: ['#6a5f4c', '#a34a32'],
      takes: { strips: 4, wide: 0.8, dirt: 0.5, patch: true }, say: 'torn from the start, tied on with string'
    },
  ] },
  {
    family: 'mascots', foot: [0.55, 0.5], name: 'Dolls and mascots', say: 'company for the drive', lies: 'flat', fix: 'ties', of: 'high', shows: [], rows: [
    {
      id: 'teddy', name: 'Teddy bear', size: [30, 95, 700], grams: 48, dollars: 12,
      colours: ['#a8713c', '#e2c08e', '#c8141f'],
      takes: { pose: ['sit', 'wave', 'flop'], eyes: ['buttons', 'beads', 'cross'], tie: true },
      say: 'plush, sewn in a hurry, held by a cable tie'
    },
    {
      id: 'rubber-duck', name: 'Rubber duck', size: [20, 55, 500], grams: 24, dollars: 3,
      colours: ['#ffd21f', '#ff8a12', '#17181b'],
      takes: { wears: ['nothing', 'shades', 'helmet', 'horns'], mood: ['calm', 'cross', 'worried'] },
      say: 'squeaks when it is hit'
    },
    {
      id: 'nodding-dog', name: 'Nodding dog', size: [30, 70, 400], grams: 44, dollars: 9,
      colours: ['#8a5a30', '#f1e6d2', '#c8141f'],
      takes: { breed: ['beagle', 'dachshund', 'bulldog', 'shepherd'], spots: 0.4 }, moves: true,
      say: 'flocked, its head on a spring. Agrees with everything'
    },
    {
      id: 'garden-gnome', name: 'Garden gnome', size: [40, 110, 800], grams: 120, dollars: 14,
      colours: ['#c8141f', '#2f6db3', '#f4d8bc', '#efeae0'],
      takes: {
        holds: ['lantern', 'spade', 'fish', 'mug', 'sign', 'nothing'], mood: ['jolly', 'grim', 'asleep'], beard: 0.5,
        chips: 0.2
      },
      say: 'painted plaster. It will not end well'
    },
    {
      id: 'dashboard-dancer', name: 'Dashboard dancer', size: [40, 95, 400], grams: 40, dollars: 11,
      colours: ['#d99a2a', '#cdb06a', '#ff4f8b'],
      takes: { who: ['pineapple', 'frog', 'banana'], plays: ['none', 'ukulele', 'maracas'], skirt: true, shades: false },
      moves: true, say: 'on a spring, in a grass skirt. A pineapple, a frog or a banana'
    },
    {
      id: 'plastic-dinosaur', name: 'Plastic dinosaur', size: [30, 80, 600], grams: 30, dollars: 5,
      colours: ['#4f8a3c', '#c9d28a', '#2c4a24'],
      takes: { kind: ['rex', 'longneck', 'horned', 'plated'], roar: 0.5, stripes: true },
      say: 'from a bag of twelve, with the mould line still on. Roars in silence'
    },
    {
      id: 'skull', name: 'Skull', size: [24, 70, 500], grams: 60, dollars: 14, colours: ['#e9e0c8', '#c8281e'],
      takes: { kind: ['human', 'cat', 'crow'], eyes: ['hollow', 'marbles', 'bolts', 'googly'], jaw: true, age: 0.5 },
      moves: true, say: 'resin, with a loose jaw'
    },
    {
      id: 'cactus', name: 'Cactus in a pot', size: [30, 80, 500], grams: 60, dollars: 7,
      colours: ['#4a8a45', '#b8623a', '#ff5fa2'],
      takes: { kind: ['saguaro', 'barrel', 'paddle'], arms: 2, flower: true, face: ['none', 'smile', 'grumpy'] },
      say: 'felt, stuffed hard. The pot is real'
    },
  ] },
];
