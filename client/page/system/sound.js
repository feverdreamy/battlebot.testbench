// WHAT ONE HEARS. The desk of client/sound is fetched after the first picture, and nothing sounds before somebody has clicked or pressed a key.
// The workshop's hands say a short word for each sound (client/crew: w.sound('clack', at, strength)); what it stands for is in client/sound/README.md.
//
//   sound.load(settings)    sound.settle({ sound: 'on' | 'off', volume: 0..1 })      volume 0.7 is as loud as it was meant
//   sound.crew(name, { at, strength, room })        given to the house (room.js)      sound.listen(camera, 'hall' | 'store' | 'yard')
let door = null, asked = null, place = '', set = { sound: 'on', volume: 0.7 };

const WORDS = {
  clap: ['clap', { claps: 1 }], // the gesture calls once per contact
  clack: ['plug'], tap: ['hammer', { blows: 1, force: 0.3 }], rattle: ['screws', { many: 6 }], shake: ['rattle', { seconds: 0.5 }], rub: ['cloth', { strokes: 1 }], whirr: ['driver', { clicks: 2 }], click: ['switch'],
  sizzle: ['solder'], arc: ['tig', { seconds: 1 }], hammer: ['hammer', { blows: 1 }], snap: ['snip'], file: ['file', { strokes: 1 }],
  grinder: ['grinder', { seconds: 1.2 }], spray: ['spray'], beep: ['done'], key: ['hexkey'],
};

export const sound = {
  get ready() { return !!door; },
  load(settings) {
    if (settings) set = { ...set, ...settings };
    return (asked ??= import('../../sound/index.js').then((m) => { door = m; door.desk(); sound.settle(); return m; }).catch((e) => { console.error(e); asked = null; return null; }));
  },
  settle(settings) {
    if (settings) set = { ...set, ...settings };
    if (!door) return;
    for (const group of Object.keys(door.GROUPS)) if (door.volume(group) !== set.volume) door.volume(group, set.volume);
    const off = set.sound === 'off';
    if (door.desk().quiet !== off) door.mute(off);
  },
  crew(name, { at, strength = 0.5, room = null } = {}) {
    if (!door || !WORDS[name] || !at) return;
    const [what, told] = WORDS[name], [x, z] = room?.shift ?? room?.place?.shift ?? [0, 0], louder = 12 * (strength - 0.5);
    door.play(what, { ...told, louder, at: Array.isArray(at) ? [at[0] + x, at[1], at[2] + z] : [at.x + x, at.y, at.z + z] });
  },
  repairs(id, is) {
    if (!door) return false;
    door.desk().files.want('repair ' + id, is ? [{ name: 'repair_pry', is }, 'repair_unbolt', { name: 'repair_seat', is }] : []);
    return true;
  },
  mend(name, is) { door?.play(name, { is: name === 'repair_unbolt' ? '' : is }); },
  listen(camera, where = 'hall') {
    if (!door) return;
    if (where !== place) { place = where; door.stage(where === 'yard' ? 'yard' : 'shop'); door.room(where); }
    door.listen(camera);
  },
  // The box has its own room and its own ears (client/sound.js)
  away() { place = ''; },
};
