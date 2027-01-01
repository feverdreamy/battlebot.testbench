# The stage: who builds what, when

The server says "the design has changed". This turns that into somebody building it: what is fetched where, which machine makes which part, what goes on in which order, which hands do it and how fast, and what the bench shows at every moment. Plain logic, no three.js, no DOM; the same code runs in the page and in Node.

It never replays messages. Whenever something changes it compares **what the bench shows** with **what the agent's model is now** and plans the way from one to the other. So a lost message, a whole new design or a page opened late cannot put it out of step.

| file | |
|---|---|
| `index.js` | `Stage`: the door. What comes in from the server, tests, handing in, replanning |
| `plan.js` | from the differences to jobs a mechanic would do. `order.js`: what has to be on before what. `compare.js`: the differences. `acts.js`: the movements and their lengths |
| `pace.js` | the clock: who takes which job, how fast, when helpers come |
| `shown.js` | what the bench shows: the state a renderer follows |
| `idle.js` | what somebody does while the agent thinks |
| `places.js` | shelves, machines and the ways between them |
| `hands.js` | plays the acts with the figures of `client/crew` |
| `read.js`, `words.js` | the model made easy to ask, and the sentences |

## Using it

```js
import { Stage } from './stage/index.js';
import { player, crewTiming } from './stage/hands.js';
import { ACTS } from './crew/index.js';

const stage = new Stage({
  places: { 'shelf:motors': [-2.4, 6.2], waterjet: [-4.6, 2.2], pen: [4.6, 1.2] },   // metres from the middle of the bench. What is left out gets a default
  catalogue: catalogue.components,         // GET /catalogue: names, and which shelf a thing is on
  timing: crewTiming(ACTS),                // plan with the time the crew's hands need
  perform: (...x) => play(...x),           // without it the clock plays everything unseen: right for a bench nobody looks at
});
const play = player({ worker: (who) => people[who], point, way, spot, object, turn, stage });

stage.open(model, { crate });              // the page is new, or this bench is: everything is where it belongs at once
stage.agent(state.agents[i]);              // with every 'state' message
stage.change(model, change);               // a 'bench' message, with the model from GET /bench/<agent>
stage.take(items);                         // a 'crate' message (below)
stage.testing(test); stage.tested({ ok, mood: 'good' });      // the film of a test begins; it is over
stage.step(dt); crew.update(dt);           // every frame
```

Use one `Stage` for each bench. A bench far from the camera needs no `perform`; its things still appear in the right order. A whole robot from nothing costs about 0.1 to 0.8 s of script, spread over its whole film.

- `stage.settled`: the bench shows the agent's machine. `stage.behind`: seconds it is behind.
- `stage.pace.log`: `{ time, who, job, end, cut }`. `job.say` is a sentence ("bolts the front wheel to its hub (6 × M4)"), good for a line under the picture. `job.focus { at, r }` (mm, robot frame) is where a camera should look. `job.reason` says why somebody does something while waiting.

## What the bench shows

`stage.shown` has everything a renderer needs. When `shown.version` has changed, go through it again; `shown.news` has the last changes, for sounds and sparks.

`shown.things` is a Map. The key is `<kind>:<id>`, for example `item:frame`; a thing on its way out has `~n` at the end and `old: true`.

| kind | fields | drawn when |
|---|---|---|
| `item` | `of` (the item of the model), `at`, `place`, `who` | `at: 'robot'` at its place · `'jig'` beside the robot, `place` names the jig · `'tray'`, `'crate'` lying there · `'machine'` in the machine `place` · `'hands'`, `'trip'` carried by `who` |
| `fix` | `of` (a joint), `n` | the first `n` of its bolts (`of.bolts`) are in; for a weld `n` is 0 to 1 of the seam |
| `wire` | `of`, `k`, `ends` | `k` 0 to 1 of the path is laid; `ends[i]` is joined |
| `loop`, `rope`, `pin`, `loose` | `of`, `at` | as items. `loose` is a part of the agent's own that is not on the robot |

`shown.crate`: Map id → how many. `shown.robot`: `bench`, `carried`, `pen` or `box`. `shown.power`: the lights are on. `shown.stands()`: `[{ items, at }]`, pieces nothing holds yet; put a clamp stand under them, or they float. `stage.pace.running`: machine → `{ from, until }`, for the machines' own animation (`MACHINES[name].motion` and `.see` say what one would see).

Draw the shape that is in `of`, not the newest one: a plate has no new holes until it is drilled.

## Playing the acts

