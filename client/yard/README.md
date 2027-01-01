# The yard

The hall round the house, where the large machines are built and fight. Everything the rest of the page needs is in `yard.js`.

```js
import { Yard } from './yard/yard.js';

const yard = new Yard(live, { sound });    // live: client/house/live.js. The hall is a scene of its own, drawn into the same picture
await yard.ready();                        // the hall is made and its shaders are compiled, unseen, spread over many frames. Before every match here
yard.sit(0, { id, name, look, colour });   // who stands in which bay (0 left, 1 right). null: nobody

await yard.open();                         // 10.5 s. yard.close(): 7 s. Either may be called in the middle of the other, it turns round where it is
yard.set(u);                               // the same by hand: u seconds of the change, 0 the shop, 10.5 the yard
yard.still                                 // true for whoever wants no movement (prefers-reduced-motion): open() and close() cut
yard.update(dt);                           // every frame after live.step(dt) and before live.picture.render()
yard.look('bay0');                         // a place of the camera (eye.js, VIEWS). The first touch of the person frees it

yard.marks();                              // → [{ what, start, land, at: [x, y, z], kg }] seconds from the start of the change, for the sound
yard.on('take' | 'set' | 'land' | 'weld' | 'saw' | 'step' | 'opened' | 'closed' | 'entered', ({ at, kg, bay }) => …);

const bay = yard.bay(0);
bay.open(model); bay.change(model, change); bay.agent(state); bay.test(film);   // the same four words as client/house/bench.js: the bay has a stage
bay.ready; bay.doing(); bay.missing();     // everything made? what is being done now, and why; what is not on the machine yet
bay.perform(who, act, control);            // what the stage calls. true when it is played here
bay.stand, bay.hands                       // [x, y, z] where the crew member stands; { L, R } the two steel hands

yard.gloves(i)                             // → { R, L }: { at, up, palm, pose: Float32Array(20), spin, load }: what the steel hands copy
const box = yard.arena();                  // → { group, floor, walls, gate, at: [x, y, z], size: 24 }  the big box, for the fight
box.squares(3.5);                          // the start squares so many metres from the middle (7.4 when nothing is said)
box.scribe(canvas, side);                  // a drawing in white paint on a start square, 5.2 x 5.2 m, readable from behind it. null: none
await yard.enter([modelA, modelB], seconds)  // both machines drive over the weighbridge and through the gate onto their squares, 34 s
await yard.enter(models, 8, { from: 'gate' })  // the same from the lane before the gate. Never quicker than 4 m/s: 8.4 s is the least
yard.gate(k);                              // the gate by hand: 0 shut, 1 up (2.6 s). null: it opens for whatever drives up to it
yard.lamps({ left, right, between });      // the lamps over the box one by one, 0 to 1. null: as always. The lamps of the bays are used for it,
                                           // so no material is compiled anew, and the bays are dark meanwhile
```

`what` in `marks()` is one of `horn, shutter, roof, lift, wall, lamps, hands, box`. They are made for a recording of exactly 9.0 s
(`walls_drop`) that starts with the change; what comes after 9.0 s (the hands, 9.0 to 10.5) has its own small sounds.

`public/yard.html` tries all of it alone: `?open&view=bay0`, `?open&build=2` (both bays build), `?donor` (parts come out of an old car),
`?built` (finished machines), `?craft` (a hood is made by hand, step by step), `?still` (nothing moves by itself; `lab.go(s)`, `lab.run(s)` and `lab.report(k)` in the console).

## Who does what in a bay

`perform` gives an act to the steel hands when it is too heavy or too long for somebody half a metre tall, and to the crew member otherwise:
they leave the stand, take the thing in their own gloves and climb onto the machine.

| the steel hands | from |
|---|---|
| `pick place mount laydown putBack lift setdown` | 40 kg |
| `bolt unbolt` | M12: two or three bolts are driven, the others were run in by hand |
| `weld` | 300 mm of seam: the welding arm on its rail |
| `machine` | tube and plate: saw and burner. Plates that are really bent (`item.work.bends`) go on through the press |
| `sawStock`, `work` | a part that an agent makes by hand: cut from stock, drilled, welded or ground where it lies, bent under the press |
| `strip` | always |

A helper nobody sees drives the forklift and minds saw, burner and press (`spare1` of the stage). Parts come out of the containers of the store on
the forklift; nothing lies in a bay that has not been brought. During a fight the two forklifts stand behind the box, so that
everybody sees how big the machines are.

Limits, measured by `measure.js` in every bay of `yard.html` and in `test/yard.mjs`: a closed hand stays within 20 mm of its hold, a palm is
never quicker than 2 m/s (`QUICK` in `hands.js` is the motor's limit), nothing jumps, an act of the hands takes 5 to 18 s. More than 40 s
behind: ways and waits are up to a third shorter. More than 90 s behind: the lamp over the bay goes down for 2 s and what is late is in its place when it comes
up again; at most once a minute, and never the first axle, wheel, engine, weapon or seam (`pace.js`).

## What a part has to say about itself

- `hold: [{ kind: 'bar' | 'rim' | 'edge', at: [mm], along: [unit], r: mm }]`, in the frame of the machine, for whatever weighs more than
  200 kg. Without it the hands decide by shape and weight; `withoutHold(rows)` in `play.js` lists the rows of the store that lack it.
- `model.donors = [{ id: 'hatchback', parts: { [item]: { mid: [mm], turn: [x, y, z, w], out: [x, y, z] } } }]` for parts out of an old
  vehicle: where they sit in it and which way they come out. `donorsOf(design, model, DONORS, boxOf)` in `strip.js` makes it from
  `core/donors.js`. The forklift brings the vehicle, the hands take the parts out, and what is left is driven away.

## What it does to the house

It moves the three groups of `house.moving` (the store with roof and ceilings, and the two back walls), lowers the two lifts, and draws its own
pass behind the house (`house.beyond`). The hall's own camera stands in for that of the house while `live.yard(true)`. Once closed, everything
is where it was, and shapes and shadow maps of the hall are off the card.

## Files

| | |
|---|---|
| `opening.js` | the 10.5 s as one plain function of time, and the marks for the sound |
| `yard.js` `hall.js` `light.js` `box.js` `eye.js` | the whole, the hall, its light, the box with scales and gate, the camera |
| `bay.js` `plan.js` | one bay, and where everything stands |
| `hands.js` `rest.js` `pose.js` `grip.js` `carry.js` | the steel hands: the mechanics, places at rest, fingers, where to take a thing, how to move it |
| `play.js` `pace.js` `stand.js` | which act is played by whom, the clock, the crew member at the control stand |
| `strip.js` `donors.js` `drives.js` `route.js` `works.js` `press.js` `machines.js` `torch.js` `gun.js` | the old car, vehicles, driving off and into the box, saw, burner, press, welding arm, driver |
| `seen.js` `into.js` `lying.js` | what the stage says is where, shown at its real size |
| `measure.js` `lab.js` `sample.js` | numbers, the page for trying, a machine to try with |

`test/yard.mjs` has the parts `opening bays way donors skin frame heavy weapon`. The last three build a machine in 175, 215 and 125 s of the
yard's time and take several minutes on a busy computer.
