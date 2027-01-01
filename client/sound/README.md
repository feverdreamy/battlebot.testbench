# Sound

A sound in Kerf is either worked out from numbers or put together from recordings. Everything has a computed form; where there is a recording it takes over, layer by layer (see Recordings). A hammer blow is worked out from the notes of a steel plate of that size, how long the hammer touches it, and what holds it.

To hear and see them: build (`node tools/build.js`), then open `sound.html`. Each sound has a button, a picture and its loudness. Below them every recording has a button of its own and is played as it was delivered. To measure them: `node test/sound.mjs`, and `node test/files.mjs` for the recordings.

## The door

```js
import { play, loop, room, listen, stage, volume, mute, pace, rain, prepare, wallMarks, want, credits } from './sound/index.js';

room('hall');                    // 'hall' | 'store' | 'box' | 'yard': the echo and what hums there. Changes over in about a second
listen(camera);                  // once a frame. three.js camera: near is louder, left is left, far is duller
stage('shop');                   // 'shop' | 'yard' | 'fight'. In a fight the shop drops by 15 dB, voices and room by 9

play('hammer', { material: 'aluminium', size: 0.2, force: 0.7, on: 'vise', at: mesh });      // once
const one = play('voice', { who: 'Wren', look, mood: 'puzzled', at: head });                 // one.loud is 0..1 right now: open the mouth with it
one.stop();

const saw = loop('bandsaw', { material: 'steel', at: machine });                              // a machine that keeps running
saw.set({ feed: 0.8 });  saw.off();  saw.on();  saw.stop();                                   // stop: runs down and is gone for good

volume('voices', 0.4);           // 0..1, 0.7 is as intended. Groups: work, voices, room, fight. Remembered on this computer
mute();                          // turns everything off or on, says which: true is quiet
want('shop', ['file', 'drill']); // which recordings are needed, and by whom. Rooms and fights do it by themselves
await credits();                 // { short, long: [lines] }: whose recordings they are. The licence asks for it to be shown in the game
pace(3);                         // the shop at three times the speed: fewer and closer strokes, never higher ones
```

Everything may be called before the first click or key press. It is not heard until then, because browsers do not allow it.

## What any sound can be told

| | |
|---|---|
| `at` | where: a mesh, a Vector3, `[x, y, z]`, or a function that gives one. Without it the sound is in the middle and near |
| `material` | a name from the catalogue, a look, or one of `steel hard spring iron aluminium titanium brass copper glass concrete wood plastic clear carbon board rubber card` |
| `size`, `mass` | of the part, metres and kilograms. One of them is enough |
| `force` | 0..1 |
| `on` | what it lands on: `wood steel concrete crate rubber anvil vise floor yard` |
| `seconds` or `speed` | how long the action takes on screen, or how many times faster than usual. Pitch stays |
| `in` | seconds from now |
| `louder` | dB more or less |
| `who` | who makes it. The same sound twice within 24 ms by the same one is played once |

## Once: `play`

**Hands.** `driver` (mm, clicks) `hexkey` (turns) `ratchet` (turns, teeth) `hammer` (blows, kind: 'soft' for a mallet) `file` `saw` `sand` `cloth` (one stroke each, or `strokes`) `lift` `put` `drop` `screws` (many, tray) `tape` (out: false lets it run back) `drawer` (open, load) `crate` (mass, of) `heave` (a crate picked up) `solder` `rattle` (a spray can) `sip` `cup` `snip` `strip` `crimp` `plug` (big) `switch` `ziptie` `chuck` `vise` `belt` `press` `paper` `pencil` `tool` (put back on its hook)

**Shop.** `bend` (thick, in metres) `offcut` `relay` `clamp` `door` (open) `chip` (slag) `quench` `done`

**Crew.** `step` (on, weight, hurry) `rustle` `hop` `slither` `pat` `clap` (claps) `highfive` `voice` (who, look, and `mood` or `text`). Moods: `pleased proud puzzled startled greet bye effort sad think laugh yes no`. The same name and body always give the same voice. Voices share an allowance that refills slowly, so most `voice` calls are not heard. Call it for every line and let the desk choose.

