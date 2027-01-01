# The dressing-up aisle

Everything a robot can wear that is only for looks: 234 things in 22 families. This is for whoever adds to it.

## How it fits together

| where | what |
| --- | --- |
| `core/fun/list/*.js` | the shelves: one row for each thing, with sizes, grams, dollars, watts, colours and what can be said about it |
| `core/fun/` | from words to places on the real surface (`where.js`, `place.js`, `wrap.js`), weight and allowance (`check.js`), changing a list of looks (`edit.js`), whole outfits (`schemes.js`), ideas (`ideas.js`). No three, no wasm except for prints: it runs in the workshop and in the page |
| `core/fun/art/` | the print shop: everything flat is drawn here as outlines |
| `client/fun/{light,creature,graphics}/` | the models: one function for each thing |
| `client/fun/index.js` | the door: `dress(built, model.looks, { scene, light, loose })` → `worn` |
| `client/fun/box.js` | dresses machines in the box, on a bench, on the test floor |
| `client/fun/paper.js` | the same looks for the pictures that agents get, drawn without a graphics card |
| `client/fun/picture.js` | pictures that agents brought themselves (**own-picture**), fetched once from `/decal/<id>` and shared by all who wear them. Each is a sheet of its own with the `photo` pattern of `material.js`; the server keeps the files (`server/decals.js`) and gets them (`server/bring.js`) |
| `client/fun/photo.js`, `server/mirror.js` | the mirror: a photo from the page of the person who watches |
| `server/dress.js` | the tool `dress` |
| `sim/fun.js` | what falls off, what hangs, what burns, what a lamp does about it. Events `look` and `show` of the tape |

A look in a design:

    { "id": "eyes", "use": "googly-eyes", "on": "the front", "both": true, "size": 40, "when": { "hit": "dizzy" } }

`on` is an item, a link or words; `face` one side of it; `at` words or `[right, up]` mm from the middle of that side; `along` a line for strips;
`turn`, `tilt`, `lift`, `stand`, `count`, `colour`, `text`. `dress {"show": "how"}` says it all in the words agents read.

## Adding a thing

**1. A row** in `core/fun/list/<job>.js`. The usual size, grams, dollars and watts belong together; they are worked out for other sizes.

    { id: 'tusks', name: 'Pair of tusks', size: [40, 120, 700], grams: 60, dollars: 14, colours: ['#efe6cc', '#c79a3e'], takes: {}, say: '…' }

`lies` says how it meets the surface: `flat` (a stiff foot; foam goes under it by itself), `bend` (follows the surface), `point` (a small foot),
`path` (along a line), `print` (lies on it like paint), `finish` (a whole item). `foot` is the size of the foot as a share of `size`. A tall
thing with a foot that is drawn too large finds no place on a small robot, so say what really touches.

**2. The model**, a function with the same name in a file of your folder (`client/fun/<job>/`), exported from its `index.js`:

    export const tusks = {
      tusks(k, s) {
        const [ivory, brass] = s.colours;
        k.pipe([[0, 0, 0], …], s.size * 0.08, { stuff: 'horn', colour: ivory });
      },
    };

- Millimetres. x to the right, y up, z off the surface, the middle of the foot at 0, as somebody sees it who stands in front of that spot.
- `s`: `size`, `foot: [w, h]`, `wide`, `long` (for `path`: draw from x = 0 to `s.long`), `colours`, `takes`, `text`, `rnd()` (the same accidents every time),
  `twin`, `near`, `art.outlines` (rows with `words: true`: letters as `[[outer, hole, …], …]`).
- Never lean "to the left". Ask for a direction of the robot: `k.way.front`, `up`, `outside` …, or `k.facing({ z: 'up', x: 'front' }, draw)`. Then it stands
  right on a lid, on a wall and on the other side.
- `k` is the kit of the parts (`client/parts/README.md` if it is there, else the head of `client/parts/kit.js`) and, on top, `sheet`, `feather`, `lock`, `pelt`, `limp`, `joint`, `lamp`,
  `lit`, `screen`, `cloth`, `laser`, `puff`, `sound`: see the head of `maker.js`. Stuffs and patterns: `material.js`, `client/parts/stuff.js`.