`perform(who, act, control)` is called when an act begins. `who`: `you` (has a body) or `spare1` (gloves without one; more than one pair would be a crowd). Return true if you play it, false and the clock does it unseen. `perform(who, null)`: drop what you are doing.

- `control.hit()` at the moment something is seen to happen (the part sits, a bolt is in). There are `act.marks.length` of these, in order. What is left happens at the end.
- `control.done()` when it is over. If that does not come after 1.8 times the length and 1.5 s, the act is ended without you, so nothing can hang.
- `control.speed`: how many times quicker than `act.seconds` it should go. `control.job`: the whole job.
- `act.open`: lasts until `act.over` is true (a test drive).

`hands.js` does all this for the crew. Tried with the crew in Node, not yet in a browser: the bench ends right. With `crewTiming` the doorstop in bursts needs no cloud of dust (three without), the Limpet one. **The crew has no movement of its own yet** for `drill`, `strap`, `tie`, `pin`, `tip`, `mount`, `shift`, `stand`, `unbolt`, `unplug`, `remove`, `lift` and `setdown` of the robot. `hands.js` puts a pushing or prying hand there. A drill, tipping the robot up and undoing bolts are worth making first; add them to `PLAY` in `hands.js`.

Two things it needs from the hall: `spare1` as a crew worker whose body is not drawn, and `spot(name, key)`, which says where on a shelf, tray or crate a thing lies.

| acts | fields besides `seconds` and `marks` |
|---|---|
| goTo · join, leave (a helper comes, goes) | to |
| pick · laydown · putBack | keys, from · keys, to · what, at |
| place · mount (a finished group from its jig) | key, to, at, from (unit vector, the way back out), size, both · link, items, axis |
| bolt · setscrew · tug · unbolt | points `[{ at, dir, length, nut }]` already crosswise, size, grade, tool (`driver`, `wrench`), way |
| weld · glue · press · strap · mounts · pin | path, long · at, dir, count |
| belt · rope | path, driver, driven, width, kind · base, tip |
| reel · wire · tie · solder · plug · unplug | awg, colours · path, od · points · at, dir, conductors, strain, live |
| machine · watch · work · sawStock · grind · drill | machine, materials, keys · steps, tool · edges · points |
| paint · mask · dress · rub · wipe | keys, colour · items |
| lift · setdown · tip · rollAway · shift · stand | what, where · up · to · items, by · at |
| measure · probe · spin · look · examine · point | points · link, why · ids, at, close · id or key |
| read · think · talk · sketch · write · type · round · scratch · lean · drink · sit · tidy · watch · steady | text, on |
| test · cheer · sulk · flurry | what, open · jobs `[{ do, focus, say }]` |

## The order of things

Frame first, then what hangs on it. Bearings before shafts, shafts before what rides on them, motors before their pulleys, hubs before wheels, belts after both pulleys, wires after both their ends, longest first, the battery's last, stickers at the very end. Things on a part that turns (a wheel, a weapon) are put together on a jig and go on in one piece. Bolts whose head is underneath are driven together, with the robot tipped up. A bolt always goes in opposite the last one.

- **Bought things** come from the shelves in one round, small ones together, large ones alone.
- **Own parts** are cut together: everything for one machine is loaded at once, the machine runs by itself, somebody fetches the pieces. Which machine: `machineFor` in `places.js`. Flat code of a sheet goes to the water jet, 3D code in metal to the mill, `revolve` to the lathe, plastics to the printer, vinyl to the cutter, a wound motor or spring to the winding machine, a battery to the welding table.
- **Handwork** (craft steps) is done tool by tool, step by step, with the shape of the last step seen.
- **Changes**: what moved a little is pushed there, not taken off. What was swapped is undone, taken off, and the new one goes on. New holes are drilled in place. Another machine altogether is lifted off in one piece.
- Nobody solders on a live robot: the safety link comes out first and goes in last.

## How fast

The hands go by the rhythm of the agent. What it changes in one go is spread over the time until it will probably go on: the middle one of its last five pauses. Nothing is ever more than 90 s behind (`limit`), a robot that is handed in is ready within 7 s, a test waits 10 s at most, and `stage.now()` puts everything in its place at once. In between only as much hurry is used as is needed, in this order (`LADDER` in `pace.js`):

1. up to 1.25 times normal speed, one pair of hands. With plenty of time they go down to 0.6 times
2. a second pair comes off the hook (1.45), then without the small checks in between
3. all bolts of a joint in one go (1.8), up to 2.1 times normal speed
4. what still does not fit goes together in **one cloud of dust** of 2 to 4.5 s (`flurry`)