**Fight.** `hit` (energy in J, whole: kg of the machine hit, material, mass, size, by, byMass, bySize, how: 'blade' | 'ram' | 'floor' | 'wall') `crash` (energy, whole, glass, sheet) `crumple` `glass` `snap` (mm) `horn` `hornEnd` `beat` `zap` `gas` `vent` `whip` `gears` `squeal`

**Yard.** `beam` (long, mass) `chain` (links, link) `groan` `burst` (a tyre) `hose` `valve` `concrete` `stomp` (mass) `grip` (the big hands close) `walls`

The name of a machine works here as well: `play('drill', { seconds: 2 })` is one hole.

## Machines: `loop`

| name | numbers it follows |
|---|---|
| `drill` `driving` | rpm, touch 0..1 (how hard it works), slip 0..1 (the clutch), material, size |
| `grinder` | touch, rpm, material, size |
| `file` `hacksaw` `sand` `cloth` | stroke (m/s, 0 is still), press, material |
| `spray` `sizzle` | near, wet |
| `bandsaw` | feed, thick, material |
| `mill` | feed, rpm, flutes, chatter, big, material |
| `lathe` | feed, rpm, material, gap and sides (a bar that is not round yet) |
| `printer` | pace, fan |
| `tig` `mig` `plasma` `waterjet` | amps, wild, touch |
| `furnace` `fire` | size, draught |
| `pump` `hydraulics` | flow, push (0..1 of its pressure), size |
| `compressor` | rpm |
| `roll` `gantry` | v (m/s), load (kg), seam (m between joints of the floor) |
| `servo` `hand` `joints` | move -1..1, load, mass. `joints` are all the joints of a leg together |
| `hoist` `winch` | v, load, mass, link, grind |
| `engine` | cylinders, litres, stroke, fuel 'petrol' or 'diesel', muffler, turbo, idle, most. Either rpm from the physics, or throttle and load. stall: 1 kills it. Three things make it loud: how fast it runs, how hard it works, how big it is. A recording stands for it only if its cylinders beat at a speed that recording has (`engineLike`) |
| `tracks` `tyres` | v, turn, slip, mass |
| `rotor` | rpm, teeth, radius, mass, load, poles (pairs), gear, motor 0 or 1 |
| `drive` | left, right (turns of the wheels per second), load, gear, poles, brushed |
| `scrape` | v, material, mass |
| `lamps` `air` `rain` | the room uses these |

Only as recordings, silent without them. `hard` 0..1 says how much of it there is, 0 is nothing:

| name | numbers it follows |
|---|---|
| `grind` | hard, material. A blade that stays on the metal |
| `saw` | hard, material, big (as tall as a person), rpm |
| `shaking` `bearing` | hard, rpm. A rotor that is bent, a bearing that runs dry |
| `slipping` `arc` `leak` `burning` `steam` `jet` | hard. A belt, a live wire, gas, a pool of fuel, boiling water, oil under pressure |

`on: 1` or `on: 0` for all of them. Only what can be heard takes any work: 1 to 4 % of one processor core each.

## Which call for which act

For whoever builds the bench, the house, the page or the yard. Every call below has a recording behind it, and a computed sound until that has arrived (the lines marked * are silent without one). `at` is left out here: always give it, or the sound sits in the middle of the head. `test/files.mjs reach` runs every call in this table, so a name that is wrong here does not pass.