- Something that shines is drawn with `k.lit(colour, name)` and gets a `k.lamp({ at, out, colour, power, size, name })` where its light comes from. Three lamps near the
  camera light their surroundings for real, the others only glow; you need not care which.
- Something that moves goes into `k.joint(name, { kind, at, axis, … }, draw)`. Kinds and their words: head of `anim.js`. A word sent by `show` reaches every joint and
  screen of the look, so give the words of the row (`shows`) to the joint.
- No text with `k.text` where the words are the agent's own: use a print, a screen, `writeStrokes` (`core/fun/art/strokes.js`) or `words: true`.
- About 2000 to 9000 triangles for a thing of 10 cm. `s.near` is false when it is far away: leave the small things out.

**A print instead** is a function in `core/fun/art/<file>.js`, called like its row:

    'my-sticker': ({ size, colours, takes, rnd }) => { const p = new Pen(size, size * 0.6); p.fill(colours[0], p.star(5, size * 0.3)); return p.done(); }

A `Pen` fills, strokes, joins, cuts and writes outlines. Layers may be soft (`{ soft: mm }`) or fade out. `art.heads = true` if it goes somewhere (flames); `p.done({ mirrors: false })` if it must not be turned over for the other side.

**3. Look at it.** Nobody has to start the game:

    node tools/fun.mjs mouths            writes public/fun/sheet-<family>.json (all: every shelf)
    node tools/build.js
    node tools/plain.mjs 4732            and then /fun.html?sheet=mouths

`&eye=x,y,z &at=x,y,z &look=<id> &dark &haze=0.6 &wind=0,3,0 &spin=0.8 &shake &plain`. A thing without a model is a kraft paper tag with its name. `/fun.html?on=<name>` is a dressed robot
of `robots/dressed/` (`node tools/fun.mjs robots/dressed/<name>.json`). `window.lab.worn.show(id, word)`, `.fall(id)`, `.hang(id)`, `.knock(1)` try the rest.
`node tools/test.js fun` puts every row on a box, checks places, allowance, outfits and what a fight does.

`&with=<name>,<name>` puts more dressed robots beside the first, `&bare` undresses them all, and `window.lab.cost()` says what a frame costs.

## What an agent sees

`paper.js` turns the same models into pieces for `core/draw.js`, which draws without a graphics card. Screens are drawn lamp by lamp, glass thin, and printed letters are cut out of
the letter picture (`inked.js`). Things with words lie so on a lid that somebody in front of the robot can read them (`core/fun/dress.js`), unless `turn` or `stand` is given.
`server/dressed.js` puts the pictures together and remarks on what drags on the floor or is in the way of something that turns.

## What nobody should change without thinking

- **A number an agent gives has a range** (`core/fun/ranges.js`). It is read from the row's `say` ("horns: 1 to 5"), so write it there. Without it a beard with `long: 0` is cut into
  pieces until the memory is full. A size never goes down to 0, and one robot gets 320,000 triangles before the rest is made in the coarser way (`index.js`, `MOST`).

- **Looks are no items.** They touch nothing, push nobody, and no sensor sees them. That is why they need no other rules against armour, weapons, ballast and tricks.
  The engine knows only their weight. An allowance (5 % of the weight limit, 10 % of the money, 3 W for each kg) does not count; what goes over it does.
- `sim/fun.js` has dice of its own. With the fight's, a hat would change who wins.
- What comes off is `hold` newtons against the blow (`core/fun/check.js`). No two are glued on equally well, so twins do not fall together.
- Lamps go dark with the robot's battery unless the look has a small cell of its own (`cell: true`).
- One draw call for all solid looks of an item, one for its prints, one for what is clear. A `stamp` or a joint costs one more.
- `material.js` builds on the shader of `client/parts/stuff.js` and looks for a few lines in it. If those change there, the page stops with an error that names the line.
- Real lights: 3 spots and 1 all round for a scene, none on a bench, because a new light makes the graphics card work out every surface again.

## The list, in three jobs

All of it is made.

### light: 70 things, all made (the rows of `moving-jaw` and `halo` stand in `list/creature.js`)

