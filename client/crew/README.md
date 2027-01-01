# The crew

Characters with a body and loose cartoon gloves who do the work in the shop: they fetch parts, screw, solder, weld, lay wires, read, type, drive, talk. The bodies, the fur and the ink line come from Siliconbox (`port/`), the rest is made for Kerf.

`/crew.html` is the page to try everything on (`client/crew-lab.js`). `test/crew.mjs` tests what can be tested without a browser.

## The frame

Metres, **Z up**, the same frame as Kerf's scene. A body is about 0.38 m tall, half a metre with a hat on, and floats. A hand is about 0.11 m from wrist to fingertip (`sizes.js`). Points and directions may be `[x, y, z]` or a `Vector3`.

## Using it

```js
import { Crew } from './crew/index.js';

const crew = new Crew(scene, { renderer, camera, key: light.key, host, plain: false, sound: (name, { at, strength }) => {}, on: (event) => {} });
crew.bench({ at: [0, 0], size: [2.1, 1.1], z: 0.92 }).keepClear({ x: 0, y: 0, r: 0.22 });   // nobody stands in these
const ada = crew.add({ name: 'Ada', look: 'a teal owl with goggles', home: [0, 0.78, 1.26], face: [0, 0, 1], box: { at: [0.72, 0.36, 0.92], turn: 0 } });

ada.do({ act: 'place', object: wheel, at: [0.1, 0, 1], dir: [0, 1, 0], onPlaced: () => showRealWheel() });
await ada.do('cheer').done;

crew.update(dt);          // every frame, before the renderer draws
```

- `key`: the lamp whose light and shadow the bodies take part in (a DirectionalLight or SpotLight that casts a shadow). Lamps added later: call `crew.lights()` again, or `crew.lights(newKey)`.
- `into`: `() => target`, when the page draws its picture into a target of its own and not onto the canvas. Shaders are then made for that target, and the crew no longer asks for shadows: the page draws them.
- `ownLamp: false`: the page has a lamp of its own for the arc and the crew makes none.
- `host`: the element over the canvas that speech balloons go into. Without it nothing is drawn, the acts still run.
- `renderer.shadowMap.needsUpdate` is set every frame while somebody is in the shop, because they move.
- `crew.reflect([x, y, z])` mirrors the finished hall in their eyes and glazes (once, it draws the hall six times).
- `home`: where somebody waits, at the height of the middle of the body. `face`: what they look at then.
- `box`: their tool box on the bench. It is 0.42 m wide; the power supply and the tin of screws stand to its left, up to 0.32 m from its middle (seen from the front, -Y). Without a box tools come from behind the back.
- `crew.speed = 4` or `ada.speed = 4`: 0.5 to 8. Above 2.2 more pairs of hands join in (4 at most), so that it never turns into a jerky film.
- `ada.ready` resolves when the body is made (some seconds for the first one, in a worker at `/js/crew/port/tailor.js`; the same look again costs nothing).
- `crew.remove(ada)`, `crew.dispose()`.

## A worker

| | |
|---|---|
| `do(act)` or `do([acts])` | puts it at the end of the list and returns a job (or a list of them) |
| `job.done` | promise of `{ ok, why, act }`. why: `done`, `late` (the watchdog ended it), `hurried` (by `finish` or `skip`), `stopped` |
| `job.when(name, fn)` | told when something happens, `'*'` for everything. `onPlaced`, `onFixed` … in the act itself do the same |
| `finish()` | everything on the list counts as done now, and everything that was promised is given |
| `skip()` | the same for the first act only |
| `stop()` | drops the list. Nothing more is given |
| `held` | a group that goes where the hands go, or where the part is that they carry. The `picked` event has the group of the thing itself as `held` |
| `say(text, { seconds, named })` | a balloon without waiting for its turn |
| `look(at)` | what the eyes go to when idle: a point, a worker, `'camera'`, or null |
| `wear(look)` | a new look; the old one stays until the new one is made |
| `queue`, `busy`, `speed` | |

Whoever waves, cheers, talks, sleeps or waits steps aside for the others, and goes home when that is the last thing on their list. An act that works at a place stays there.

**Nothing gets stuck.** Every act has a time limit (its usual time × 2.6 + 4 s, `patience: 2` in the act doubles it). When it is over the watchdog ends the act and gives whatever was promised, so a game that waits for `placed` always gets it.

## In the clean workshop

Everything above works unchanged. These are extra, and only used when they are given. `client/wick-lab.js` puts them all together and is the example to copy from.

