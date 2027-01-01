# Display models of the parts

What somebody sees who comes as near as 7 cm. The simulation has its own simple shapes (`core/catalog/forms/*`, at most 900 triangles) and never
looks at these. A display model fits the same catalogue entry: same frame, shaft, bore, mounting face, ports and size.

| file | what it is |
| --- | --- |
| `index.js` | the door: `dress(entry, { level })`, `Dressed`, `levelFor` |
| `drive.js` `power.js` `rolling.js` `moving.js` `gas.js` | the parts themselves, one file for each family (list at the end) |
| `kit.js` | shapes: blocks, turned parts, extrusions, tubes along paths, threads, lettering |
| `bits.js` | small standard things: screws, nuts, holes, leads, heat-shrink, boots, windings, chips, capacitors, headers |
| `stuff.js` | what things are made of. One material draws all of it |
| `ink.js` | the alphabet as a picture, made by `node tools/ink.mjs`. Do not edit |
| `present.js` | the simulation's own mesh as a display model, for far away |
| `many.js` | thousands of parts in one draw call, for the store |
| `worn.js` | a display model on a robot: cut, burnt, dented, blurred. `client/look.js` uses it, nobody else has to |
| `ends.js` | how the wires of a robot end: sleeves over joints, plugs, crimped eyes, push-in fittings. `client/look.js` uses it |
| `moving-loops.js` | belts and chains that run, tooth in groove. `client/look.js` uses it |
| `sampler.js` | samples of everything the kit has. `studio.js`: the light of the photographs |

## Making a part

Put a function in your file and name it in one of the three lists at its end:

```js
export const ids = { 'link-xt90': plug90 };        // one part that needs its own
export const forms = { hub, coupling };            // the usual way: all parts the catalogue draws with this shape.form
export const kinds = {};                           // everything of a kind that has no entry in the other two
```

It gets the kit, the dimensions and the entry. Dimensions come from `s` (that is `entry.shape`, the same numbers the simulation draws from: read its
function in `core/catalog/forms/`), everything the part says about itself from `entry.spec` and `entry.name`. Return `false` for a variant you have not
made yet: the page then shows the simulation's mesh.

```js
/** A shaft collar: a ring with a slit and one clamp screw across it */
export function collar(k, s, entry) {
  const r = s.d / 2, R = s.od / 2, h = s.w / 2;
  k.lathe([[r, -h], [R, -h, 0.6], [R, h, 0.6], [r, h]], 'black-oxide', { closed: true });          // radius, along Y; a third number rounds the corner
  k.block([r - 0.2, -h - 0.02, -0.5], [R + 0.02, h + 0.02, 0.5], ['dark', '#08080a']);              // the slit
  screw(k, 'M3', { at: [(r + R) / 2, 0, R * 0.6], out: [0, 0, 1] });
  k.on({ at: [0, h, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => k.arcText(`${s.d} mm`, { stuff: 'ink', colour: '#8b8d92' }, { r: (r + R) / 2, size: 1.4 }));
}
```

Then look at it, from 10 cm, next to a photograph in your head. Improve it. Look again.

```
node tools/build.js --parts rolling                                          after every change: the page with only your file in it
node tools/plain.mjs <port>                                                  a plain file server; public/parts.html needs no game server
node tools/shot.mjs "http://127.0.0.1:<port>/parts.html?only=rolling&near=collar-8&d=80" out.png --size 1600x900 --wait 2500
node tools/parts-check.mjs collar                                            triangles, time, and whether it fits the catalogue's box
node tools/parts-check.mjs collar-8 --cost                                   which line draws how many triangles
node tools/parts-check.mjs rolling --missing                                 what is still to be made for that file
node test/parts.mjs rolling                                                  the test
```