`light/bits.js` holds what lamps share: `glow` (how bright something shines: 0.05 faint, 0.25 a clear colour, above 0.6 it bleaches), `beam` (light on the surroundings with
only a weak card in front of the lamp itself), `pool` (light lying in a mirror), `lens`, `glass`, `bowl`, `hoop`, `screw`, `allen`, `bolt`, `eyelid`, `eyeball`, `lid`, and `ahead`
and `upright`, which turn a thing so that it is right on a wall and on a lid.

- strips: **led-strip**, **led-strip-pixels**, **neon-tube**, **neon-word**, **underglow**, **light-pipe**, **fairy-lights**, **christmas-lights**, **el-wire**, **seam-light**
- lamps: **led-dot**, **led-ring**, **headlamp**, **headlamp-square**, **angel-eyes**, **spot-bar**, **beacon**, **siren-bar**, **tail-light**, **indicator**, **speed-lamp**, **porthole**, **vacuum-tube**, **plasma-ball**, **lava-lamp**, **reactor**
- screens: **led-matrix**, **led-matrix-colour**, **mouth-matrix**, **digits**, **nixie**, **small-tv**, **ticker**, **gauge**
- eyes: **googly-eyes**, **glass-eye**, **glow-eye**, **lidded-eye**, **shutter-eye**, **screen-eye**, **spider-eyes**, **cat-eyes**, **stalk-eyes**, **monocle-eye**, **goggles**, **eyebrows**, **eyelashes**, **scanner-eye**
- lasers: **laser-dot**, **laser-line**, **laser-cross**, **laser-stars**, **laser-ring**, **laser-turret**
- noise: **speaker**, **air-horn**, **clown-horn**, **bell**, **gong**, **siren**, **music-box**
- air: **smoke-tube**, **bubble-machine**, **confetti-cannon**, **cold-spark**, **steam-whistle**, **fan-streamers**
- mouths: **moving-jaw**
- wings: **flapping-wing**
- hats: **halo**

What was added to the kit for them:

- **A mirror, a bowl or a well that is seen from inside** is a `k.lathe(profile, stuff, { inside: true })`. Without it the kit turns every profile outwards.
- **A flat ring** as `k.prism([outline, hole])` closes when its two bevels are wider than the ring. Use `k.tube`.
- **Joints**: `bob` rises and sinks (`travel`, `rate`, `phase`, `swell`), `needle` points at a number and trembles, `jaw` opens, shuts, talks, snaps. A `servo` with
  `blink: seconds` shuts by itself for a moment, and with `startle` when something hits the robot.
- **Screens**: `k.screen({ w, h, cols, rows, … }, first)` also takes `disc` (round), `bare` (no black board), `bright` (less keeps more colour), `speed` of running text,
  `paint(x, y, t)` a colour for every lamp, `faces` pictures of its own, `cells`: then `k.cell(id, col, row, draw, { ghost })` draws each lamp as a thing (digits, number tubes).
  `ghost`: not there at all while it is dark.
- **Lamps with a life of their own**: a channel called `main!candle` does that word until somebody says another. `candle`, `breathe`, `twinkle`, `arc`, `scan`, `fast`, `flicker`.
- **Cloth**: `k.cloth({ strips, fan, … })` ribbons in the wind of a fan. **Puffs**: `fire: n, once: true` is a shot that comes only one time; sparks are drawn along their way.
- **Noise**: `k.sound({ what })`, a voice from `client/fun/voices.js`: honk, horn, bell, cowbell, jingle, gong, siren, music, whistle, roar, growl, laugh, fanfare, beep, purr, quack.
- **A row with `ahead: true`** points to the front of the robot by itself when it lies on a lid.

`robots/dressed/night-bus.json` and `doctor-ohm.json` wear a good part of it.

### creature: 82 things, all made

`form.js` and `blob.js` hold what they share: `loft`, `surface`, `sculpt`, `limb`, `faced` (a frame by directions, see below), `fibre` (combed hair: pattern `tress`, single hairs in
strands). `../print.js` cuts prints into cloth, so that a flag has clean edges.

