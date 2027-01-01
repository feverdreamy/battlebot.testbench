// The tool `dress`: the aisle of things that are only for looks. Texts here, the work in the worker's job `dress` (see worker.js),
// what a look is and where it goes in core/fun/. No marks and no advice unless somebody asks for ideas: what looks good is up to
// whoever wears it.
import { aisle } from '../core/fun/list.js';
import { MOST_LOOKS, picturesIn } from '../core/fun/edit.js';
import { SCHEMES } from '../core/fun/schemes.js';
import { sees } from './eyes.js';
import { viewsFrom } from './places.js';
import * as tidy from './tidy.js';

const KEPT = 30;             // how many outfits undo remembers

const { names } = tidy;
const PHOTO = /^(mirror|photo)$/i;
const AT_ONCE = 12, BROUGHT = 40;                     // pictures of its own: in one call, and new ones from one agent
const outfit = ({ looks = [], paint }) => ({ looks, paint });

const HOW = `A look is {"use": "googly-eyes", "on": "the front", "both": true}. Everything but use may be left out:
  on      an item id, a link, or words: "the lid", "the left side", "the robot", and "the head" or "the face" of a machine that stands upright
  face    top, front, back, left, right or bottom, if the item shows several. show: "places" lists what is free on each
  at      words ("near the front edge", "the middle") or [right, up] mm from the middle of that side; from above, up is to the front
  along   for strips, manes and trim: "the front edge", "the rim", "the middle, front to back", or a list of points
  size, turn (degrees), stand: "front" (upright on a small bracket), lift (mm), both: true (its twin on the other side), count
  colour or colours: "#rrggbb", red, or base, accent, trim of your robot · text · face as a typeface for letters
  picture for own-picture, a picture you found online or made yourself: an https address, the full path of a PNG, JPEG, WebP or GIF on this computer, or a data: URL.
          {"use": "own-picture", "picture": "https://…/owl.png", "on": "the left side", "size": 300, "both": true}. The answer has its id, for using it again
  when    {"hit": "angry", "win": "on", "dead": "off", "spin": "speed"}   ·   cell: true gives it a small cell of its own
A program switches it with show('its id', 'word').`;

/** Answers without touching the robot */
function read(show) {
  const asked = String(show).trim().toLowerCase();
  if (/^(how|help)$/.test(asked)) return HOW;
  if (/^(schemes?|outfits?)$/.test(asked)) return Object.entries(SCHEMES).map(([id, s]) => `${id}: ${s.say}`).join('\n');
  return aisle(show);
}

// Pictures the looks come with are fetched before anything is put on, and from then on they go by their id → what to say about them
async function fetchPictures(app, agent, brought) {
  const by = Map.groupBy(brought, (look) => (typeof look.picture === 'object' ? look.picture.url ?? look.picture.path ?? look.picture.data ?? look.picture.id : look.picture)), said = [];
  if (by.size > AT_ONCE) throw new Error(`Those are ${by.size} different pictures. Bring at most ${AT_ONCE} in one call; that is also as many as one robot can wear.`);
  if (!by.size) return said;
  const order = [...by].map(([given, looks]) => ({ given, name: looks[0].id ?? 'own-picture', looks }));
  const all = await app.decals.bringMany(order, Math.max(0, BROUGHT - (agent.pictures ?? 0)));
  agent.pictures = (agent.pictures ?? 0) + all.filter((p) => p.fresh).length;
  const done = new Set();
  for (const [k, { id, kind, w, h, clear }] of all.entries()) {
    const { looks } = order[k];
    if (!done.has(id)) await app.pool.run('decal', { id }, { owner: agent.id }).catch(() => false);
    done.add(id);
    if (looks.some((look) => look.picture !== id)) said.push(`Brought a ${{ png: 'PNG', jpeg: 'JPEG', webp: 'WebP', gif: 'GIF' }[kind]}, ${w} x ${h}${clear ? ', see-through in places' : ''}. To use it again: "picture": "${id}".`);
    for (const look of looks) look.picture = id;
  }
  return said;
}

// The person's page takes it, once it shows the outfit (photos.js) → { photo } or { no: why there is none }
async function mirror(app, agent, near) {
  if (!sees(agent)) return { no: 'A photo is a picture, and you can\'t take those in.' };
  const place = near ? await app.pool.run('place', { design: agent.design, what: near }, { owner: agent.id }) : { box: null };
  const { photo, no } = await app.photos.take(agent, { view: viewsFrom('iso')[0], box: place.box });
  return photo ? { photo } : { no: `No photo: ${no}. This is a drawing instead.` };
}