The page: `?kind=motor` or `?id=a,b,c` walk round them · `?sheet=motor` contact sheet with names and a bar of 10 mm, those without a display model in red ·
`?near=<id>&d=100&views=three,front,back,left,right,top,under` · `?close=a,b:front,c:three:10/0/0&d=100` several side by side, each from 100 mm · `?sampler=stuff`, `=bits`, `=shapes`, `=ends` what the kit has · `?shelf=400` `many.js` · `?store` every
kind on shelves at 2560 x 1440 and what that costs · `?robot=<name>` on a robot (`&cut &burn=0.8 &hit &spin=300 &on=<item> &d=250`, `&plain` without, `&old` both;
`?robot=doorstop:pack.out:top:130,mousetrap:latch:three:160&bare` places on several robots, `&bare` without the plates over them; first `node tools/parts-robot.mjs all`) · `?list`. With each of them: `&ports` shows where the catalogue
has ports, shaft and screw holes; `&old` puts the simulation's mesh beside it; `&hall` the light of the game; `&level=middle`; `&colour=%23c33b22`;
`&mirrored`; `&wire`. `node tools/build.js` builds the page with all five files (and the game), for addresses without `only=`. `document.title` is `ready` when the picture stands. The computer is often busy: ask for few pictures, and rich ones.

## Frame, ports, size

- Millimetres, in the component's own frame, exactly that of the entry: shafts, bores and wheels turn about Y, the output end looks to +Y. Boards and
  packs lie flat with Z up. `entry.axis` { at, d, from, to }, `entry.mount` { face, side, holes, pcd, thread }, `entry.box`.
- Every wire ends at `entry.ports[…].padsAt[i]` and arrives there against `dir`. A robot's cables are joined on at exactly that point, so the tinned
  end of a lead has to reach it, and nothing may stand in the way in front of it. A plug, stud or pad has its contact there. `ends.js` looks at the model
  behind that point: bare metal and then insulation gets a sleeve that covers all of the metal, a pad on a board gets a drop of solder.
- Bore, shaft diameter, mounting face and bolt circle are exact. The outside may leave the box by 1 mm where a real part would (a screw head, a
  label), no more. `parts-check` marks what is off with `!`.
- **Draw from `s`, never from the id.** `s.length` (shafts, rods, racks, springs) and `s.closed` (struts) are what the piece really has: a shaft may have
  been sawn to 23 mm, and home-made parts (`make()`: own motors, packs, springs, gears, wheels, rams, tanks) come through the same functions with numbers no
  catalogue entry has. Ask for the smallest and the largest and for something in between.

## Levels

| level | seen from | triangles | what is in it |
| --- | --- | --- | --- |
| near | less than about half a metre (1.1 m for big ones) | up to 12 000; 16 000 where there is a reason, 22 000 for the largest motors | everything |
| middle | up to a few metres. Robots in the fight are always at least this | about 1500, 3500 at most | outline, holes one can look through, colours, big lettering |
| far | beyond | the simulation's mesh | |

- `k.near` says which one it is; `k.fine(near, middle)` picks a number; `k.round(r)` how many sides a round thing of that radius needs. Lathes and pipes ask
  that by themselves, small bevels and small screws disappear by themselves.
- A near model should take under 8 ms to make (`--time`); the page makes at most about 5 ms of models in each picture. What helps: `k.stamp(key, draw)` makes something once and copies it (screws do that);
  draw what nobody sees as one plate; pattern instead of triangles for threads, knurls, strands, braid.
- Both levels have to have the same outline and the same colours, or parts jump when one comes nearer.

## What makes it look real

- **No sharp edges.** `bevel` on blocks and prisms, a radius as third number in a lathe profile. 0.2 to 0.4 mm on machined parts, 0.6 on castings, 0.1 on
  stamped sheet. An edge without a bevel catches no light and looks like a computer.
- **How was it made?** Turned, milled, cast, moulded, stamped, wound, crimped. That decides the material's name, the direction of the grain, which corners
  are round and where there is a seam. `prism` has `grain: 'along'` for extruded and drawn stock, `face: 'turned'` for a turned end.
- **It is made of several pieces.** A gap of 0.2 mm in the dark between two of them, the head of the screw that holds them, a shield, a gasket.
  `k.shade(0.5, () => …)` darkens what lies deep; the kit works out the rest of the shadows in corners itself (`finish`).
- **Lettering says what the catalogue says.** Size, voltage, ratio, number. No brands, no invented figures. Moulded (`how: 'raised'`) on cast and moulded
  parts, `'engraved'` or etched on steel, `'ink'` on film, labels and boards. Capitals smaller than 0.5 mm cannot be read from 7 cm: leave them out.
- **Wear only where it belongs.** The materials rub through at edges by themselves, dust stays in corners. Do not add more. These are new parts from a shelf.
- Colours that belong to the part are in `s` (`s.colour`, `s.capColour`, `s.coreColour` …). An owner's paint arrives in `s.colour`, or in `s.tyreColour` for
  wheels, so use those and it works by itself. Everything else stays what it is made of.