| act | call | worth knowing |
|---|---|---|
| **Bench** | | |
| a screw with the hand screwdriver | `play('driver', { mm: 3, clicks: 0, seconds: 1.4 })` | one turn of the wrist after the other. `seconds`: as long as the hand moves |
| a screw with the power driver | `play('driver', { mm: 4, clicks: 3, seconds: 1.1 })` | the clutch rattles at the end |
| hex key | `play('hexkey', { turns: 2, seconds: 1.4 })` | |
| ratchet, nuts | `play('ratchet', { turns: 1, seconds: 1.2 })` | |
| hammer | `play('hammer', { blows: 2, force: 0.7, material: 'steel', on: 'anvil' })` | `kind: 'soft'` for a mallet (computed) |
| file | `play('file', { strokes: 3, material: 'aluminium' })` | one call for a row of strokes, not one for each |
| hacksaw | `play('saw', { strokes: 4, material: 'steel' })` | |
| sandpaper | `play('sand', { strokes: 4, material: 'wood' })` | |
| drill | `loop('drill', { on: 0, material: 'steel' })` | `set({ on: 1 })`, then `touch` 0..1 while it is in the metal. One hole without a loop: `play('drill', { seconds: 2 })` |
| bench grinder, sharpening | `loop('grinder', { on: 0, material: 'steel' })` | `touch` 0..1 |
| soldering | `play('solder', { seconds: 1 })` | |
| cutting, stripping, crimping a wire | `play('snip')` `play('strip')` `play('crimp')` | |
| plug, cable tie | `play('plug')` `play('ziptie')` | `big: true` for a battery plug |
| pressing in a bearing | `play('press', { seconds: 1.1 })` | |
| taking a part | `play('lift', { mass: 0.1, material: 'steel' })` `play('lift', { mass: 2, material: 'steel' })` `play('lift', { mass: 0.1, material: 'plastic' })` | small or heavy is decided at 0.6 kg or 16 cm |
| putting it down | `play('put', { mass: 0.1, material: 'steel', on: 'wood' })` `play('put', { mass: 2, material: 'steel', on: 'wood' })` `play('put', { mass: 0.1, material: 'plastic', on: 'wood' })` | |
| a box of screws | `play('lift', { of: 'screws' })` `play('put', { of: 'screws' })` `play('screws', { many: 12 })` | |
| shaking a spray can, spraying | `play('rattle', { seconds: 1.3 })` `play('spray', { seconds: 1.4 })` | longer than 2 s: `loop('spray', { near: 0.6 })` (computed) |
| **Machines along the wall** | | |
| bandsaw | `loop('bandsaw', { on: 0, material: 'steel' })` | `feed` 0..1 while it cuts |
| mill, lathe | `loop('mill', { on: 0 })` `loop('lathe', { on: 0 })` | `feed` 0..1 |
| waterjet, plasma | `loop('waterjet', { on: 0 })` `loop('plasma', { on: 0 })` | on only while it cuts |
| TIG, MIG | `loop('tig', { on: 0 })` `loop('mig', { on: 0 })` | on only while the arc burns |
| 3D printer | `loop('printer', { on: 0 })` | very soft. One is enough |
| **House** | | |
| the room one stands in | `room('hall')` `room('store')` | air and echo. `at` of everything goes through the house's own `room.out()` |
| drawer, crate | `play('drawer', { open: true })` `play('crate', { mass: 4 })` | |
| trolley | `loop('roll', { v: 0, load: 20 })` | `v` in m/s, 0 when it stands |
| talking | `play('voice', { who: 'Wren', mood: 'puzzled' })` | computed, no recording |
| **Page** | | |
| over a button, a button, back | `play('ui_touch')` * `play('ui_press')` * `play('ui_back')` * | `ui_touch` only for what can be pressed, not for every line of a list |
| a window opens, closes | `play('ui_open')` * `play('ui_close')` * | |
| a sheet or drawing comes | `play('ui_draw')` * | |
| done, refused | `play('ui_done')` * `play('ui_refused')` * | |
| something new arrives, time is up | `play('ui_arrives')` * `play('ui_time')` * | |
| **Yard** | | |
| the yard | `room('yard')` | |
| the four walls fall | `play('walls', { seconds: 9, many: 4 })` | see below for the moments they land |
| the big hand swings, closes, lets go | `play('giant_hand', { is: 'swing' })` * `play('giant_hand', { is: 'close' })` * `play('giant_hand', { is: 'release' })` * | `loop('hand', { move: 0 })` is the computed motor in it |
| gantry, hoist | `loop('gantry', { v: 0 })` `loop('hoist', { v: 0 })` | `v` in m/s |
| a heavy chain is dragged, goes tight | `play('chain', { link: 0.05, links: 26, on: 'concrete' })` `play('whip', { chain: true, whole: 1400 })` | |
| the change from the shop to the yard and back, the press, the forklift, the steel hands, the gate | `new YardSound(yard)` from `sound/yard.js`, `update(dt)` after the yard's own | **Place**, client/yard/yard.js. It reads `yard.u`, `yard.marks()` and where things are, and hears `yard.on(...)`. The rows below are what it plays |
| the lid lets go, comes home; a wall lands | `play('hoist_lock', { mass: 3800 })` `play('stomp', { mass: 3800 })` `play('stomp', { mass: 410, force: 0.7 })` | YardSound |
| the shutter, the gate of the ring | `play('gate', { seconds: 1.5 })` | YardSound, and the evening for a fight of large ones (below) |
| the press forms a sheet | `play('forming', { mass: 40 })` `loop('hydraulics', { on: 0, push: 0.3, flow: 1 })` | YardSound: the pump follows the ram, the blow comes when the yard says 'land' |
| forklift | `loop('hand', { on: 0, mass: 240 })` `loop('roll', { v: 0, load: 2600 })` `loop('pump', { on: 0 })` | YardSound: an electric one. Motor and wheels follow its speed, the pump its forks |
| **Fight of large ones** | | everything here is played by the desk itself, from the tape (`events.js`, `watch.js`). Nobody else calls it |
| an engine starts, is switched off, dies | `play('engine_dies', { speed: 1.2 })` * | events `start` and `stall`, once each. Which recording: by the beat of its cylinders (`engineLike`) |
| a ram that moves, and comes to its end | `play('ram_move', { speed: 0.8 })` * `play('stop', { mass: 140, v: 0.8 })` | the angles on the tape. Pitch: how fast it moves; level: what the pump has to push. On a machine with legs ten move at once and never stop: there the pump is 7 dB louder and carries it, and only a quick ram is heard for itself, one in 0.7 s at most |
| pump under load, relief valve | `loop('hydraulics', { on: 0, push: 0.95, flow: 1, turn: 0.7 })` | gauge `oil.bar` against what the pump can do: over 93 % the valve sings, never without the pump |
| a hose lets go, a pipe sprays, a radiator boils | `play('hose')` `loop('jet', { hard: 0 })` `loop('steam', { hard: 0 })` | event `hose`; `spray` and `steam` for as long as the tape says `on` |
| tyre flat, off its rim, track gone | `play('valve', { seconds: 1.4 })` `play('burst', { radius: 0.3 })` | events `tyre`, `burst`, `track` |
| tracks and their squeal | `loop('tracks', { v: 0, turn: 0, mass: 1800 })` | speed of the driven wheels; `turn` is how fast the machine turns on the spot, that is where the squeal comes from |
| a frame folds, the slab breaks | `play('crumple', { whole: 1800, seconds: 0.6 })` `play('concrete', { force: 0.8 })` | events `form` (as long as the metal took), `crack`, `crater`. A puddle (`wet`) is silent |
| a clutch slips, burns, breaks | `play('squeal', { whole: 1800 })` | event `clutch` |
| **On the way in** | | The door request carries the waiting hall, applause and hush until the bell. The engine gauge sets idle. Speech pulls the room and engines back. |
| climb, latch, inside | `play('cab_climb')` `play('cab_hatch')` `loop('cab_room')` | The pilot starts up the steps, the visible door closes and the camera moves to the seat. |
| back at the bench | `play('repair_unbolt')` `play('repair_pry', { is: 'big' })` `play('repair_seat', { is: 'small' })` | An action reaches the bolt or the damaged part on the open bench. |
| **Mechs** | | `walk.js`, read off the tape, as soon as the model has `mech`, or more than six driven joints |
| a foot comes down | `play('foot', { mass: 18, v: 0.6, sole: 'rubber' })` `play('foot', { mass: 1800, v: 0.8, sole: 'steel', on: 'yard' })` | how fast it came down and how much stands on it. `sole`: the look of what is lowest on the foot |
| the joints | `loop('joints', { move: 0, mass: 5 })` | one for the legs, one for what is above them: the fastest joint, and the torque in use. Standing under load it hums |
| a joint at the end of its way | `play('stop', { mass: 1.5, v: 1 })` | |
| it falls | `play('topple', { mass: 18, v: 3 })` `play('topple', { mass: 1800, v: 4, on: 'yard' })` | when the trunk is stopped by the floor. Not when the physics has told that blow itself |
| a limb comes off | `play('topple', { mass: 90, v: 3.5 })` | event `off` from 40 kg on, half a second later on the floor |
| pushing up or holding under load | `play('mech_rise', { is: 'big' })` `play('mech_strain', { is: 'small' })` | The trunk climbs after falling or the joint holds near its limit for almost half a second. |
| a punch or block | `play('hit', { energy: 105, whole: 13, limb: 'mech_punch' })` | The contact links decide. A second limb makes a block. A cutting edge keeps its crack. |
| the gyro | `loop('rotor', { kind: 'shell', rpm: 0, mass: 2 })` | the link named in `mech.gyros[].wheel`. It winds up because its speed on the tape does |
| **The pilot at the ring** | | `evening.js` reads `person.pilot` (show/pilot.js). Nobody calls it |
| headset down, up, off | `play('headset', { how: 'down', seconds: 0.54 })` `play('headset', { how: 'up' })` `play('headset', { how: 'off' })` | when `pilot.act.to` or `pilot.wearing` changes |
| controllers in hand, laid down | `play('controllers', { up: true })` `play('controllers', { up: false })` | |
| a blow on the mech, felt in the hands | `play('jolt', { dv: 1.2 })` | from Ns and weight of the blow on the tape, from 0.25 m/s on |
| **The pilot in the cab** | | `evening.js`, from `model.cab`, `tape.helm()` and `pilot.cab.belted` |
| belt | `play('buckle')` `play('buckle', { open: true })` | |
| levers | `play('lever', { g: 0.6 })` `play('lever', { g: 1, ends: true })` | when one leaves its middle, comes back or reaches its end. Only within 5 m of the camera |
| a blow, felt in the cab | `play('shaken', { dv: 1.5 })` | |
| heard from inside | `desk.inside(0..1)` | the camera nearer than 1.7 m to the seat: the fight is heard through steel and glass, one's own engine 9 dB more |
| **The evening** | | |
| a contactor of the lamps, one for each | `play('contactor', { size: 1 })` | show/light.js: `stage.sound.play('contactor')` for each group of lamps that comes on at once. The desk adds the size: 0.5 in the yard, 0.28 at the box |
| the hoist and its brake | `play('hoist_lock', { mass: 300 })` `loop('hoist', { v: 0, mass: 300 })` | show/entrance.js: `stage.sound.play('hoist', { seconds })`, `stage.sound.play('hoist_lock')`. The desk adds the weight that hangs on it |
| the door and its bolt | `play('arena_door')` * `play('arena_lock')` * | show/entrance.js, by the same names. In a fight of large ones `arena_door` is the gate of the yard |
| the horn at the end | `play('end_horn')` * | the bell of the tape, or show/night.js when there is none. The knockout has its own (`play('knockout')` *), and it is one or the other, never both |
| the drawing round the wreck | `play('drawing', { seconds: 1.5 })` | `evening.js`, when `night.finish.svg` is there |
| the hall holds its breath | `play('gasp', { seconds: 0.95 })` | `evening.js`, when `arena.act` becomes `dark` |
| somebody speaks | `play('voice', { who: 'Wren', text: 'Bring a spare bar.' })` | `stage.sound.play('voice', { who, look, text })` in show/people.js becomes this. Hall and room go down by 9 dB until it is over, and whoever sits in a cab is heard through a loudspeaker |
| a big engine starts, stops, dies | `play('engine_v8', { is: 'start' })` * `play('engine_v8', { is: 'stop' })` * `play('engine_diesel', { is: 'start' })` * `play('engine_diesel', { is: 'stop' })` * `play('engine_small', { is: 'start' })` * `play('engine_small', { is: 'stop' })` * `play('engine_dies')` * | the engine itself: `loop('engine', { rpm: 900, fuel: 'diesel' })` |