Hands never go more than about twice as fast. A whole robot in one call would be 6 to 10 minutes of work at leisure, so most of it goes together in a cloud.

| what happens | what is done |
|---|---|
| a part is removed while it is carried | it is laid down and put away; nobody fits it |
| added and removed before anybody began | nothing |
| something is wanted again while it is put away | it stays |
| handed in while hands are busy | done within 7 s, then a last look and a small cheer |
| a test begins | done within 10 s (in a cloud if need be), then the robot is carried to the pen. What changes meanwhile waits until it is back |
| the page is opened late, or the tab was hidden longer than the limit | everything is where it belongs, hands empty |
| hidden for a few seconds | caught up at once, then on as before |
| the hands of the crew take too long | the act is ended for them, the thing is where it belongs |

## While the agent thinks

Never without a reason, and the reason comes first from what the agent has just called up. The server knows its calls; each one comes along once with the state of the agent as `call: { n, tool, … }` (shape: `client/house/bench.js`). At the bench that is played like this:

| the agent | the hands |
| --- | --- |
| `catalogue` | tablet with that part on it: name, weight, price, a picture |
| `manual` | the sheet with that heading |
| `preview` | draw exactly that outline with a pencil |
| `measure` | calliper on an edge of that part |
| `inspect`, `look` | bend down to the robot, both hands on it |
| `driver`, `script` | type, the first lines can be read |
| `note` | write it into the notebook |

A call that is older than 60 s is not played any more. Then come a failed test, what the inspector says, and what the last work calls for (new wheels, new joints, new bolts, chips, a part that has just been made). No call for a while means that the agent thinks: the hands stay on the robot (feel over it, follow an edge, knock, try bolts, measure, hold the next part against its place) and after every page there are two of those before the next page.

No way comes twice within `AGAIN` = 120 s. `idle.can(way, …)` is given by whoever plays it and finds the metal for it; when there is none, the way is left out. A job of the agent ends all of it at once.

Without `idle.can` (a shop to walk about in) the old order holds: walk to the shelf of the open page, the note, a failed test, the inspector, then what the last work calls for.

## What the server has to send

**Done** (`server/onbench.js`, called in `server/worker.js`): `GET /bench/<agent>` has three more fields, 5 to 22 KB.

```js
joints:  [{ a, b, type, n, size, grade, at, dir, bolts: [first, count] | null, path? }]   // bolts: which of model.bolts
made:    { partId: { process, make, material, thickness, round, colour, steps } }
remarks: [{ level, where, ids, say }]                                                    // what the inspector says, 12 at most
```

Without them (an older server) it still works: bolts are matched to parts by where they are, and the machine is guessed from the material.

**Missing:**

1. **The crate.** When an agent takes parts from the store before it designs: `{ t: 'crate', agent, items: { 'gm-37-90': 2, 'wheel-80': 4 }, say }`, always the **whole** content so far. The same `items` as `crate` in `GET /bench/<agent>` for a page opened late. It needs a tool for the agent, something like `take { items }`. Without it everything is fetched when it is fitted.
2. **No more waiting in the server.** `SHOW_EVERY` (420 ms), `STEP_EVERY` (1500 ms) and `SHOW_AT_MOST` in `server/agent.js` spread changes out so that they could be followed. The hands do that now, and the 90 s count from when the message arrives. Send every change at once.
3. **Tests.** Between `testing` and the film the robot has to get to the pen: start the film when `stage.shown.robot === 'pen'`, or after 13 s at the latest. That is in the page; the server need not wait.

Nothing is needed for the shelf an agent looks at (`page` and `station` are in the state already) or for the machine of a part (`made`).

## The yard

The jobs are the same for a machine as large as a car. Give the yard's own `places`, `metre: 0.001` stays, and let `perform` move the steel hands as well as the gloves that lead them. Not tried yet. Heavy things should take longer there: pass a `timing` that looks at `act.size`.

## Trying it

```
node tools/stagefilm.mjs robots/house/doorstop.json --keep h.json     a history of how that design could have come about
node tools/stagefilm.mjs h.json --pause 30 --seed 1 [--crate]          the film as text: time, who, what, why
KERF_JOBS=2 node tools/test.js stage                                   every test: each part needs 5 to 12 s of processor time
node test/stage.mjs doorstop                                           one robot
node test/stage.mjs hard "being carried"                               one case (SLOW=1 prints the time of each)
node test/stage.mjs folder <dir>                                       robots of your own: answers of GET /bench as .json files
```