```js
const crew = new Crew(scene, { renderer, camera, key: room.sun, room });         // room: the RoomLight of client/look-lab
picture.posed = () => crew.posed();                                             // so that focus, contact shadow and steadiness know where they are
crew.bench({ …, side: [0, 1] });                                                 // the maker always stays on that side of the bench

const assembly = new Assembly(built, model, { …, areas });                      // assembly.trays: what the small parts lie in
for (const t of assembly.trays) { const one = tray(t); one.position.set(t.x, t.y, t.z); scene.add(one); }     // trays.js
scene.add(cradle(assembly, floor));                                             // cradle.js: two blocks the robot rests on
crew.space = new Space(assembly);                                               // clear.js: hands and tools keep out of the parts

const shot = new Closeup(eye, ada, { parts: placedParts(assembly), space: crew.space });     // closeup.js
eye.onTaken = () => shot.letGo();      shot.ask();      shot.tick(dt); eye.tick(dt);      // eye: the Viewpoint of client/page/camera.js
picture.on = shot.focus; picture.aperture = shot.aperture;
```

- With `room` every surface goes through `finish.js` (enamel, soft plastic, felt, short velvet, knitting) and `calm.js` moves the colours somebody chose to the nearest calm one of the palette. The gloves are drawn by `glove.js`. Without `room` everything looks as it did before.
- `bean` is a new body: a bell in two glazes on a small foot.
- `space` steers, it does not forbid: a hand turns about the place it works at, a tool leans another way, deep screws go in on the tip of a long key, deep wires are laid with tweezers. Without `space` the hands do not know that the robot is there.
- `Closeup` never touches the camera, it hands wishes to `eye.go()`. `shot.why` says in words what the present picture is for. It lets go when told and comes back only through `ask()`.
- How large hands and tools are and how fast the work goes: `sizes.js` (`HANDSIZE`, `TOOLFIT`, `TEMPO`).

## Acts

Everything after the name is optional unless it is in **bold**. An event with an index comes once for each point.

| act | parameters | events |
|---|---|---|
| `goTo` | **at**, face, stay (false: goes home again) | arrived |
| `look` | **at**, seconds | looked |
| `read` | what (`'tablet'`, `'sheet'`), seconds, at | read |
| `type` | seconds, at (the laptop is put there; else it is held) | typed |
| `pick` | **object** or **from** + **size**, dir, item | picked |
| `place` | object, from, fromTurn, size (all taken from the object if left out), **at**, turn, dir (the way it goes in, default down), press, leave, keep, item, on | picked, placed |
| `bolt` | **points** `[{ at, dir, size, length }]` (mm), tool (`driver`, `hexkey`, `longkey`, `spanner`; from below it is the hex key, deep between the parts the long one), leave | fixed (index, screw) |
| `solder` | **points** `[{ at, out }]`, keep | soldered (index) |
| `weld` | **path**, out, width (mm), seconds, floor, keep | progress, welded |
| `glue` | **points**, colour, keep | glued (index) |
| `press` | **at**, dir, seconds, wide | pressed |
| `hammer` | **at**, dir, times | hit (index), tapped |
| `belt` | **a**, **b** `{ at, r }`, **axis**, width (mm), chain, colour | belted |
| `wire` | **path**, colour or hex, seconds | progress (k), laid |
| `plug` | **at**, dir, from, object, colour | plugged |
| `measure` | **a**, **b** (caliper under 0.11 m, else the tape) | measured (mm) |
| `file` | **edge** `[a, b]`, strokes, colour, floor | stroke (index), filed |
| `grind` | **edge**, seconds, floor | progress, ground |
| `paint` | **at**, out, size `[w, h]`, colour, away, seconds | progress, painted |
| `probe` | **a**, **b**, seconds | probed |
| `pry` | **at**, dir | loose |
| `remove` | object, **at**, **to**, bolts, size, dir, toTurn, leave | unscrewed (index), lifted, removed |
| `crate` | **from**, **to**, load (a group that rides in it) | picked, delivered |
| `machine` | what: `push` (**from**, **to**, object), `wheel` (**at**, axis, r, turns), `lever` (**at**, pivot, axis, angle), `button` (**at**, dir), `catch` (**at**, object) | progress (k, angle), caught, worked |
| `test` | seconds, watch (a point or a function that gives one), sticks (`() => [lx, ly, rx, ry]`, what is really driven) | started, tested |
| `talk` | **text**, at (whom), named, seconds | said |
| `think` `wave` `cheer` `sulk` `shrug` `clap` `thumbs` `point` | seconds, at | done |
| `gesture` | **name** (also stretch, twiddle, dust, shade), seconds | done |
| `sleep` `wait` | seconds | |

- `leave`: the group a placed object or a screw ends up in. Without it (and without `keep: true`) the stand-in is taken away at `placed`, because whoever draws the robot shows the real part at that moment.
- `item` and `on` let several pairs of hands work side by side: `item` names what an act is about, `on` lists the items that have to be in place first. Placing, bolting, soldering, welding, wiring and gluing can go on at the same time as something else.
- `floor`: the height where sparks bounce.
- Sounds asked for: arc, beep, clack, click, file, grinder, hammer, key, rattle, sizzle, snap, spray, tap, whirr.

