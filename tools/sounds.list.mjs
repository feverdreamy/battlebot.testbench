// What SOUND PROMPT.md orders, as a table: name: [kinds, how many of each, shortest, longest in seconds, marks].
//   kinds   what follows the name in the file name. Other words that mean the same stand behind a slash; the first one is used in the game
//   marks   l loop · s stereo · b may have bass under 100 Hz · h 96 kHz wanted
const HARD = ['light', 'hard', 'savage'], FOUR = ['low', 'mid', 'high', 'full'], ENGINE = ['idle', 'mid', 'high', 'load', 'hurt'],
  ONE = [''], both = (list, more) => list.flatMap((a) => more.map((b) => [a, b].filter(Boolean).join(' ')));

const engine = { runs: [ENGINE, 1, 8, 20, 'lb'], once: [['start', 'stop'], 1, 2, 4, 'b'] };
const engines = (name) => ({ [name]: engine.runs, [`${name} `]: engine.once });      // the same name twice: loops, and what is over

export const ORDER = {
  'a-hits': {
    crack_steel: [HARD, 4, 0.05, 0.2, 'h'], crack_aluminium: [HARD, 4, 0.05, 0.2, 'h'], crack_titanium: [HARD, 3, 0.05, 0.2, 'h'],
    crack_plastic: [HARD, 3, 0.05, 0.2, 'h'], crack_carbon: [HARD, 3, 0.05, 0.2, 'h'], crack_rubber: [HARD, 3, 0.05, 0.2, 'h'],
    ring_steel: [['small', 'large'], 3, 0.5, 2, 'h'], ring_aluminium: [['small', 'large'], 3, 0.5, 2, 'h'],
    ring_titanium: [['small', 'large'], 3, 0.5, 2, 'h'], weight_small: [ONE, 4, 0.25, 0.4, 'b'],
    bite: [['hard', 'savage'], 5, 0.2, 0.5, 'h'], skid: [ONE, 5, 0.2, 0.6, 'h'],
    grind_steel: [ONE, 1, 4, 12, 'l'], grind_aluminium: [ONE, 1, 4, 12, 'l'], scrape_floor: [['slow', 'fast'], 1, 4, 12, 'l'],
    land: [['low', 'high'], 4, 0.5, 1.2, 'h'], wall: [['hard', 'savage'], 4, 0.8, 1.5, 'h'],
    debris_screws: [ONE, 4, 0.6, 3, 'h'], debris_plate: [ONE, 4, 0.6, 3, 'h'], debris_shards: [ONE, 4, 0.6, 3, 'h'],
    debris_chunk: [ONE, 4, 0.6, 3, 'h'], clash: [ONE, 5, 0.3, 0.6, 'h'], replay_hit: [ONE, 3, 3, 4, 'hsb'],
  },
  'b-machines': {
    rotor_bar: [FOUR, 1, 4, 12, 'l'], rotor_disc: [FOUR, 1, 4, 12, 'l'], rotor_drum: [FOUR, 1, 4, 12, 'l'],
    rotor_shell: [FOUR, 1, 4, 12, 'l'], rotor_damaged: [['low/slow', 'high/fast'], 1, 4, 12, 'l'], rotor_rundown: [ONE, 2, 5, 8, ''],
    motor_brushless: [both(FOUR, ['/free', 'load']), 1, 4, 12, 'l'], motor_geared: [both(FOUR, ['/free', 'load']), 1, 4, 12, 'l'],
    motor_stall: [ONE, 2, 4, 12, 'l'], motor_burnout: [ONE, 3, 1, 2, ''], gearbox_strip: [ONE, 3, 0.6, 1.2, ''],
    tyres_steel: [['rolling/roll', 'spinning/spin'], 1, 4, 12, 'l'], tyre_squeal: [ONE, 5, 0.2, 0.5, ''], servo: [ONE, 4, 0.3, 0.8, ''],
    flipper_fire: [['small', 'strong/large'], 4, 0.5, 0.9, 'b'], flipper_reset: [ONE, 2, 0.5, 1, ''],
    hammer_swing: [ONE, 4, 0.2, 0.4, ''], latch: [ONE, 3, 0.1, 0.3, ''], clamp_close: [ONE, 3, 1, 2, ''],
    saw_cut: [['aluminium', 'steel'], 1, 4, 12, 'l'], foot_steel: [ONE, 5, 0.1, 0.2, ''],
  },
  'c-breaking': {
    bolt_shear: [ONE, 5, 0.2, 0.5, 'h'], weld_crack: [ONE, 4, 0.4, 0.8, 'h'], metal_tear: [ONE, 4, 0.4, 1, 'h'],
    metal_bend: [ONE, 4, 0.6, 1.5, 'h'], dent: [ONE, 4, 0.1, 0.3, 'h'], poly_crack: [ONE, 3, 0.3, 0.8, 'h'],
    carbon_break: [ONE, 3, 0.3, 0.8, 'h'], part_off: [ONE, 4, 1, 2.5, 'h'], belt_snap: [ONE, 3, 0.3, 1, 'h'],
    chain_break: [ONE, 3, 0.3, 1, 'h'], belt_squeal: [ONE, 1, 4, 12, 'l'], bearing_bad: [ONE, 1, 4, 12, 'l'], jam: [ONE, 4, 0.4, 0.8, 'h'],
    short_small: [ONE, 4, 0.1, 0.6, 'h'], short_big: [ONE, 4, 0.1, 0.6, 'h'], arc: [ONE, 1, 4, 12, 'l'],
    battery_vent: [ONE, 3, 1.5, 3, 'h'], battery_jet: [ONE, 3, 2, 4, 'h'], fire_small: [ONE, 1, 4, 12, 'l'], fire_big: [ONE, 1, 4, 12, 'l'],
    gas_leak: [ONE, 1, 4, 12, 'l'], tank_burst: [ONE, 3, 0.6, 1.2, 'hb'], power_dies: [ONE, 3, 1.5, 3, 'h'],
  },
  'd-big': {
    ...engines('engine_v8'), ...engines('engine_diesel'), ...engines('engine_small'), engine_dies: [ONE, 3, 2, 4, 'b'],
    flywheel: [FOUR, 1, 4, 12, 'lb'], hydraulic_pump: [['idle', 'full/pressure'], 1, 4, 12, 'l'], ram_move: [ONE, 4, 1, 3, 'b'],
    relief_valve: [ONE, 1, 4, 12, 'l'], hose_burst: [ONE, 3, 1, 2, ''], tracks: [['slow', 'fast'], 1, 4, 12, 'lb'],
    big_tyres: [['rolling/roll', 'spinning/spin'], 1, 4, 12, 'lb'], chain_heavy: [['drag', 'whip/tight'], 3, 0.8, 2, ''],
    big_saw: [['free', 'cut/cutting/steel'], 1, 4, 12, 'lb'], big_crack: [['hard', 'savage'], 4, 0.1, 0.4, 'h'],
    big_weight: [ONE, 4, 0.6, 1.5, 'b'], big_ring: [ONE, 4, 1.5, 4, 'hb'], big_crumple: [ONE, 5, 0.8, 2, 'h'],
    big_glass: [ONE, 3, 1, 2, 'h'], big_land: [ONE, 4, 1, 2.5, 'hb'], big_wall: [ONE, 3, 1, 2.5, 'hb'],
    big_debris: [ONE, 4, 1.5, 4, 'hb'], big_replay_hit: [ONE, 3, 4, 5, 'hsb'], beam_snap: [ONE, 3, 1, 2, 'hb'],
    big_tear: [ONE, 3, 1, 2, 'h'], fuel_fire: [['start/catch/ignite'], 1, 1.5, 3, 'hb'], 'fuel_fire ': [['burn/loop/'], 1, 4, 12, 'lb'],
    walls_drop: [ONE, 1, 7, 11, 'sb'], giant_hand: [['swing/arm', 'close/fingers', 'release/open/go'], 3, 1, 2.5, 'b'],
    gantry: [ONE, 1, 4, 12, 'lb'], hoist: [ONE, 1, 4, 12, 'l'],
  },
  'e-arena': {
    crowd_wait: [ONE, 1, 8, 30, 'ls'], crowd_tense: [ONE, 1, 8, 30, 'ls'], crowd_cheer: [['good', 'huge', 'knockout/ko'], 3, 2, 6, 's'],
    crowd_ooh: [ONE, 3, 1, 2, 's'], crowd_groan: [ONE, 3, 1, 2, 's'], start_light: [ONE, 1, 0.3, 1, 'b'], start_go: [ONE, 1, 0.3, 1, 'b'],
    count_beat: [ONE, 1, 0.25, 0.6, 'b'], knockout: [ONE, 1, 1.5, 2.5, 'b'], end_horn: [ONE, 1, 1, 2, 'b'],
    arena_door: [ONE, 1, 0.5, 2, 'b'],
    arena_lock: [ONE, 1, 0.5, 2, 'b'],
  },
  'f-workshop': {
    screwdriver: [ONE, 3, 0.8, 2, ''], hexkey: [ONE, 3, 0.8, 2, ''], ratchet: [ONE, 3, 0.8, 2, ''], power_driver: [ONE, 3, 0.7, 1.5, ''],
    drill: [['free', 'cut/bite/metal'], 1, 4, 12, 'l'], grinder: [['free', 'cut/sharpen/sharpening'], 1, 4, 12, 'l'],
    bandsaw: [['free', 'cut/cutting'], 1, 4, 12, 'l'], mill: [['free', 'cut/cutting'], 1, 4, 12, 'l'],
    lathe: [['free', 'cut/cutting'], 1, 4, 12, 'l'], waterjet: [ONE, 1, 4, 12, 'l'], plasma: [ONE, 1, 4, 12, 'l'],
    weld_tig: [ONE, 1, 4, 12, 'l'], weld_mig: [ONE, 1, 4, 12, 'l'], printer_3d: [ONE, 1, 4, 12, 'l'], hacksaw: [ONE, 4, 0.3, 0.6, ''],
    file: [ONE, 4, 0.3, 0.6, ''], sandpaper: [ONE, 4, 0.3, 0.6, ''], hammer_tap: [ONE, 4, 0.2, 0.4, ''], solder: [ONE, 3, 0.6, 1.5, ''],
    wire_cut: [ONE, 3, 0.1, 0.5, ''], wire_strip: [ONE, 3, 0.1, 0.5, ''], crimp: [ONE, 3, 0.1, 0.5, ''], ziptie: [ONE, 3, 0.1, 0.5, ''],
    plug_in: [ONE, 3, 0.1, 0.5, ''], spray_can: [['shake', 'spray'], 2, 1, 2, ''],
    pick_up: [['metal/ small', 'metal/ heavy', 'plastic', 'screws /box'], 2, 0.2, 0.5, ''],
    put_down: [['metal/ small', 'metal/ heavy', 'plastic', 'screws /box'], 2, 0.2, 0.5, ''],
    drawer: [ONE, 2, 0.4, 1, ''], crate: [ONE, 2, 0.4, 1, ''], trolley: [ONE, 1, 4, 12, 'l'], press_fit: [ONE, 2, 0.7, 1.5, ''],
    room_workshop: [ONE, 1, 18, 40, 'ls'], room_store: [ONE, 1, 18, 40, 'ls'], room_yard: [ONE, 1, 18, 40, 'lsb'],
  },
  'h-mechs': {
    mech_step: [both(['small'], ['light', 'hard']), 5, .2, .5, 'h'],
    'mech_step ': [both(['big'], ['light', 'hard']), 5, .8, 1.5, 'hb'],
    mech_punch: [both(['small'], HARD), 4, .2, .6, 'h'],
    'mech_punch ': [both(['big'], HARD), 4, .5, 1.2, 'hb'],
    mech_block: [['small', 'big'], 4, .3, .8, 'hb'],
    mech_fall: [['small'], 4, 1, 1.5, 'h'], 'mech_fall ': [['big'], 4, 2, 3, 'hb'],
    mech_rise: [['small'], 3, 1, 2, ''], 'mech_rise ': [['big'], 3, 2, 3.5, 'b'],
    mech_joint: [both(both(['small', 'big'], ['slow', 'fast']), ['free', 'load']), 1, 6, 15, 'l'],
    mech_strain: [['small', 'big'], 3, .8, 2, 'b'],
    mech_stop: [['small'], 4, .1, .3, ''], 'mech_stop ': [['big'], 4, .4, .8, 'b'],
  },
  'i-cab': {
    cab_climb: [ONE, 2, 1.5, 3, ''], cab_hatch: [ONE, 2, .6, 1.2, ''], cab_belt: [ONE, 2, .5, 1, ''],
    cab_lever: [ONE, 4, .1, .4, ''], cab_hit: [ONE, 4, .6, 1.2, 'b'], cab_room: [ONE, 1, 12, 30, 'lb'],
    vr_headset: [['down', 'up', 'off'], 2, .4, .8, ''], vr_controllers: [ONE, 3, .3, .6, ''],
  },
  'j-repairs': {
    repair_pry: [['small', 'big'], 3, .6, 1.5, 'b'], repair_seat: [['small', 'big'], 3, .3, .9, 'b'],
    repair_unbolt: [ONE, 3, .6, 1.2, ''],
  },
  'k-evening': {
    crowd_murmur: [ONE, 1, 16, 30, 'ls'], crowd_hush: [ONE, 2, 2, 3, 's'],
    crowd_clap: [ONE, 3, 3, 5, 's'], hands_clap: [ONE, 4, .1, .2, ''],
  },
  'g-menus': {
    ui_touch: [ONE, 2, 0.01, 0.1, ''], ui_press: [ONE, 2, 0.01, 0.1, ''], ui_back: [ONE, 2, 0.01, 0.1, ''], ui_open: [ONE, 1, 0.2, 0.4, ''],
    ui_close: [ONE, 1, 0.2, 0.4, ''], ui_draw: [ONE, 3, 0.2, 0.5, ''], ui_done: [ONE, 1, 0.2, 0.5, ''], ui_refused: [ONE, 1, 0.2, 0.5, ''],
    ui_arrives: [ONE, 1, 0.3, 0.9, ''], ui_time: [ONE, 1, 0.2, 0.6, ''],
  },
};