Make a `loop()` when the machine is put into the room, with `on: 0`, and switch it on when somebody uses it. Its recordings are loaded then and are there in time. They are given back half a minute after `stop()`.

The crew's code (`w.sound(name, at, strength)`) uses short words. They mean: clack `play('plug')`, tap `play('hammer', { blows: 1, force: 0.3 })`, rattle `play('screws', { many: 6 })`, whirr `play('driver', { clicks: 2 })`, click `play('switch')`, sizzle `play('solder')`, arc `play('tig', { seconds: 1 })`, hammer `play('hammer', { blows: 1 })`, snap `play('snip')`, file `play('file', { strokes: 1 })`, grinder `play('grinder', { seconds: 1.2 })`, spray `play('spray')`, beep `play('done')`, key `play('hexkey')`. strength 0..1 becomes `louder: 12 * (strength - 0.5)`.

The fight needs no calls: `client/sound.js` reads the tape. Which event makes which sound stands in `sound/events.js`, what is read off the movement in `sound/watch.js`. Two doors are open to the arena: `sound.grind(level, at)` (0 to 1.5, every step while something grinds) and `sound.toot({ what, at })` (set `Sound.speak` to the function that makes the little horns).

## The walls

```js
const marks = wallMarks(9, 4);                 // [{ start, land }, …] in seconds: move each wall from start to land, slow at the end
play('walls', { seconds: 9, many: 4 });
setTimeout(() => room('yard', { seconds: 3 }), (marks[0].land - 1.2) * 1000);
```