## Taking a robot apart and together again

```js
import { Assembly } from './crew/index.js';
const job = new Assembly(buildModel(model), model, { at: [0, 0, 1.03], parent: scene, areas: [{ x: -1, y: -0.5, w: 0.7, d: 1, z: 0.925 }] });
job.scatter();                 // every part lies in one of the areas
ada.do(job.acts());            // place, weld, bolt, belt, wire, solder in an order that works
job.onChange = () => shade();  // told whenever something of the robot is shown
```

The real parts, screws, seams, belts and wires of the robot appear the moment they are placed; until then stand-ins are carried. `ada.finish()` always leaves the robot whole. `item.node`s that are hidden or moved by somebody else at the same time are not handled.

## Looks

`looks.js` works in Node too. `normalise(anything, { seed: name })` gives `{ look, notes }`; the notes say in plain words what was not understood. An agent sends an object or a few words:

```js
{ body: 'owl', color: 'teal', wear: ['goggles', 'red scarf'], eyes: { style: 'round', color: 'gold' }, manner: 'grand', gloves: 'mint' }
```

`OPTIONS` is the text for the agent with everything there is to choose from, `EXAMPLE` an example. `suiting(name)` is for whoever does not choose. `nudge(look, others)` moves a look just far enough from the others in the shop (`crew.add` does it by itself). Worn for work: weldmask (comes down when welding or grinding), goggles, eardefenders, apron, toolbelt, hardhat, pencil, bandana, headlamp.

## A new tool

1. In `tools.js` write a function that models it with `Shapes` (`rod`, `box`, `block`, `ball`, `ring`, `tube`, `turned`, `plate`; the first argument is a material from `STUFF` or a colour). The point where it works is the origin, it pushes toward -Z, a handle at its side goes along +Y.
2. Add it to `TOOLS` with `make` and `hold`: how a hand takes it (`pen`, `pistol`, `bar`, `pinch`, `flat`, `edge`, `thumb`, see the top of the file). `second` is the other hand, `cord` where its cord comes out.
3. If it should stand in the tool box, give it a place in `SLOTS`. Otherwise it comes from behind the back.
4. Use it in an act: `const tool = yield* l.take('R', 'mytool'); tool.to(l.stand(at, dir)); yield () => tool.there;`

An act is a generator in `acts.js`: `yield 0.2` waits, `yield () => bool` waits until (4 s at most), `yield [a, b]` does two things at once, `yield { R, L }` says what free hands do in this frame, `yield` alone gives the time of the next frame. Its entry in `ACTS` says how long it takes and what it owes (`owes`), which is what the watchdog gives in its place.

## Cost

In the workshop of `client/wick-lab.js`, 1600 × 900, the same card and processor as below, measured several times while other programs used the same card (`lab.cost()`, the lowest tenth of every step), so the figures spread:

| | graphics card | script |
|---|---|---|
| four workers, the whole bench in view | 0.8 to 2.2 ms | 0.3 to 0.4 ms |
| one worker close up, soldering | 0.6 to 1.1 ms | 0.2 to 0.3 ms |

The script time is `crew.update` alone. The table below is from the older hall, where fur was still long:

Four workers at 2560 × 1440 on a Radeon RX 9070 XT and a Ryzen 7 9700X, three of them in fur, one with a tool box, measured in headless Chrome while other programs kept the processor busy:

| | graphics card | script | of which `crew.update` |
|---|---|---|---|
| normal | 1.1 to 2.1 ms | 1.2 to 2.4 ms | 0.5 to 0.7 ms |
| `plain: true` | 0.6 to 0.7 ms | about 1.7 ms | 0.5 ms |

So card and script together are above the 2 ms that was the aim. Most of the script time outside `crew.update` is about 75 more draw calls. Detail follows the size on the screen, so a wide view costs less and a face that fills the picture more. `await lab.measure()` on `/crew.html?bare&crew=4` measures it.

Building one of the robots (92 to 95 acts) takes one worker about 280 s at speed 1 and 81 to 88 s at speed 4.

## The files

`index.js` door · `worker.js` the list, the hands, where to stand · `acts.js` the acts · `gestures.js` hands without work · `hands.js` the gloves and how they hold · `tools.js`, `shapes.js` tools · `toolbox.js`, `rack.js` the box and what stands in it, drawn as one · `figure.js` a body that floats, looks and blinks · `bubble.js` balloons · `fx.js` sparks, smoke, arc, cords, marks · `motion.js` how things travel · `stage.js` light and materials · `assembly.js` · `looks.js`, `workwear.js` · `closeup.js` the camera's wishes · `clear.js` where there is room · `cradle.js`, `trays.js`, `layout.js` how a bench is laid out · `finish.js`, `calm.js`, `glove.js` the clean finish · `sizes.js` · `port/` from Siliconbox, written densely: tailor and shaders.