## Things that move, and damage

- Spinning too fast to see: `look.js` works out for how much of a turn there is something at every place (`look/spin.js`, from the mesh of the simulation), and the
  shader in `stuff.js` keeps what is there all the way round, looks through a tooth at the core behind it, and hides print and labels. Nothing to do in a model.
- `k.moves('spin', () => …)` around everything that turns with the output shaft: bell, shaft, rotor, wheel. `k.moves('slide', () => …)` around a ram's rod with
  what sits on it. Never move it yourself. Draw it at rest: rods in, as `s.closed` says.
- A rod has to be as long inside as it comes out (`s.stroke`): it is really pulled out of the cylinder.
- Bearings are one thing in the simulation, so nothing in them moves.
- Damage needs nothing from you. A saw cut is left out of the picture and the simulation's cut face put there; dents, soot and blur come from the
  shader. One thing helps: whatever is solid should be closed, because one looks into it afterwards.
- `clear` and `lens` are drawn in a second mesh. Few parts need them: a fuse window, an LED, a sight glass.

## Materials (`stuff.js`)

`'steel'`, or `['anodised', '#1e4fa0']`, or `{ stuff: 'steel', pattern: 'knurl', pitch: 1.1, gloss: 0.2, shade: 0.8 }`. See them all with `?sampler=stuff`.

bare metal: aluminium aluminium-cast aluminium-blasted steel steel-turned spring-steel steel-scale stainless cast-iron titanium tungsten magnesium brass bronze copper ·
plated, dipped, dyed: zinc zinc-yellow nickel neodymium chrome gold solder black-oxide anodised anodised-matt lamination enamel ·
paint: paint powder · plastic: nylon nylon-glass abs delrin uhmw phenolic epoxy chip ceramic polyurethane · soft: silicone rubber foam cloth ·
film, tape, paper: film shrink tape paper gasket · boards: mask fr4 ink carbon wood · clear lens lit (glows) dark (the inside of a hole)

Patterns drawn by the shader, `pitch` in mm: strands (a wound wire), thread, knurl, sheets (laminations), weave (carbon), layers (3D print, plywood), pores (cut foam),
braid (sleeves), turned (rings on a turned face; round prisms and lathes get it by themselves). A new material is a new row in `STUFF`; a new shader is
almost never needed, and costs everybody a draw call.

## The kit in one page

Along local Y unless `axis` says otherwise. Outlines are lists of `[x, y]`; round holes go into the same `prism` as further outlines.

```
lathe(profile, stuff, { closed, axis, u, v, n, from, to, bevel, crease, inside })   [[radius, along, corner radius?], …]; closed: a ring. from, to: degrees
rod(r, a, b)  tube(ro, ri, a, b)  cone(ra, rb, a, b)  ball(r, at)
prism(outline or [outline, hole, …], a, b, stuff, { bevel: 0.3 or [at a, at b], corner, caps, grain, face, twist, taper })
block(lo, hi, stuff, { bevel, corner, axis })            a box between two corners. corner: radius of the four edges along axis
sweep(path, section, stuff, { closed, up, size: (t) => …, ends, step, strands })  pipe(path, r)  helix(radius, r, from, to, turns, stuff, { closedEnds })
thread(d, pitch, a, b, stuff)                            real when short and near, drawn when not
outlines: circle rect hex slot sector openings (between spokes) spread (places on a circle) dShape splines

on({ at, out, up, turn }, draw)      a frame on a surface: x right, y up, z out of it. Everything inside stands along z. For screws, holes, lettering
move turned scaled around(n, draw)   moves('spin' | 'slide', draw)   shade(factor, draw)   stamp(key, draw)

text(string, stuff, { x, y, size, align, how, bold, fit, wrap, roll, turn })   size: height of a capital. wrap: radius of the cylinder it lies on whose axis is
arcText(string, stuff, { r, size, angle })  sign(name, stuff, { x, y, size })       the frame's y; roll: the same about x. fit: never wider than this
                                     signs: warning shock bolt fire plus minus earth arrow turn bin recycle dot ring block sun ip
panel(x, y, w, h, stuff, { layer, round, wrap })  ring  flat(outline)  line(points, width)  bars(x, y, w, h)     thin things on a surface; layer 0..8: which lies on top

bits.js: screw nut washer rivet hole · lead shrink boot coil · chip smd can choke header pads trace vias joint
```