## Recordings

`sounds/` in the project holds the recordings as they were delivered (WAV, `sounds.json`, `SOUND PROMPT.md`). Run

    node tools/sounds.mjs

whenever something was added. It writes `public/sounds/` (Opus, one list) and says on the screen and in `report.txt` what is missing and what breaks a rule of the order. Only files that changed are made again. Nothing else has to be done: the page finds new files by itself.

- `files.js` knows which recording stands for which sound. Blows are put together from crack or bite, ring, weight, floor and debris; each layer is a recording or computed, never both, and each blow gets other variations, a slightly different pitch and level.
- `steady.js` knows which recording of a machine is heard at which speed. One at a time, bent to the real speed: two would beat against each other. It changes over a little later on the way up than on the way down, in a fade of a quarter of a second. Beyond the fastest recorded speed the computed machine takes over; the slowest goes on downwards by itself.
- A blow in slow motion is made at 96 kHz, so a recording at 96 kHz still has detail up to 10 kHz at a quarter of its speed. `smooth()` then doubles the samples, or the browser would add a false twin above 12 kHz to every tone.
- Nothing is loaded before the first click. A fight loads what its two machines can need at any moment, of motors and rotors only the speeds they reach. What is rare or long (debris, a burning battery, a knockout) is fetched three seconds before the tape needs it and given back after six. A room loads what hands do in it; a machine in it loads its own when `loop()` is called.
- One-off sounds are kept as 16 bit, and what has nothing above 11 or 15 kHz at half or two thirds of the samples (`hold` in `sounds.json`). `desk().files.size()` says how many bytes that is. The recordings of the big wrecks are only in the thread that puts them together.
- `replay_hit` and `big_replay_hit` are finished slow motion and are played as they are.
- Loops are written at 48 kHz, whatever was delivered; 44.1 kHz and 32 bit float are converted. Silent files, loops with a click, a hole or a step over 3 dB and turning loops without `rpm` are not used: the computed sound stays.
- While there is only one recording of a crack or a ring, every second light blow is computed.
- `node test/files.mjs reach` goes through every event, every movement and the table above, and names each recording that nothing plays.

