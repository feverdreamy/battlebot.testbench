// What the person who watches can do: point, click, go in, go back out, and the row at the top left: the shop and everybody in it, each
// with what they do just now. The one one is with is filled in; a click on that one brings the close shot back.
// Keys: 1 to 4 a bench, 9 the store, 0 or Home the whole shop, Escape one step out, C the close shot.
// Whoever goes to an agent gets the close shot (shop/operator.js). It goes on by itself until a hand takes the camera.
import { Vector3 } from 'three';
import { choose } from './choose.js';
import { letterOn } from './colours.js';
import { Hands } from './hands.js';

const WORK = new Set(['bench', 'robot', 'person']);
const NEAR = 7;                                               // metres. Farther away one looks at the house, not at a thing in it

// live: live.js. The point one looks at, live.lens.at, is what is sharp
export function makePage(live) {
  const { canvas, eye, things, house, camera } = live, sharp = live.lens.at;
  const label = document.querySelector('#label'), row = document.querySelector('#path');
  const farAway = () => eye.away(eye.now.at) > NEAR;
  const pick = (x, y) => things.pick(x, y, camera, eye.size);
  const meant = (hit) => (hit?.thing ? choose(hit.thing, camera, eye.size) : null);
  const page = { go, back, pick, where, watch, tick, level: 'home', hands: null, get operator() { return live.operator; } };
  let chosen = null;

  function go(thing) {
    chosen = thing; label.hidden = true;
    // from the street a click on a room goes straight to its bench
    if (thing?.enter && farAway()) chosen = things.list.find((t) => t.parent === thing && t.kind === thing.enter) ?? thing;
    if (chosen && WORK.has(chosen.kind) && chosen.place.who) return watch(chosen.place);
    live.letGo();
    if (!thing) live.home(); else if (chosen.view) { sharp.copy(chosen.view.on); eye.goBackTo(chosen.view.place); }
  }

  // The close shot of somebody's hands, wherever they are just now
  function watch(room) {
    if (!room?.who) return;
    chosen = room.bench; live.watch(room.who.id);
  }

  eye.onTaken = (how) => { live.letGo(); still = 0; if (how !== 'zoom') aim = null; };

  function tick(dt) {
    page.hands.tick(dt); refocus(dt);
    rested += dt; told += dt;
    if (told > 0.4) { told = 0; write(); }
    if (rested > 1.2 && (page.operator || eye.flight)) label.hidden = true;
  }

  // Once the hand rests, whatever is in the middle of the picture becomes sharp, softly. If there is only a wall or the floor in the
  // middle and a robot elsewhere in the picture, it is the robot. What one has just gone towards with the wheel stays sharp
  let aim = null, still = 9, middle = false;                  // middle: aim is only what was in the middle; the picture glides on for a moment after the hand
  function refocus(dt) {
    if (page.operator || eye.flight) { still = 9; aim = null; return; }
    if (!aim) middle = false;
    if ((!aim || middle) && [0.12, 0.9].some((t) => still < t && still + dt >= t)) { aim = middleOfPicture() ?? aim; middle = true; }
    still += dt;
    if (aim) sharp.lerp(aim, 1 - Math.exp(-dt * 5));
  }

  function middleOfPicture() {
    const hit = pick(eye.size.width / 2, eye.size.height / 2), robot = roomHere()?.standing;
    if (!hit?.thing || hit.thing.container) {
      const at = robot?.box().getCenter(new Vector3()), seen = at?.clone().project(camera);
      if (seen && seen.z < 1 && Math.max(Math.abs(seen.x), Math.abs(seen.y)) < 0.8) return at;
    }
    return hit?.point.clone() ?? null;
  }

  // the room one is in, or of whoever is up in this aisle
  const roomHere = () => house.rooms.find((r) => r.maker && (r === house.focus || r.place === house.focus)) ?? null;

  function back() {
    if (page.level === 'home') return;
    if (page.level === 'room' || !house.focus?.thing) go(null);
    else go(chosen?.kind === 'robot' ? chosen.parent : house.focus.thing);
  }

  // the label stays as long as the pointer has just been moved, or as long as the picture stands still
  let rested = 0;
  function point(x, y) {
    rested = 0;
    const thing = x == null ? null : meant(pick(x, y));
    canvas.style.cursor = thing ? 'pointer' : ''; label.hidden = !thing;
    if (!thing) return;
    const name = Object.assign(document.createElement('b'), { textContent: thing.name });
    label.replaceChildren(name, ...(thing.line ? [document.createTextNode(thing.line)] : []));
    label.style.transform = `translate(${Math.min(x + 16, innerWidth - 240)}px, ${Math.min(y + 18, innerHeight - 60)}px)`;
  }

  function key(name) {
    const room = house.room(Number(name) - 1);
    if (name === 'c' || name === 'C') return watch(roomHere());
    if (name === 'Escape') back();
    else if (name === 'Home' || name === '0') go(null);
    else if (room) go(room.bench);
    else if (name === '9' && things.store) go(things.store);
  }

  // called for every picture: which room is that
  function where() {
    const at = eye.now.at, away = eye.away(at), was = page.level;
    page.level = away > 10 ? 'home' : away > 2.4 ? 'room' : 'place';
    if (page.level === 'home' && was === 'home') house.focus = null;
    else if (!eye.turning || !house.focus) house.focus = placeAt(eye.inside(at) ?? eye.cell(aimedAt(at)));     // turning round a thing keeps its room
    if (here() !== marked) write();
  }

  const placeAt = ([col, row]) => house.rooms.find((r) => r.col === col && r.row === row)
    ?? house.aisles[col];

  // where the line of sight meets the middle of the rooms
  function aimedAt(at) {
    const ahead = camera.getWorldDirection(new Vector3()), t = ahead.y > 0.05 ? Math.max(0, 0.4 - at.y) / ahead.y : 0;
    return at.clone().addScaledVector(ahead, t);
  }

  // ---- the row: the shop, and a button for everybody who is there just now

  const shop = { name: 'The shop', go: () => go(null) };
  let everyone = [], marked = '', told = 0;

  function lineUp() {
    const rooms = house.rooms.filter((room) => room.who), same = rooms.length === everyone.length - 1 && rooms.every((room, k) => everyone[k + 1].who === room.who);
    if (same) return;
    everyone = [shop, ...rooms.map((room) => ({ name: room.name, who: room.who, room, go: () => go(room.bench) }))];
    for (const one of everyone) {
      const button = one.button = document.createElement('button'), { room } = one;
      one.line = document.createElement('small');
      button.append(one.name, one.line);
      if (room) { button.style.setProperty('--own', room.own); button.style.setProperty('--letters', letterOn(room.own)); }
      button.onclick = () => { one.go(); canvas.focus(); };
    }
    row.replaceChildren(...everyone.map(({ button }) => button));
  }

  const here = () => (page.level === 'home' ? 'The shop' : (page.operator?.maker.room ?? roomHere() ?? house.focus)?.name ?? '');
  const crowd = (n) => (n ? `${n} at work` : 'nobody here');

  function write() {
    lineUp(); marked = here();
    for (const { name, room, button, line } of everyone) {
      const text = room ? room.maker?.state ?? '' : crowd(everyone.length - 1);
      if (line.textContent !== text) line.textContent = text;
      if (name === marked) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
    }
  }

  page.hands = new Hands(canvas, eye, {
    pick, onPoint: point, onKey: key,
    near: () => sharp.distanceTo(camera.position),
    pivot: (hit) => (hit?.point && !farAway() ? sharp : hit?.point ?? null),
    onClick: (x, y) => { const thing = meant(pick(x, y)); if (thing) go(thing); },
  });
  const zoom = eye.zoom.bind(eye);
  eye.zoom = (factor, at) => { zoom(factor, at); aim = factor < 1 ? at.clone() : null; };   // what one goes towards becomes sharp
  return page;
}