## Naming and style

- A builder is called what the catalogue's form is called. Inside it, one small function for each piece of the part, called what a mechanic would call it.
- Normal line lengths, a comment where the reason is not obvious, no magic numbers without a word. Same numbers as `core/catalog/forms` for what they share.
- Nothing random without `hash(n)`: a part looks the same every time.
- Your own file only. Something missing in `kit.js`, `bits.js` or `stuff.js` that others can use too: add it at the end of its section, never change what is there.

## Using the models

- One part: `scene.add(new Dressed(entry, { colour, far }))` picks its level by itself. `far`: an object to show from further off.
- A shelf: `const many = new Many({ present: await loadPresent() }); scene.add(many.mesh); many.add(entry, matrix); many.update(camera)` once a picture. One draw call.
- A robot: nothing to do. `core/robot.js` gives every component of `model()` a field `part` (entry, place, how much of its length is left, colour) and
  `client/look.js` dresses it. A component that had holes drilled into it keeps the simulation's mesh, and so does every part without a display model.
- Before the first picture: `await showInk(renderer)`, or the lettering is missing for a moment, and `renderer.compileAsync(forWarmUp(), camera)`, or the first
  robot stands still for one (`client/arena.js` does both).
- `public/parts.json` and `public/parts-present.bin` are written by `node tools/parts-json.mjs`: again after every change of the catalogue.

## Which file makes what: all 506

By `shape.form`. **Bold** forms were made first, as examples of how good it has to be.

### drive.js: motors, gearmotors, servos (52)

- **outrunner** (22): motor-2205-2300, motor-2822-1450, motor-2830-1000, motor-2836-1120, motor-2836-750, motor-3536-910, motor-4006-380, motor-3548-1100, motor-3548-700, motor-4250-750, motor-4250-500, motor-5055-580, motor-5055-400, motor-5065-320, motor-6364-230, motor-6374-190, motor-6374-140, motor-9228-90, motor-8085-160, motor-8085-110, motor-10785-150, motor-120100-80
- inrunner (4): motor-in-2848-3200, motor-in-3650-2300, motor-in-4274-1400, motor-in-56112-800
- brushedcan (5): motor-br-370, motor-br-550, motor-br-775, motor-br-76, motor-br-76-long
- spurbox (3): gm-n20-1000, gm-37-530, gm-chair-220
- gearmotor (12): gm-16-1000, gm-22-1000, gm-22-500, gm-bl-22-1300, gm-bl-28-900, gm-36-850, gm-drill-900, gm-42-620, gm-bl-36-1000, gm-bl-42-1100, gm-63-760, gm-76-600
- servo (6): servo-9g, servo-standard, servo-25, servo-40, servo-60, servo-180

### power.js: everything electrical (107)

- **softpack** (20): lipo-3s-450, lipo-3s-850, lipo-4s-650, lipo-4s-850, lipo-4s-1300, lipo-6s-450, lipo-6s-850, lipo-6s-1300, lipo-6s-2200, lipo-6s-3300, lipo-8s-1300, lipo-8s-2200, lipo-8s-3300, lipo-10s-2200, lipo-12s-1300, lipo-12s-2200, lipo-6s-5000, lipo-6s-8000, lipo-12s-5000, lipo-12s-8000
- roundpack (7): life-8s-2500, liion-6s2p-8400, life-15s2p-5000, cell-18650, cell-21700, cell-26650-lfp, cell-nimh-sc
- pouch (7): cell-lipo-450, cell-lipo-850, cell-lipo-1300, cell-lipo-2200, cell-lipo-3300, cell-lipo-5000, cell-lipo-8000
- shrinkesc (19): esc-12-3s, esc-20-4s, esc-35-6s, esc-45-6s, esc-60-6s, esc-80-6s, esc-60-8s, esc-100-8s, esc-120-12s, esc-200-12s, esc-160-24s, esc-300-24s, esc-foc-50-12s, escb-2x5, escb-15, escb-30, escb-2x25, escb-2x60, escb-150
- board (19): esc-4in1-25-6s, esc-4in1-45-8s, bec-5v-3a, bec-5v-6a-hv, bec-7v4-12a, bec-12v-15a, pdb-mini, pdb-6, busbar-6, terminal-5, relay-rc-30, mosfet-rc-30, mosfet-rc-120, sensor-gyro, sensor-distance, sensor-hall, sensor-temp, sensor-current, mcu-small
- receiver (3): rx-4, rx-6, rx-10
- linkplug (4): link-xt30, link-xt60, link-xt90, link-xt150
- screwswitch (2): switch-screw-60, switch-screw-120
- keyswitch (1): switch-key-300
- stripfuse (3): fuse-60, fuse-125, fuse-300
- lightbar (4): light-red, light-white, light-blue, light-green
- leaded (10): relay-bare-20, cap-1000-35v, cap-2200-63v, cap-10000-63v, supercap-16v-58f, diode-40, diode-200, resistor-0r1, resistor-1r, resistor-10r
- contactor (2): contactor-100, contactor-400
- microswitch (2): limit-switch, limit-switch-no
- slipring (4): slipring-signal, slipring-power, slipring-phase, slipring-power-150