## How it stays pleasant

- Of thirty blows in a second about ten are chosen. Two within 60 ms are one, the harder. What comes right after a much harder one is left out, and so is a tap right before a blow ten times as hard.
- A rotor at a steady speed steps back by 6.5 dB in half a minute and its note by 11 dB more. A bite brings it back at once.

- The room alone is at about -51 LUFS, work in the shop between -45 and -28, a hard blow in a fight at -12.
- A sound that keeps coming back gets up to 9 dB softer and a little duller, and recovers in a minute or two. A machine that runs on steps back by 6.5 dB over half a minute.
- At most 14 sounds at once in the shop, 20 in the yard and 30 in a fight, and 10 machines. The softest one gives way.
- A hard blow pushes motors, crowd and shop down for a quarter of a second.
- In slow motion the machines step back by 20 dB and the crowd by 14 while a hard blow is on its way (`desk.await()`), and come back after it: the silence before it is what makes it big.
- What goes round for a whole fight is kept at 30 kHz (`heldAt()` in `files.js`). A fight stays under 50 MB.
- Now and then somebody else is heard working far away, and it rains for a minute or two. `rain(false)` keeps it dry.
- A hidden browser tab is silent and its machines are parked. The browser's sound itself stays open, because on a busy computer it can take seconds to come back.
- A blow nearly as hard as the one before pushes that one's tail and its echo down by up to 12 dB. What falls down afterwards stays 13 dB under its blow, 9 dB for big machines.