- mouths: **shark-mouth**, **row-of-teeth**, **fangs**, **tusks**, **grille-mouth**, **moustache**, **beard**, **lips**, **tongue**, **duck-bill**, **beak**, **pig-snout**, **clown-nose**, **whiskers**, **dragon-whiskers**
- ears: **cat-ears**, **rabbit-ears**, **mouse-ears**, **elephant-ears**, **devil-horns**, **bull-horns**, **ram-horns**, **dragon-horns**, **antlers**, **unicorn-horn**, **antennae**
- wings: **feather-wing**, **bat-wing**, **dragonfly-wing**, **butterfly-wing**, **fin-back**, **spine-fins**, **fish-tail**
- tails: **fox-tail**, **tail-tuft**, **lizard-tail**, **devil-tail**, **flame-mane**, **mane**, **mohawk**, **wig**, **feather-crest**, **pompom**
- hides: **fur**, **scales**, **shell**, **spikes**, **studs**, **claws**, **paw**, **tentacle**, **bone-ribs**, **moss**
- hats: **top-hat**, **bobble-hat**, **crown**, **party-hat**, **cowboy-hat**, **pirate-hat**, **chef-hat**, **wizard-hat**, **viking-helmet**, **hard-hat**, **propeller-cap**, **santa-hat**
- cloth: **cape**, **flag**, **pennant**, **scarf**, **streamers**, **bow-tie**, **necktie**, **skirt**, **rags**
- mascots: **teddy**, **rubber-duck**, **nodding-dog**, **garden-gnome**, **dashboard-dancer**, **plastic-dinosaur**, **skull**, **cactus**

Every one has at least two `takes` besides its colours. Take a frame from `faced(k, { z: 'up', x: 'front' }, draw)` rather than from `k.facing` when you name z and x without y:
`k.facing` uses only the sign of x then, and on some sides of a robot nothing is drawn at all.

### graphics: 82 things, all made

Printed things are drawn in `core/fun/art/`: `labels.js`, `pictures.js` (nose art, comic strips), `covers.js` (what covers a whole side), `wear.js`, `signs.js`. `marks.js` holds
the little shapes (duck, kettle, spanner, …) that patches, medals, trims, tallies and patterns share. It is the one file of them that the page may load too.

- A drawing may have as many coats as it likes: `press.js` puts coats of one ink together and orders the rest, so that no two that touch end up at the same depth.
- Printed tin that is bent: cut the drawing along the bends (`cutUp` in `signs.js`), or its coats come through one another.
- To see what the words of a row do: `node tools/fun-more.mjs vents key` or `--file looks.json --name x --on wall|lid|drum|ball|wheel`, then `?sheet=x`.
- `robots/dressed/sunday-driver.json`, `field-hospital.json` and `breakfast-news.json` wear most of it.

- lettering: **lettering**, **lettering-outlined**, **lettering-block**, **number**, **brush-lettering**, **stencil-lettering**, **chalk**, **raised-letters**, **embroidered-patch**
- stickers: **flames**, **eyes-angry**, **shark-teeth-sticker**, **skull-sticker**, **pin-up-kettle**, **cartoon-bang**, **speech-bubble**, **comic-panels**, **warning**, **hazard-stripe**, **arrows**, **sponsor**, **sponsor-patch**, **barcode**, **kill-marks**, **inspection**, **splat**, **plaster**, **own-drawing**, **own-picture**
- patterns: **stripes**, **checkers**, **camouflage**, **pinstripes**, **tiger**, **leopard**, **dots**, **scale-pattern**, **half-tone**, **fade**, **plaid**, **cow**, **galaxy**, **circuit**
- finishes: **metallic**, **candy**, **pearl**, **flip-flop**, **big-flake**, **matte**, **gloss**, **crackle**, **glow-paint**, **chrome-wrap**, **carbon-wrap**, **wood-grain**, **rust-look**, **holo-wrap**
- weather: **rust-streaks**, **chips**, **mud**, **scorch**, **bullet-holes**, **stitches**
- trim: **chrome-strip**, **piping**, **exhausts**, **hood-scoop**, **blower**, **vents**, **spoiler**, **car-fins**, **bonnet-figure**, **wheel-trims**, **key**, **pipework**, **gears-deco**
- plates: **number-plate**, **name-badge**, **trophy**, **medal**, **road-sign**, **rosette**, **keep-out**

### What is worth another look in what is made

- `scarf`, `cape` lie flat on a lid in still air. Try `&wind`.