### rolling.js: wheels, shafts, bearings, and what holds them (188)

- **wheel** (18): wheel-foam-40, wheel-foam-57, wheel-foam-76, wheel-foam-100, wheel-foam-125, wheel-solid-50, wheel-solid-75, wheel-solid-100, wheel-solid-125, wheel-solid-200, wheel-solid-250, wheel-tpu-55, wheel-tpu-90, wheel-tpu-130, wheel-hard-40, wheel-hard-100, wheel-air-200, wheel-air-260
- rollerwheel (9): wheel-omni-60, wheel-omni-100, wheel-omni-200, wheel-mecanum-60-a, wheel-mecanum-60-b, wheel-mecanum-100-a, wheel-mecanum-100-b, wheel-mecanum-203-a, wheel-mecanum-203-b
- shaft (34): shaft-3, shaft-4, shaft-5, shaft-6, shaft-8, shaft-10, shaft-12, shaft-15, shaft-20, shaft-25, shaft-30, shaft-4-hard, shaft-5-hard, shaft-6-hard, shaft-8-hard, shaft-10-hard, shaft-12-hard, shaft-15-hard, shaft-20-hard, shaft-25-hard, shaft-30-hard, shaft-5-ti, shaft-6-ti, shaft-8-ti, shaft-10-ti, shaft-12-ti, shaft-15-ti, shaft-20-ti, shaft-25-ti, shaft-20-tube, rod-m4, rod-m6, rod-m8, rod-m12
- **ballbearing** (31): bearing-693, bearing-694, bearing-695, bearing-686, bearing-626, bearing-688, bearing-608, bearing-6800, bearing-6000, bearing-6801, bearing-6001, bearing-6802, bearing-6902, bearing-6002, bearing-6804, bearing-6904, bearing-6004, bearing-6805, bearing-6005, bearing-6205, bearing-6806, bearing-6206, bearing-f688, bearing-f608, bearing-f6800, bearing-f6802, bearing-7201, bearing-7202, bearing-7204, bearing-7205, bearing-7206
- needlebearing (10): needle-8, needle-10, needle-12, needle-15, needle-20, needle-25, thrust-10, thrust-15, thrust-20, thrust-30
- bush (7): bush-4, bush-6, bush-8, bush-10, bush-12, bush-15, bush-20
- hub (23): hub-3, hub-4, hub-5, hub-6, hub-8, hub-10, hub-12, hub-15, hub-20, hub-25, hubk-8, hubk-10, hubk-12, hubk-15, hubk-20, hubk-25, clutch-4-0.25, clutch-4-1.8, clutch-6-1.4, clutch-6-3, clutch-6-5, clutch-8-7.5, clutch-12-23
- coupling (10): coupling-4-6, coupling-6-6, coupling-6-8, coupling-8-8, coupling-8-12, coupling-10-12, coupling-10-15, coupling-12-15, coupling-20-20, coupling-20-25
- drum (1): winch-drum-10
- collar (9): collar-4, collar-6, collar-8, collar-10, collar-12, collar-15, collar-20, collar-25, collar-30
- circlip (8): circlip-6, circlip-8, circlip-10, circlip-12, circlip-15, circlip-20, circlip-25, circlip-30
- clampmount (6): mount-clamp-22, mount-clamp-28, mount-clamp-36, mount-clamp-42, mount-clamp-50, mount-clamp-76
- pillow (5): mount-bearing-8, mount-bearing-10, mount-bearing-15, mount-bearing-20, mount-bearing-25
- standoff (4): mount-shock-m4, mount-shock-m6, mount-post-m3, mount-post-m6
- bracket (3): mount-angle-20, mount-angle-30, mount-angle-60
- tray (3): tray-small, tray-medium, tray-large
- hinge (2): hinge-50, hinge-100
- rodend (3): rodend-5, rodend-8, rodend-12
- caster (2): caster-16, caster-25