/** Every line that is ordered: { folder, name, is, many, least, most, loop, stereo, bass, fine }. `is` is the kind as the game calls it */
export const LINES = Object.entries(ORDER)
  .flatMap(([folder, names]) => Object.entries(names).flatMap(([name, [kinds, many, least, most, m]]) =>
  kinds.map((kind) => {
    // 'low /free': each word may have others beside it. The game's own word comes first; an empty one means that it may be left out
    const words = kind.split(' ').map((w) => w.split('/'));
    return { folder, name: name.trim(), words, is: words.map((w) => w[0]).filter(Boolean).join(' '), many, least, most,
      loop: m.includes('l'), stereo: m.includes('s'), bass: m.includes('b'), fine: m.includes('h') };
  })));

/** The line a file belongs to, from its name: 'motor_geared_high_load' -> line, or null. Numbers at the end are left out before */
export function lineOf(stem) {
  const own = LINES.filter((l) => stem === l.name || stem.startsWith(`${l.name}_`));
  if (!own.length) return null;
  const long = Math.max(...own.map((l) => l.name.length)), rest = stem.slice(long + 1).split('_').filter(Boolean);
  return own.filter((l) => l.name.length === long).find((l) => {
    const left = [...rest];
    const all = l.words.every((w) => {
      const one = w.find((x) => x && x.split(' ').every((y) => left.includes(y)));
      if (one) for (const y of one.split(' ')) left.splice(left.indexOf(y), 1);
      return one || w.includes('');
    });
    return all && !left.length;
  }) ?? null;
}