## Files

| | |
|---|---|
| `index.js` | the door |
| `desk.js` | the mixer |
| `makers.js` `worker.js` `worklet.js` | where the work is done: one-off sounds in two workers, machines on the audio thread. Without these it is done in the page |
| `files.js` | the recordings: loading, choosing, putting together |
| `steady.js` | the recordings of machines that keep running |
| `events.js` | which event of a fight makes which sound, and what people think of it |
| `watch.js` `walk.js` | what the tape shows without saying it: tyres that slip, arms, legs, grinding, a dry bearing; steps, joints and falls of a mech |
| `evening.js` | what the evening shows without calling for a sound: headset, belt, levers, the drawing, the dark, and how it is heard from inside a cab |
| `yard.js` | the yard: lid, walls, gate, press, forklift, steel hands |
| `matter.js` | materials, the notes of plates, bars and discs, how long a blow lasts, floors and benches |
| `dsp.js` `measure.js` | filters and noise; loudness and spectra |
| `shots.js` `shots/` | recipes for the sounds that are over after a moment |
| `runs.js` `runs/` | the machines |
| `voices.js` `port/` | the crew's voices, taken over from Siliconbox |
| `rooms.js` | echoes and what hums in them |
| `scenes.js` | short scenes for the lab page and for measuring the mix |

**A new sound.** Add a recipe to a file in `shots/`: `name: { db, usual, make(o, sr, r) }`. `db` is its loudness in LUFS, `usual` its seconds, `r` the dice. It returns a `Take`. The rest follows by itself: level, the button in the lab, the test. For a machine, add a class in `runs/`, a line in `runs.js`, then copy its number out of `node test/sound.mjs --raw` into `RAW`.

## What had to change elsewhere

- `tools/build.js`: three more entries, `client/sound-lab.js`, `client/sound/worker.js` and `client/sound/worklet.js`, and `outbase: at('client')`, so that the last two land in `public/js/sound/`.
- `client/sound.js` (the fight) now uses all this. `arena.js` and `hud.js` stay as they are.
- `client/box/noises.js` is unchanged. The fight still uses its horn, crowd, zap and belt.
- For the big machines `client/sound.js` reads more gauges from the tape if they are there: `engines: [{ item, rpm, load, on }]`, `oil: { bar }`, `tyres: [bar, …]`. Which engine it is (fuel, cylinders, litres, idle), how many bar its pump can do and whether it stands on wheels or tracks comes from the model. A gauge may also say all of it itself, by part name: `engines { rpm, throttle, load, cylinders, litres, fuel }`, `pumps { flow, push, size }`, `tracks { v, turn }`, `tyres { v, slip }`.
- `sound.more = (event) => [{ name, told, after }]`: whoever draws something of its own says here which sounds its events make. Those of the big machines (crater, track, tyre, steam …) are in `events.js` since both were joined. They are loaded in time and played like those of `events.js`. An engine that starts or stops is heard from its gauge already. It also plays the events `burst hose glass crumple concrete groan`, each with `at`. The simulation does not write these yet.