### moving.js: belts, chains, gears, springs (114)

- beltloop (10): belt-htd3-9, belt-htd3-15, belt-htd5-9, belt-htd5-15, belt-htd5-25, belt-htd8-20, belt-htd8-30, belt-htd8-50, belt-pj-4, belt-pj-8
- **pulley** (36): pulley-htd3-14, pulley-htd3-16, pulley-htd3-18, pulley-htd3-20, pulley-htd3-24, pulley-htd3-30, pulley-htd3-36, pulley-htd3-48, pulley-htd3-60, pulley-htd5-12, pulley-htd5-14, pulley-htd5-16, pulley-htd5-18, pulley-htd5-20, pulley-htd5-24, pulley-htd5-28, pulley-htd5-36, pulley-htd5-48, pulley-htd5-60, pulley-htd8-18, pulley-htd8-20, pulley-htd8-24, pulley-htd8-30, pulley-htd8-36, pulley-htd8-48, pulley-htd3-18-wide, pulley-htd3-24-wide, pulley-htd3-36-wide, pulley-htd3-48-wide, pulley-htd5-18-wide, pulley-htd5-24-wide, pulley-htd5-36-wide, pulley-htd5-48-wide, pulley-htd8-24-wide, pulley-htd8-30-wide, pulley-htd8-48-wide
- ribpulley (7): pulley-pj4-30, pulley-pj4-40, pulley-pj4-60, pulley-pj4-90, pulley-pj8-50, pulley-pj8-80, pulley-pj8-120
- chainpiece (4): chain-25, chain-219, chain-35, chain-40
- sprocket (17): sprocket-25-11, sprocket-25-15, sprocket-25-20, sprocket-25-32, sprocket-25-48, sprocket-35-12, sprocket-35-15, sprocket-35-24, sprocket-35-36, sprocket-40-12, sprocket-40-15, sprocket-40-24, sprocket-40-36, sprocket-219-11, sprocket-219-15, sprocket-219-30, sprocket-219-48
- gear (20): gear-m1-12, gear-m1-15, gear-m1-20, gear-m1-30, gear-m1-40, gear-m1-60, gear-m2-12, gear-m2-16, gear-m2-24, gear-m2-40, gear-m2-60, gear-m3-14, gear-m3-20, gear-m3-32, gear-m3-48, gear-m1.5-12, gear-m1.5-16, gear-m1.5-24, gear-m1.5-36, gear-m1.5-54
- worm (4): worm-m1, worm-m1.5, worm-m2, worm-m3
- rack (3): rack-m1, rack-m2, rack-m3
- spring (9): spring-push-60, spring-push-90, spring-push-120, spring-push-200, spring-pull-80, spring-pull-140, spring-pull-240, spring-twist-3, spring-twist-6
- cord (2): bungee-100, bungee-200
- strut (2): shock-120, gas-strut-180

### gas.js: gas, and odds and ends (45)

- **ram** (11): ram-16-40, ram-25-60, ram-32-80, ram-40-100, ram-40-80-25bar, ram-63-150, ram-63-160-55bar, ram-el-50, ram-el-100, ram-el-100-slow, ram-el-200
- tank (10): tank-co2-16g, tank-co2-90g, tank-co2-570g, tank-air-0.2, tank-air-0.8, tank-air-0.7-cf, tank-air-3-cf, tank-buffer-0.25, tank-buffer-2, tank-soda
- gasblock (7): reg-air-10, reg-co2-10, reg-air-25, reg-hp-55, valve-small, valve-fast, valve-burst
- latch (2): latch-small, latch-heavy
- cupmagnet (3): magnet-20, magnet-32, magnet-48
- slug (6): slug-10, slug-20, slug-30, spike-26, spike-60, spike-110
- linkchain (3): chain-links-3, chain-links-6, chain-links-10
- googly (2): googly-eyes, googly-eyes-large
- flag (1): flag