export async function dress({ app, agent, args, lost = () => {} }, { work, standing, lines }) {
  const { show, ideas, undo, dry, view, near, scheme, keep, note, ...rest } = args, looks = tidy.parsed(rest.looks),
    remove = names(rest.remove), both = names(rest.both), paint = tidy.parsed(rest.paint);
  const asks = !!(scheme || looks || remove.length || both.length || paint);
  const where = /^(places?|where|room|sides?)$/i.test(String(show ?? '').trim());
  if (show && !where && !asks && !undo) return { text: read(show) };
  if (!agent.design.items.length)
    return { text: lines('There is no robot yet to dress. dress {"show": "aisle"} lists what there is.', standing(agent, app)) };
  if (where && !asks && !undo) return work(app, agent, 'places', {});
  return agent.inTurn(async () => {
    const past = (agent.outfits ??= []); let ask = { scheme, keep: keep ?? false, looks, remove, both, paint };
    if (undo) {
      const back = Math.min(past.length, Math.max(1, Math.round(Number(undo)) || 1));
      if (!back) return { text: 'There is no earlier outfit to go back to.' };
      ask = { set: past.at(-back) };
    }
    agent.set({ station: 'painting' });
    const { change, brought } = looks ? picturesIn(agent.design.looks ?? [], looks) : { brought: [] }, news = await fetchPictures(app, agent, brought);
    if (brought.length && !undo) ask.looks = change;
    const out = await work(app, agent, 'dress', { ask, ideas: ideas ? (agent.ideas = (agent.ideas ?? 0) + 1) : 0, view, near });
    const asked = PHOTO.test(String(view ?? '')), drawn = [out.picture].filter(Boolean);
    if (!out.changed || dry) {
      const { photo, no } = asked && !dry ? await mirror(app, agent, near) : {};
      const say = asked && dry ? 'A dry run has no photo, because nobody can see it yet. This is a drawing.' : no;
      return { text: lines(dry && out.changed ? 'Dry run: nothing has been bought or changed.' : '', news, out.text, say, out.ideas ?? ''), pictures: photo ? [photo] : drawn };
    }
    const was = outfit(agent.design);
    if (undo) past.splice(-Math.max(1, Math.round(Number(undo)) || 1));
    else { past.push(was); if (past.length > KEPT) past.shift(); }
    agent.update(out.design, out.facts, { kind: 'paint', ids: out.touched, say: out.say });
    agent.log('painting', out.say);
    const had = agent.eyes.seen;
    agent.eyes.seen = out.design;
    lost(() => { agent.eyes.seen = had; });
    const { photo, no } = asked ? await mirror(app, agent, near) : {};
    return { text: lines(undo ? 'Back in the earlier outfit.' : '', news, out.text, no, out.ideas ?? ''), pictures: photo ? [photo] : drawn };
  });
}

// The tool as agents read it. t: the small helpers of tools.js for schemas
export const dressTool = (t) => ({
  name: 'dress',
  station: 'painting',
  description: 'The dressing-up aisle: lights, lasers, eyes, faces, horns, wings, tails, fur, hats, capes, decals, lettering, paint finishes, over two hundred things, and pictures of your own: if you have an idea, go online for something that fits it, or make it, and stick it on. They only change how your robot looks and have an allowance of their own for weight, money and current, so they cost it nothing in the fight. Answers with a picture of what you put on. Nothing here is needed to win.',
  input: t.schema({
    show: t.text('Only read: "aisle" (all of it), a family such as "eyes" or "decals", a thing such as "bat-wing", "schemes", "how" (how a look is written), or "places": where there is room on your robot, item by item, with a picture.'),
    looks: t.list('What to put on or change, merged by id: [{"id": "eyes", "use": "googly-eyes", "on": "the front", "both": true, "size": 40}]. A field set to null is forgotten. A picture of your own: {"use": "own-picture", "picture": an https address, or the full path of a file on this computer, "on": "the left side", "size": 300}.'),
    remove: t.list('Look ids to take off, a family ("hats"), or "all".', { type: 'string' }),
    both: t.list('Look ids to copy to the other side of the robot.', { type: 'string' }),
    scheme: t.text(`A whole outfit in one call: ${Object.keys(SCHEMES).join(', ')}.`),
    keep: t.yes('With scheme: keep what it wears already.'),
    paint: t.object('{"base":"#…","accent":"#…","trim":"#…"}: the robot\'s own colours, which looks can use by name.'),
    undo: t.number('How many outfits to go back.'),
    dry: t.yes('Preview: the same picture and numbers, and nothing is bought or changed.'),
    view: t.text('Another view than the usual two: iso, front, back, left, right, top, two angles "30,15", or "mirror": a photo as the person watching sees it.'),
    near: t.text('A look id to go close to.'),
    ideas: t.yes('A few ideas for your robot, if you want some.'),
  }),
  most: MOST_LOOKS,
});
